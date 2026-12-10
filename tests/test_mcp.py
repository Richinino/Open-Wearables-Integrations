import json
import threading
import time
from dataclasses import replace
from datetime import date, timedelta

import anyio
import httpx
import pytest
import uvicorn
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from owi import cli, mcp_server, mcp_views
from owi.accounts import Accounts, accounts_path
from owi.config import Settings
from owi.mcp_server import Health, ToolError, build_app, path_token_problem
from owi.score_models import Score
from owi.store import Store
from owi.users import user_paths
from tests.factories import make_features, make_scores, utc
from tests.test_store import make_day, make_workout

PATH_TOKEN = "p" * 48
NOW = utc(2026, 10, 11, 10)
TODAY = date(2026, 10, 11)
PASSWORD = "correct horse battery"


def fill(db_path, last: date = TODAY, days: int = 10) -> None:
    """`days` days up to `last`. Each night ends on its day; the last day is still running."""
    with Store(db_path) as store:
        for offset in range(days):
            day = last - timedelta(days=days - 1 - offset)
            end = utc(day.year, day.month, day.day, 5)
            store.save_day(
                make_day(
                    day,
                    complete=day != last,
                    steps=8000 + offset * 100,
                    sleep_start=end - timedelta(hours=7),
                    sleep_end=end,
                    sleep_minutes=400.0 + offset,
                    workouts=(
                        replace(make_workout(f"w{offset}", day), start=utc(2026, 10, day.day, 16)),
                    )
                    if offset % 3 == 0
                    else (),
                ),
                computed_at=NOW,
            )
            store.save_features(
                make_features(
                    day,
                    samsung_sleep_score=85.0 if offset % 2 == 0 else None,
                    samsung_energy_score=70.0 + offset if offset % 2 == 0 else None,
                    sleep_intervals=(),
                )
            )
            store.save_scores(
                make_scores(
                    day,
                    readiness=Score(60.0 + offset, {"sleep": 90.0}, "estimate"),
                    energy_score=Score(65.0 + offset, {"sleep": 80.0}, "estimate"),
                    samsung_sleep=Score(80.0, {"duration": 70.0}, "estimate"),
                )
            )


@pytest.fixture
def settings(tmp_path):
    fill(tmp_path / "owi.db")
    return Settings(data_dir=tmp_path, mcp_path_token=PATH_TOKEN)


@pytest.fixture
def health(settings):
    return Health(settings, now=lambda: NOW)


def test_get_day_carries_what_the_web_shows(health):
    day = health.get_day("2026-10-10")

    assert day["date"] == "2026-10-10"
    assert day["complete"] is True
    assert day["sleep"]["asleep_min"] == 408
    assert day["sleep"]["bedtime"] == "2026-10-10T00:00"
    assert day["sleep"]["stages_min"] == {"deep": 90, "rem": 70, "light": 220, "awake": 20}
    assert day["sleep"]["score"]["kind"] == "performance"
    assert day["sleep"]["score"]["value"] == 91
    assert day["readiness"]["value"] == 68
    assert day["readiness"]["approx"] is True
    assert day["steps"] == {
        "value": 8800,
        "source": "samsung_health_total",
        "source_label": "Samsung Health",
    }
    assert day["data"]["timezone"] == "Europe/Bratislava"


def test_samsung_values_say_where_they_come_from(health):
    sent = health.get_day("2026-10-10")  # offset 8: Samsung sent both numbers
    estimated = health.get_day("2026-10-09")  # offset 7: only owi's estimates

    assert sent["energy"] == {
        "value": 78,
        "source": "samsung",
        "estimate_value": 73,
        "band": "dobrá",
    }
    assert sent["sleep"]["scores"]["samsung"]["source"] == "samsung"
    assert sent["sleep"]["scores"]["samsung"]["value"] == 85
    assert "approx" not in sent["sleep"]["scores"]["samsung"]
    assert estimated["energy"]["source"] == "estimate"
    assert estimated["energy"]["approx"] is True
    assert estimated["energy"]["value"] == 72
    assert estimated["sleep"]["scores"]["samsung"]["source"] == "estimate"
    assert estimated["sleep"]["scores"]["samsung"]["approx"] is True
    assert estimated["sleep"]["scores"]["samsung"]["value"] == 80


