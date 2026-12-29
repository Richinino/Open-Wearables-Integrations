"""Weekly rules of the family league: pure functions over stored days.

Rules and reasons: docs/superpowers/specs/2026-12-29-liga-design.md. Nothing here reads a
database or the clock. `players` are the people who play the week; a night belongs to the day
it ended on, a week runs from Monday to Sunday and `upto` is the last day that counts.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta
from statistics import fmean, median

from owi import sleep_scores
from owi.models import DayResult
from owi.score_models import DayFeatures, DayScores

DISCIPLINES: tuple[str, ...] = ("duration", "regularity", "score", "steps", "active", "sport")
WEIGHTS = {"duration": 2, "regularity": 2, "score": 2, "steps": 1, "active": 1, "sport": 1}
PLACE_POINTS = (3, 2, 1)

OK = "ok"
ROOKIE = "rookie"  # still collecting the days for an own median
NONE = "none"

WEEK_DAYS = 7
BEST = 5  # nights or days that count out of the week
ADULT_AGE = 18
ADULT_GOAL = 450
TEEN_GOAL = 480
SRI_DAYS = 8
SRI_MIN_PAIRS = 4
BASELINE_DAYS = 28
MIN_BASELINE_DAYS = 7
ROOKIE_POINTS = 2
ROOKIE_PERIOD = timedelta(weeks=4)
WORKOUT_SECONDS = 20 * 60
FAMILY_SHARE = 90.0


@dataclass(frozen=True)
class PlayerDays:
    key: str  # ow_user_id, never leaves owi
    birth_date: date | None
    joined: date  # the Monday of the first week played
    days: Mapping[date, DayResult]
    features: Mapping[date, DayFeatures]
    scores: Mapping[date, DayScores]


@dataclass(frozen=True)
class Row:
    """One player in one discipline. `days` are Monday to Sunday in the discipline's unit."""

    key: str
    state: str
    place: int | None
    points: int
    value: float | None  # whole percents, index points or days, as they are compared
    have: int
    need: int
    days: tuple[float | None, ...]
    baseline: float | None = None  # private, in steps or minutes, never for another viewer


@dataclass(frozen=True)
class WeekTable:
    start: date
    rows: dict[str, tuple[Row, ...]]
    totals: tuple[tuple[str, int, int], ...]  # key, place, points; empty until someone scores


@dataclass(frozen=True)
class NightRow:
    key: str
    place: int
    sleep_minutes: int
    goal_minutes: int
    share: float
    score: float | None


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def week_days(start: date) -> list[date]:
    return [start + timedelta(days=i) for i in range(WEEK_DAYS)]


def goal_minutes(birth_date: date | None, day: date) -> int:
    if birth_date is None:
        return ADULT_GOAL
    had_birthday = (day.month, day.day) >= (birth_date.month, birth_date.day)
    age = day.year - birth_date.year - (not had_birthday)
    return ADULT_GOAL if age >= ADULT_AGE else TEEN_GOAL


def is_watch_day(p: PlayerDays, day: date) -> bool:
    result = p.days.get(day)
    return result is not None and (result.hr_avg is not None or result.sleep_minutes is not None)


def week_table(
    players: Sequence[PlayerDays], start: date, upto: date, timezone: str, *, closing: bool
) -> WeekTable:
    """Places and points of the week up to `upto`. `closing` asks for the full number of
    nights and days; during the week whatever there is counts."""
    week = [day for day in week_days(start) if day <= upto]

    def row(p: PlayerDays, discipline: str) -> Row:
        match discipline:
            case "duration":
                return _best_five(p.key, [_share(p, day) for day in week], closing)
            case "regularity":
                return _regularity(p, week, timezone)
            case "score":
                return _best_five(p.key, [_performance(p, day) for day in week], closing)
            case "steps":
                return _movement(p, week, lambda result: result.steps, closing)
            case "active":
                return _movement(p, week, lambda result: result.active_minutes_est, closing)
            case _:
                return _sport(p, week)

    rows = {name: _ranked(name, [row(p, name) for p in players]) for name in DISCIPLINES}
    return WeekTable(start, rows, _totals(players, rows))


