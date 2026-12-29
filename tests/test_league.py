"""State and engine of the family league on synthetic players: Jana (admin), Peter and Eva."""

import json
import sqlite3
from dataclasses import replace
from datetime import date, timedelta

import pytest

from owi import cli, league
from owi.accounts import Account, Accounts
from owi.config import Settings
from owi.league import next_family, update, view
from owi.league_rules import DISCIPLINES
from owi.league_store import FamilyState, LeagueStore, league_path
from owi.score_models import Score
from owi.store import Store
from owi.users import user_paths
from tests.factories import make_features, make_scores, utc
from tests.test_store import make_day, make_workout

TIMEZONE = "Europe/Bratislava"
MONDAY = date(2026, 11, 23)
WEDNESDAY = MONDAY + timedelta(days=2)
NOW = utc(2026, 11, 25, 8)  # Wednesday morning
WEEK = timedelta(days=7)
KEYS = {
    "mode",
    "today",
    "week",
    "me",
    "computed_at",
    "players",
    "night",
    "standings",
    "disciplines",
    "most_steps",
    "family",
    "history",
}


def account(id_, name, sex, **changes) -> Account:
    values = {
        "id": id_,
        "email": f"{name.lower()}@example.test",
        "first_name": name,
        "last_name": None,
        "role": "user",
        "status": "active",
        "ow_user_id": f"ow-{name.lower()}",
        "birth_date": None,
        "sex": sex,
        "training_consent": True,
        "settings": {},
        "created_at": utc(2026, 10, 1),
        "last_login_at": None,
        "session_version": 0,
        "password_hash": "synthetic",
    }
    return Account(**{**values, **changes})


JANA = account("acc-7f3a", "Jana", "female", role="admin")
PETER = account("acc-19bc", "Peter", "male")
EVA = account("acc-c0de", "Eva", "female")
FAMILY = [JANA, PETER, EVA]


def seed(
    data,
    who,
    sleep=450,
    steps=9000,
    sport=False,
    first=MONDAY - timedelta(days=56),
    today=WEDNESDAY,
):
    """Stored days up to `today`, which is still running. The values are the same for every day
    or a function of the day; a None night has no data."""

    def on(value, day):
        return value(day) if callable(value) else value

    with Store(user_paths(data, who.ow_user_id).db_path) as store, store.transaction():
        for i in range((today - first).days + 1):
            day = first + timedelta(days=i)
            night = on(sleep, day)
            workouts = (make_workout(f"w-{day}", day=day),) if on(sport, day) else ()
            store.save_day(
                make_day(
                    day,
                    complete=day < today,
                    sleep_minutes=night,
                    steps=on(steps, day),
                    active_minutes_est=30,
                    workouts=workouts,
                )
            )
            slept = {} if night is not None else {"sleep_intervals": ()}
            store.save_features(make_features(day, sleep_minutes=night, **slept))
            value = None if night is None else night / 5
            store.save_scores(make_scores(day, sleep_performance=Score(value)))


@pytest.fixture
def data(tmp_path):
    folder = tmp_path / "data"
    store_of(folder).set_mode("preview")
    return folder


def store_of(data) -> LeagueStore:
    return LeagueStore(league_path(data))


def run(data, accounts=FAMILY, now=NOW):
    update(data, accounts, TIMEZONE, now)
    return store_of(data)


def seen(data, viewer=JANA, accounts=FAMILY, now=NOW):
    return view(data, viewer, accounts, TIMEZONE, now)


def ids_of(body) -> dict[str, str]:
    return {item["name"]: item["id"] for item in body["players"]}


def discipline(body, key):
    return next(item for item in body["disciplines"] if item["key"] == key)


def summary(store):
    return store.crowns(), store.family(), store.closed_weeks(100)


# who sees what


def test_while_off_nothing_is_written_and_nobody_sees_the_league(tmp_path):
    seed(tmp_path, JANA)

    run(tmp_path)

    assert store_of(tmp_path).mode() == "off"
    assert not league_path(tmp_path).parent.exists()
    assert seen(tmp_path) is None


