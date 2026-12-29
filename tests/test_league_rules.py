"""Rules of the family league on synthetic days."""

from dataclasses import replace
from datetime import date, timedelta

import pytest

from owi import sleep_scores
from owi.league_rules import (
    DISCIPLINES,
    WEIGHTS,
    PlayerDays,
    family_nights,
    goal_minutes,
    is_watch_day,
    monday,
    most_steps,
    night_rows,
    week_table,
)
from owi.score_models import Score
from tests.factories import make_features, make_scores
from tests.test_store import make_day, make_workout

TIMEZONE = "Europe/Bratislava"
MONDAY = date(2026, 11, 2)
SUNDAY = MONDAY + timedelta(days=6)


def at(offset: int) -> date:
    return MONDAY + timedelta(days=offset)


def a_day(offset: int, sleep=None, steps=None, active=None, trained_s=(), **changes):
    """A stored day `offset` days from Monday with only the given values."""
    day = at(offset)
    values = {
        "sleep_minutes": sleep,
        "steps": steps,
        "active_minutes_est": active,
        "hr_avg": 60.0,
        "workouts": tuple(
            replace(make_workout(f"w{offset}-{i}", day=day), duration_s=seconds)
            for i, seconds in enumerate(trained_s)
        ),
    }
    return make_day(day, **{**values, **changes})


def player(key="jana", days=(), features=(), scores=(), birth_date=None, joined=MONDAY):
    return PlayerDays(
        key=key,
        birth_date=birth_date,
        joined=joined,
        days={d.day: d for d in days},
        features={f.day: f for f in features},
        scores={s.day: s for s in scores},
    )


def sleeper(key, minutes, **changes):
    """Nights of the week from Monday on; None is a night without data."""
    return player(key, [a_day(i, sleep=m) for i, m in enumerate(minutes)], **changes)


def walker(key, usual, week, **changes):
    """`usual` steps on the days just before Monday, `week` steps from Monday on."""
    before = [a_day(i - len(usual), steps=value) for i, value in enumerate(usual)]
    return player(key, before + [a_day(i, steps=value) for i, value in enumerate(week)], **changes)


def table(*players, upto=SUNDAY, start=MONDAY, closing=False):
    return week_table(players, start, upto, TIMEZONE, closing=closing)


def rows_of(result, discipline):
    return {row.key: row for row in result.rows[discipline]}


def only_row(result, discipline):
    (row,) = result.rows[discipline]
    return row


# calendar and goals


def test_the_goal_is_eight_hours_until_the_eighteenth_birthday():
    born = date(2009, 3, 10)

    assert goal_minutes(born, date(2026, 11, 2)) == 480
    assert goal_minutes(born, date(2027, 3, 9)) == 480
    assert goal_minutes(born, date(2027, 3, 10)) == 450
    assert goal_minutes(None, date(2026, 11, 2)) == 450


@pytest.mark.parametrize(
    ("day", "expected"),
    [
        (date(2026, 10, 25), date(2026, 10, 19)),  # 25 hours
        (date(2027, 3, 28), date(2027, 3, 22)),  # 23 hours
        (date(2027, 1, 1), date(2026, 12, 28)),
        (date(2026, 11, 2), date(2026, 11, 2)),
    ],
)
def test_the_week_starts_on_its_monday(day, expected):
    assert monday(day) == expected


@pytest.mark.parametrize("start", [date(2026, 10, 19), date(2027, 3, 22), date(2026, 12, 28)])
def test_weeks_with_a_clock_change_or_new_year_have_seven_days(start):
    week = [start + timedelta(days=i) for i in range(-8, 7)]
    nights = [make_day(day, sleep_minutes=450.0, complete=True) for day in week]
    one = player(days=nights, features=[make_features(day) for day in week])

    result = table(one, start=start, upto=start + timedelta(days=6), closing=True)

    assert result.start == start
    assert all(len(only_row(result, name).days) == 7 for name in DISCIPLINES)
    assert only_row(result, "duration").days == (100.0,) * 7
    assert only_row(result, "regularity").value is not None
    assert len(family_nights([one], start, start + timedelta(days=6))) == 7


def test_a_watch_day_has_heart_rate_or_a_main_sleep():
    one = player(
        days=[
            a_day(0),
            a_day(1, sleep=400.0, hr_avg=None),
            a_day(2, steps=9000, hr_avg=None),
        ]
    )

    assert [is_watch_day(one, at(i)) for i in range(4)] == [True, True, False, False]


# duration


