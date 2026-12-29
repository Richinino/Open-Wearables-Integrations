"""State of the family league: data/league/league.db.

owi sync writes it and owi serve reads it from another container, so it follows accounts.py and
entries.py: SQLite's rollback journal, a connection per call, short transactions and a few
retries while the other side holds the lock. Reading opens the file read-only; a store that
does not exist yet reads as switched off and is not created.

People are kept by account id. Private movement baselines are stored separately from
the public board and in each player's own closed row.
"""

from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import astuple, dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

LEAGUE_DIR = "league"
LEAGUE_FILE = "league.db"
CONNECT_TIMEOUT_S = 2.0
RETRIES = 5
RETRY_PAUSE_S = 0.2

OFF = "off"
PREVIEW = "preview"
ON = "on"
MODES = (OFF, PREVIEW, ON)
HISTORY_WEEKS = 8

_SCHEMA = """
CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS weeks (start TEXT PRIMARY KEY, closed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS week_rows (
    start TEXT NOT NULL,
    account_id TEXT,
    place INTEGER NOT NULL,
    points INTEGER,
    details TEXT,
    UNIQUE (start, account_id)
);
"""


@dataclass(frozen=True)
class Player:
    number: int  # the web knows the player as p<number>
    joined: date  # the Monday of the first week played


@dataclass(frozen=True)
class FamilyState:
    """The shared goal of the running week; no players means that nothing has started."""

    target: int = 0
    streak: int = 0
    players: int = 0


@dataclass(frozen=True)
class ClosedRow:
    account_id: str | None  # None, without points, once the account was deleted
    place: int
    points: int | None
    # None for legacy rows and deleted accounts, {} when legacy totals did not match.
    details: dict[str, Any] | None = None


@dataclass(frozen=True)
class ClosedWeek:
    start: date
    rows: tuple[ClosedRow, ...]

    @property
    def winners(self) -> list[str]:
        return [r.account_id for r in self.rows if r.place == 1 and r.account_id is not None]


@dataclass(frozen=True)
class LeagueState:
    mode: str = OFF
    # Grows with every write, so a run cannot save over a change made while it computed.
    revision: int = 0
    players: dict[str, Player] = field(default_factory=dict)
    crowns: dict[str, list[str]] = field(default_factory=dict)
    family: FamilyState = FamilyState()
    weeks: tuple[ClosedWeek, ...] = ()  # newest first, at most HISTORY_WEEKS
    board: dict[str, Any] | None = None
    baselines: dict[str, dict[str, float]] = field(default_factory=dict)


def league_path(data_dir: Path) -> Path:
    return data_dir / LEAGUE_DIR / LEAGUE_FILE


def _connect(path: Path, readonly: bool) -> sqlite3.Connection:
    if readonly:
        uri = f"{path.resolve().as_uri()}?mode=ro"
        db = sqlite3.connect(uri, uri=True, timeout=CONNECT_TIMEOUT_S, isolation_level=None)
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(path, timeout=CONNECT_TIMEOUT_S, isolation_level=None)
        db.execute("PRAGMA journal_mode=DELETE")
        db.executescript(_SCHEMA)
    db.row_factory = sqlite3.Row
    return db


def _locked(error: sqlite3.OperationalError) -> bool:
    message = str(error).lower()
    return "locked" in message or "busy" in message


def _run[T](path: Path, readonly: bool, work: Callable[[sqlite3.Connection], T]) -> T:
    """One short transaction, retried a few times while the database is locked."""
    for attempt in range(RETRIES):
        try:
            db = _connect(path, readonly)
            try:
                db.execute("BEGIN" if readonly else "BEGIN IMMEDIATE")
                try:
                    result = work(db)
                except BaseException:
                    db.execute("ROLLBACK")
                    raise
                db.execute("COMMIT")
                return result
            finally:
                db.close()
        except sqlite3.OperationalError as error:
            if not _locked(error) or attempt == RETRIES - 1:
                raise
            time.sleep(RETRY_PAUSE_S)
    raise AssertionError("unreachable")


def _values(db: sqlite3.Connection) -> dict[str, Any]:
    return {
        row["key"]: json.loads(row["value"]) for row in db.execute("SELECT key, value FROM state")
    }


def _put(db: sqlite3.Connection, values: Mapping[str, Any]) -> None:
    db.executemany(
        "INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)",
        [(key, json.dumps(value)) for key, value in values.items()],
    )


