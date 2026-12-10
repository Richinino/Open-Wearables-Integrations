"""Read-only MCP server over the values the owi web shows: `owi mcp`.

Claude (a claude.ai custom connector) reaches it over streamable HTTP and asks questions such
as "how did I sleep last night". The tools return what the web renders: sleep, the sleep score
of the user's choice, Samsung Energy Score, readiness, steps, workouts and trends.

How the data is read: in process, through `serve.respond` with `GET /v1/days`, the very
function the API and so the web use. The days are therefore the same dataset, including the
accounts layout (`?account=`), Samsung's own numbers and entries, and the calibration; there is
no second copy of that logic and no network hop or token to the API. The mcp container mounts
the data folder read-only and never gets an Open Wearables key. What the web adds on top of the
API (the user's sleep-score choice, Samsung's number over the estimate, the "≈" marks) is ported
in mcp_views.py.

Security: the endpoint is `/mcp/<OWI_MCP_PATH_TOKEN>`; any other path answers 404 (only
`/health`, which says nothing, is open for the container healthcheck and is not published by
the Funnel). The token is never logged and access logs are off, because the URL carries it.

TODO (later): tools that write, e.g. the Samsung Health entry of a day. They would need
OWI_WRITE_TOKEN semantics and a write-capable mount; this server has neither on purpose.
"""

from __future__ import annotations

import hmac
import json
import re
import secrets
import sqlite3
import sys
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings

from owi import mcp_views as views
from owi.accounts import DEFAULT_SETTINGS, Account, Accounts
from owi.config import Settings
from owi.days import today as local_today
from owi.serve import respond

MIN_PATH_TOKEN_LENGTH = 32
MAX_RANGE_DAYS = 120
MAX_TREND_DAYS = 180  # twice this is read, for the period before
HEALTH_PATH = "/health"
_PATH_TOKEN = re.compile(r"[A-Za-z0-9_-]+")

INSTRUCTIONS = (
    "Zdravotné údaje jedného používateľa (Samsung Health cez Open Wearables), tak ako ich "
    "ukazuje web owi: vypočítané skóre, nie surové merania. Len na čítanie. Dátumy sú "
    "RRRR-MM-DD v čase používateľa. Spánok patrí ku dňu, v ktorý noc skončila (spánok z "
    "minulej noci = dnešný dátum). Hodnoty s approx=true sú odhady owi (web ich značí ≈); "
    "source=samsung znamená číslo, ktoré poslal sám Samsung. Začni s get_today alebo "
    "list_metrics."
)


class ToolError(ValueError):
    """A request the tool cannot answer; the message is for the model."""


def path_token_problem(token: str) -> str | None:
    """Why the token is unusable, None when it is fine. It becomes part of a URL path."""
    if len(token) < MIN_PATH_TOKEN_LENGTH:
        return f"OWI_MCP_PATH_TOKEN musí mať aspoň {MIN_PATH_TOKEN_LENGTH} znakov"
    if not _PATH_TOKEN.fullmatch(token):
        return "OWI_MCP_PATH_TOKEN smie mať len znaky A-Z a-z 0-9 _ -"
    return None


# ---------------------------------------------------------------------------------------
# data access


@dataclass(frozen=True)
class Dataset:
    days: list[dict[str, Any]]
    first_day: str | None
    last_day: str | None
    synced_at: str | None
    latest_measurement_at: str | None