def test_duration_is_the_mean_of_the_best_five_nights():
    row = only_row(table(sleeper("jana", [450, 450, 450, 450, 450, 200, 200])), "duration")

    assert (row.state, row.value, row.have, row.need) == ("ok", 100, 5, 5)
    assert row.days == (100, 100, 100, 100, 100, 44, 44)


def test_sleeping_past_the_goal_gives_no_more_than_100_percent():
    rows = rows_of(table(sleeper("jana", [600] * 7), sleeper("peter", [450] * 7)), "duration")

    assert rows["jana"].value == rows["peter"].value == 100
    assert rows["jana"].place == rows["peter"].place == 1


def test_everyone_with_100_percent_gets_the_gold():
    result = table(*(sleeper(key, [450] * 5) for key in ("jana", "peter", "eva")))

    assert [row.points for row in result.rows["duration"]] == [6, 6, 6]


def test_the_goal_follows_the_age_on_each_day():
    born = date(2008, 11, 5)  # 18 on Thursday

    row = only_row(table(sleeper("eva", [450] * 5, birth_date=born)), "duration")

    assert row.days[:5] == (94, 94, 94, 100, 100)


def test_equal_whole_percents_share_the_better_place_and_the_next_is_skipped():
    result = table(
        sleeper("jana", [432] * 5),  # 96.0 %
        sleeper("eva", [400] * 5),  # 88.9 %
        sleeper("peter", [433] * 5),  # 96.2 %
    )

    assert [(r.key, r.value, r.place, r.points) for r in result.rows["duration"]] == [
        ("jana", 96, 1, 6),
        ("peter", 96, 1, 6),
        ("eva", 89, 3, 2),
    ]


def test_the_fourth_place_gets_nothing():
    result = table(
        *(sleeper(f"p{i}", [minutes] * 5) for i, minutes in enumerate((440, 420, 400, 380)))
    )

    assert [row.points for row in result.rows["duration"]] == [6, 4, 2, 0]
    assert result.totals == (("p0", 1, 6), ("p1", 2, 4), ("p2", 3, 2), ("p3", 4, 0))


def test_four_nights_count_during_the_week_but_not_at_its_closing():
    one, five = sleeper("jana", [450] * 4), sleeper("peter", [400] * 5)

    running = rows_of(table(one, five), "duration")["jana"]
    closed = table(one, five, closing=True)
    row = rows_of(closed, "duration")["jana"]

    assert (running.state, running.value, running.points) == ("ok", 100, 6)
    assert (running.have, running.need) == (4, 5)
    assert (row.state, row.place, row.points, row.value) == ("none", None, 0, None)
    assert (row.have, row.need) == (4, 5)
    assert closed.rows["duration"][0].key == "peter"
    assert closed.totals == (("peter", 1, 6), ("jana", 2, 0))


def test_nights_after_the_last_day_do_not_count():
    row = only_row(table(sleeper("jana", [450, 225, 450]), upto=at(1)), "duration")

    assert (row.value, row.have) == (75, 2)
    assert row.days == (100, 50, None, None, None, None, None)


# regularity


def test_regularity_is_the_sleep_regularity_index_of_the_last_eight_days(monkeypatch):
    nights = [make_features(at(i)) for i in range(-3, 7)]
    late = make_features(at(3))
    shifted = tuple(
        type(i)(i.start + timedelta(hours=3), i.end + timedelta(hours=3), i.stage)
        for i in late.sleep_intervals
    )
    nights[6] = make_features(at(3), sleep_intervals=shifted)
    expected = sleep_scores.sleep_regularity_index(nights, TIMEZONE, days=8, min_pairs=4)
    calls = []
    real = sleep_scores.sleep_regularity_index

    def spy(history, timezone, **kwargs):
        calls.append((history[-1].day, timezone, kwargs))
        return real(history, timezone, **kwargs)

    monkeypatch.setattr(sleep_scores, "sleep_regularity_index", spy)

    row = only_row(table(player(features=nights)), "regularity")

    assert calls == [(SUNDAY, TIMEZONE, {"days": 8, "min_pairs": 4})]
    assert 0 < expected < 100
    assert row.value == round(expected)
    assert (row.state, row.points, row.have, row.need) == ("ok", 6, 4, 4)
    assert row.days == (None,) * 7


def test_three_pairs_of_nights_are_too_few_for_regularity():
    three = only_row(table(player(features=[make_features(at(i)) for i in range(4)])), "regularity")
    four = only_row(table(player(features=[make_features(at(i)) for i in range(5)])), "regularity")

    assert (three.state, three.value, three.points, three.have) == ("none", None, 0, 3)
    assert (four.state, four.value, four.have) == ("ok", 100, 4)


