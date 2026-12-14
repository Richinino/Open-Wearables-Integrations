import { describe, expect, it } from "vitest";
import { demoTrack } from "./demo-track";
import {
  displayRange,
  elapsedTicks,
  fastestSplit,
  formatElapsed,
  formatElapsedTick,
  formatPace,
  formatSpeedKmh,
  paceOf,
  routePointAt,
  scaleBar,
  speedSeries,
  splitPace,
  usesPace,
} from "./track";

describe("pace and speed", () => {
  it("turns metres per second into minutes per kilometre and leaves stops out", () => {
    expect(paceOf(1000 / 300)).toBeCloseTo(5);
    expect(paceOf(0.2)).toBeNull();
    expect(paceOf(null)).toBeNull();
  });

  it("prints pace as minutes and seconds, rounding a full minute up", () => {
    expect(formatPace(4.85)).toBe("4:51");
    expect(formatPace(4.999)).toBe("5:00");
    expect(formatPace(null)).toBe("–");
  });

  it("prints speed in km/h with one decimal", () => {
    expect(formatSpeedKmh(5)).toBe("18,0");
  });

  it("uses pace on foot and speed on a bike", () => {
    expect(usesPace("running")).toBe(true);
    expect(usesPace("walking")).toBe(true);
    expect(usesPace("cycling")).toBe(false);
    const track = demoTrack("w", "cycling", 600, 120, 4000);
    expect(speedSeries(track, "cycling")?.[0]).toBeCloseTo((track.series.speed?.[0] ?? 0) * 3.6);
  });
});

describe("time axis", () => {
  it("prints elapsed time with hours only when needed", () => {
    expect(formatElapsed(425)).toBe("7:05");
    expect(formatElapsed(3750)).toBe("1:02:30");
  });

  it("puts at most six ticks on round minutes", () => {
    expect(elapsedTicks(35 * 60)).toEqual([0, 600, 1200, 1800]);
    expect(elapsedTicks(2.5 * 3600).length).toBeLessThanOrEqual(7);
    expect(formatElapsedTick(5400)).toBe("1 h 30");
    expect(formatElapsedTick(600)).toBe("10 min");
  });
});

describe("display range", () => {
  it("does not let a single outlier stretch the axis", () => {
    const values = [...Array.from({ length: 99 }, () => 5), 40];
    expect(displayRange(values)).toEqual([4, 6]);
  });

  it("is null without any value", () => {
    expect(displayRange([null, null])).toBeNull();
  });
});

describe("splits", () => {
  const splits = [
    { distance_m: 1000, duration_s: 300, hr_avg: 150, cadence_avg: 160, elevation_gain_m: 2, elevation_loss_m: 1 },
    { distance_m: 1000, duration_s: 280, hr_avg: 160, cadence_avg: 165, elevation_gain_m: 0, elevation_loss_m: 0 },
    { distance_m: 300, duration_s: 60, hr_avg: 170, cadence_avg: 170, elevation_gain_m: 0, elevation_loss_m: 0 },
  ];

  it("gives each split its pace, a partial one too", () => {
    expect(splitPace(splits[0])).toBe(5);
    expect(splitPace(splits[2])).toBeCloseTo(3.333, 2);
  });

  it("marks the fastest full split, not a short last one", () => {
    expect(fastestSplit(splits, 1000)).toBe(1);
    expect(fastestSplit(splits.slice(0, 1), 1000)).toBeNull();
  });
});

describe("route", () => {
  it("finds the point nearest a moment and picks a round scale", () => {
    const route: [number, number, number][] = [[0, 0, 0], [10, 5, 5], [20, 10, 10]];
    expect(routePointAt(route, 12)).toEqual([10, 5, 5]);
    expect(routePointAt([], 12)).toBeNull();
    expect(scaleBar(1600)).toBe(500);
  });
});