def test_switching_off_keeps_the_state_and_hides_it(data):
    seed(data, JANA)
    before = summary(run(data))
    store_of(data).set_mode("off")

    run(data, now=NOW + WEEK)

    assert summary(store_of(data)) == before
    assert seen(data) is None


def test_in_the_trial_only_an_active_admin_sees_the_league(data):
    for who in FAMILY:
        seed(data, who)
    run(data)

    assert seen(data, PETER) is None
    assert seen(data, replace(JANA, status="suspended")) is None
    assert set(seen(data)) == KEYS


def test_once_on_nobody_plays_before_joining_exists(data):
    seed(data, JANA)
    store_of(data).set_mode("on")

    run(data)

    assert summary(store_of(data)) == ({}, FamilyState(), [])
    assert seen(data) is None


def test_before_the_first_run_there_is_no_league_yet(data):
    assert seen(data) is None


def test_the_view_follows_the_contract(data):
    seed(data, JANA, sleep=460, sport=lambda day: day == MONDAY)
    seed(data, PETER, sleep=405, steps=12000)
    seed(data, EVA, sleep=lambda day: None if day == WEDNESDAY else 360)
    run(data)

    body = seen(data)
    jana, peter, eva = (ids_of(body)[name] for name in ("Jana", "Peter", "Eva"))

    assert body["mode"] == "preview"
    assert body["today"] == "2026-11-25"
    assert body["week"] == {"start": "2026-11-23", "end": "2026-11-29", "day": 3}
    assert body["computed_at"] == NOW.isoformat()
    assert body["me"] == jana
    assert {item["id"] for item in body["players"]} == {"p1", "p2", "p3"}
    assert all(set(item) == {"id", "name", "sex", "crowns"} for item in body["players"])
    assert body["night"] == {
        "day": "2026-11-25",
        "rows": [
            {
                "player": jana,
                "place": 1,
                "sleep_minutes": 460,
                "goal_minutes": 450,
                "share": 100,
                "score": 92,
            },
            {
                "player": peter,
                "place": 2,
                "sleep_minutes": 405,
                "goal_minutes": 450,
                "share": 90,
                "score": 81,
            },
        ],
        "missing": [eva],
    }
    # Jana leads duration, score and sport; regularity, steps and active minutes are a tie.
    assert body["standings"][0] == {
        "player": jana,
        "place": 1,
        "previous_place": 1,
        "points": 6 + 6 + 6 + 3 + 3 + 3,
    }
    assert [item["key"] for item in body["disciplines"]] == list(DISCIPLINES)
    assert [item["unit"] for item in body["disciplines"]] == [
        "percent",
        "index",
        "percent",
        "percent",
        "percent",
        "days",
    ]
    duration = discipline(body, "duration")
    assert set(duration) == {"key", "weight", "unit", "holders", "rows"}
    assert (duration["weight"], duration["holders"]) == (2, [jana])
    assert duration["rows"][1] == {
        "player": peter,
        "state": "ok",
        "place": 2,
        "points": 4,
        "value": 90,
        "have": 3,
        "need": 5,
        "days": [90, 90, 90, None, None, None, None],
    }
    assert body["most_steps"] == {
        "holders": [peter],
        "rows": [
            {"player": peter, "average": 12000},
            {"player": jana, "average": 9000},
            {"player": eva, "average": 9000},
        ],
    }
    assert body["family"]["done"] == 6
    assert body["family"]["nights"][0] == {"day": "2026-11-23", "met": [jana, peter]}
    assert [week["start"] for week in body["history"]] == [
        "2026-11-16",
        "2026-11-09",
        "2026-11-02",
        "2026-10-26",
    ]
    assert body["history"][0]["end"] == "2026-11-22"
    assert body["history"][0]["winners"] == [jana]
    assert set(body["history"][0]["rows"][0]) == {"player", "place", "points"}
    crowns = {item["id"]: item["crowns"] for item in body["players"]}
    assert crowns[jana][0] == "week"
    assert "most_steps" in crowns[peter]


