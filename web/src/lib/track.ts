// Pure helpers for a workout's track: pace, elapsed time, axis ticks and the shape of a
// series. The detail page draws with them; tests pin them down.

import type { TrackSplit, WorkoutTrack } from "./types";

/** Types whose speed reads as pace (min/km) rather than km/h. */
const ON_FOOT = new Set(["running", "walking", "hiking", "treadmill", "trail_running", "indoor_running"]);
/** Below this a reading is a stop, and its pace would only stretch the axis. */
const MIN_PACE_SPEED = 0.7; // m/s
const CYCLING = new Set(["cycling", "indoor_cycling", "mountain_biking", "road_cycling"]);
/** Zone thresholds as shares of the maximum heart rate, as owi counts zone minutes. */
export const ZONE_SHARES = { light: 0.5, moderate: 0.7, vigorous: 0.85 } as const;

export function usesPace(type: string): boolean {
  return ON_FOOT.has(type);
}

export function isCycling(type: string): boolean {
  return CYCLING.has(type);
}

/** Minutes per kilometre; null for a stop or no reading. */
export function paceOf(speed: number | null | undefined): number | null {
  if (speed === null || speed === undefined || !(speed >= MIN_PACE_SPEED)) return null;
  return 1000 / speed / 60;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** 4:51 from 4.85 minutes. */
export function formatPace(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return "–";
  let whole = Math.floor(minutes);
  let seconds = Math.round((minutes - whole) * 60);
  if (seconds === 60) {
    whole += 1;
    seconds = 0;
  }
  return `${whole}:${pad(seconds)}`;
}

export function formatSpeedKmh(speed: number | null | undefined): string {
  if (speed === null || speed === undefined || !Number.isFinite(speed)) return "–";
  return (speed * 3.6).toLocaleString("sk-SK", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 7:05, 34:10 or 1:02:30 from seconds since the start. */
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

/** Ticks along the time axis, in seconds, on round minutes: at most `max` of them. */
export function elapsedTicks(durationS: number, max = 6): number[] {
  const minutes = durationS / 60;
  const step = [1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 240].find((s) => minutes / s <= max) ?? 360;
  const ticks: number[] = [];
  for (let value = 0; value <= minutes + 1e-9; value += step) ticks.push(value * 60);
  return ticks;
}

/** A tick label for the time axis: 0, 15 min, 1 h, 1 h 30. */
export function formatElapsedTick(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes === 0) return "0";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${pad(rest)}`;
}

/** The value at `quantile` (0-1) of the known values; null without any. */
export function quantile(values: (number | null)[], share: number): number | null {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value)).sort((a, b) => a - b);
  if (known.length === 0) return null;
  const index = Math.min(known.length - 1, Math.max(0, Math.round(share * (known.length - 1))));
  return known[index];
}

/**
 * The value range a chart shows: everything, except that a few outliers (GPS jumps, a
 * stop's pace) may not stretch it. Values outside are drawn at its edge.
 */
export function displayRange(values: (number | null)[], trim = 0.02): [number, number] | null {
  const low = quantile(values, trim);
  const high = quantile(values, 1 - trim);
  if (low === null || high === null) return null;
  if (high - low < 1e-9) return [low - 1, high + 1];
  return [low, high];
}

/**
 * The pace axis: the steady part of the run. Stops and walking breaks would stretch it to
 * twenty minutes per km and flatten the running, so it ends at 1.6 times the median.
 */
export function paceRange(values: (number | null)[]): [number, number] | null {
  const low = quantile(values, 0.02);
  const median = quantile(values, 0.5);
  const high = quantile(values, 0.98);
  if (low === null || median === null || high === null) return null;
  const top = Math.min(high, median * 1.6);
  return top - low < 0.2 ? [low - 0.2, top + 0.2] : [low, top];
}

/** Cadence without the zeros of standing still, which are no cadence. */
export function cadenceSeries(values: (number | null)[] | undefined): (number | null)[] | undefined {
  return values?.map((value) => (value === null || value <= 0 ? null : value));
}

/** The series converted for display: pace (min/km) for walking and running, km/h else. */
export function speedSeries(track: WorkoutTrack, type: string): (number | null)[] | null {
  const speed = track.series.speed;
  if (!speed) return null;
  return usesPace(type) ? speed.map(paceOf) : speed.map((value) => (value === null ? null : value * 3.6));
}

export function hasAny(values: (number | null)[] | undefined): values is (number | null)[] {
  return Boolean(values && values.some((value) => value !== null));
}

/** Pace of one split in minutes per km. */
export function splitPace(split: TrackSplit): number | null {
  if (!(split.distance_m > 0) || !(split.duration_s > 0)) return null;
  return split.duration_s / 60 / (split.distance_m / 1000);
}

/** The index of the fastest full split; null with fewer than two full ones. */
export function fastestSplit(splits: TrackSplit[], splitM: number | null): number | null {
  const full = splits.map((split, index) => ({ index, pace: split.distance_m >= (splitM ?? 1000) - 0.5 ? splitPace(split) : null })).filter((item) => item.pace !== null);
  if (full.length < 2) return null;
  return full.reduce((best, item) => ((item.pace as number) < (best.pace as number) ? item : best)).index;
}

/** The route point nearest to `seconds` after the start. */
export function routePointAt(route: [number, number, number][], seconds: number): [number, number, number] | null {
  if (route.length === 0) return null;
  let best = route[0];
  for (const point of route) {
    if (Math.abs(point[0] - seconds) < Math.abs(best[0] - seconds)) best = point;
  }
  return best;
}

/** A round length for the route's scale bar, about a quarter of `span` metres. */
export function scaleBar(span: number): number {
  const target = span / 4;
  const choices = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000];
  return choices.reduce((best, value) => (Math.abs(value - target) < Math.abs(best - target) ? value : best), choices[0]);
}