def test_regularity_of_a_week_waits_for_its_first_night():
    before = [make_features(at(i)) for i in range(-8, 0)]

    waiting = only_row(table(player(features=before), upto=MONDAY), "regularity")
    started = only_row(
        table(player(features=[*before, make_features(MONDAY)]), upto=MONDAY), "regularity"
    )

    assert (waiting.state, waiting.value, waiting.have) == ("none", None, 0)
    assert (started.state, started.value) == ("ok", 100)


def test_a_missing_last_night_does_not_pull_in_an_older_one():
    # Saturday is the last night; the eight days still start on the Sunday before the week.
    nights = [make_features(at(i)) for i in (-2, -1, 0, 1, 2, 5)]

    row = only_row(table(player(features=nights), closing=True), "regularity")

    assert (row.state, row.have) == ("none", 3)


# sleep score


def test_score_is_the_mean_of_the_best_five_without_a_handicap():
    values = [90, 80, 70, 60, 50, 40, None]
    week = [make_scores(at(i), sleep_performance=Score(v)) for i, v in enumerate(values)]
    usual = [make_scores(at(i - 28), sleep_performance=Score(35.0)) for i in range(28)]

    row = only_row(table(player(scores=usual + week)), "score")

    assert (row.value, row.points, row.have) == (70, 6, 5)
    assert row.days == (90, 80, 70, 60, 50, 40, None)


# steps and active minutes


def test_steps_are_compared_with_the_own_median():
    week = [12000] * 5 + [3000, 3000]

    row = only_row(table(walker("jana", [10000] * 28, week)), "steps")

    assert (row.state, row.value, row.points, row.have) == ("ok", 120, 3, 5)
    assert row.days == (120, 120, 120, 120, 120, 30, 30)


def test_active_minutes_are_compared_with_the_own_median():
    days = [a_day(i, active=40) for i in range(-28, 0)] + [a_day(i, active=60) for i in range(7)]

    row = only_row(table(player(days=days)), "active")

    assert (row.value, row.points) == (150, 3)


def test_only_the_28_days_before_the_week_make_the_median():
    old = [a_day(i, steps=100) for i in range(-60, -28)]
    recent = [a_day(i, steps=10000) for i in range(-28, 0)]
    week = [a_day(i, steps=10000) for i in range(7)]

    row = only_row(table(player(days=old + recent + week)), "steps")

    assert row.value == 100


def test_days_without_the_watch_count_neither_in_the_median_nor_in_the_mean():
    worn = [a_day(i, steps=10000) for i in range(-10, 0)]
    phone_only = [a_day(i, steps=2000, hr_avg=None) for i in range(-28, -10)]
    week = [a_day(i, steps=12000) for i in range(5)]
    phone_week = [a_day(i, steps=90000, hr_avg=None) for i in (5, 6)]

    row = only_row(table(player(days=phone_only + worn + week + phone_week)), "steps")

    assert (row.value, row.have) == (120, 5)
    assert row.days == (120, 120, 120, 120, 120, None, None)


def test_with_six_days_of_history_a_newcomer_gets_two_points_for_four_weeks():
    def of(weeks_ago, closing=True):
        joined = MONDAY - timedelta(weeks=weeks_ago)
        newcomer = walker("eva", [10000] * 6, [9000] * 7, joined=joined)
        settled = walker("jana", [10000] * 28, [12000] * 7)
        return rows_of(table(newcomer, settled, closing=closing), "steps")["eva"]

    first = of(0)

    assert (first.state, first.place, first.points, first.value) == ("rookie", None, 2, None)
    assert (first.have, first.need) == (5, 5)
    assert first.days == (None,) * 7
    assert of(3).state == "rookie"
    assert (of(4).state, of(4).points) == ("none", 0)


def test_a_newcomer_needs_five_days_in_the_week_for_the_two_points():
    newcomer = walker("eva", [10000] * 6, [9000] * 4)

    running = only_row(table(newcomer), "steps")
    closed = only_row(table(newcomer, closing=True), "steps")

    assert (running.state, running.points, running.have) == ("rookie", 0, 4)
    assert (closed.state, closed.points, closed.have) == ("none", 0, 4)


def test_movement_counts_only_finished_days():
    days = [a_day(i, steps=10000, active=30) for i in range(-28, 1)]
    today = a_day(1, steps=50000, active=300, complete=False)

    result = table(player(days=[*days, today]), upto=at(1))

    for discipline in ("steps", "active"):
        row = only_row(result, discipline)
        assert (row.value, row.have) == (100, 1)
        assert row.days[1] is None
    assert most_steps([player(days=[*days, today])], MONDAY, at(1)) == [("jana", 10000)]