def test_the_json_carries_no_identity_and_no_private_values(data):
    for who in FAMILY:
        seed(data, who, sport=True)
    run(data)

    text = json.dumps(seen(data))

    for secret in (
        *(value for who in FAMILY for value in (who.id, who.ow_user_id, who.email)),
        "ow_user_id",
        "sleep_start",
        "sleep_end",
        "hr",
        "running",
        "weight_kg",
        "median",
    ):
        assert secret not in text


def test_archived_scores_and_private_baselines_are_scoped_to_the_viewer(data):
    seed(data, JANA, steps=8000, sleep=440)
    seed(data, PETER, steps=11000, sleep=400)
    run(data)
    for who, baseline in ((JANA, 8000), (PETER, 11000)):
        body = seen(data, viewer=replace(who, role="admin"))
        week = body["history"][0]
        assert week["standings"] == [{**row, "previous_place": None} for row in week["rows"]]
        assert discipline(week, "duration")["holders"] == ["p1"]
        for item in (body, week):
            for key, value in (("steps", baseline), ("active", 30)):
                for row in discipline(item, key)["rows"]:
                    if row["player"] == body["me"]:
                        assert row["baseline"] == value
                    else:
                        assert "baseline" not in row
    assert "baseline" not in json.dumps(store_of(data).load().board)


def test_legacy_preview_recovers_only_matching_weeks_once(data):
    seed(data, JANA, sleep=430)
    seed(data, PETER, sleep=410)
    run(data)
    original = seen(data)["history"]
    with sqlite3.connect(league_path(data)) as db:
        db.execute("ALTER TABLE week_rows DROP COLUMN details")
    assert "disciplines" not in seen(data)["history"][0]
    seed(data, JANA, sleep=360, first=MONDAY - WEEK)
    run(data)
    migrated = seen(data)["history"]
    assert "disciplines" not in migrated[0]
    assert migrated[0]["rows"] == original[0]["rows"]
    assert migrated[1:] == original[1:]
    seed(data, JANA, sleep=430)
    run(data)
    assert seen(data)["history"] == migrated


def test_player_ids_stay_when_somebody_leaves_or_comes(data):
    seed(data, JANA)
    seed(data, EVA)
    run(data, [JANA, PETER])
    before = ids_of(seen(data, accounts=[JANA, PETER]))

    run(data, [EVA, PETER, JANA])
    after = ids_of(seen(data, accounts=[EVA, PETER, JANA]))

    assert before == {"Jana": "p1", "Peter": "p2"}
    assert after == {**before, "Eva": "p3"}


def test_an_admin_without_a_pairing_watches_without_playing(data):
    admin = replace(JANA, ow_user_id=None)
    seed(data, PETER)
    run(data, [admin, PETER])

    body = seen(data, admin, [admin, PETER])

    assert body["me"] is None
    assert [item["name"] for item in body["players"]] == ["Peter"]


# closing the week


def test_the_week_closes_on_monday_at_noon_and_only_once(data):
    for who in FAMILY:
        seed(data, who, today=MONDAY)

    before = run(data, now=utc(2026, 11, 23, 10, 59)).closed_weeks(10)
    after = run(data, now=utc(2026, 11, 23, 11)).closed_weeks(10)
    again = run(data, now=utc(2026, 11, 23, 11, 10)).closed_weeks(10)

    assert before[0].start == MONDAY - 2 * WEEK
    assert [week.start for week in after] == [MONDAY - WEEK, *[week.start for week in before]]
    assert again == after


def test_the_first_run_closes_four_weeks_back_and_later_ones_none_twice(data):
    seed(data, JANA)

    assert [week.start for week in run(data).closed_weeks(10)] == [
        MONDAY - i * WEEK for i in (1, 2, 3, 4)
    ]
    assert len(run(data).closed_weeks(10)) == 4
    assert len(store_of(data).closed_weeks(2)) == 2


