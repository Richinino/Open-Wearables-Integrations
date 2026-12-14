"""A workout's course: heart rate, speed, cadence, elevation and power over time, splits and
the shape of its route."""

from __future__ import annotations

import math
from bisect import bisect_left
from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta
from itertools import pairwise
from statistics import fmean, median

from owi.models import (
    CADENCE,
    ELEVATION,
    HEART_RATE,
    LATITUDE,
    LONGITUDE,
    POWER,
    SPEED,
    Sample,
    SourceRef,
    TrackSplit,
    TrackStats,
    Workout,
    WorkoutTrack,
    source_order,
)

# Fetched for each workout on top of the day's heart rate.
TRACK_TYPES = (SPEED, CADENCE, ELEVATION, LATITUDE, LONGITUDE, POWER)
# A track of any length has at most this many points per series.
MAX_POINTS = 720
STEP_CHOICES = (5, 10, 15, 20, 30, 60, 120, 300)
# A silence between two speed readings longer than this, or than 1.5 times the series'
# usual interval when it reads less often (once a minute on detected walks), is a pause.
MAX_GAP_S = 10.0
GAP_FACTOR = 1.5
MOVING_SPEED = 0.5  # m/s
# Climbs and descents smaller than this are the altimeter's noise.
CLIMB_STEP_M = 1.0
# The watch's own distance replaces the integrated one when they are this close.
DISTANCE_TRUST = (0.7, 1.4)
LONG_SPLIT_TYPES = frozenset({"cycling", "indoor_cycling", "mountain_biking", "road_cycling"})
SPLIT_M = 1000
LONG_SPLIT_M = 5000
# A remainder shorter than this share of a split is not shown as its own split.
MIN_LAST_SPLIT = 0.05
ROUTE_POINTS = 600
Position = tuple[datetime, float, float]  # moment, latitude, longitude
Distance = tuple[datetime, float]  # moment, metres covered
# Below this a GPS step is a jitter at a standstill or the device's jump.
MAX_GPS_SPEED = 60.0  # m/s
EARTH_M_PER_DEG_LAT = 110_574.0
EARTH_M_PER_DEG_LON = 111_320.0
EARTH_RADIUS_M = 6_371_000.0
ROUNDING = {HEART_RATE: 0, SPEED: 2, CADENCE: 0, ELEVATION: 1, POWER: 0}
SERIES_NAMES = {
    HEART_RATE: "hr",
    SPEED: "speed",
    CADENCE: "cadence",
    ELEVATION: "elevation",
    POWER: "power",
}


def step_for(duration_s: float) -> int:
    for step in STEP_CHOICES:
        if duration_s / step <= MAX_POINTS:
            return step
    return math.ceil(duration_s / MAX_POINTS)


def _inside(samples: Iterable[Sample], type_: str, workout: Workout) -> list[Sample]:
    return [
        item
        for item in samples
        if item.type == type_ and workout.start <= item.timestamp <= workout.end
    ]


def _best_source(samples: Sequence[Sample]) -> SourceRef | None:
    """The source with the most readings; a tie goes to the preferred one."""
    counts: dict[SourceRef, int] = {}
    for item in samples:
        counts[item.source] = counts.get(item.source, 0) + 1
    if not counts:
        return None
    return min(counts, key=lambda source: (-counts[source], source_order(source)))


def _one_source(samples: Sequence[Sample], source: SourceRef | None = None) -> list[Sample]:
    source = source or _best_source(samples)
    return sorted((s for s in samples if s.source == source), key=lambda s: s.timestamp)


def _offset(item: datetime, start: datetime) -> float:
    return (item - start).total_seconds()


