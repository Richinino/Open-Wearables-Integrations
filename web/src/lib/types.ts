// Shape of `GET /v1/days` served by `owi serve`. Field names follow the API.

export type StepsSource = "samsung_health_total" | "samsung_hourly" | "phone";

export type ValueSource = "measured" | "derived" | "estimated";

export interface Workout {
  id: string;
  /** Local date the workout belongs to, YYYY-MM-DD. */
  day: string;
  type: string;
  /** ISO 8601, UTC. */
  start: string;
  end: string;
  duration_s: number;
  source: string;
  hr_avg: number | null;
  hr_max: number | null;
  hr_min: number | null;
  zone_light_min: number | null;
  zone_moderate_min: number | null;
  zone_vigorous_min: number | null;
  distance_m: number | null;
  kcal_est: number | null;
  /** WHOOP-style strain of this workout, 0-21; absent until owi has scored it. */
  strain?: number | null;
}

/** One kilometre (five for cycling) of a workout; the last one may be shorter. */
export interface TrackSplit {
  distance_m: number;
  duration_s: number;
  hr_avg: number | null;
  cadence_avg: number | null;
  elevation_gain_m: number | null;
  elevation_loss_m: number | null;
}

export interface TrackStats {
  distance_m: number | null;
  moving_s: number | null;
  /** m/s over the moving time. */
  speed_avg: number | null;
  /** m/s, the fastest bucket. */
  speed_max: number | null;
  cadence_avg: number | null;
  cadence_max: number | null;
  elevation_gain_m: number | null;
  elevation_loss_m: number | null;
  elevation_min: number | null;
  elevation_max: number | null;
  power_avg: number | null;
  power_max: number | null;
}

export type TrackSeriesName = "hr" | "speed" | "cadence" | "elevation" | "power" | "distance";

/**
 * A workout's course, as owi's GET /v1/workouts/{id} serves it. Each series has `points`
 * values, one per `step_s` seconds from the start, null where a bucket has none; a series
 * without any value is absent. `route` holds [offset s, east m, north m] from the route's
 * south-west corner: the shape without the place.
 */
export interface WorkoutTrack {
  id: string;
  step_s: number;
  points: number;
  series: Partial<Record<TrackSeriesName, (number | null)[]>>;
  stats: TrackStats;
  splits: TrackSplit[];
  split_m: number | null;
  route: [number, number, number][];
  /** The heart rate the zones are shares of (50, 70 and 85 %); absent from older tracks. */
  max_hr?: number | null;
}

export interface WorkoutDetail {
  timezone: string;
  workout: Workout;
  /** Null until a sync made one, e.g. for a workout only recomputed from older data. */
  track: WorkoutTrack | null;
}

export type SleepStage = "deep" | "rem" | "light" | "awake" | "asleep";

/** One stretch of the sleep stage timeline. ISO 8601, UTC. */
export interface SleepInterval {
  start: string;
  end: string;
  stage: SleepStage;
}

export interface Day {
  /** Local date, YYYY-MM-DD. */
  day: string;
  timezone: string;
  /** False while the day is still running; cumulative values are partial then. */
  complete: boolean;
  steps: number | null;
  steps_source: StepsSource | null;
  distance_m_est: number | null;
  active_minutes_est: number | null;
  activity_kcal_est: number | null;
  basal_kcal: number | null;
  total_kcal_est: number | null;
  /** Selected device value, or fallback estimate, with explicit provenance. */
  distance_m?: number | null;
  distance_m_source?: ValueSource | null;
  active_kcal?: number | null;
  active_kcal_source?: ValueSource | null;
  total_kcal?: number | null;
  total_kcal_source?: ValueSource | null;
  resting_hr?: number | null;
  resting_hr_source?: ValueSource | null;
  hrv_ms?: number | null;
  hrv_kind?: "rmssd" | "sdnn" | null;
  hrv_ms_source?: ValueSource | null;
  hr_resting: number | null;
  hr_avg: number | null;
  hr_max: number | null;
  hr_min: number | null;
  zone_light_min: number | null;
  zone_moderate_min: number | null;
  zone_vigorous_min: number | null;
  /** Main sleep that ended on this day. ISO 8601, UTC. */
  sleep_start: string | null;
  sleep_end: string | null;
  sleep_minutes: number | null;
  sleep_deep_min: number | null;
  sleep_rem_min: number | null;
  sleep_light_min: number | null;
  sleep_awake_min: number | null;
  nap_minutes: number | null;
  workouts: Workout[];
  /** Stage timeline of the main sleep and naps of this day, oldest first. */
  sleep_timeline?: SleepInterval[] | null;
  /** Scores computed by owi for this day; absent until owi has scored it. */
  scores?: DayScores | null;
  /** Numbers the user copied from Samsung Health for this day; absent in older responses. */
  samsung?: Entry | null;
  /**
   * Numbers Samsung Health sent by itself for this day (auto entries); null when it sent none,
   * absent in older responses. owi tunes on them where the user's entry has no number.
   */
  samsung_auto?: SamsungAuto | null;
}