def night_rows(players: Sequence[PlayerDays], day: date) -> tuple[list[NightRow], list[str]]:
    """The night that ended on `day`, best first, and the keys of those without data for it."""
    shares = {p.key: share for p in players if (share := _share(p, day)) is not None}
    ordered = sorted((_whole(share) for share in shares.values()), reverse=True)
    rows = [
        NightRow(
            key=p.key,
            place=ordered.index(_whole(shares[p.key])) + 1,
            sleep_minutes=_whole(p.days[day].sleep_minutes or 0.0),
            goal_minutes=goal_minutes(p.birth_date, day),
            share=shares[p.key],
            score=_performance(p, day),
        )
        for p in players
        if p.key in shares
    ]
    missing = [p.key for p in players if p.key not in shares]
    return sorted(rows, key=lambda row: row.place), missing


def most_steps(players: Sequence[PlayerDays], start: date, upto: date) -> list[tuple[str, int]]:
    """Mean steps of the finished days of the week, highest first; no handicap."""
    found = []
    for p in players:
        results = [p.days[day] for day in week_days(start) if day <= upto and day in p.days]
        steps = [r.steps for r in results if r.complete and r.steps is not None]
        if steps:
            found.append((p.key, _whole(fmean(steps))))
    return sorted(found, key=lambda item: -item[1])


def family_nights(
    players: Sequence[PlayerDays], start: date, upto: date
) -> list[tuple[date, list[str]]]:
    """Every day of the week up to `upto` with the players whose night met the family goal."""
    return [
        (day, [p.key for p in players if (_share(p, day) or 0.0) >= FAMILY_SHARE])
        for day in week_days(start)
        if day <= upto
    ]


# disciplines


def _whole(value: float) -> int:
    """Rounded half up, as the web shows it."""
    return math.floor(value + 0.5)


def _share(p: PlayerDays, day: date) -> float | None:
    """The night against the sleep goal in percent, at most 100."""
    result = p.days.get(day)
    if result is None or result.sleep_minutes is None:
        return None
    return min(100.0, 100 * result.sleep_minutes / goal_minutes(p.birth_date, day))


def _performance(p: PlayerDays, day: date) -> float | None:
    scores = p.scores.get(day)
    return None if scores is None else scores.sleep_performance.value


def _shown(daily: Sequence[float | None]) -> tuple[float | None, ...]:
    """Seven whole values, Monday to Sunday; the days still to come are None."""
    values = [None if value is None else float(_whole(value)) for value in daily]
    return (*values, *[None] * (WEEK_DAYS - len(values)))


def _best_five(key: str, daily: Sequence[float | None], closing: bool) -> Row:
    """The mean of the five highest percents of the week."""
    known = sorted((value for value in daily if value is not None), reverse=True)
    have = min(len(known), BEST)
    if not known or (closing and have < BEST):
        return Row(key, NONE, None, 0, None, have, BEST, _shown(daily))
    value = float(_whole(fmean(known[:BEST])))
    return Row(key, OK, None, 0, value, have, BEST, _shown(daily))


