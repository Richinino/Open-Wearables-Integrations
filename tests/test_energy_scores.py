from datetime import date, timedelta
from zoneinfo import ZoneInfo

from owi.energy_scores import latest_value, score_day, scores_of_day
from tests.factories import energy_score, sleep_score, utc

TZ = ZoneInfo("Europe/Bratislava")  # UTC+2 in October
DAY = date(2026, 10, 12)


def test_the_day_is_the_local_date_of_recorded_at_in_the_users_time_zone():
    # 22:30 UTC on the 11th is 00:30 on the 12th in Bratislava.
    assert score_day(energy_score("a", 70, utc(2026, 10, 11, 22, 30)), TZ) == DAY
    assert score_day(energy_score("b", 70, utc(2026, 10, 12, 21, 59)), TZ) == DAY
    assert score_day(energy_score("c", 70, utc(2026, 10, 12, 22, 0)), TZ) == date(2026, 10, 13)


def test_the_records_own_zone_offset_wins_over_the_users_time_zone():
    plus_nine = timedelta(hours=9)
    minus_five = -timedelta(hours=5)
    # 20:00 UTC on the 11th: the 12th at +09:00, still the 11th in Bratislava and at -05:00.
    assert score_day(energy_score("a", 70, utc(2026, 10, 11, 20), plus_nine), TZ) == DAY
    assert score_day(energy_score("b", 70, utc(2026, 10, 11, 20), minus_five), TZ) == date(
        2026, 10, 11
    )
    assert score_day(energy_score("c", 70, utc(2026, 10, 11, 20)), TZ) == date(2026, 10, 11)


def test_scores_of_day_keeps_only_that_day_and_only_energy():
    scores = [
        energy_score("in", 70, utc(2026, 10, 12, 4)),
        energy_score("next", 60, utc(2026, 10, 13, 4)),
        energy_score("before", 50, utc(2026, 10, 11, 4)),
        sleep_score("other-category", 90, utc(2026, 10, 12, 4)),
    ]

    assert [s.id for s in scores_of_day(scores, DAY, TZ)] == ["in"]
    assert scores_of_day([], DAY, TZ) == ()


def test_the_latest_value_by_recorded_at_wins():
    scores = [
        energy_score("late", 80, utc(2026, 10, 12, 18)),
        energy_score("early", 60, utc(2026, 10, 12, 4)),
    ]

    assert latest_value(scores) == 80.0
    assert latest_value(reversed(scores)) == 80.0
    assert latest_value([]) is None