def test_get_today_is_the_running_day(health):
    today = health.get_day()

    assert today["date"] == "2026-10-11"
    assert today["complete"] is False


def test_a_missing_day_says_so(health):
    day = health.get_day("2026-09-01")

    assert day["available"] is False


def test_bad_dates_are_refused(health):
    with pytest.raises(ToolError):
        health.get_day("yesterday")
    with pytest.raises(ToolError):
        health.get_days("2026-10-05", "2026-10-01", None)
    with pytest.raises(ToolError):
        health.get_days("2026-01-01", "2026-12-31", None)


def test_get_days_rows_and_metrics(health):
    result = health.get_days("2026-10-08", "2026-10-11", ["steps", "readiness", "sleep_score"])

    assert [row["date"] for row in result["rows"]] == [
        "2026-10-08",
        "2026-10-09",
        "2026-10-10",
        "2026-10-11",
    ]
    first = result["rows"][0]
    assert first["steps"] == 8600
    assert first["readiness"] == 66
    assert first["approx"] == ["readiness"]
    assert result["rows"][-1]["partial"] is True
    assert health.get_days("2026-10-08", "2026-10-08", "steps,strain")["metrics"] == [
        "steps",
        "strain",
    ]
    assert "sleep_minutes" in health.get_days("2026-10-08", "2026-10-08", None)["metrics"]
    with pytest.raises(ToolError, match="Neznáme"):
        health.get_days("2026-10-08", "2026-10-09", ["nope"])


def test_get_sleep_detail_and_last_night_fallback(health):
    sleep = health.get_sleep("2026-10-10")

    assert sleep["night_ended_on"] == "2026-10-10"
    assert sleep["wake_time"] == "2026-10-10T07:00"
    assert sleep["asleep_min"] == 408
    assert sleep["scores"]["performance"]["parts"]["spánok oproti potrebe"] == 95
    assert sleep["need_for_next_night_min"] == 512
    assert sleep["timeline"] == []
    # Beyond the stored days the newest night within a week answers, as on the web.
    later = Health(health.settings, now=lambda: NOW + timedelta(days=3)).get_sleep()
    assert later["night_ended_on"] == "2026-10-11"
    assert (
        Health(health.settings, now=lambda: NOW + timedelta(days=30)).get_sleep()["available"]
        is False
    )


def test_sleep_timeline_and_naps(tmp_path):
    day = date(2026, 10, 11)
    with Store(tmp_path / "owi.db") as store:
        store.save_day(
            make_day(day, sleep_start=utc(2026, 10, 10, 21), sleep_end=utc(2026, 10, 11, 5))
        )
        store.save_features(
            make_features(
                day,
                sleep_intervals=(
                    mcp_interval(utc(2026, 10, 10, 21), utc(2026, 10, 10, 23), "light"),
                    mcp_interval(utc(2026, 10, 10, 23), utc(2026, 10, 11, 5), "deep"),
                    mcp_interval(utc(2026, 10, 11, 13), utc(2026, 10, 11, 13, 20), "asleep"),
                ),
            )
        )
    sleep = Health(Settings(data_dir=tmp_path), now=lambda: NOW).get_sleep("2026-10-11")

    assert sleep["timeline"][0] == ["23:00", "01:00", "light"]
    assert sleep["naps"] == [{"from": "15:00", "to": "15:20", "minutes": 20}]


def mcp_interval(start, end, stage):
    from owi.models import SleepInterval

    return SleepInterval(start, end, stage)


def test_get_energy_compares_samsung_and_readiness(health):
    result = health.get_energy("2026-10-02", "2026-10-11")

    assert len(result["points"]) == 10
    sent = result["summary"]["samsung_sent_vs_readiness"]
    assert sent["days"] == 5  # every second day
    assert sent["mean_difference"] == 10.0  # Samsung 70+k against readiness 60+k
    assert sent["mae"] == 10.0
    assert sent["correlation"] == 1.0
    assert result["summary"]["including_estimates"]["days"] == 10
    estimated = [p for p in result["points"] if p["source"] == "estimate"]
    assert estimated and all(p["approx"] is True for p in estimated)


