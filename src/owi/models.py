"""Shared data types. Every other owi module talks through these."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

HC_PROVIDERS = frozenset({"google", "health_connect"})
SAMSUNG_PROVIDER = "samsung"
SHEALTH_SOURCE = "com.sec.android.app.shealth"

STEPS = "steps"
HEART_RATE = "heart_rate"
ACTIVE_ENERGY = "active_energy"
DISTANCE = "distance_walking_running"
WEIGHT = "weight"
VO2_MAX = "vo2_max"
BASAL_ENERGY = "basal_energy"
TOTAL_ENERGY = "total_energy"
RESTING_HR = "resting_heart_rate"
HRV_RMSSD = "heart_rate_variability_rmssd"
HRV_SDNN = "heart_rate_variability_sdnn"
BODY_FAT = "body_fat_percentage"
SPEED = "speed"
CADENCE = "cadence"
ELEVATION = "elevation"
LATITUDE = "latitude"
LONGITUDE = "longitude"
POWER = "power"
SLEEP_CATEGORY = "sleep"
ENERGY_CATEGORY = "energy"

DEFAULT_MAX_HR = 190.0


@dataclass(frozen=True)
class SourceRef:
    """Where a record came from. `provider` is lower-case."""

    provider: str
    source: str | None = None
    device: str | None = None
    device_type: str | None = None  # "watch", "phone", ... when Open Wearables says

    @property
    def is_watch(self) -> bool:
        return (self.device_type or "").lower() == "watch"

    @property
    def is_health_connect(self) -> bool:
        return self.provider in HC_PROVIDERS

    @property
    def is_samsung_direct(self) -> bool:
        return self.provider == SAMSUNG_PROVIDER

    @property
    def is_samsung_health_app(self) -> bool:
        """Written to Health Connect by the Samsung Health app."""
        return self.is_health_connect and self.source == SHEALTH_SOURCE


_PROVIDER_RANKS = {"samsung": 1, "apple": 2, "apple_health": 2, "suunto": 3}
OTHER_RANK = 5


def source_rank(source: SourceRef) -> int:
    """Provider rank, lower is better: Health Connect 0, Samsung 1, Apple 2, Suunto 3, others 5."""
    if source.is_health_connect:
        return 0
    return _PROVIDER_RANKS.get(source.provider, OTHER_RANK)


def source_order(source: SourceRef) -> tuple[int, int]:
    """Full preference order: provider rank, then a watch before a phone. Lower is better."""
    return source_rank(source), 0 if source.is_watch else 1


@dataclass(frozen=True)
class Sample:
    timestamp: datetime  # timezone-aware, UTC
    type: str
    value: float
    source: SourceRef


@dataclass(frozen=True)
class Workout:
    id: str
    type: str
    start: datetime
    end: datetime
    source: SourceRef
    distance_m: float | None = None


@dataclass(frozen=True)
class SleepInterval:
    """One stretch of a sleep stage timeline. `stage` is deep, rem, light, awake or asleep."""

    start: datetime
    end: datetime
    stage: str


@dataclass(frozen=True)
class SleepSession:
    id: str
    start: datetime
    end: datetime
    source: SourceRef
    sleep_minutes: float | None = None
    deep_minutes: float | None = None
    rem_minutes: float | None = None
    light_minutes: float | None = None
    awake_minutes: float | None = None
    is_nap: bool = False
    intervals: tuple[SleepInterval, ...] = ()


@dataclass(frozen=True)
class HealthScore:
    """A score a provider computed itself, such as Samsung's Sleep Score."""

    id: str
    category: str
    value: float
    recorded_at: datetime  # UTC; for a Sleep Score the start of the sleep it scores
    provider: str
    event_record_id: str | None = None  # the sleep session it scores, as Open Wearables knows it
    zone_offset: timedelta | None = None  # the local offset of the record, when it has one


@dataclass(frozen=True)
class Params:
    """Tunable estimate parameters; calibration replaces the defaults.

    `max_hr` is the maximum heart rate the other values were fitted with. Estimates
    depend on it, so later runs reuse it instead of deriving their own. `basal_kcal` stands
    in for the basal expenditure only on days without Samsung's record or a configured one.
    """

    stride_m: float = 0.74
    active_hr_delta: float = 30.0
    kcal_scale: float = 1.0
    max_hr: float | None = None
    basal_kcal: float | None = None


@dataclass(frozen=True)
class Profile:
    weight_kg: float | None = None
    vo2max: float | None = None
    basal_kcal_per_day: float | None = None
    max_hr: float = DEFAULT_MAX_HR
    body_fat_pct: float | None = None