def _regularity(p: PlayerDays, week: Sequence[date], timezone: str) -> Row:
    """The index over the eight days up to the last of `week`, from its first night on."""
    empty = _shown([])
    upto = week[-1]
    first = upto - timedelta(days=SRI_DAYS - 1)
    # A nap in the afternoon before `first` belongs to its noon-to-noon day.
    span = [first + timedelta(days=i) for i in range(-1, SRI_DAYS)]
    history = [p.features[day] for day in span if day in p.features]
    if not any(day in p.features and p.features[day].sleep_minutes is not None for day in week):
        return Row(p.key, NONE, None, 0, None, 0, SRI_MIN_PAIRS, empty)
    # Fewer days when the last ones have no data, so everyone is measured on the same days.
    days = (history[-1].day - first).days + 1
    have = min(sleep_scores.sleep_day_pairs(history, days), SRI_MIN_PAIRS)
    index = sleep_scores.sleep_regularity_index(
        history, timezone, days=days, min_pairs=SRI_MIN_PAIRS
    )
    if index is None:
        return Row(p.key, NONE, None, 0, None, have, SRI_MIN_PAIRS, empty)
    return Row(p.key, OK, None, 0, float(_whole(index)), have, SRI_MIN_PAIRS, empty)


def _movement(
    p: PlayerDays,
    week: Sequence[date],
    read: Callable[[DayResult], float | None],
    closing: bool,
) -> Row:
    """Finished days with the watch against the own median of the 28 days before the week."""

    def value(day: date) -> float | None:
        result = p.days.get(day)
        if result is None or not result.complete or not is_watch_day(p, day):
            return None
        return read(result)

    start = week[0]
    before = [value(start - timedelta(days=i)) for i in range(1, BASELINE_DAYS + 1)]
    known = [item for item in before if item is not None]
    daily = [value(day) for day in week]
    if len(known) >= MIN_BASELINE_DAYS and (usual := median(known)) > 0:
        percents = [None if item is None else 100 * item / usual for item in daily]
        return replace(_best_five(p.key, percents, closing), baseline=usual)
    have = min(sum(item is not None for item in daily), BEST)
    enough = have == BEST
    newcomer = len(known) < MIN_BASELINE_DAYS and start - p.joined < ROOKIE_PERIOD
    if newcomer and (enough or not closing):
        points = ROOKIE_POINTS if enough else 0
        return Row(p.key, ROOKIE, None, points, None, have, BEST, _shown([]))
    return Row(p.key, NONE, None, 0, None, have, BEST, _shown([]))


def _sport(p: PlayerDays, week: Sequence[date]) -> Row:
    """Days with a workout of 20 minutes or more, today's included."""
    results = [p.days.get(day) for day in week]
    daily = [
        None if r is None else float(any(w.duration_s >= WORKOUT_SECONDS for w in r.workouts))
        for r in results
    ]
    known = [value for value in daily if value is not None]
    have = min(int(sum(known)), BEST)
    value = float(have) if known else None
    return Row(p.key, OK if known else NONE, None, 0, value, have, BEST, _shown(daily))


def _ranked(discipline: str, rows: Sequence[Row]) -> tuple[Row, ...]:
    """Places and points by value; equal values share the better place.

    That alone gives the gold to everyone with 100 % of the sleep goal, the highest value there
    is. A week without sport has a value, 0, but no place.
    """
    least = 0 if discipline == "sport" else -math.inf
    ordered = sorted(
        (r.value for r in rows if r.value is not None and r.value > least), reverse=True
    )
    ranked = []
    for row in rows:
        if row.value in ordered:
            place = ordered.index(row.value) + 1
            points = PLACE_POINTS[place - 1] if place <= len(PLACE_POINTS) else 0
            row = replace(row, place=place, points=points * WEIGHTS[discipline])
        ranked.append(row)
    states = (OK, ROOKIE, NONE)
    return tuple(sorted(ranked, key=lambda r: (r.place or len(rows) + 1, states.index(r.state))))


def _totals(
    players: Sequence[PlayerDays], rows: Mapping[str, Sequence[Row]]
) -> tuple[tuple[str, int, int], ...]:
    points = {p.key: 0 for p in players}
    for row in (row for table in rows.values() for row in table):
        points[row.key] += row.points
    if not any(points.values()):
        return ()
    ordered = sorted(points.values(), reverse=True)
    totals = [(key, ordered.index(value) + 1, value) for key, value in points.items()]
    return tuple(sorted(totals, key=lambda item: item[1]))
