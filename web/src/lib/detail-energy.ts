// Calculations behind the energy detail (/pripravenost): the two scores it can show, the
// Samsung one as its own number, owi's estimate or nothing, and the comparison of the two
// over a period. Pure functions; null and absent days mean "no data" and are never counted
// as zero. Texts are Slovak.

import { addDays, dateRange } from "./dates";
import { average, indexByDay } from "./metrics";
import { learningText } from "./samsung";
import { scoreValue } from "./scores";
import type { Day, Score } from "./types";

function isNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// ---------------------------------------------------------------------------------------
// The two kinds

export type EnergyKind = "readiness" | "samsung";

/** localStorage key of the viewer's choice between the two. */
export const ENERGY_KIND_KEY = "zdravie-energy-score";

export interface EnergyKindInfo {
  kind: EnergyKind;
  label: string;
  /** Text of the switch option. */
  option: string;
  vendor: string;
}

export const ENERGY_KINDS: Record<EnergyKind, EnergyKindInfo> = {
  readiness: { kind: "readiness", label: "Readiness", option: "Readiness", vendor: "Oura" },
  samsung: { kind: "samsung", label: "Samsung Energy Score", option: "Samsung", vendor: "Samsung" },
};

export function isEnergyKind(value: unknown): value is EnergyKind {
  return value === "readiness" || value === "samsung";
}

// ---------------------------------------------------------------------------------------
// Samsung's number for a day

/** Where the Samsung value of a day comes from. */
export type EnergySource = "samsung" | "estimate" | "none";

export interface DayEnergy {
  /** The number shown for the day, null without one. */
  value: number | null;
  source: EnergySource;
  /** owi's own estimate of the day, also next to Samsung's number; null while it learns. */
  estimate: number | null;
  /** owi's score with its parts and note. */
  score: Score | null;
  /** Why there is no value ("učí sa, chýba ešte 4 zápisy"); null when there is one. */
  reason: string | null;
}

/**
 * The Samsung Energy Score of a day: the number Samsung sent when it did, else owi's
 * estimate (≈), else nothing with the reason.
 */
export function samsungEnergy(day: Day | null | undefined): DayEnergy {
  const score = day?.scores?.energy_score ?? null;
  const estimate = scoreValue(score);
  const sent = day?.samsung_auto?.energy_score;
  if (isNumber(sent)) return { value: sent, source: "samsung", estimate, score, reason: null };
  if (estimate !== null) return { value: estimate, source: "estimate", estimate, score, reason: null };
  return { value: null, source: "none", estimate: null, score, reason: learningText(score) ?? "zatiaľ bez skóre" };
}

/** owi's Readiness of a day, null without one. */
export function readinessValue(day: Day | null | undefined): number | null {
  return scoreValue(day?.scores?.readiness);
}

// ---------------------------------------------------------------------------------------
// Comparison

/** Fewest days with both values for a correlation. */
export const MIN_CORRELATION_DAYS = 5;

export interface ComparePoint {
  day: string;
  readiness: number | null;
  /** The Samsung value shown for the day: its own number, else owi's estimate. */
  samsung: number | null;
  source: EnergySource;
}

/** One point per calendar day of the `length` days ending at `last`, days owi lacks included. */
export function comparisonSeries(days: Day[], last: string, length: number): ComparePoint[] {
  const byDay = indexByDay(days);
  return dateRange(addDays(last, -(length - 1)), last).map((day) => {
    const found = byDay.get(day);
    const energy = samsungEnergy(found);
    return { day, readiness: readinessValue(found), samsung: energy.value, source: energy.source };
  });
}

export interface Comparison {
  /** Days with both values. */
  days: number;
  /** Mean of Samsung − Readiness; positive when Samsung is higher. */
  meanDifference: number | null;
  /** Mean absolute difference. */
  mae: number | null;
  /** Pearson correlation; null with fewer than MIN_CORRELATION_DAYS days or a flat series. */
  correlation: number | null;
}

/** Pearson correlation of two equally long series; null for fewer than 2 or a flat one. */
export function pearson(xs: readonly number[], ys: readonly number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / n;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (let index = 0; index < n; index++) {
    const dx = xs[index] - meanX;
    const dy = ys[index] - meanY;
    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }
  if (varianceX === 0 || varianceY === 0) return null;
  return Math.max(-1, Math.min(1, covariance / Math.sqrt(varianceX * varianceY)));
}

/**
 * Samsung against Readiness on the days that have both values. With `onlySent` (the
 * default) a day counts only when Samsung sent its own number, so the comparison is between
 * two different methods, not between owi's two estimates.
 */
export function compare(points: readonly ComparePoint[], onlySent: boolean = true): Comparison {
  const both = points.filter(
    (point): point is ComparePoint & { readiness: number; samsung: number } =>
      isNumber(point.readiness) && isNumber(point.samsung) && (!onlySent || point.source === "samsung"),
  );
  if (both.length === 0) return { days: 0, meanDifference: null, mae: null, correlation: null };
  const differences = both.map((point) => point.samsung - point.readiness);
  return {
    days: both.length,
    meanDifference: average(differences),
    mae: average(differences.map(Math.abs)),
    correlation:
      both.length < MIN_CORRELATION_DAYS ? null : pearson(both.map((point) => point.readiness), both.map((point) => point.samsung)),
  };
}

/** The summary of the `length` days ending at `last`. */
export function comparePeriod(days: Day[], last: string, length: number, onlySent: boolean = true): Comparison {
  return compare(comparisonSeries(days, last, length), onlySent);
}