/** What Samsung Health sends by itself: its own sums of the day and the night's Sleep Score. */
export interface SamsungAuto {
  steps: number | null;
  active_kcal: number | null;
  /** The night that ended on this day. */
  sleep_score: number | null;
  /**
   * Samsung's Energy Score assigned to this day (local date of its record). Absent in
   * responses from an owi without it, null when Samsung sent none.
   */
  energy_score?: number | null;
}

/** The seven numbers of a Samsung Health entry, as `PUT /v1/entries/{day}` takes them. */
export interface EntryValues {
  steps: number | null;
  distance_km: number | null;
  active_minutes: number | null;
  active_kcal: number | null;
  total_kcal: number | null;
  /** The night that ended on this day. */
  sleep_score: number | null;
  energy_score: number | null;
}

export type EntryField = keyof EntryValues;

/** One saved entry. Every field null and `saved_at` null means the entry was deleted. */
export interface Entry extends EntryValues {
  day: string;
  /** ISO 8601. */
  saved_at: string | null;
}

/** A score with the parts it was built from. Mirrors owi's score_models.Score. */
export interface Score {
  value: number | null;
  components: Record<string, number | null>;
  /** Why the value is missing or limited, e.g. "too little history" or "estimate". */
  note: string | null;
}

export type CardioLoadStatus = "detraining" | "recovering" | "maintaining" | "productive" | "overreaching";

export interface CardioLoad {
  strain_7d: number | null;
  tolerance_28d: number | null;
  ratio: number | null;
  status: CardioLoadStatus | null;
}

export interface NightSignal {
  level: "green" | "yellow" | "red" | null;
  night_hr: number | null;
  baseline: number | null;
  delta: number | null;
}

/** Mirrors owi's score_models.DayScores; field names follow the API. */
export interface DayScores {
  day: string;
  /** WHOOP-style strain of the day, 0-21. */
  strain: number | null;
  cardio_load: CardioLoad;
  /** Sleep need for the night that follows this day, in minutes. */
  sleep_need_minutes: number | null;
  /** Last night against the need set the day before (WHOOP-style), 0-100. */
  sleep_performance: Score;
  /** Last night, Apple-style, 0-100 (duration 50, bedtime 30, interruptions 20). */
  apple_sleep: Score;
  /** Sleep Regularity Index over 14 days, -100..100. */
  sleep_regularity: number | null;
  /** Approximate Oura-style readiness; includes HRV only when comparable history exists. */
  readiness: Score;
  /** Oura-style activity, 0-100. */
  activity: Score;
  night_signal: NightSignal;
  /** Mean of readiness, sleep performance and activity; capped at 50 on a red night signal. */
  day_score: number | null;
  vo2max: number | null;
  vo2max_uth: number | null;
  /** Estimated body age in years; components are per-metric impacts in years. */
  whoop_age: Score;
  /**
   * Samsung-style Sleep Score of last night, weights tuned on the user's entries. Until there
   * are enough entries: value null, note "learning", components {entries, needed}.
   * Absent in older responses.
   */
  samsung_sleep?: Score | null;
  /** Samsung-style Energy Score of the day, tuned and "learning" like samsung_sleep. */
  energy_score?: Score | null;
}

/** Numbers in the formulas that owi tunes on the entries. */
export interface CalibrationParams {
  stride_m: number | null;
  active_hr_delta: number | null;
  kcal_scale: number | null;
  basal_kcal: number | null;
}

/** What `calibration.quality` measures, keyed like the entry fields they compare against. */
export type QualityTarget =
  | "distance_km"
  | "active_minutes"
  | "active_kcal"
  | "total_kcal"
  | "sleep_score"
  | "energy_score";

/** How far owi's figure is from Samsung's on days the fit has not seen. */
export interface Quality {
  /** Entries behind the figure. */
  n: number;
  /** Mean deviation: percent for estimates, points for scores. */
  error: number | null;
  /** The same deviation of the previous parameters on the same days; null on the first fit. */
  previous_error: number | null;
  unit: "%" | "body";
}

export interface Calibration {
  /** ISO 8601; null before the first fit. */
  fitted_at: string | null;
  /** Days the last fit read: with the user's entry or a number Samsung sent by itself. */
  entries: number;
  params: CalibrationParams;
  defaults: CalibrationParams;
  quality: Partial<Record<QualityTarget, Quality>>;
}

export interface Dataset {
  timezone: string;
  /** Span of everything stored, not of the returned days. */
  first_day: string | null;
  last_day: string | null;
  /** When the results were last recomputed. ISO 8601, UTC. */
  synced_at: string | null;
  /** Timestamp of the newest input measurement; independent of recomputation. */
  latest_measurement_at?: string | null;
  last_compute_success_at?: string | null;
  /** Oldest first. Days without any data are absent. */
  days: Day[];
  /** How owi's estimates are tuned on the entries; absent in older responses. */
  calibration?: Calibration | null;
}
