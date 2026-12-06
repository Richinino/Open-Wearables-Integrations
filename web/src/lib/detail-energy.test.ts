import { describe, expect, it } from "vitest";
import {
  compare,
  comparePeriod,
  comparisonSeries,
  isEnergyKind,
  MIN_CORRELATION_DAYS,
  pearson,
  readinessValue,
  samsungEnergy,
  type ComparePoint,
} from "./detail-energy";
import { makeDay, makeScore, makeScores } from "./test-fixtures";
import type { Day } from "./types";

const auto = (energy: number | null | undefined) => ({ steps: null, active_kcal: null, sleep_score: null, energy_score: energy });

function day(key: string, values: { readiness?: number | null; estimate?: number | null; sent?: number | null; note?: string | null; components?: Record<string, number | null> }): Day {
  return makeDay(key, {
    scores: makeScores(key, {
      readiness: makeScore(values.readiness ?? null),
      energy_score: makeScore(values.estimate ?? null, values.components ?? {}, values.note ?? null),
    }),
    samsung_auto: values.sent === undefined ? null : auto(values.sent),
  });
}

describe("samsungEnergy", () => {
  it("takes the number Samsung sent, and keeps owi's estimate beside it", () => {
    const result = samsungEnergy(day("2026-10-15", { sent: 72, estimate: 65 }));
    expect(result).toMatchObject({ value: 72, source: "samsung", estimate: 65, reason: null });
  });

  it("falls back to owi's estimate", () => {
    expect(samsungEnergy(day("2026-10-15", { estimate: 65 }))).toMatchObject({ value: 65, source: "estimate" });
    expect(samsungEnergy(day("2026-10-15", { estimate: 65, sent: null }))).toMatchObject({ value: 65, source: "estimate" });
  });

  it("says why there is nothing: learning with the missing entries", () => {
    const learning = day("2026-10-15", { note: "learning", components: { entries: 6, needed: 10 } });
    expect(samsungEnergy(learning)).toMatchObject({ value: null, source: "none", reason: "učí sa, chýbajú ešte 4 zápisy" });
  });

  it("says why there is nothing without a score at all", () => {
    expect(samsungEnergy(makeDay("2026-10-15"))).toMatchObject({ value: null, source: "none", reason: "zatiaľ bez skóre" });
    expect(samsungEnergy(null).value).toBeNull();
  });

  it("ignores a non-finite number from an older response", () => {
    expect(samsungEnergy(day("2026-10-15", { sent: Number.NaN, estimate: 60 }))).toMatchObject({ value: 60, source: "estimate" });
  });
});

describe("readinessValue and isEnergyKind", () => {
  it("reads owi's Readiness", () => {
    expect(readinessValue(day("2026-10-15", { readiness: 81 }))).toBe(81);
    expect(readinessValue(makeDay("2026-10-15"))).toBeNull();
  });

  it("accepts only the two kinds", () => {
    expect(isEnergyKind("readiness")).toBe(true);
    expect(isEnergyKind("samsung")).toBe(true);
    expect(isEnergyKind("apple")).toBe(false);
    expect(isEnergyKind(null)).toBe(false);
  });
});

describe("pearson", () => {
  it("is 1 for a straight rise and -1 for a straight fall", () => {
    expect(pearson([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1, 10);
    expect(pearson([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1, 10);
  });

  it("matches a known value", () => {
    // Hand-computed: covariance 6, variances 10 and 5.2 -> 6 / sqrt(52)
    expect(pearson([1, 2, 3, 4, 5], [2, 1, 4, 3, 5])).toBeCloseTo(0.8, 10);
  });

  it("is null for a flat series or too few points", () => {
    expect(pearson([1, 2, 3], [5, 5, 5])).toBeNull();
    expect(pearson([1], [1])).toBeNull();
    expect(pearson([], [])).toBeNull();
  });
});

function point(key: string, readiness: number | null, samsung: number | null, source: ComparePoint["source"] = "samsung"): ComparePoint {
  return { day: key, readiness, samsung, source };
}

describe("compare", () => {
  it("counts only days with both values and gives mean difference, MAE and correlation", () => {
    const points = [
      point("d1", 70, 74),
      point("d2", 80, 78),
      point("d3", 60, 66),
      point("d4", 90, 88),
      point("d5", 50, 55),
      point("d6", null, 80), // no readiness
      point("d7", 70, null), // no Samsung value
    ];
    const result = compare(points);
    expect(result.days).toBe(5);
    expect(result.meanDifference).toBeCloseTo((4 - 2 + 6 - 2 + 5) / 5, 10);
    expect(result.mae).toBeCloseTo((4 + 2 + 6 + 2 + 5) / 5, 10);
    expect(result.correlation).toBeGreaterThan(0.95);
  });

  it("gives a negative mean difference when Samsung is lower, but a positive MAE", () => {
    const result = compare([point("d1", 80, 70), point("d2", 60, 55)]);
    expect(result.meanDifference).toBe(-7.5);
    expect(result.mae).toBe(7.5);
  });

  it("leaves the correlation null below five days and computes it from five", () => {
    const four = [1, 2, 3, 4].map((n) => point(`d${n}`, 50 + n * 5, 40 + n * 6));
    expect(MIN_CORRELATION_DAYS).toBe(5);
    expect(compare(four)).toMatchObject({ days: 4, correlation: null });
    expect(compare(four).mae).not.toBeNull();
    const five = [1, 2, 3, 4, 5].map((n) => point(`d${n}`, 50 + n * 5, 40 + n * 6));
    expect(compare(five).correlation).toBeCloseTo(1, 10);
  });

  it("is all null without a common day", () => {
    expect(compare([])).toEqual({ days: 0, meanDifference: null, mae: null, correlation: null });
    expect(compare([point("d1", 70, null), point("d2", null, 70)]).days).toBe(0);
  });

  it("leaves owi's own estimates out unless asked", () => {
    const points = [point("d1", 70, 74, "samsung"), point("d2", 70, 60, "estimate")];
    expect(compare(points).days).toBe(1);
    expect(compare(points, false).days).toBe(2);
    expect(compare(points, false).meanDifference).toBe(-3);
  });

  it("gives a null correlation for a flat series", () => {
    const flat = [1, 2, 3, 4, 5].map((n) => point(`d${n}`, 70, 50 + n));
    expect(compare(flat).correlation).toBeNull();
  });
});

describe("comparisonSeries and comparePeriod", () => {
  const days = [
    day("2026-10-10", { readiness: 70, sent: 74 }),
    day("2026-10-11", { readiness: 80, estimate: 78 }),
    day("2026-10-13", { readiness: 60, sent: 66 }),
  ];

  it("has one point per calendar day, gaps included, ending at the last day", () => {
    const series = comparisonSeries(days, "2026-10-13", 4);
    expect(series.map((item) => item.day)).toEqual(["2026-10-10", "2026-10-11", "2026-10-12", "2026-10-13"]);
    expect(series.map((item) => item.samsung)).toEqual([74, 78, null, 66]);
    expect(series.map((item) => item.source)).toEqual(["samsung", "estimate", "none", "samsung"]);
    expect(series[2].readiness).toBeNull();
  });

  it("summarises a window and leaves out days before it", () => {
    expect(comparePeriod(days, "2026-10-13", 4)).toMatchObject({ days: 2, meanDifference: 5, mae: 5 });
    expect(comparePeriod(days, "2026-10-13", 1)).toMatchObject({ days: 1, meanDifference: 6 });
    expect(comparePeriod(days, "2026-10-13", 4, false).days).toBe(3);
  });
});