class Health:
    """The tools' logic. `now` can be replaced in tests."""

    def __init__(self, settings: Settings, now: Callable[[], datetime] | None = None) -> None:
        self.settings = settings
        self.tz = ZoneInfo(settings.timezone)
        self._now = now or (lambda: datetime.now(ZoneInfo("UTC")))
        # An internal token for `respond`; it never leaves the process.
        self._token = secrets.token_urlsafe(32)

    # -- who and what ---------------------------------------------------------------

    def account(self) -> Account | None:
        """The account whose days are served: OWI_MCP_ACCOUNT, else the first active paired
        admin, else the first active paired account. None in the single-user layout."""
        path = self.settings.accounts_path
        if not path.is_file():
            return None
        try:
            with Accounts(path) as accounts:
                paired = accounts.paired()
                asked = self.settings.mcp_account
                if asked:
                    account = accounts.get(asked)
                    if account is None or account not in paired:
                        raise ToolError("Nastavený účet nie je aktívny a spárovaný.")
                    return account
        except sqlite3.Error as exc:
            raise ToolError("Účty teraz nie sú dostupné.") from exc
        if not paired:
            raise ToolError("Zatiaľ nie je žiadny spárovaný účet.")
        return next((a for a in paired if a.role == "admin"), paired[0])

    def sleep_kind(self) -> str:
        account = self.account()
        setting = (account.settings if account else {}).get("sleep_score")
        return views.sleep_kind(setting or DEFAULT_SETTINGS["sleep_score"])

    def today(self) -> date:
        return local_today(self.tz, self._now())

    def dataset(self, first: date, last: date) -> Dataset:
        account = self.account()
        query = f"from={first.isoformat()}&to={last.isoformat()}"
        if account:
            query += f"&account={account.id}"
        response = respond(
            "GET",
            f"/v1/days?{query}",
            f"Bearer {self._token}",
            db_path=self.settings.db_path,
            token=self._token,
            timezone=self.settings.timezone,
            entries_path=self.settings.entries_path,
            params_path=self.settings.params_path,
            accounts_path=self.settings.accounts_path,
            data_dir=self.settings.data_dir,
            now=self._now(),
        )
        if response.status != 200:
            raise ToolError("Dáta teraz nie sú dostupné (zatiaľ žiadne alebo prebieha prepočet).")
        body = response.body
        return Dataset(
            days=list(body.get("days") or []),
            first_day=body.get("first_day"),
            last_day=body.get("last_day"),
            synced_at=body.get("synced_at"),
            latest_measurement_at=body.get("latest_measurement_at"),
        )

    # -- argument checks ------------------------------------------------------------

    def parse_day(self, text: str, name: str = "date") -> date:
        try:
            return date.fromisoformat(str(text).strip())
        except ValueError:
            raise ToolError(f"{name}: očakávam dátum RRRR-MM-DD, nie {text!r}") from None

    def parse_range(self, start: str, end: str, limit: int = MAX_RANGE_DAYS) -> tuple[date, date]:
        first, last = self.parse_day(start, "start"), self.parse_day(end, "end")
        if first > last:
            raise ToolError("start je po end")
        if (last - first).days + 1 > limit:
            raise ToolError(f"Rozsah je dlhší ako {limit} dní; rozdeľ ho.")
        return first, last

    @staticmethod
    def metric_names(metrics: list[str] | str | None) -> list[str]:
        if metrics is None or metrics == []:
            return list(views.DEFAULT_ROW_METRICS)
        names = [m.strip() for m in metrics.split(",")] if isinstance(metrics, str) else metrics
        unknown = [m for m in names if m not in views.METRICS]
        if unknown:
            raise ToolError(f"Neznáme metriky: {', '.join(unknown)}. Pozri list_metrics.")
        return names

    # -- tools ----------------------------------------------------------------------

    def get_day(self, date_text: str | None = None) -> dict[str, Any]:
        day = self.today() if date_text is None else self.parse_day(date_text)
        data = self.dataset(day, day)
        meta = {
            "timezone": self.settings.timezone,
            "synced_at": data.synced_at,
            "latest_measurement_at": data.latest_measurement_at,
        }
        if not data.days:
            return views.clean(
                {
                    "date": day.isoformat(),
                    "available": False,
                    "message": "Pre tento deň nie sú dáta.",
                    "data": meta,
                }
            )
        found = data.days[0]
        result = views.day_view(found, self.sleep_kind(), self.tz)
        result["sleep_score_setting"] = self.sleep_kind()
        result["data"] = meta
        return views.clean(result)

    def get_days(self, start: str, end: str, metrics: list[str] | str | None) -> dict[str, Any]:
        first, last = self.parse_range(start, end)
        names = self.metric_names(metrics)
        data = self.dataset(first, last)
        return views.clean(
            {
                "from": first.isoformat(),
                "to": last.isoformat(),
                "metrics": names,
                "sleep_score_setting": self.sleep_kind(),
                "rows": views.rows_of(data.days, first, last, names, self.sleep_kind()),
                "note": "Dni bez dát chýbajú. partial = deň ešte beží. approx = odhad owi (≈).",
            }
        )

    def get_sleep(self, date_text: str | None = None) -> dict[str, Any]:
        """The night that ended on `date` (the web's "last night" when that day has none)."""
        day = self.today() if date_text is None else self.parse_day(date_text)
        data = self.dataset(day - timedelta(days=7), day)
        night = views.last_night(data.days, day.isoformat())
        if night is None:
            return {
                "date": day.isoformat(),
                "available": False,
                "message": "V poslednom týždni nie je zaznamenaný spánok.",
            }
        kind = self.sleep_kind()
        result = views.clean(views.sleep_of(night, kind, self.tz, detail=True) or {})
        result["requested_date"] = day.isoformat()
        result["sleep_score_setting"] = kind
        return result

    def get_energy(self, start: str, end: str) -> dict[str, Any]:
        first, last = self.parse_range(start, end)
        points = views.energy_points(self.dataset(first, last).days, first, last)
        return views.clean(
            {
                "from": first.isoformat(),
                "to": last.isoformat(),
                "points": points,
                "summary": {
                    "samsung_sent_vs_readiness": views.compare(points, only_sent=True),
                    "including_estimates": views.compare(points, only_sent=False),
                },
                "note": (
                    "samsung_energy: číslo od Samsungu (source=samsung) alebo odhad owi "
                    "(source=estimate, approx). mean_difference = Samsung − Readiness."
                ),
            }
        )

    def get_workouts(self, start: str, end: str) -> dict[str, Any]:
        first, last = self.parse_range(start, end)
        data = self.dataset(first, last)
        found = views.workouts_of(data.days, self.tz)
        return views.clean(
            {
                "from": first.isoformat(),
                "to": last.isoformat(),
                "totals": views.workout_totals(found),
                "workouts": found,
                "note": "Najnovšie prvé. kcal je odhad z tepu (approx).",
            }
        )

    def get_trends(self, metric: str, days: int, end: str | None = None) -> dict[str, Any]:
        if metric not in views.METRICS:
            raise ToolError(f"Neznáma metrika {metric!r}. Pozri list_metrics.")
        if not 2 <= days <= MAX_TREND_DAYS:
            raise ToolError(f"days musí byť od 2 do {MAX_TREND_DAYS}")
        last = self.today() if end is None else self.parse_day(end, "end")
        data = self.dataset(last - timedelta(days=2 * days - 1), last)
        return views.clean(views.trend_view(data.days, metric, last, days, self.sleep_kind()))

    def list_metrics(self) -> dict[str, Any]:
        return {
            "metrics": [
                {"name": m.name, "unit": m.unit, "description": m.description}
                for m in views.METRICS.values()
            ],
            "default_row_metrics": list(views.DEFAULT_ROW_METRICS),
            "sleep_score_setting": self.sleep_kind(),
            "notes": [
                "Spánok patrí ku dňu, v ktorý noc skončila.",
                "approx=true je odhad owi (≈); source=samsung je číslo od Samsungu.",
                "Kumulatívne metriky (kroky, kalórie, vzdialenosť, záťaž) neráta bežiaci deň "
                "do priemerov.",
                f"get_days, get_energy a get_workouts: najviac {MAX_RANGE_DAYS} dní; "
                f"get_trends: najviac {MAX_TREND_DAYS} dní.",
            ],
        }