def test_the_first_run_starts_with_the_first_week_that_has_data(data):
    seed(data, JANA, first=MONDAY - 2 * WEEK)

    assert [week.start for week in run(data).closed_weeks(10)] == [
        MONDAY - WEEK,
        MONDAY - 2 * WEEK,
    ]


def test_late_nights_and_recomputed_history_do_not_change_a_closed_week(data):
    seed(data, JANA, sleep=450)
    seed(data, PETER, sleep=300)
    seed(data, EVA, sleep=lambda day: None if day == MONDAY - timedelta(days=1) else 400)
    before = run(data).closed_weeks(10)
    history = seen(data)["history"]

    seed(data, JANA, sleep=200)
    seed(data, PETER, sleep=450)
    seed(data, EVA, sleep=450)
    after = run(data, now=NOW + timedelta(minutes=10)).closed_weeks(10)

    assert after == before
    assert seen(data)["history"] == history
    assert discipline(seen(data), "duration")["rows"][-1]["value"] == 44


def test_weeks_missed_by_the_sync_are_closed_later(data):
    today = MONDAY + 2 * WEEK
    seed(data, JANA, today=today)
    run(data)

    weeks = run(data, now=utc(2026, 12, 7, 12)).closed_weeks(10)

    assert [week.start for week in weeks[:3]] == [MONDAY + WEEK, MONDAY, MONDAY - WEEK]


def test_a_week_over_new_year_closes_on_its_monday(data):
    monday = date(2027, 1, 4)
    seed(data, JANA, today=monday)

    before = run(data, now=utc(2027, 1, 4, 10, 59)).closed_weeks(1)
    after = run(data, now=utc(2027, 1, 4, 11)).closed_weeks(1)

    assert before[0].start == date(2026, 12, 21)
    assert after[0].start == date(2026, 12, 28)


@pytest.mark.parametrize(
    ("monday", "noon"),
    [
        (date(2026, 10, 26), utc(2026, 10, 26, 11)),  # after the 25-hour Sunday
        (date(2027, 3, 29), utc(2027, 3, 29, 10)),  # after the 23-hour Sunday
    ],
)
def test_closing_at_noon_is_local_time_after_a_clock_change(data, monday, noon):
    seed(data, JANA, first=monday - timedelta(days=60), today=monday)

    before = run(data, now=noon - timedelta(minutes=1)).closed_weeks(1)
    after = run(data, now=noon).closed_weeks(1)

    assert before[0].start == monday - 2 * WEEK
    assert after[0].start == monday - WEEK


# crowns


def test_a_crown_passes_on_overtaking_and_stays_at_a_tie(data):
    seed(data, JANA, sleep=440)
    seed(data, PETER, sleep=400)
    assert run(data).crowns()["duration"] == [JANA.id]

    seed(data, PETER, sleep=440)
    assert run(data).crowns()["duration"] == [JANA.id]

    seed(data, PETER, sleep=450)
    assert run(data).crowns()["duration"] == [PETER.id]

    seed(data, JANA, sleep=450)
    assert run(data).crowns()["duration"] == [PETER.id]


def test_closing_the_last_week_does_not_hand_its_crowns_back(data):
    monday = MONDAY + WEEK
    seed(data, JANA, sleep=440, first=MONDAY)
    seed(data, PETER, sleep=400, first=MONDAY)
    assert run(data).crowns()["duration"] == [JANA.id]
    seed(data, JANA, sleep=lambda day: 400 if day == monday else 440, first=MONDAY, today=monday)
    seed(data, PETER, sleep=lambda day: 450 if day == monday else 400, first=MONDAY, today=monday)
    assert run(data, now=utc(2026, 11, 30, 9)).crowns()["duration"] == [PETER.id]

    seed(data, JANA, sleep=lambda day: 450 if day == monday else 440, first=MONDAY, today=monday)
    store = run(data, now=utc(2026, 11, 30, 11))

    assert [week.start for week in store.closed_weeks(10)] == [MONDAY]
    assert store.crowns()["week"] == [JANA.id]
    assert store.crowns()["duration"] == [PETER.id]