def test_a_zero_median_gives_no_result_instead_of_an_error():
    row = only_row(table(walker("jana", [0] * 28, [5000] * 7)), "steps")

    assert (row.state, row.value, row.points) == ("none", None, 0)


# sport


def test_a_workout_counts_from_twenty_minutes():
    row = only_row(
        table(player(days=[a_day(0, trained_s=[19 * 60 + 59]), a_day(1, trained_s=[20 * 60])])),
        "sport",
    )

    assert (row.value, row.points) == (1, 3)
    assert row.days == (0, 1, None, None, None, None, None)


def test_sport_counts_days_and_at_most_five_of_them():
    six = player("jana", [a_day(i, trained_s=[3600, 3600]) for i in range(6)])
    five = player("peter", [a_day(i, trained_s=[3600]) for i in range(5)])

    rows = rows_of(table(six, five), "sport")

    assert rows["jana"].value == rows["peter"].value == 5
    assert rows["jana"].place == rows["peter"].place == 1


def test_todays_workout_counts_at_once():
    row = only_row(
        table(player(days=[a_day(0, trained_s=[1800], complete=False)]), upto=MONDAY), "sport"
    )

    assert row.value == 1


def test_no_sport_is_zero_points_without_a_place():
    rows = rows_of(
        table(player("jana", [a_day(0)]), player("peter", [a_day(0, trained_s=[1800])])), "sport"
    )

    assert (rows["jana"].state, rows["jana"].value) == ("ok", 0)
    assert (rows["jana"].place, rows["jana"].points) == (None, 0)
    assert rows["peter"].points == 3


# the whole table


def test_sleep_disciplines_weigh_twice_as_much():
    assert WEIGHTS == {
        "duration": 2,
        "regularity": 2,
        "score": 2,
        "steps": 1,
        "active": 1,
        "sport": 1,
    }


def test_rows_without_a_place_go_last():
    result = table(
        walker("nothing", [], [], joined=MONDAY - timedelta(weeks=8)),
        walker("rookie", [], [9000] * 7),
        walker("slow", [10000] * 28, [5000] * 7),
        walker("fast", [10000] * 28, [15000] * 7),
    )

    assert [row.key for row in result.rows["steps"]] == ["fast", "slow", "rookie", "nothing"]


def test_before_the_first_night_of_the_week_nobody_is_ranked():
    history = [a_day(i, sleep=450, steps=9000, active=30) for i in range(-28, 0)]
    nights = [make_features(at(i)) for i in range(-8, 0)]
    today = a_day(0, steps=500, active=0, complete=False)
    players = [player(key, [*history, today], nights) for key in ("jana", "peter")]

    result = table(*players, upto=MONDAY)

    assert result.totals == ()
    assert all(row.place is None and row.points == 0 for r in result.rows.values() for row in r)
    assert most_steps(players, MONDAY, MONDAY) == []


def test_a_league_without_players_is_empty():
    result = table()

    assert result.totals == ()
    assert set(result.rows) == set(DISCIPLINES)
    assert night_rows([], MONDAY) == ([], [])


# night, most steps, family


def test_a_player_without_the_night_is_missing_and_not_last():
    jana = player(
        "jana",
        [a_day(0, sleep=462.4)],
        scores=[make_scores(MONDAY, sleep_performance=Score(91.0))],
    )
    eva = player("eva", [a_day(0, sleep=405)])
    peter = player("peter", [a_day(0, steps=3000)])

    rows, missing = night_rows([eva, peter, jana], MONDAY)

    assert [(r.key, r.place, r.sleep_minutes, r.goal_minutes, r.score) for r in rows] == [
        ("jana", 1, 462, 450, 91.0),
        ("eva", 2, 405, 450, None),
    ]
    assert [r.share for r in rows] == [100, 90]
    assert missing == ["peter"]


def test_most_steps_is_the_raw_daily_mean_highest_first():
    jana = player("jana", [a_day(0, steps=8000), a_day(1, steps=9001), a_day(2)])
    peter = player("peter", [a_day(0, steps=20000), a_day(1, steps=1000)])

    assert most_steps([jana, peter, player("eva")], MONDAY, SUNDAY) == [
        ("peter", 10500),
        ("jana", 8501),
    ]


def test_a_family_night_reaches_ninety_percent_of_the_goal():
    jana = sleeper("jana", [405, 404, 600])
    eva = sleeper("eva", [432, 431], birth_date=date(2012, 1, 1))

    assert family_nights([jana, eva], MONDAY, at(3)) == [
        (at(0), ["jana", "eva"]),
        (at(1), []),
        (at(2), ["jana"]),
        (at(3), []),
    ]