def _weeks(db: sqlite3.Connection, limit: int) -> tuple[ClosedWeek, ...]:
    starts = db.execute("SELECT start FROM weeks ORDER BY start DESC LIMIT ?", (limit,)).fetchall()
    return tuple(
        ClosedWeek(
            date.fromisoformat(week["start"]),
            tuple(
                ClosedRow(
                    row["account_id"],
                    row["place"],
                    row["points"],
                    json.loads(row["details"])
                    if "details" in row.keys() and row["details"] is not None
                    else None,
                )
                for row in db.execute(
                    "SELECT * FROM week_rows WHERE start = ? ORDER BY place, rowid",
                    (week["start"],),
                )
            ),
        )
        for week in starts
    )


def _state(db: sqlite3.Connection) -> LeagueState:
    values = _values(db)
    return LeagueState(
        mode=values.get("mode", OFF),
        revision=values.get("revision", 0),
        players={
            account_id: Player(number, date.fromisoformat(joined))
            for account_id, (number, joined) in values.get("players", {}).items()
        },
        crowns=values.get("crowns", {}),
        family=FamilyState(*values.get("family", ())),
        weeks=_weeks(db, HISTORY_WEEKS),
        board=values.get("board"),
        baselines=values.get("baselines", {}),
    )


class LeagueStore:
    """Every call is its own transaction."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def load(self) -> LeagueState:
        if not self.path.is_file():
            return LeagueState()
        return _run(self.path, True, _state)

    def mode(self) -> str:
        return self.load().mode

    def crowns(self) -> dict[str, list[str]]:
        """Holders of every crown by account id."""
        return self.load().crowns

    def family(self) -> FamilyState:
        return self.load().family

    def closed_weeks(self, limit: int) -> list[ClosedWeek]:
        """The last closed weeks, newest first."""
        if not self.path.is_file():
            return []
        return list(_run(self.path, True, lambda db: _weeks(db, limit)))

    def set_mode(self, mode: str) -> None:
        if mode not in MODES:
            raise ValueError(f"mode must be one of {', '.join(MODES)}")

        def work(db: sqlite3.Connection) -> None:
            _put(db, {"mode": mode, "revision": _values(db).get("revision", 0) + 1})

        _run(self.path, False, work)

    def reset(self) -> None:
        """Forget the weeks, crowns, family goal and players; the mode stays."""

        def work(db: sqlite3.Connection) -> None:
            revision = _values(db).get("revision", 0) + 1
            db.execute("DELETE FROM week_rows")
            db.execute("DELETE FROM weeks")
            db.execute("DELETE FROM state WHERE key != 'mode'")
            _put(db, {"revision": revision})

        _run(self.path, False, work)

    def save(
        self,
        state: LeagueState,
        closed: Sequence[ClosedWeek],
        deleted: Iterable[str],
        now: datetime,
        backfill: Sequence[ClosedWeek] = (),
    ) -> bool:
        """Store the outcome of a run that started from `state.revision`; False, and nothing
        stored, when the league changed meanwhile. `state.weeks` is ignored: weeks are only
        added, through `closed`, and lose the people whose accounts were `deleted`."""

        def work(db: sqlite3.Connection) -> bool:
            if _values(db).get("revision", 0) != state.revision:
                return False
            if "details" not in {row["name"] for row in db.execute("PRAGMA table_info(week_rows)")}:
                db.execute("ALTER TABLE week_rows ADD COLUMN details TEXT")
            for week in closed:
                start = week.start.isoformat()
                stamp = now.astimezone(UTC).isoformat()
                db.execute("INSERT INTO weeks (start, closed_at) VALUES (?, ?)", (start, stamp))
                db.executemany(
                    "INSERT INTO week_rows (start, account_id, place, points) VALUES (?, ?, ?, ?)",
                    [(start, row.account_id, row.place, row.points) for row in week.rows],
                )
            # Only fill an empty slot. Neither a later sync nor a rules change can
            # replace an archived result, even if an old week was queued again.
            db.executemany(
                "UPDATE week_rows SET details = ? "
                "WHERE start = ? AND account_id = ? AND details IS NULL",
                [
                    (json.dumps(row.details or {}), week.start.isoformat(), row.account_id)
                    for week in (*closed, *backfill)
                    for row in week.rows
                    if row.account_id is not None
                ],
            )
            db.executemany(
                "UPDATE week_rows SET account_id = NULL, points = NULL, details = NULL "
                "WHERE account_id = ?",
                [(account_id,) for account_id in deleted],
            )
            players = {
                account_id: (player.number, player.joined.isoformat())
                for account_id, player in state.players.items()
            }
            _put(
                db,
                {
                    "revision": state.revision + 1,
                    "players": players,
                    "crowns": state.crowns,
                    "family": astuple(state.family),
                    "board": state.board,
                    "baselines": state.baselines,
                },
            )
            return True

        return _run(self.path, False, work)