def test_without_a_holder_everyone_in_the_lead_shares_the_crown(data):
    seed(data, JANA)
    seed(data, PETER)
    seed(data, EVA, sleep=300)

    assert run(data).crowns()["duration"] == [JANA.id, PETER.id]
    assert discipline(seen(data), "duration")["holders"] == ["p1", "p2"]

    seed(data, JANA, sleep=400)
    assert run(data).crowns()["duration"] == [PETER.id]


def test_before_the_first_night_the_standings_are_empty_and_the_crowns_stay(data):
    sunday = MONDAY - timedelta(days=1)
    for who, minutes in ((JANA, 440), (PETER, 400)):
        seed(data, who, sleep=minutes, sport=who is JANA, today=sunday)
    held = run(data, now=utc(2026, 11, 22, 20)).crowns()
    for who in (JANA, PETER):
        seed(data, who, sleep=None, first=MONDAY, today=MONDAY)

    crowns = run(data, now=utc(2026, 11, 22, 23, 30)).crowns()  # Monday 00:30
    body = seen(data)

    assert {key: crowns[key] for key in (*DISCIPLINES, "most_steps")} == {
        key: held[key] for key in (*DISCIPLINES, "most_steps")
    }
    assert held["sport"] == [JANA.id]
    assert body["week"]["day"] == 1
    assert body["standings"] == []
    assert body["night"]["day"] == "2026-11-22"
    assert body["most_steps"]["rows"] == []
    assert body["family"]["done"] == 0


def test_an_empty_league_has_no_night_and_no_crowns(data):
    run(data)

    body = seen(data)

    assert body["night"] is None
    assert body["standings"] == []
    assert body["history"] == []
    assert all(item["holders"] == [] for item in body["disciplines"])


@pytest.mark.parametrize(
    "gone",
    [
        [JANA, replace(PETER, status="suspended"), EVA],
        [JANA, replace(PETER, ow_user_id=None, status="pending"), EVA],
        [JANA, EVA],
    ],
    ids=["suspended", "unpaired", "deleted"],
)
def test_who_leaves_disappears_and_the_crowns_pass_on(data, gone):
    seed(data, JANA, sleep=400)
    seed(data, PETER, sleep=450)
    seed(data, EVA, sleep=300)
    assert run(data).crowns()["duration"] == [PETER.id]

    at_once = seen(data, accounts=gone)
    crowns = run(data, gone).crowns()
    later = seen(data, accounts=gone)

    assert crowns["duration"] == [JANA.id]
    assert crowns["week"] == []
    assert at_once == later
    assert ids_of(later) == {"Jana": "p1", "Eva": "p3"}
    assert [row["player"] for row in later["standings"]] == ["p1", "p3"]
    assert discipline(later, "duration")["holders"] == ["p1"]
    # Closed weeks keep the points of the others and a hidden player without values.
    assert later["history"][0]["winners"] == []
    assert later["history"][0]["rows"][0] == {"player": None, "place": 1, "points": None}
    assert later["history"][0]["rows"][1]["player"] == "p1"
    assert later["history"][0]["rows"][1]["points"] > 0
    assert "p2" not in json.dumps(later["history"])


def test_a_returning_player_gets_the_history_back_but_a_deleted_one_is_forgotten(data):
    for who in FAMILY:
        seed(data, who)
    history = run(data) and seen(data)["history"]

    run(data, [JANA, replace(PETER, status="suspended"), EVA])
    run(data)
    assert seen(data)["history"] == history

    run(data, [JANA, EVA])
    run(data)
    assert ids_of(seen(data))["Peter"] != "p2"
    assert any(row["player"] is None for row in seen(data)["history"][0]["rows"])
    with sqlite3.connect(league_path(data)) as db:
        assert PETER.id not in {row[0] for row in db.execute("SELECT account_id FROM week_rows")}
        assert db.execute(
            "SELECT count(*) FROM week_rows WHERE account_id IS NULL AND details IS NOT NULL"
        ).fetchone() == (0,)


