"""Fetch one local day from Open Wearables and turn it into a DayResult and DayFeatures."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import replace
from datetime import date, datetime, timedelta
from statistics import fmean
from typing import Protocol
from zoneinfo import ZoneInfo

from owi import energy_scores, estimates, features, heart, measured, sleep, steps, tracks, workouts
from owi.client import OWError
from owi.days import day_window, elapsed_fraction, today
from owi.models import (
    ACTIVE_ENERGY,
    BASAL_ENERGY,
    BODY_FAT,
    DISTANCE,
    ENERGY_CATEGORY,
    HEART_RATE,
    HRV_RMSSD,
    HRV_SDNN,
    SAMSUNG_PROVIDER,
    SLEEP_CATEGORY,
    STEPS,
    VO2_MAX,
    WEIGHT,
    DayInputs,
    DayResult,
    HealthScore,
    Params,
    Profile,
    Sample,
    SleepSession,
    Workout,
    WorkoutTrack,
)
from owi.score_models import DayFeatures, Person
from owi.store import Store

DAY_TYPES = (STEPS, HEART_RATE, DISTANCE, ACTIVE_ENERGY)
PROFILE_TYPES = (WEIGHT, VO2_MAX, BASAL_ENERGY, BODY_FAT)
PROFILE_LOOKBACK = timedelta(days=400)
# A night's sleep starts on the previous local day.
SLEEP_LOOKBACK = timedelta(days=1)
REST_HR_DAYS = 14
# Health scores are asked for by date; two days on each side cover any time zone, and only
# those of the day's night are kept.
SCORE_LOOKAROUND = timedelta(days=2)
# A Sleep Score without a session owi knows belongs to the local date 12 hours after the
# sleep started: an evening or after-midnight start lands on the morning it ended.
SCORE_SHIFT = timedelta(hours=12)


# A backend that does not know the "energy" category answers these; any other error is real.
UNSUPPORTED_CATEGORY_STATUSES = frozenset({400, 404, 422})


class Client(Protocol):
    def timeseries(
        self, user_id: str, types: Sequence[str], start: datetime, end: datetime
    ) -> list[Sample]: ...

    def workout_samples(
        self, user_id: str, types: Sequence[str], start: datetime, end: datetime
    ) -> list[Sample]: ...

    def workouts(self, user_id: str, start: datetime, end: datetime) -> list[Workout]: ...

    def sleeps(self, user_id: str, start: datetime, end: datetime) -> list[SleepSession]: ...

    def health_scores(
        self, user_id: str, category: str, provider: str, first: date, last: date
    ) -> list[HealthScore]: ...


def load_profile_samples(client: Client, user_id: str, until: datetime) -> list[Sample]:
    """Weight, VO2max, basal energy and body fat change rarely; one wide fetch serves a sync."""
    return client.timeseries(user_id, PROFILE_TYPES, until - PROFILE_LOOKBACK, until)


def profile_for(samples: Sequence[Sample], until: datetime, defaults: Profile) -> Profile:
    def latest(type_: str, fallback: float | None) -> float | None:
        known = [s for s in samples if s.type == type_ and s.timestamp < until]
        return max(known, key=lambda s: s.timestamp).value if known else fallback

    return Profile(
        weight_kg=latest(WEIGHT, defaults.weight_kg),
        vo2max=latest(VO2_MAX, defaults.vo2max),
        basal_kcal_per_day=latest(BASAL_ENERGY, defaults.basal_kcal_per_day),
        max_hr=defaults.max_hr,
        body_fat_pct=latest(BODY_FAT, defaults.body_fat_pct),
    )


def night_scores(
    scores: Sequence[HealthScore],
    sessions: Sequence[SleepSession],
    start: datetime,
    end: datetime,
) -> tuple[HealthScore, ...]:
    """Sleep Scores of the nights that ended in the window: those whose sleep session ended
    in it, and those of a session owi did not fetch when 12 hours after the sleep started
    fall in it."""
    known = {s.id: s for s in sessions}

    def belongs(score: HealthScore) -> bool:
        session = known.get(score.event_record_id) if score.event_record_id else None
        if session is not None:
            return start <= session.end < end
        return start <= score.recorded_at + SCORE_SHIFT < end

    return tuple(score for score in scores if belongs(score))


def energy_scores_of_day(
    client: Client, user_id: str, day: date, tz: ZoneInfo
) -> tuple[HealthScore, ...]:
    """Samsung's Energy Scores assigned to the day (docs/skore.md §7).

    An Open Wearables without the energy category answers 4xx or an empty list, and both mean
    no score: the sync must not fail over a number only newer backends have.
    """
    try:
        found = client.health_scores(
            user_id,
            ENERGY_CATEGORY,
            SAMSUNG_PROVIDER,
            day - SCORE_LOOKAROUND,
            day + SCORE_LOOKAROUND,
        )
    except OWError as exc:
        if exc.status in UNSUPPORTED_CATEGORY_STATUSES:
            return ()
        raise
    return energy_scores.scores_of_day(found, day, tz)


def fetch_day(
    client: Client,
    user_id: str,
    day: date,
    tz: ZoneInfo,
    profile: Profile,
    now: datetime,
    settled_tracks: frozenset[str] = frozenset(),
) -> DayInputs:
    """`settled_tracks` are workouts whose stored track is final; theirs are not fetched."""
    start, end = day_window(day, tz)
    found_sleeps = client.sleeps(user_id, start - SLEEP_LOOKBACK, end)
    sleeps = tuple(s for s in found_sleeps if start <= s.end < end)
    # One fetch also covers the part of the night before midnight.
    lead_in = min([start, *(s.start for s in sleeps if not s.is_nap)])
    samples = client.timeseries(user_id, (*DAY_TYPES, *measured.TYPES), lead_in, end)
    found_workouts = client.workouts(user_id, start, end)
    scores = client.health_scores(
        user_id, SLEEP_CATEGORY, SAMSUNG_PROVIDER, day - SCORE_LOOKAROUND, day + SCORE_LOOKAROUND
    )
    kept = tuple(workouts.dedupe(w for w in found_workouts if start <= w.start < end))
    tracked = [w for w in kept if w.id not in settled_tracks]
    track_samples = [
        item
        for w in tracked
        for item in client.workout_samples(user_id, tracks.TRACK_TYPES, w.start, w.end)
    ]
    return DayInputs(
        day=day,
        start=start,
        end=end,
        samples=tuple(s for s in samples if start <= s.timestamp < end),
        workouts=kept,
        sleeps=sleeps,
        profile=profile,
        complete=day < today(tz, now),
        elapsed_fraction=elapsed_fraction(day, tz, now),
        lead_in_samples=tuple(
            s
            for s in samples
            if s.type in (HEART_RATE, HRV_RMSSD, HRV_SDNN) and lead_in <= s.timestamp < start
        ),
        tonight_sleeps=tuple(s for s in found_sleeps if start <= s.start < end <= s.end),
        samsung_sleep_scores=night_scores(scores, found_sleeps, start, end),
        samsung_energy_scores=energy_scores_of_day(client, user_id, day, tz),
        track_samples=tuple(track_samples),
        tracked=frozenset(w.id for w in tracked),
    )


def day_tracks(inputs: DayInputs, result: DayResult) -> list[WorkoutTrack]:
    """Tracks of the workouts fetched this time, with the distance each one reported."""
    distances = {w.id: w.distance_m for w in result.workouts}
    samples = (*inputs.samples, *inputs.track_samples)
    return [
        tracks.build(w, samples, distances.get(w.id), inputs.profile.max_hr)
        for w in inputs.workouts
        if w.id in inputs.tracked
    ]


def has_data(inputs: DayInputs) -> bool:
    return bool(inputs.samples or inputs.workouts or inputs.sleeps)


def compute(inputs: DayInputs, params: Params, timezone: str) -> DayResult:
    tz = ZoneInfo(timezone)
    hr_samples = [s for s in inputs.samples if s.type == HEART_RATE]
    minute_hr = heart.minute_series(hr_samples)
    resting = heart.resting_hr(minute_hr, heart.is_sparse(hr_samples))
    hr_stats = heart.stats(hr_samples, minute_hr)
    zones = heart.zone_minutes(minute_hr, inputs.profile.max_hr) if minute_hr else None

    choice = steps.select_steps(inputs.samples, inputs.day, tz, inputs.start, inputs.end)
    step_count = choice.value if choice else None

    intervals = [(w.start, w.end) for w in inputs.workouts]
    active = estimates.active_minutes(
        minute_hr, resting, intervals, inputs.start, inputs.end, params.active_hr_delta
    )
    activity = estimates.activity_kcal(
        minute_hr, active, resting, inputs.profile, params.kcal_scale
    )
    profile = inputs.profile
    if profile.basal_kcal_per_day is None:
        # Samsung's record and the configured value win; the fitted one only fills the gap.
        profile = replace(profile, basal_kcal_per_day=params.basal_kcal)
    basal, total = estimates.total_kcal(activity, profile, inputs.elapsed_fraction)

    summary = sleep.summarize(inputs.sleeps)
    main = summary.main if summary else None

    night_hrv = tuple(s for s in inputs.lead_in_samples if s.type in (HRV_RMSSD, HRV_SDNN))
    device = measured.measure((*night_hrv, *inputs.samples), main)
    distance, distance_source = measured.pick(
        device.distance_m, estimates.distance_m(step_count, params)
    )
    active_kcal, active_source = measured.pick(device.active_kcal, activity if minute_hr else None)
    total_kcal, total_source = _total_kcal(device, basal, total if minute_hr else None)
    hrv_source = measured.MEASURED if device.hrv_ms is not None else None

    return DayResult(
        day=inputs.day,
        timezone=timezone,
        complete=inputs.complete,
        steps=step_count,
        steps_source=choice.source if choice else None,
        distance_m_est=estimates.distance_m(step_count, params),
        active_minutes_est=len(active) if (minute_hr or intervals) else None,
        activity_kcal_est=activity if minute_hr else None,
        basal_kcal=basal,
        total_kcal_est=total if minute_hr else None,
        hr_resting=resting,
        hr_avg=hr_stats.avg,
        hr_max=hr_stats.maximum,
        hr_min=hr_stats.minimum,
        zone_light_min=zones.light if zones else None,
        zone_moderate_min=zones.moderate if zones else None,
        zone_vigorous_min=zones.vigorous if zones else None,
        sleep_start=main.start if main else None,
        sleep_end=main.end if main else None,
        sleep_minutes=sleep.minutes_asleep(main) if main else None,
        sleep_deep_min=sleep.stage_minutes(main, "deep") if main else None,
        sleep_rem_min=sleep.stage_minutes(main, "rem") if main else None,
        sleep_light_min=sleep.stage_minutes(main, "light") if main else None,
        sleep_awake_min=sleep.stage_minutes(main, "awake") if main else None,
        nap_minutes=float(summary.nap_minutes) if summary else None,
        workouts=tuple(
            workouts.enrich(w, inputs.samples, inputs.day, resting, inputs.profile, params)
            for w in inputs.workouts
        ),
        distance_m=distance,
        distance_m_source=distance_source,
        active_kcal=active_kcal,
        active_kcal_source=active_source,
        total_kcal=total_kcal,
        total_kcal_source=total_source,
        resting_hr_measured=device.resting_hr,
        resting_hr_source=measured.MEASURED if device.resting_hr is not None else None,
        hrv_ms=device.hrv_ms,
        hrv_kind=device.hrv_kind,
        hrv_ms_source=hrv_source,
    )


def _total_kcal(
    device: measured.Measured, basal: float | None, estimate: float | None
) -> tuple[float | None, str | None]:
    """The device's total energy; else its active energy plus the basal; else the estimate."""
    if device.total_kcal is not None:
        return device.total_kcal, measured.MEASURED
    if device.active_kcal is not None and basal is not None:
        return device.active_kcal + basal, measured.DERIVED
    return measured.pick(None, estimate)


def day_features(store: Store, inputs: DayInputs, result: DayResult, person: Person) -> DayFeatures:
    """Features of one day, with references from the stored days in the 14 before it.

    The resting heart rate for load is their mean sleep_rhr (without any, extract() uses the
    day's own); their awake_hr_p10 values feed the awake reference for METs.
    """
    earlier = store.features(
        inputs.day - timedelta(days=REST_HR_DAYS), inputs.day - timedelta(days=1)
    )
    sleep_rhr = [f.sleep_rhr for f in earlier if f.sleep_rhr is not None]
    awake = [f.awake_hr_p10 for f in earlier if f.awake_hr_p10 is not None]
    rest = fmean(sleep_rhr) if sleep_rhr else None
    return features.extract(inputs, result, person, rest, awake)
