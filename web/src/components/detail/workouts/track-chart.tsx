"use client";

// One series of a workout over its time: a line with a soft area under it, a time axis in
// round minutes and a crosshair shared with the other charts of the page.

import { useId } from "react";
import { niceTicks, useWidth } from "@/components/charts/plot";
import { displayRange, elapsedTicks, formatElapsed, formatElapsedTick } from "@/lib/track";

export interface Band {
  from: number;
  to: number;
  color: string;
  label: string;
}

const AXIS_BAND = 22;
const TOP = 10;
const RIGHT = 8;
const BRIDGE_S = 150;

function clamp(value: number, low: number, high: number) {
  return Math.min(Math.max(value, low), high);
}

export function TrackChart({
  values,
  stepS,
  color,
  label,
  unit,
  formatValue,
  formatTick = formatValue,
  invert = false,
  bands = [],
  floor,
  range: given,
  hint = false,
  active,
  onActive,
  height = 180,
}: {
  values: (number | null)[];
  stepS: number;
  color: string;
  /** Names the series for screen readers and the readout. */
  label: string;
  unit: string;
  formatValue: (value: number) => string;
  formatTick?: (value: number) => string;
  /** Smaller is better and drawn on top, as pace is. */
  invert?: boolean;
  /** Shaded value ranges behind the line, e.g. heart-rate zones. */
  bands?: Band[];
  /** The area fills down to this value instead of the axis bottom (e.g. 0 for power). */
  floor?: number;
  /** The value range to show; by default all values but a few outliers. */
  range?: [number, number] | null;
  /** Says how to read values while nothing is picked. */
  hint?: boolean;
  active: number | null;
  onActive: (index: number | null) => void;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const gradient = useId();
  const count = values.length;
  const range = given ?? displayRange(values) ?? [0, 1];
  const pad = Math.max((range[1] - range[0]) * 0.12, invert ? 0.05 : 1);
  // A series that is never negative gets no axis below zero.
  const bottomValue = range[0] >= 0 ? Math.max(0, range[0] - pad) : range[0] - pad;
  const whole = !invert && range[1] - range[0] >= 4;
  const ticks = whole ? niceTicks(Math.floor(bottomValue), Math.ceil(range[1] + pad), 4) : fineTicks(bottomValue, range[1] + pad);
  const low = Math.min(ticks[0], floor ?? Infinity);
  const high = ticks[ticks.length - 1];
  const tickLabels = ticks.map(formatTick);
  const left = Math.max(...tickLabels.map((text) => text.length), 1) * 6.4 + 12;
  const bottom = height - AXIS_BAND;
  const inner = Math.max(width - left - RIGHT, 0);
  const durationS = count * stepS;
  const x = (index: number) => left + ((index + 0.5) / Math.max(count, 1)) * inner;
  const xAt = (seconds: number) => left + (seconds / Math.max(durationS, 1)) * inner;
  const y = (value: number) => {
    const share = (clamp(value, low, high) - low) / (high - low || 1);
    return invert ? TOP + share * (bottom - TOP) : bottom - share * (bottom - TOP);
  };

  // Readings that come once a minute (detected walks) leave empty buckets between them. A
  // gap up to 1.5 times the series' usual spacing is drawn through; a longer one is a pause
  // or a watch off the wrist and breaks the line.
  const known = values.flatMap((value, index) => (value === null ? [] : [index]));
  const spacing = known.slice(1).map((index, n) => index - known[n]).sort((a, b) => a - b);
  const usual = spacing.length ? spacing[Math.floor(spacing.length / 2)] : 1;
  const bridge = Math.min(Math.max(2, Math.ceil(usual * 1.5)), Math.ceil(BRIDGE_S / stepS));
  const segments: number[][] = [];
  let lastKnown = -Infinity;
  values.forEach((value, index) => {
    if (value === null) return;
    if (index - lastKnown <= bridge && segments.length) segments[segments.length - 1].push(index);
    else segments.push([index]);
    lastKnown = index;
  });
  const base = floor !== undefined ? y(floor) : bottom;
  const line = segments.map((run) => run.map((i, n) => `${n ? "L" : "M"}${x(i)},${y(values[i] as number)}`).join("")).join("");
  const area = segments
    .filter((run) => run.length > 1)
    .map((run) => `M${x(run[0])},${base}` + run.map((i) => `L${x(i)},${y(values[i] as number)}`).join("") + `L${x(run[run.length - 1])},${base}Z`)
    .join("");
  const lonely = segments.filter((run) => run.length === 1).map((run) => run[0]);

  const indexAt = (clientX: number, target: Element) => {
    const offset = clientX - target.getBoundingClientRect().left - left;
    return clamp(Math.floor((offset / (inner || 1)) * count), 0, count - 1);
  };
  const shown = active !== null && active < count ? active : null;
  const activeValue = shown === null ? null : values[shown];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-[18px] items-baseline justify-end gap-3 text-[12px]" aria-live="polite">
        <span className="mono text-ink2">
          {shown === null ? (
            hint && <span className="text-muted">ťukni alebo prejdi po grafe</span>
          ) : (
            <>
              <span className="text-muted">{formatElapsed(shown * stepS)} · </span>
              <span className="font-semibold text-ink">{activeValue === null ? "bez dát" : formatValue(activeValue)}</span>
              {activeValue !== null && <span className="text-muted"> {unit}</span>}
            </>
          )}
        </span>
      </div>
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width > 0 && count > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${label} počas tréningu, od ${formatValue(range[0])} do ${formatValue(range[1])} ${unit}`}
            tabIndex={0}
            className="block touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-[8px]"
            onPointerDown={(event) => onActive(indexAt(event.clientX, event.currentTarget))}
            onPointerMove={(event) => {
              if (event.pointerType !== "touch" || event.buttons > 0) onActive(indexAt(event.clientX, event.currentTarget));
            }}
            onPointerLeave={(event) => {
              if (event.pointerType !== "touch") onActive(null);
            }}
            onKeyDown={(event) => {
              const jump = Math.max(1, Math.round(count / 40));
              if (event.key === "ArrowRight") onActive(clamp((shown ?? -1) + jump, 0, count - 1));
              else if (event.key === "ArrowLeft") onActive(clamp((shown ?? count) - jump, 0, count - 1));
              else if (event.key === "Escape") onActive(null);
              else return;
              event.preventDefault();
            }}
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {bands.map((band) => {
              const top = Math.min(y(band.from), y(band.to));
              const size = Math.abs(y(band.to) - y(band.from));
              if (size < 1) return null;
              return (
                <g key={band.label}>
                  <rect x={left} y={top} width={inner} height={size} fill={band.color} />
                  <text x={left + inner - 4} y={top + 11} textAnchor="end" className="chart-label" style={{ fontSize: 10, opacity: 0.8 }}>
                    {band.label}
                  </text>
                </g>
              );
            })}
            {ticks.map((tick, index) => (
              <g key={tick}>
                <line x1={left} x2={left + inner} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
                <text x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="chart-label">
                  {tickLabels[index]}
                </text>
              </g>
            ))}
            {elapsedTicks(durationS).map((seconds) => (
              <text key={seconds} x={clamp(xAt(seconds), left + 8, left + inner - 16)} y={height - 6} textAnchor="middle" className="chart-label">
                {formatElapsedTick(seconds)}
              </text>
            ))}
            <path d={area} fill={`url(#${gradient})`} />
            <path className="draw-line" d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {lonely.map((index) => (
              <circle key={index} cx={x(index)} cy={y(values[index] as number)} r={2.5} fill={color} />
            ))}
            {shown !== null && (
              <g pointerEvents="none">
                <line x1={x(shown)} x2={x(shown)} y1={TOP} y2={bottom} stroke="var(--ink2)" strokeWidth={1} strokeDasharray="3 3" />
                {activeValue !== null && <circle cx={x(shown)} cy={y(activeValue)} r={4.5} fill={color} stroke="var(--surface)" strokeWidth={2} />}
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

/** Ticks for a narrow range with fractions, e.g. pace between 4.6 and 5.4 min/km. */
function fineTicks(low: number, high: number): number[] {
  const span = high - low;
  const step = [0.1, 0.25, 0.5, 1, 2, 5].find((s) => span / s <= 6) ?? 10;
  const first = Math.floor(low / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= high + step * 0.999; value += step) ticks.push(Math.round(value * 1000) / 1000);
  return ticks;
}