# standings


def test_previous_place_is_the_place_at_the_end_of_the_day_before(data):
    # Peter leads after Tuesday and Jana overtakes him with Wednesday's night.
    seed(data, JANA, sleep=lambda day: 450 if day == WEDNESDAY else 390)
    seed(data, PETER, sleep=lambda day: 200 if day == WEDNESDAY else 400)
    pair = [JANA, PETER]
    run(data, pair)

    standings = seen(data, accounts=pair)["standings"]
    places = {row["player"]: (row["place"], row["previous_place"]) for row in standings}

    assert places == {"p1": (1, 2), "p2": (2, 1)}


def test_there_is_no_previous_place_on_monday(data):
    seed(data, JANA, today=MONDAY)
    run(data, now=utc(2026, 11, 23, 8))

    standings = seen(data)["standings"]

    assert standings[0]["points"] > 0
    assert [row["previous_place"] for row in standings] == [None] * 3


# family goal


def test_the_family_target_grows_when_met_and_shrinks_when_missed():
    state = FamilyState(target=8, streak=2, players=3)

    assert next_family(state, 8, 3) == FamilyState(9, 3, 3)
    assert next_family(state, 7, 3) == FamilyState(7, 0, 3)
    assert next_family(FamilyState(5, 0, 3), 0, 3) == FamilyState(5, 0, 3)


def test_the_family_target_is_set_anew_when_the_number_of_players_changes():
    state = FamilyState(target=12, streak=4, players=3)

    assert next_family(state, 12, 4) == FamilyState(11, 5, 4)
    assert next_family(state, 0, 2) == FamilyState(5, 0, 2)


def test_the_family_target_starts_at_eight_and_moves_at_the_closing(data):
    first = MONDAY  # no older data, so no earlier weeks
    met = {MONDAY + timedelta(days=i) for i in range(3)}
    for who in FAMILY:
        seed(data, who, sleep=lambda day: 450 if day in met else 200, first=first, today=WEDNESDAY)
    assert run(data).family() == FamilyState(8, 0, 3)
    assert seen(data)["family"]["done"] == 9

    for who in FAMILY:
        seed(
            data,
            who,
            sleep=lambda day: 450 if day in met else 200,
            first=first,
            today=MONDAY + WEEK,
        )
    assert run(data, now=utc(2026, 11, 30, 10)).family() == FamilyState(8, 0, 3)
    assert run(data, now=utc(2026, 11, 30, 11)).family() == FamilyState(9, 1, 3)


def test_a_new_player_changes_the_family_target_from_the_next_monday(data):
    for who in FAMILY:
        seed(data, who, first=MONDAY, today=MONDAY + WEEK)
    assert run(data, [JANA, PETER]).family() == FamilyState(5, 0, 2)

    assert run(data, FAMILY).family() == FamilyState(5, 0, 2)
    assert run(data, FAMILY, now=utc(2026, 11, 30, 12)).family() == FamilyState(8, 1, 3)


# the store


def test_a_second_run_gives_the_same_state(data):
    for who, minutes in zip(FAMILY, (440, 430, 420), strict=True):
        seed(data, who, sleep=minutes)
    first = summary(run(data))
    body = seen(data)

    second = summary(run(data))

    assert second == first
    assert seen(data) == body


def test_reading_a_missing_store_gives_defaults_and_creates_nothing(tmp_path):
    store = store_of(tmp_path)

    assert (store.mode(), store.crowns(), store.closed_weeks(8)) == ("off", {}, [])
    assert store.family() == FamilyState()
    assert not league_path(tmp_path).parent.exists()


def test_the_mode_takes_only_the_three_values(data):
    with pytest.raises(ValueError):
        store_of(data).set_mode("public")

    assert store_of(data).mode() == "preview"