def _buckets(
    samples: Sequence[Sample], start: datetime, step: int, count: int, digits: int
) -> tuple[float | None, ...]:
    sums = [0.0] * count
    counts = [0] * count
    for item in samples:
        index = int(_offset(item.timestamp, start) // step)
        if 0 <= index < count:
            sums[index] += item.value
            counts[index] += 1
    return tuple(_round(sums[i] / counts[i], digits) if counts[i] else None for i in range(count))


def _round(value: float, digits: int) -> float:
    return float(round(value)) if digits == 0 else round(value, digits)


def _climb(values: Iterable[float]) -> tuple[float, float]:
    """Total ascent and descent, counting only changes of at least CLIMB_STEP_M."""
    gain = loss = 0.0
    anchor: float | None = None
    for value in values:
        if anchor is None:
            anchor = value
            continue
        change = value - anchor
        if change >= CLIMB_STEP_M:
            gain += change
            anchor = value
        elif change <= -CLIMB_STEP_M:
            loss -= change
            anchor = value
    return gain, loss


def _haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


def _positions(latitude: Sequence[Sample], longitude: Sequence[Sample]) -> list[Position]:
    """Latitude and longitude readings of the same moment, without the (0, 0) of no fix."""
    east = {item.timestamp: item.value for item in longitude}
    found = []
    for item in latitude:
        lon = east.get(item.timestamp)
        if lon is None or (item.value == 0 and lon == 0) or abs(item.value) > 90:
            continue
        found.append((item.timestamp, item.value, lon))
    return found


def _gap_limit(samples: Sequence[Sample]) -> float:
    gaps = [_offset(b.timestamp, a.timestamp) for a, b in pairwise(samples)]
    return max(MAX_GAP_S, median(gaps) * GAP_FACTOR) if gaps else MAX_GAP_S


def _speed_distance(speed: Sequence[Sample]) -> list[Distance]:
    """Cumulative distance at each speed reading, from the speed held until the next."""
    if not speed:
        return []
    total = 0.0
    limit = _gap_limit(speed)
    found = [(speed[0].timestamp, 0.0)]
    for a, b in pairwise(speed):
        gap = min(_offset(b.timestamp, a.timestamp), limit)
        total += max(a.value, 0.0) * gap
        found.append((b.timestamp, total))
    return found


def _gps_distance(positions: Sequence[Position]) -> list[Distance]:
    if not positions:
        return []
    total = 0.0
    found = [(positions[0][0], 0.0)]
    for a, b in pairwise(positions):
        step = _haversine(a[1:], b[1:])
        seconds = max(_offset(b[0], a[0]), 1.0)
        if step / seconds <= MAX_GPS_SPEED:
            total += step
        found.append((b[0], total))
    return found


def _moving_s(speed: Sequence[Sample]) -> float | None:
    if len(speed) < 2:
        return None
    return sum(
        min(_offset(b.timestamp, a.timestamp), _gap_limit(speed))
        for a, b in pairwise(speed)
        if a.value >= MOVING_SPEED
    )


def _scaled(cumulative: list[Distance], reported: float | None) -> list[Distance]:
    """Stretched to the distance the watch reported, when the two roughly agree."""
    if not cumulative or not reported:
        return cumulative
    total = cumulative[-1][1]
    if total <= 0:
        return cumulative
    factor = reported / total
    if not DISTANCE_TRUST[0] <= factor <= DISTANCE_TRUST[1]:
        return cumulative
    return [(moment, value * factor) for moment, value in cumulative]


def _distance_buckets(
    cumulative: Sequence[Distance], start: datetime, step: int, count: int
) -> tuple[float | None, ...]:
    """The distance reached at the end of each bucket, carried over buckets without readings."""
    last: list[float | None] = [None] * count
    for moment, value in cumulative:
        index = int(_offset(moment, start) // step)
        if 0 <= index < count:
            last[index] = value
    found: list[float | None] = []
    reached: float | None = None
    for value in last:
        reached = value if value is not None else reached
        found.append(None if reached is None else round(reached, 1))
    return tuple(found)


def _crossing(cumulative: Sequence[Distance], target: float) -> datetime | None:
    values = [value for _, value in cumulative]
    index = bisect_left(values, target)
    if index >= len(cumulative):
        return None
    if index == 0:
        return cumulative[0][0]
    (t0, d0), (t1, d1) = cumulative[index - 1], cumulative[index]
    share = (target - d0) / (d1 - d0) if d1 > d0 else 0.0
    return t0 + (t1 - t0) * share


def _between(samples: Sequence[Sample], first: datetime, last: datetime) -> list[float]:
    return [item.value for item in samples if first <= item.timestamp < last]


def _split(
    distance: float,
    first: datetime,
    last: datetime,
    hr: Sequence[Sample],
    cadence: Sequence[Sample],
    elevation: Sequence[Sample],
) -> TrackSplit:
    beats = _between(hr, first, last)
    steps = [value for value in _between(cadence, first, last) if value > 0]
    heights = _between(elevation, first, last)
    gain, loss = _climb(heights) if heights else (None, None)
    return TrackSplit(
        distance_m=round(distance, 1),
        duration_s=round(_offset(last, first), 1),
        hr_avg=round(fmean(beats)) if beats else None,
        cadence_avg=round(fmean(steps)) if steps else None,
        elevation_gain_m=None if gain is None else round(gain, 1),
        elevation_loss_m=None if loss is None else round(loss, 1),
    )


def _splits(
    cumulative: Sequence[Distance],
    split_m: int,
    hr: Sequence[Sample],
    cadence: Sequence[Sample],
    elevation: Sequence[Sample],
) -> tuple[TrackSplit, ...]:
    if not cumulative:
        return ()
    total = cumulative[-1][1]
    found = []
    first = cumulative[0][0]
    covered = 0.0
    while covered + split_m <= total:
        last = _crossing(cumulative, covered + split_m)
        if last is None:
            break
        found.append(_split(split_m, first, last, hr, cadence, elevation))
        first, covered = last, covered + split_m
    rest = total - covered
    if rest >= split_m * MIN_LAST_SPLIT:
        end = cumulative[-1][0] + timedelta(seconds=1)
        found.append(_split(rest, first, end, hr, cadence, elevation))
    return tuple(found)


def _between_steps(times: Sequence[float], values: Sequence[float]) -> list[float]:
    """One coordinate rebuilt from its rounded readings.

    Where a rounded reading changes, the real coordinate crossed the boundary halfway between
    the two values, at about the middle of the two moments; between such crossings it moves
    evenly. Before the first and after the last it stays inside the reading's cell. Readings
    at full precision change every second and come back nearly as they were.
    """
    anchors = [
        ((times[i - 1] + times[i]) / 2, (values[i - 1] + values[i]) / 2)
        for i in range(1, len(values))
        if values[i] != values[i - 1]
    ]
    if not anchors:
        return list(values)
    anchor_times = [moment for moment, _ in anchors]
    found = []
    for moment, value in zip(times, values, strict=True):
        index = bisect_left(anchor_times, moment)
        if 0 < index < len(anchors):
            (t0, v0), (t1, v1) = anchors[index - 1], anchors[index]
            found.append(v0 + (v1 - v0) * (moment - t0) / (t1 - t0) if t1 > t0 else v1)
            continue
        # Beyond the crossings: on along the nearest stretch, kept inside the reading's cell.
        pair = anchors[:2] if index == 0 else anchors[-2:]
        edge = pair[0] if index == 0 else pair[-1]
        guess = edge[1]
        if len(pair) == 2 and pair[1][0] > pair[0][0]:
            slope = (pair[1][1] - pair[0][1]) / (pair[1][0] - pair[0][0])
            guess = edge[1] + slope * (moment - edge[0])
        cell = abs(edge[1] - value)  # half a grid step
        found.append(min(max(guess, value - cell), value + cell))
    return found


def _smoothed(positions: Sequence[Position]) -> list[Position]:
    """The route off Open Wearables' coarse grid (see _between_steps)."""
    times = [_offset(moment, positions[0][0]) for moment, _, _ in positions]
    lats = _between_steps(times, [lat for _, lat, _ in positions])
    lons = _between_steps(times, [lon for _, _, lon in positions])
    return [
        (moment, lat, lon) for (moment, _, _), lat, lon in zip(positions, lats, lons, strict=True)
    ]


def _route(positions: Sequence[Position], start: datetime) -> tuple[tuple[float, ...], ...]:
    if len(positions) < 2:
        return ()
    positions = _smoothed(positions)
    south = min(lat for _, lat, _ in positions)
    west = min(lon for _, _, lon in positions)
    mid = math.radians(fmean(lat for _, lat, _ in positions))
    stride = max(1, math.ceil(len(positions) / ROUTE_POINTS))
    chosen = list(positions[::stride])
    if chosen[-1] is not positions[-1]:
        chosen.append(positions[-1])
    return tuple(
        (
            round(_offset(moment, start)),
            round((lon - west) * EARTH_M_PER_DEG_LON * math.cos(mid), 1),
            round((lat - south) * EARTH_M_PER_DEG_LAT, 1),
        )
        for moment, lat, lon in chosen
    )


def _mean(samples: Sequence[Sample], positive: bool = False) -> float | None:
    values = [item.value for item in samples if not positive or item.value > 0]
    return fmean(values) if values else None


def _top(values: Iterable[float | None]) -> float | None:
    known = [value for value in values if value is not None]
    return max(known) if known else None


def _maybe(value: float | None, digits: int) -> float | None:
    return None if value is None else _round(value, digits)


def build(
    workout: Workout,
    samples: Sequence[Sample],
    distance_m: float | None = None,
    max_hr: float | None = None,
) -> WorkoutTrack:
    """The track of one workout from its samples (the day's heart rate and the track types).

    Each type comes from the one source with the most readings inside the workout, so two
    copies of the same recording never mix. `distance_m` is what the workout reported.
    """
    duration = max(_offset(workout.end, workout.start), 1.0)
    step = step_for(duration)
    count = math.ceil(duration / step)

    chosen = {type_: _one_source(_inside(samples, type_, workout)) for type_ in ROUNDING}
    latitude = _one_source(_inside(samples, LATITUDE, workout))
    longitude = _one_source(
        _inside(samples, LONGITUDE, workout), latitude[0].source if latitude else None
    )
    positions = _positions(latitude, longitude)

    series = {
        SERIES_NAMES[type_]: _buckets(values, workout.start, step, count, ROUNDING[type_])
        for type_, values in chosen.items()
        if values
    }
    speed = chosen[SPEED]
    cumulative = _scaled(_speed_distance(speed) or _gps_distance(positions), distance_m)
    if cumulative and cumulative[-1][1] > 0:
        series["distance"] = _distance_buckets(cumulative, workout.start, step, count)

    elevation = chosen[ELEVATION]
    gain, loss = _climb(item.value for item in elevation) if elevation else (None, None)
    moving = _moving_s(speed)
    total = cumulative[-1][1] if cumulative and cumulative[-1][1] > 0 else None
    split_m = LONG_SPLIT_M if workout.type in LONG_SPLIT_TYPES else SPLIT_M
    splits = (
        _splits(cumulative, split_m, chosen[HEART_RATE], chosen[CADENCE], elevation)
        if total
        else ()
    )
    stats = TrackStats(
        distance_m=_maybe(total, 1),
        moving_s=_maybe(moving, 0),
        speed_avg=round(total / moving, 2) if total and moving else None,
        speed_max=_top(series.get("speed", ())),
        cadence_avg=_maybe(_mean(chosen[CADENCE], positive=True), 0),
        cadence_max=_top(series.get("cadence", ())),
        elevation_gain_m=_maybe(gain, 1),
        elevation_loss_m=_maybe(loss, 1),
        elevation_min=min((v for v in series.get("elevation", ()) if v is not None), default=None),
        elevation_max=_top(series.get("elevation", ())),
        power_avg=_maybe(_mean(chosen[POWER], positive=True), 0),
        power_max=_top(series.get("power", ())),
    )
    return WorkoutTrack(
        id=workout.id,
        step_s=step,
        points=count,
        series=series,
        stats=stats,
        splits=splits,
        split_m=split_m if splits else None,
        route=_route(positions, workout.start),
        max_hr=max_hr,
    )