def dump(value: Any) -> str:
    """Compact JSON for the model: no spaces, Slovak letters as they are."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


# ---------------------------------------------------------------------------------------
# the MCP server


def build_mcp(settings: Settings, *, host: str, port: int, health: Health | None = None) -> FastMCP:
    """The FastMCP app with its tools; the endpoint path comes from OWI_MCP_PATH_TOKEN."""
    problem = path_token_problem(settings.mcp_path_token)
    if problem:
        raise ValueError(problem)
    health = health or Health(settings)
    mcp = FastMCP(
        "owi-zdravie",
        instructions=INSTRUCTIONS,
        host=host,
        port=port,
        streamable_http_path=f"/mcp/{settings.mcp_path_token}",
        stateless_http=True,
        json_response=True,
        log_level="WARNING",
        # The secret path is the guard; behind the Funnel the Host header is a public name.
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    def guarded(work: Callable[[], dict[str, Any]]) -> str:
        try:
            return dump(work())
        except ToolError as exc:
            raise ValueError(str(exc)) from None

    @mcp.tool()
    def get_today() -> str:
        """Všetko, čo web ukazuje za dnešok (v čase používateľa): spánok z minulej noci a jeho
        skóre, Samsung Energy Score, pripravenosť (readiness), kroky, kalórie, tep, tréningy.
        Dnešný deň ešte beží (complete=false), súčty sú čiastočné."""
        return guarded(health.get_day)

    @mcp.tool()
    def get_day(date: str) -> str:
        """Všetko, čo web ukazuje za jeden deň. date = RRRR-MM-DD. Spánok je noc, ktorá skončila
        v tento deň. Odhady majú approx=true, čísla od Samsungu source=samsung."""
        return guarded(lambda: health.get_day(date))

    @mcp.tool()
    def get_days(start: str, end: str, metrics: list[str] | None = None) -> str:
        """Kompaktné riadky po dňoch za rozsah (najviac 120 dní). metrics = zoznam názvov z
        list_metrics; bez nich: spánok, skóre spánku, energia, readiness, kroky, pokojový tep,
        záťaž, počet tréningov."""
        return guarded(lambda: health.get_days(start, end, metrics))

    @mcp.tool()
    def get_sleep(date: str | None = None) -> str:
        """Podrobnosti spánku: čas zaspatia a vstania, trvanie, fázy (hlboký, REM, ľahký, bdenie),
        skóre (Sleep Performance, Apple, Samsung Sleep Score; vybrané podľa nastavenia
        používateľa), potreba spánku, HRV, časová os. date = deň, v ktorý noc skončila (bez
        neho dnes; ak ten deň spánok nemá, posledná noc)."""
        return guarded(lambda: health.get_sleep(date))

    @mcp.tool()
    def get_energy(start: str, end: str) -> str:
        """Samsung Energy Score vs. Readiness vedľa seba po dňoch a súhrn (priemerný rozdiel
        Samsung − Readiness, MAE, Pearsonova korelácia ako na webe). Najviac 120 dní."""
        return guarded(lambda: health.get_energy(start, end))

    @mcp.tool()
    def get_workouts(start: str, end: str) -> str:
        """Tréningy za rozsah (najviac 120 dní): typ, začiatok, trvanie, vzdialenosť, tep,
        kalórie (odhad), záťaž, zóny; a súčty podľa typu. Najnovšie prvé."""
        return guarded(lambda: health.get_workouts(start, end))

    @mcp.tool()
    def get_trends(metric: str, days: int = 30, end: str | None = None) -> str:
        """Priemer, minimum, maximum a trend metriky za posledných `days` dní (2 až 180)
        oproti predchádzajúcemu obdobiu rovnakej dĺžky. metric z list_metrics. end = posledný
        deň (predvolene dnes)."""
        return guarded(lambda: health.get_trends(metric, days, end))

    @mcp.tool()
    def list_metrics() -> str:
        """Zoznam metrík (názov, jednotka, význam) pre get_days a get_trends a poznámky o
        čítaní hodnôt."""
        return guarded(health.list_metrics)

    return mcp


# ---------------------------------------------------------------------------------------
# the HTTP app: only the secret path (and /health) exist


class PathGate:
    """ASGI wrapper: requests for the secret MCP path go through, /health answers ok, and
    everything else is a bare 404. The path is compared in constant time."""

    def __init__(self, app: Callable, mcp_path: str) -> None:
        self.app = app
        self._path = mcp_path.encode()

    async def __call__(self, scope: dict, receive: Callable, send: Callable) -> None:
        if scope["type"] == "http":
            path = scope["path"]
            if path == HEALTH_PATH:
                await self._reply(send, 200, b'{"status":"ok"}')
                return
            if not hmac.compare_digest(path.encode(), self._path):
                await self._reply(send, 404, b"not found")
                return
        await self.app(scope, receive, send)

    @staticmethod
    async def _reply(send: Callable, status: int, body: bytes) -> None:
        kind = b"application/json" if body.startswith(b"{") else b"text/plain"
        await send(
            {
                "type": "http.response.start",
                "status": status,
                "headers": [(b"content-type", kind), (b"content-length", str(len(body)).encode())],
            }
        )
        await send({"type": "http.response.body", "body": body})


def build_app(
    settings: Settings, *, host: str = "127.0.0.1", port: int = 8788, health: Health | None = None
) -> Callable:
    mcp = build_mcp(settings, host=host, port=port, health=health)
    return PathGate(mcp.streamable_http_app(), f"/mcp/{settings.mcp_path_token}")


def serve(settings: Settings, host: str, port: int) -> int:
    """Run until interrupted. Refuses to start without a good OWI_MCP_PATH_TOKEN."""
    problem = path_token_problem(settings.mcp_path_token)
    if problem:
        print(f"chyba: {problem}", file=sys.stderr)
        return 1
    import uvicorn

    app = build_app(settings, host=host, port=port)
    print(f"owi mcp počúva na {host}:{port} (len na čítanie)", flush=True)
    # access_log off: the request line contains the secret path.
    uvicorn.run(app, host=host, port=port, log_level="warning", access_log=False)
    return 0