def test_a_read_does_not_wait_for_a_writer_and_cannot_write(data):
    seed(data, JANA)
    run(data)
    writer = sqlite3.connect(league_path(data), isolation_level=None)
    try:
        writer.execute("BEGIN IMMEDIATE")
        writer.execute("DELETE FROM weeks")

        assert len(seen(data)["history"]) == 4
        with sqlite3.connect(league_path(data)) as reader:
            assert reader.execute("PRAGMA journal_mode").fetchone() == ("delete",)
    finally:
        writer.execute("ROLLBACK")
        writer.close()


def test_a_run_that_started_before_a_reset_does_not_bring_the_old_state_back(data, monkeypatch):
    seed(data, JANA)
    run(data)
    real = league.week_table

    def reset_meanwhile(*args, **kwargs):
        store_of(data).reset()
        return real(*args, **kwargs)

    monkeypatch.setattr(league, "week_table", reset_meanwhile)
    run(data)

    assert summary(store_of(data)) == ({}, FamilyState(), [])
    assert store_of(data).mode() == "preview"


# sync and commands


@pytest.fixture
def synced(tmp_path, monkeypatch):
    """Settings of a data folder with one paired admin; only the league really runs."""
    settings = Settings(data_dir=tmp_path / "data")
    with Accounts(settings.accounts_path) as accounts:
        jana = accounts.create(
            "jana@example.test", "Jana", None, "synthetic password", "admin", "active", NOW
        )
        accounts.pair(jana.id, "ow-jana")
    for name in (
        "_refresh_ow_users",
        "_sync_account",
        "_delete_queued_folders",
        "_refresh_inbox",
    ):
        monkeypatch.setattr(cli, name, lambda *args: None)
    monkeypatch.setattr(cli, "load_settings", lambda: settings)
    monkeypatch.setattr(cli, "_now", lambda: NOW)
    return settings


def test_the_sync_updates_the_league_after_the_accounts(synced):
    seed(synced.data_dir, JANA)
    store_of(synced.data_dir).set_mode("preview")

    assert cli._sync_accounts(synced, [WEDNESDAY], NOW) is True

    assert len(store_of(synced.data_dir).closed_weeks(10)) == 4


def test_a_failing_league_does_not_change_the_result_of_the_sync(synced, monkeypatch, capsys):
    def fail(*args):
        raise RuntimeError("synthetic")

    monkeypatch.setattr(league, "update", fail)

    assert cli._sync_accounts(synced, [WEDNESDAY], NOW) is True
    assert "chyba: liga: RuntimeError" in capsys.readouterr().err
    with Accounts(synced.accounts_path) as accounts:
        assert accounts.system_get("last_sync_ok") == "1"


def test_the_league_folder_exists_after_a_sync_round_even_while_off(synced):
    args = cli._parser().parse_args(["sync", "--days", "1"])

    assert cli._sync_round(args, synced) is True

    assert league_path(synced.data_dir).parent.is_dir()
    assert not league_path(synced.data_dir).exists()


def test_the_league_commands(synced, capsys):
    store = store_of(synced.data_dir)
    with Accounts(synced.accounts_path) as accounts:
        (jana,) = accounts.all()
    seed(synced.data_dir, JANA)

    assert cli.main(["league", "show", "--account", jana.id]) == 1
    assert cli.main(["league", "mode", "preview"]) == 0
    assert store.mode() == "preview"
    assert cli._sync_accounts(synced, [WEDNESDAY], NOW)
    capsys.readouterr()

    assert cli.main(["league", "show", "--account", jana.id]) == 0
    assert set(json.loads(capsys.readouterr().out)) == KEYS
    assert cli.main(["league", "show", "--account", "nobody"]) == 1

    assert cli.main(["league", "reset"]) == 1
    assert len(store.closed_weeks(10)) == 4
    assert cli.main(["league", "reset", "--yes"]) == 0
    assert summary(store) == ({}, FamilyState(), [])
    assert store.mode() == "preview"

    with pytest.raises(SystemExit):
        cli.main(["league", "mode", "public"])
