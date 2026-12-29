"""Engine of the family league: from the stored days of the players to one view of the web.

`update` runs after every sync: it closes finished weeks, passes the crowns on and stores the
board of the running week. `view` hands that board to one viewer. The rules themselves are in
league_rules.py, the state in league_store.py.

Until people can join on their own (package 2 of the plan) only the trial (`preview`) works: all
paired active accounts play and only an active admin sees it. In `on` nobody plays and nobody
sees anything, because nobody has agreed yet.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from owi import days, league_rules
from owi.accounts import Account
from owi.league_rules import (
    BASELINE_DAYS,
    DISCIPLINES,
    SRI_DAYS,
    WEIGHTS,
    PlayerDays,
    WeekTable,
    family_nights,
    monday,
    most_steps,
    night_rows,
    week_table,
)
from owi.league_store import (
    PREVIEW,
    ClosedRow,
    ClosedWeek,
    FamilyState,
    LeagueStore,
    Player,
    league_path,
)
from owi.store import Store
from owi.users import FOLDER_ID, user_paths

WEEK = timedelta(days=7)
DAY = timedelta(days=1)
CLOSES_AT = time(12)  # on the Monday after the week, so that late data still counts
BACKFILL_WEEKS = 4
NIGHTS_PER_PLAYER = 2.7
MIN_FAMILY_TARGET = 5
UNITS = {
    "duration": "percent",
    "regularity": "index",
    "score": "percent",
    "steps": "percent",
    "active": "percent",
    "sport": "days",
}
WEEK_CROWN = "week"
STEPS_CROWN = "most_steps"
CROWNS = (WEEK_CROWN, *DISCIPLINES, STEPS_CROWN)


def update(data_dir: Path, accounts: Sequence[Account], timezone: str, now: datetime) -> None:
    """Bring the league up to date. `accounts` are all of them: a player whose account is not
    among them was deleted and is erased from the closed weeks."""
    store = LeagueStore(league_path(data_dir))
    state = store.load()
    if state.mode != PREVIEW:
        return
    today = days.today(ZoneInfo(timezone), now)
    members = _members(accounts)
    deleted = state.players.keys() - {account.id for account in accounts}
    players = _enrolled(state.players, deleted, members, monday(today))
    due = _due_weeks(state.weeks, now, ZoneInfo(timezone))
    legacy = [
        week
        for week in state.weeks
        if week.rows and all(row.account_id and row.details is None for row in week.rows)
    ]
    first = min([*due, monday(today), *(week.start for week in legacy)])
    loaded = _load(data_dir, members, players, first, today)

    crowns = state.crowns
    family = state.family if state.family.players else _fresh_family(len(members))
    founded = min((player.joined for player in players.values()), default=today)
    closed: list[ClosedWeek] = []
    for start in due:
        # The trial also closes weeks from before anyone joined, to have something to show;
        # everyone plays those as their first one.
        early = start < founded
        playing = (
            [replace(p, joined=start) for p in loaded]
            if early
            else [p for p in loaded if p.joined <= start]
        )
        end = start + WEEK - DAY
        table = week_table(playing, start, end, timezone, closing=True)
        if early and not table.totals and not closed and not state.weeks:
            continue  # the league starts with the first week that has data
        closed.append(_snapshot(table))
        family = next_family(family, _family_done(playing, start, end), len(members))
        if state.board is None:  # nobody holds anything yet
            crowns = _passed(crowns, _leaders(table, most_steps(playing, start, end)))
    weeks = (*reversed(closed), *state.weeks)
    running = _running(loaded, players, crowns, family, weeks, today, timezone, now)
    result = replace(
        state,
        players=players,
        crowns=running.crowns,
        family=family,
        board=running.board,
        baselines=running.baselines,
    )
    backfill = [_backfill(week, loaded, founded, timezone) for week in legacy]
    store.save(result, closed, deleted, now, backfill)


def view(
    data_dir: Path, viewer: Account, accounts: Sequence[Account], timezone: str, now: datetime
) -> dict[str, Any] | None:
    """What the web shows to `viewer`; None when the league is not for them. Only reads."""
    state = LeagueStore(league_path(data_dir)).load()
    if state.mode != PREVIEW or viewer.role != "admin" or viewer.status != "active":
        return None
    if state.board is None:  # switched on, waiting for the next sync
        return None
    members = [account for account in _members(accounts) if account.id in state.players]
    ids = {account.id: _public_id(state.players[account.id]) for account in members}
    running = _Running(state.crowns, state.board, state.baselines)
    if set(state.board["players"]) != set(ids.values()):
        # Somebody left or came back since the last run, and that holds at once.
        today = days.today(ZoneInfo(timezone), now)
        loaded = _load(data_dir, members, state.players, monday(today), today)
        running = _running(
            loaded, state.players, state.crowns, state.family, state.weeks, today, timezone, now
        )
    # This board belongs to the current read only. The stored board stays public,
    # including when served by a previous version during a rollback.
    own = running.baselines.get(viewer.id, {})
    for discipline in running.board["disciplines"]:
        if discipline["key"] in own:
            for row in discipline["rows"]:
                if row["player"] == ids.get(viewer.id):
                    row["baseline"] = own[discipline["key"]]
    return {
        **running.board,
        "mode": state.mode,
        "me": ids.get(viewer.id),
        "players": [
            {
                "id": ids[account.id],
                "name": account.first_name,
                "sex": account.sex,
                "crowns": [c for c in CROWNS if account.id in running.crowns.get(c, ())],
            }
            for account in sorted(members, key=lambda a: state.players[a.id].number)
        ],
        "history": [_history_json(week, ids, viewer.id) for week in state.weeks],
    }


def next_family(family: FamilyState, done: int, players: int) -> FamilyState:
    """The goal of the next week after one with `done` nights: one more when met, one less when
    missed, and set anew when the number of players changed."""
    met = done >= family.target
    target = max(MIN_FAMILY_TARGET, family.target + (1 if met else -1))
    if players != family.players:
        target = _fresh_family(players).target
    return FamilyState(target, family.streak + 1 if met else 0, players)


def _fresh_family(players: int) -> FamilyState:
    return FamilyState(max(MIN_FAMILY_TARGET, round(NIGHTS_PER_PLAYER * players)), 0, players)


def _family_done(players: Sequence[PlayerDays], start: date, upto: date) -> int:
    return sum(len(met) for _, met in family_nights(players, start, upto))


# players


def _members(accounts: Iterable[Account]) -> list[Account]:
    return [
        account
        for account in accounts
        if account.status == "active"
        and account.ow_user_id is not None
        and FOLDER_ID.fullmatch(account.ow_user_id)
    ]


def _enrolled(
    known: Mapping[str, Player], deleted: Collection[str], members: Sequence[Account], start: date
) -> dict[str, Player]:
    """The known players and the new members, numbered in the order the league first saw them.
    A number stays with its person until the account is deleted."""
    number = max((player.number for player in known.values()), default=0)
    players = {key: player for key, player in known.items() if key not in deleted}
    for account in members:
        if account.id not in players:
            number += 1
            players[account.id] = Player(number, start)
    return players


def _public_id(player: Player) -> str:
    return f"p{player.number}"


def _load(
    data_dir: Path,
    members: Sequence[Account],
    players: Mapping[str, Player],
    first: date,
    last: date,
) -> list[PlayerDays]:
    """The stored days the weeks from the one of `first` to `last` need."""
    return [
        _load_player(
            user_paths(data_dir, account.ow_user_id or "").db_path,
            account,
            players[account.id].joined,
            first,
            last,
        )
        for account in members
    ]


def _load_player(path: Path, account: Account, joined: date, first: date, last: date) -> PlayerDays:
    born = date.fromisoformat(account.birth_date) if account.birth_date else None
    if not path.is_file():
        return PlayerDays(account.id, born, joined, {}, {}, {})
    since = first - timedelta(days=BASELINE_DAYS)
    with Store(path, readonly=True) as store, store.transaction():
        return PlayerDays(
            key=account.id,
            birth_date=born,
            joined=joined,
            days={result.day: result for result in store.days(since, last)},
            features={f.day: f for f in store.features(first - timedelta(days=SRI_DAYS), last)},
            scores={s.day: s for s in store.scores(since, last)},
        )


# weeks and crowns


def _snapshot(table: WeekTable) -> ClosedWeek:
    """Keep the original order, weights, units and scores by player for easy erasure."""
    details: dict[str, dict[str, Any]] = {key: {} for key, _, _ in table.totals}
    if details:
        for key, rows in table.rows.items():
            for order, row in enumerate(rows):
                details[row.key][key] = {
                    "order": order,
                    "weight": WEIGHTS[key],
                    "unit": UNITS[key],
                    "row": _row_values(row),
                    "baseline": row.baseline,
                }
    return ClosedWeek(
        table.start,
        tuple(ClosedRow(key, place, points, details[key]) for key, place, points in table.totals),
    )


def _backfill(
    week: ClosedWeek, loaded: Sequence[PlayerDays], founded: date, timezone: str
) -> ClosedWeek:
    """Recover preview details only when every original player, place and score matches.
    Returning the original rows marks the attempt as summary-only on save."""
    expected = {row.account_id: (row.place, row.points) for row in week.rows}
    playing = [p for p in loaded if p.key in expected]
    if len(playing) != len(expected):
        return week
    if week.start < founded:
        playing = [replace(p, joined=week.start) for p in playing]
    table = week_table(playing, week.start, week.start + WEEK - DAY, timezone, closing=True)
    if {key: (place, points) for key, place, points in table.totals} != expected:
        return week
    return _snapshot(table)


def _due_weeks(weeks: Sequence[ClosedWeek], now: datetime, tz: ZoneInfo) -> list[date]:
    """Mondays of the finished weeks still to close, oldest first, at most four of them."""
    latest = monday(days.today(tz, now)) - WEEK
    if now < datetime.combine(latest + WEEK, CLOSES_AT, tzinfo=tz):
        latest -= WEEK
    recent = [latest - i * WEEK for i in reversed(range(BACKFILL_WEEKS))]
    return [start for start in recent if not weeks or start > weeks[0].start]


def _leaders(table: WeekTable, steps: Sequence[tuple[str, int]]) -> dict[str, list[str]]:
    leaders = {key: [r.key for r in rows if r.place == 1] for key, rows in table.rows.items()}
    most = max((average for _, average in steps), default=0)
    leaders[STEPS_CROWN] = [key for key, average in steps if average == most and most > 0]
    return leaders


def _passed(
    crowns: Mapping[str, Sequence[str]], leaders: Mapping[str, Sequence[str]]
) -> dict[str, list[str]]:
    """Every crown goes to who leads now. At a tie it stays with its holders in the lead; when
    none of them is, all the leaders share it. With nobody in the lead it stays."""
    passed = {}
    for crown, leading in leaders.items():
        holders = crowns.get(crown, [])
        passed[crown] = list([h for h in holders if h in leading] or leading or holders)
    return passed


# the running week


@dataclass(frozen=True)
class _Running:
    crowns: dict[str, list[str]]  # account ids
    board: dict[str, Any]  # the same for every viewer, people by their public ids
    baselines: dict[str, dict[str, float]]


def _running(
    loaded: Sequence[PlayerDays],
    players: Mapping[str, Player],
    crowns: Mapping[str, Sequence[str]],
    family: FamilyState,
    weeks: Sequence[ClosedWeek],
    today: date,
    timezone: str,
    now: datetime,
) -> _Running:
    """The board and the crowns of the week of `today`, for the players in `loaded`."""
    start = monday(today)
    ids = {p.key: _public_id(players[p.key]) for p in loaded}
    table = week_table(loaded, start, today, timezone, closing=False)
    steps = most_steps(loaded, start, today)
    held = {crown: [key for key in keys if key in ids] for crown, keys in crowns.items()}
    passed = _passed(held, _leaders(table, steps))
    champions = next((week.winners for week in weeks if week.rows), [])
    passed[WEEK_CROWN] = [key for key in champions if key in ids]
    before = (
        week_table(loaded, start, today - DAY, timezone, closing=False).totals
        if today > start
        else ()
    )
    previous = {key: place for key, place, _ in before}
    nights = family_nights(loaded, start, today)
    board = {
        "today": today.isoformat(),
        "week": {
            "start": start.isoformat(),
            "end": (start + WEEK - DAY).isoformat(),
            "day": (today - start).days + 1,
        },
        "computed_at": now.isoformat(),
        "players": sorted(ids.values()),
        "night": _night_json(loaded, ids, today),
        "standings": [
            {
                "player": ids[key],
                "place": place,
                "previous_place": previous.get(key),
                "points": points,
            }
            for key, place, points in table.totals
        ],
        "disciplines": [
            {
                "key": key,
                "weight": WEIGHTS[key],
                "unit": UNITS[key],
                "holders": [ids[holder] for holder in passed[key]],
                "rows": [{"player": ids[row.key], **_row_values(row)} for row in table.rows[key]],
            }
            for key in DISCIPLINES
        ],
        "most_steps": {
            "holders": [ids[holder] for holder in passed[STEPS_CROWN]],
            "rows": [{"player": ids[key], "average": average} for key, average in steps],
        },
        "family": {
            "done": sum(len(met) for _, met in nights),
            "target": family.target,
            "streak": family.streak,
            "nights": [
                {"day": day.isoformat(), "met": [ids[key] for key in met]} for day, met in nights
            ],
        },
    }
    baselines: dict[str, dict[str, float]] = {}
    for key, rows in table.rows.items():
        for row in rows:
            if row.baseline is not None:
                baselines.setdefault(row.key, {})[key] = row.baseline
    return _Running(passed, board, baselines)


def _row_values(row: league_rules.Row) -> dict[str, Any]:
    return {
        "state": row.state,
        "place": row.place,
        "points": row.points,
        "value": row.value,
        "have": row.have,
        "need": row.need,
        "days": list(row.days),
    }


def _night_json(
    loaded: Sequence[PlayerDays], ids: Mapping[str, str], today: date
) -> dict[str, Any] | None:
    """The last night anyone has data for, even one of an earlier week."""
    nights = [
        day
        for p in loaded
        for day, result in p.days.items()
        if day <= today and result.sleep_minutes is not None
    ]
    if not nights:
        return None
    rows, missing = night_rows(loaded, max(nights))
    return {
        "day": max(nights).isoformat(),
        "rows": [
            {
                "player": ids[row.key],
                "place": row.place,
                "sleep_minutes": row.sleep_minutes,
                "goal_minutes": row.goal_minutes,
                "share": row.share,
                "score": row.score,
            }
            for row in rows
        ],
        "missing": [ids[key] for key in missing],
    }


def _history_json(week: ClosedWeek, ids: Mapping[str, str], viewer: str) -> dict[str, Any]:
    """A closed week; who does not play any more keeps the place as a hidden player."""
    summary = {
        "start": week.start.isoformat(),
        "end": (week.start + WEEK - DAY).isoformat(),
        "winners": [ids[key] for key in week.winners if key in ids],
        "rows": [
            {
                "player": ids.get(row.account_id or ""),
                "place": row.place,
                "points": row.points if row.account_id in ids else None,
            }
            for row in week.rows
        ],
    }
    visible = [
        (row.account_id, row.details)
        for row in week.rows
        if row.account_id is not None and row.account_id in ids
    ]
    if not visible or not all(details for _, details in visible):
        return summary
    disciplines = []
    for key in visible[0][1]:
        ranked = sorted(visible, key=lambda pair: pair[1][key]["order"])
        metadata = ranked[0][1][key]
        rows = []
        for account, details in ranked:
            entry = details[key]
            row = {"player": ids[account], **entry["row"]}
            if account == viewer and entry["baseline"] is not None:
                row["baseline"] = entry["baseline"]
            rows.append(row)
        disciplines.append(
            {
                "key": key,
                "weight": metadata["weight"],
                "unit": metadata["unit"],
                "holders": [row["player"] for row in rows if row["place"] == 1],
                "rows": rows,
            }
        )
    return {
        **summary,
        "standings": [
            {**row, "previous_place": None} for row in summary["rows"] if row["player"] is not None
        ],
        "disciplines": disciplines,
    }