def test_get_workouts_lists_and_totals(health):
    result = health.get_workouts("2026-10-02", "2026-10-11")

    assert result["totals"]["count"] == 4
    assert result["totals"]["minutes"] == 240
    assert result["totals"]["by_type"] == [{"type": "Beh", "count": 4, "minutes": 240}]
    newest = result["workouts"][0]
    assert newest["duration_min"] == 60
    assert newest["distance_km"] == 7.5
    assert newest["kcal"] == 812 and newest["kcal_approx"] is True
    assert newest["hr_avg"] == 140
    assert [w["day"] for w in result["workouts"]] == sorted(
        (w["day"] for w in result["workouts"]), reverse=True
    )


def test_get_trends_summarises_against_the_period_before(health):
    result = health.get_trends("steps", 4)

    # Complete days only: the running day is left out of a cumulative metric.
    assert result["days_with_data"] == 3
    assert result["average"] == 8700
    assert result["min"] == {"value": 8600, "date": "2026-10-08"}
    assert result["max"] == {"value": 8800, "date": "2026-10-10"}
    assert result["previous_average"] == 8350
    assert result["trend"] == "up"
    assert health.get_trends("readiness", 3, "2026-10-09")["average"] == 66
    with pytest.raises(ToolError):
        health.get_trends("nope", 7)
    with pytest.raises(ToolError):
        health.get_trends("steps", 1)
    with pytest.raises(ToolError):
        health.get_trends("steps", 999)


def test_list_metrics_names_every_metric(health):
    result = health.list_metrics()

    names = {m["name"] for m in result["metrics"]}
    assert {"sleep_score", "energy_score", "readiness", "steps"} <= names
    assert set(result["default_row_metrics"]) <= names
    assert all(m["description"] for m in result["metrics"])


def test_dump_is_compact_json():
    assert mcp_server.dump({"a": 1, "b": "č"}) == '{"a":1,"b":"č"}'


def test_unavailable_data_is_a_tool_error(tmp_path):
    with pytest.raises(ToolError):
        Health(Settings(data_dir=tmp_path), now=lambda: NOW).get_day("2026-10-10")


# accounts layout


@pytest.fixture
def account_settings(tmp_path):
    ow_user = "user-1"
    with Accounts(accounts_path(tmp_path)) as accounts:
        accounts.create("admin@example.test", "Admin", None, PASSWORD, "admin", "active", NOW)
        pending = accounts.create("ada@example.test", "Ada", None, PASSWORD, "user", "active", NOW)
        admin = next(a for a in accounts.all() if a.role == "admin")
        accounts.pair(admin.id, ow_user)
        accounts.update(admin.id, {"settings": {"sleep_score": "samsung"}})
        other = accounts.pair(pending.id, "user-2")
    fill(user_paths(tmp_path, ow_user).db_path)
    with Store(user_paths(tmp_path, "user-2").db_path) as store:
        store.save_day(make_day(date(2026, 10, 11), steps=1))
    return Settings(data_dir=tmp_path, mcp_path_token=PATH_TOKEN), admin.id, other.id


def test_the_admins_account_and_its_sleep_setting_are_used(account_settings):
    settings, admin_id, _ = account_settings
    health = Health(settings, now=lambda: NOW)

    assert health.account().id == admin_id
    day = health.get_day("2026-10-10")
    assert day["sleep"]["score"]["kind"] == "samsung"
    assert day["sleep"]["score"]["value"] == 85
    assert day["steps"]["value"] == 8800  # the admin's days, not the other account's


def test_another_account_can_be_chosen(account_settings):
    settings, _, other_id = account_settings
    health = Health(replace(settings, mcp_account=other_id), now=lambda: NOW)

    assert health.get_day("2026-10-11")["steps"]["value"] == 1
    assert health.get_day("2026-10-11")["sleep_score_setting"] == "performance"


