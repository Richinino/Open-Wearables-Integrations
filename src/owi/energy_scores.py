"""Which local day a Samsung Energy Score belongs to.

Open Wearables stores one Energy Score (0-100) per day as a health score with
category "energy". Samsung has not told when it stamps the record (probably the start of the
local day or the morning), so the rule lives here and nowhere else: a score belongs to the
LOCAL date of its recorded_at, read with the record's own zone offset when it has one and
with the user's time zone otherwise. Change `score_day` to change the rule.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from zoneinfo import ZoneInfo

from owi.models import ENERGY_CATEGORY, HealthScore


def score_day(score: HealthScore, tz: ZoneInfo) -> date:
    """The local date of the score's recorded_at."""
    if score.zone_offset is not None:
        return (score.recorded_at + score.zone_offset).date()
    return score.recorded_at.astimezone(tz).date()


def scores_of_day(
    scores: Iterable[HealthScore], day: date, tz: ZoneInfo
) -> tuple[HealthScore, ...]:
    """Energy Scores that belong to `day`; an older backend that ignores the category filter
    may send other categories, which are dropped here."""
    return tuple(s for s in scores if s.category == ENERGY_CATEGORY and score_day(s, tz) == day)


def latest_value(scores: Iterable[HealthScore]) -> float | None:
    """The newest score by recorded_at (ties: the later in the list), None without any."""
    chosen = None
    for score in scores:
        if chosen is None or score.recorded_at >= chosen.recorded_at:
            chosen = score
    return None if chosen is None else chosen.value