@dataclass(frozen=True)
class DayInputs:
    """Everything fetched for one local day, already clipped to its window.

    The last three fields reach outside the window. Only the score features read them, so the
    DayResult stays a pure function of the day itself.
    """

    day: date
    start: datetime  # window start, UTC
    end: datetime  # window end, UTC (exclusive)
    samples: tuple[Sample, ...]
    workouts: tuple[Workout, ...]
    sleeps: tuple[SleepSession, ...]
    profile: Profile
    complete: bool = True
    elapsed_fraction: float = 1.0
    # Heart rate and HRV before `start`, back to the start of the night's sleep.
    lead_in_samples: tuple[Sample, ...] = ()
    # Sleeps that start in the window and end after it: tonight's.
    tonight_sleeps: tuple[SleepSession, ...] = ()
    # Samsung's Sleep Scores of nights that ended on the day.
    samsung_sleep_scores: tuple[HealthScore, ...] = ()
    # Samsung's Energy Scores assigned to the day (energy_scores.scores_of_day).
    samsung_energy_scores: tuple[HealthScore, ...] = ()
    # Speed, cadence, elevation, position and power inside the workouts in `tracked`.
    track_samples: tuple[Sample, ...] = ()
    # Workouts whose track was fetched this time; the others keep the stored one.
    tracked: frozenset[str] = frozenset()


@dataclass(frozen=True)
class WorkoutResult:
    id: str
    day: date
    type: str
    start: datetime
    end: datetime
    duration_s: int
    source: str
    hr_avg: float | None
    hr_max: float | None
    hr_min: float | None
    zone_light_min: int | None
    zone_moderate_min: int | None
    zone_vigorous_min: int | None
    distance_m: float | None
    kcal_est: float | None
    phone_steps: int | None = None  # the phone pedometer's steps inside the workout


@dataclass(frozen=True)
class TrackSplit:
    """One kilometre (five for cycling) of a workout; the last one may be shorter."""

    distance_m: float
    duration_s: float
    hr_avg: float | None = None
    cadence_avg: float | None = None
    elevation_gain_m: float | None = None
    elevation_loss_m: float | None = None


@dataclass(frozen=True)
class TrackStats:
    distance_m: float | None = None
    moving_s: float | None = None
    speed_avg: float | None = None  # m/s over the moving time
    speed_max: float | None = None  # m/s, the fastest bucket
    cadence_avg: float | None = None
    cadence_max: float | None = None
    elevation_gain_m: float | None = None
    elevation_loss_m: float | None = None
    elevation_min: float | None = None
    elevation_max: float | None = None
    power_avg: float | None = None
    power_max: float | None = None


@dataclass(frozen=True)
class WorkoutTrack:
    """A workout's course: series in buckets of `step_s` seconds from its start, splits and
    the route's shape.

    `series` maps hr, speed (m/s), cadence, elevation (m), power (W) and distance (cumulative
    m) to `points` values each, None where a bucket has none; a series without any value is
    left out. `route` holds (offset s, east m, north m) from the route's south-west corner,
    so the shape is kept and the place is not.
    """

    id: str
    step_s: int
    points: int
    series: dict[str, tuple[float | None, ...]]
    stats: TrackStats
    splits: tuple[TrackSplit, ...] = ()
    split_m: int | None = None
    route: tuple[tuple[float, ...], ...] = ()
    max_hr: float | None = None  # the zones' reference, as owi used it for the day


@dataclass(frozen=True)
class DayResult:
    day: date
    timezone: str
    complete: bool
    steps: int | None
    steps_source: str | None
    distance_m_est: float | None
    active_minutes_est: int | None
    activity_kcal_est: float | None
    basal_kcal: float | None
    total_kcal_est: float | None
    hr_resting: float | None
    hr_avg: float | None
    hr_max: float | None
    hr_min: float | None
    zone_light_min: int | None
    zone_moderate_min: int | None
    zone_vigorous_min: int | None
    sleep_start: datetime | None
    sleep_end: datetime | None
    sleep_minutes: float | None
    sleep_deep_min: float | None
    sleep_rem_min: float | None
    sleep_light_min: float | None
    sleep_awake_min: float | None
    nap_minutes: float | None
    workouts: tuple[WorkoutResult, ...] = ()
    # What the device measured, else owi's estimate; `*_source` is "measured", "estimated"
    # or None. The *_est values above stay: the tuning fits them.
    distance_m: float | None = None
    distance_m_source: str | None = None
    active_kcal: float | None = None
    active_kcal_source: str | None = None
    total_kcal: float | None = None
    total_kcal_source: str | None = None
    resting_hr_measured: float | None = None
    resting_hr_source: str | None = None
    hrv_ms: float | None = None
    hrv_kind: str | None = None  # "rmssd" or "sdnn"
    hrv_ms_source: str | None = None