def test_an_unpaired_choice_is_refused(account_settings):
    settings, _, _ = account_settings

    with pytest.raises(ToolError):
        Health(replace(settings, mcp_account="missing"), now=lambda: NOW).get_day("2026-10-11")


# security


@pytest.mark.parametrize("token", ["", "short", "x" * 31])
def test_a_missing_or_short_path_token_is_a_problem(token):
    assert path_token_problem(token)


def test_a_path_token_must_fit_in_a_url():
    assert path_token_problem("a/b" + "x" * 40)
    assert path_token_problem("x" * 40 + " ") is not None
    assert path_token_problem(PATH_TOKEN) is None


@pytest.mark.parametrize("token", ["", "short"])
def test_mcp_refuses_to_start_without_a_long_token(tmp_path, monkeypatch, capsys, token):
    monkeypatch.setenv("OWI_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("OWI_MCP_PATH_TOKEN", token)
    monkeypatch.chdir(tmp_path)

    assert cli.main(["mcp", "--port", "0"]) == 1
    assert "OWI_MCP_PATH_TOKEN" in capsys.readouterr().err


def post(client, path: str, message: dict) -> httpx.Response:
    return client.post(
        path,
        json=message,
        headers={"Accept": "application/json, text/event-stream"},
    )


INIT = {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
        "protocolVersion": "2025-03-26",
        "capabilities": {},
        "clientInfo": {"name": "test", "version": "0"},
    },
}


@pytest.fixture
def server(settings):
    """The real HTTP app on a free port, in a thread."""
    app = build_app(settings, host="127.0.0.1", port=0, health=Health(settings, now=lambda: NOW))
    config = uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error", access_log=False)
    instance = uvicorn.Server(config)
    thread = threading.Thread(target=instance.run, daemon=True)
    thread.start()
    for _ in range(100):
        if instance.started:
            break
        time.sleep(0.05)
    port = instance.servers[0].sockets[0].getsockname()[1]
    yield f"http://127.0.0.1:{port}"
    instance.should_exit = True
    thread.join(timeout=5)


def test_only_the_secret_path_answers(server):
    with httpx.Client(base_url=server) as client:
        assert post(client, f"/mcp/{PATH_TOKEN}", INIT).status_code == 200
        for path in (
            "/mcp",
            "/",
            "/mcp/",
            f"/mcp/{PATH_TOKEN}x",
            f"/mcp/{'q' * 48}",
            f"/mcp/{PATH_TOKEN}/",
        ):
            assert post(client, path, INIT).status_code == 404
            assert client.get(path).status_code == 404
        assert client.get("/health").json() == {"status": "ok"}


def test_tools_over_streamable_http(server):
    async def run():
        async with streamable_http_client(f"{server}/mcp/{PATH_TOKEN}") as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = await session.list_tools()
                result = await session.call_tool("get_day", {"date": "2026-10-10"})
                bad = await session.call_tool("get_day", {"date": "nope"})
                return tools, result, bad

    tools, result, bad = anyio.run(run)

    assert {t.name for t in tools.tools} == {
        "get_today",
        "get_day",
        "get_days",
        "get_sleep",
        "get_energy",
        "get_workouts",
        "get_trends",
        "list_metrics",
    }
    assert all(
        t.annotations is None or t.annotations.destructiveHint in (None, False) for t in tools.tools
    )
    body = json.loads(result.content[0].text)
    assert body["date"] == "2026-10-10"
    assert bad.isError is True


def test_views_helpers():
    assert mcp_views.rnd(float("nan")) is None
    assert mcp_views.clean({"a": None, "b": {"c": None}, "d": [None, 1]}) == {"d": [None, 1]}
    assert mcp_views.pearson([1, 1, 1], [1, 2, 3]) is None
    assert (
        mcp_views.note_text("without hrv_balance; estimate")
        == "bez: variabilita tepu oproti vlastnému priemeru; odhad"
    )
    assert (
        mcp_views.learning_text({"note": "learning", "components": {"entries": 6, "needed": 10}})
        == "učí sa, chýbajú ešte 4 zápisy"
    )
