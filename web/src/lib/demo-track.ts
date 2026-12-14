// Synthetic workout tracks for the local demo. Nothing here is real data: a smooth
// warm-up, steady part and finish, and a route that is a wobbly loop.

import type { Dataset, TrackSplit, WorkoutDetail, WorkoutTrack } from "./types";

const MAX_POINTS = 720;
const STEPS = [5, 10, 15, 20, 30, 60, 120, 300];
const CYCLING = new Set(["cycling", "indoor_cycling", "mountain_biking", "road_cycling"]);
const ON_FOOT = new Set(["running", "walking", "hiking", "treadmill"]);

function round(value: number, digits = 0): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

export function demoTrack(id: string, type: string, durationS: number, hrAvg: number | null, distanceM: number | null): WorkoutTrack {
  const step = STEPS.find((s) => durationS / s <= MAX_POINTS) ?? Math.ceil(durationS / MAX_POINTS);
  const points = Math.max(1, Math.ceil(durationS / step));
  const wave = (i: number, period: number) => Math.sin((i / points) * Math.PI * period);
  const ramp = (i: number) => Math.min(1, (i * step) / 300);
  const hr = hrAvg === null ? undefined : Array.from({ length: points }, (_, i) => round(hrAvg - 25 + 25 * ramp(i) + 6 * wave(i, 3) + 3 * wave(i, 17)));
  const meanSpeed = distanceM ? distanceM / durationS : null;
  const speed = meanSpeed === null ? undefined : Array.from({ length: points }, (_, i) => round(meanSpeed * (0.85 + 0.15 * ramp(i)) * (1 + 0.08 * wave(i, 5) + 0.04 * wave(i, 23)), 2));
  const elevation = meanSpeed === null ? undefined : Array.from({ length: points }, (_, i) => round(140 + 12 * wave(i, 2) + 3 * wave(i, 9), 1));
  const cadence = ON_FOOT.has(type) || CYCLING.has(type) ? Array.from({ length: points }, (_, i) => round((CYCLING.has(type) ? 82 : type === "running" ? 164 : 112) + 4 * wave(i, 7))) : undefined;
  let covered = 0;
  const distance = speed?.map((value) => (covered += (value ?? 0) * step, round(covered, 1)));
  const scale = distance && distanceM ? distanceM / covered : 1;
  const scaled = distance?.map((value) => round((value ?? 0) * scale, 1));

  const splitM = CYCLING.has(type) ? 5000 : 1000;
  const splits: TrackSplit[] = [];
  if (scaled && distanceM) {
    let from = 0;
    for (let km = splitM; km - splitM < distanceM; km += splitM) {
      const last = scaled.findIndex((value) => value >= Math.min(km, distanceM));
      const to = last < 0 ? points - 1 : last;
      const part = Math.min(km, distanceM) - (km - splitM);
      if (part < splitM * 0.05) break;
      const slice = (series: (number | null)[] | undefined) => (series ?? []).slice(from, to + 1).filter((v): v is number => v !== null);
      const mean = (values: number[]) => (values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null);
      const heights = slice(elevation);
      splits.push({
        distance_m: round(part, 1),
        duration_s: (to - from + 1) * step,
        hr_avg: mean(slice(hr)),
        cadence_avg: mean(slice(cadence)),
        elevation_gain_m: heights.length ? round(Math.max(0, heights[heights.length - 1] - heights[0]), 1) : null,
        elevation_loss_m: heights.length ? round(Math.max(0, heights[0] - heights[heights.length - 1]), 1) : null,
      });
      from = to + 1;
    }
  }

  const radius = distanceM ? distanceM / (2 * Math.PI) : 0;
  const route: [number, number, number][] = distanceM && ON_FOOT.has(type) || (distanceM && CYCLING.has(type))
    ? Array.from({ length: Math.min(points, 600) }, (_, i) => {
        const share = i / (Math.min(points, 600) - 1);
        const angle = share * Math.PI * 2;
        const wobble = 1 + 0.12 * Math.sin(angle * 5);
        return [round(share * durationS), round(radius * (1 + Math.cos(angle) * wobble), 1), round(radius * 0.7 * (1 + Math.sin(angle) * wobble), 1)];
      })
    : [];

  const series: WorkoutTrack["series"] = {};
  if (hr) series.hr = hr;
  if (speed) series.speed = speed;
  if (cadence) series.cadence = cadence;
  if (elevation) series.elevation = elevation;
  if (scaled) series.distance = scaled;
  const known = (values?: (number | null)[]) => (values ?? []).filter((v): v is number => v !== null);
  const top = (values?: (number | null)[]) => (known(values).length ? Math.max(...known(values)) : null);
  const bottom = (values?: (number | null)[]) => (known(values).length ? Math.min(...known(values)) : null);
  return {
    id,
    step_s: step,
    points,
    series,
    stats: {
      distance_m: distanceM,
      moving_s: meanSpeed === null ? null : durationS,
      speed_avg: meanSpeed === null ? null : round(meanSpeed, 2),
      speed_max: top(speed),
      cadence_avg: cadence ? round(known(cadence).reduce((a, b) => a + b, 0) / cadence.length) : null,
      cadence_max: top(cadence),
      elevation_gain_m: elevation ? 34 : null,
      elevation_loss_m: elevation ? 33 : null,
      elevation_min: bottom(elevation),
      elevation_max: top(elevation),
      power_avg: null,
      power_max: null,
    },
    splits,
    split_m: splits.length ? splitM : null,
    route,
    max_hr: 190,
  };
}

export function demoWorkoutDetail(dataset: Dataset, id: string): WorkoutDetail | null {
  const workout = dataset.days.flatMap((day) => day.workouts).find((item) => item.id === id);
  if (!workout) return null;
  return {
    timezone: dataset.timezone,
    workout,
    track: demoTrack(workout.id, workout.type, workout.duration_s, workout.hr_avg, workout.distance_m),
  };
}
