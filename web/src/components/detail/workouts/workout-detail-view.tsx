"use client";

// One workout in full: the summary, heart rate over time with its zones, pace or speed,
// elevation, cadence and power, the route's shape and the splits. The charts share one
// crosshair, and the route shows where the crosshair is.

import { useState } from "react";
import { capitalize, riseStyle, RoundNav, VendorLine, VENDOR } from "@/components/detail/shared-b/parts";
import { ROUTES } from "@/components/shell/nav";
import { EmptyState } from "@/components/ui/parts";
import { mix, TileShell, ZoneBar } from "@/components/ui/tile";
import { approx, DASH, formatClock, formatDayLong, formatDistance, formatDuration, formatInt, workoutLabel } from "@/lib/format";
import { formatStrain } from "@/lib/scores";
import {
  fastestSplit,
  formatElapsed,
  formatPace,
  formatSpeedKmh,
  hasAny,
  isCycling,
  cadenceSeries,
  paceOf,
  paceRange,
  speedSeries,
  splitPace,
  usesPace,
  ZONE_SHARES,
} from "@/lib/track";
import type { Workout, WorkoutTrack } from "@/lib/types";
import { useWorkout } from "@/lib/use-workout";
import { type Band, TrackChart } from "./track-chart";
import { RouteShape } from "./route-shape";

function BackArrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M13 8H3.5M7.5 4 3.5 8l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Stat({ label, value, unit, note, index }: { label: string; value: string; unit?: string; note?: string; index: number }) {
  return (
    <TileShell radius={24} className="rise gap-2 p-[18px] sm:p-[22px]" style={riseStyle(index)}>
      <span className="text-[12px] text-ink2">{label}</span>
      <span className="flex items-baseline gap-1.5">
        <span className="figure-sm text-[24px] whitespace-nowrap sm:text-[28px]">{value}</span>
        {unit && <span className="text-[13px] text-ink2">{unit}</span>}
      </span>
      {note && <span className="text-[12px] text-muted">{note}</span>}
    </TileShell>
  );
}

function ChartTile({ title, note, index, children }: { title: string; note?: string; index: number; children: React.ReactNode }) {
  return (
    <TileShell className="rise gap-3 p-5 sm:p-7" style={riseStyle(index)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="eyebrow">{title}</h2>
        {note && <span className="text-[13px] text-ink2">{note}</span>}
      </div>
      {children}
    </TileShell>
  );
}

function zoneBands(maxHr: number | null | undefined): Band[] {
  if (!maxHr) return [];
  return [
    { from: maxHr * ZONE_SHARES.light, to: maxHr * ZONE_SHARES.moderate, color: mix("var(--accent)", 10), label: "ľahká" },
    { from: maxHr * ZONE_SHARES.moderate, to: maxHr * ZONE_SHARES.vigorous, color: mix("var(--accent)", 18), label: "stredná" },
    { from: maxHr * ZONE_SHARES.vigorous, to: maxHr * 1.2, color: mix("var(--accent)", 28), label: "vysoká" },
  ];
}

function Summary({ workout, track }: { workout: Workout; track: WorkoutTrack | null }) {
  const stats = track?.stats;
  // The watch's own distance; the track's only when the workout has none.
  const distance = workout.distance_m ?? stats?.distance_m;
  const pace = usesPace(workout.type);
  const avgSpeed = stats?.speed_avg ?? (distance && workout.duration_s ? distance / workout.duration_s : null);
  const tiles: { label: string; value: string; unit?: string; note?: string }[] = [];
  if (distance) tiles.push({ label: "Vzdialenosť", value: formatDistance(distance) });
  if (avgSpeed) {
    tiles.push(
      pace
        ? { label: "Tempo ø", value: formatPace(paceOf(avgSpeed)), unit: "/km", note: stats?.speed_max ? `najrýchlejšie ${formatPace(paceOf(stats.speed_max))} /km` : undefined }
        : { label: "Rýchlosť ø", value: formatSpeedKmh(avgSpeed), unit: "km/h", note: stats?.speed_max ? `max ${formatSpeedKmh(stats.speed_max)} km/h` : undefined },
    );
  }
  if (workout.hr_avg !== null) tiles.push({ label: "Tep ø", value: formatInt(workout.hr_avg), unit: "bpm", note: `max ${formatInt(workout.hr_max)} · min ${formatInt(workout.hr_min)}` });
  if (workout.kcal_est !== null) tiles.push({ label: "Kalórie", value: approx(formatInt(workout.kcal_est)), unit: "kcal", note: "odhad z tepu" });
  if (stats?.elevation_gain_m !== null && stats?.elevation_gain_m !== undefined) {
    tiles.push({ label: "Stúpanie", value: formatInt(stats.elevation_gain_m), unit: "m", note: `klesanie ${formatInt(stats.elevation_loss_m)} m · ${formatInt(stats.elevation_min)}–${formatInt(stats.elevation_max)} m n. m.` });
  }
  if (stats?.cadence_avg) tiles.push({ label: "Kadencia ø", value: formatInt(stats.cadence_avg), unit: isCycling(workout.type) ? "ot/min" : "kr/min", note: stats.cadence_max ? `max ${formatInt(stats.cadence_max)}` : undefined });
  if (stats?.power_avg) tiles.push({ label: "Výkon ø", value: formatInt(stats.power_avg), unit: "W", note: stats.power_max ? `max ${formatInt(stats.power_max)} W` : undefined });
  if (stats?.moving_s) tiles.push({ label: "Čas v pohybe", value: formatElapsed(stats.moving_s), note: `z ${formatElapsed(workout.duration_s)}` });
  tiles.push({ label: "Strain", value: formatStrain(workout.strain), note: "0–21" });

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-[18px] lg:grid-cols-4">
      {tiles.map((tile, index) => (
        <Stat key={tile.label} index={index + 1} {...tile} />
      ))}
    </div>
  );
}

function Splits({ track, type }: { track: WorkoutTrack; type: string }) {
  const pace = !isCycling(type);
  const fastest = fastestSplit(track.splits, track.split_m);
  const paces = track.splits.map(splitPace).filter((value): value is number => value !== null);
  const slowest = Math.max(...paces);
  const quickest = Math.min(...paces);
  const unit = (track.split_m ?? 1000) / 1000;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="mono text-left text-[10.5px] tracking-[0.08em] text-muted uppercase">
            <th className="pb-2 font-normal">Km</th>
            <th className="pb-2 font-normal">{pace ? "Tempo" : "Rýchlosť"}</th>
            <th className="hidden w-[38%] pb-2 font-normal sm:table-cell" aria-hidden="true" />
            <th className="pb-2 pl-3 text-right font-normal whitespace-nowrap">Tep ø</th>
            <th className="pb-2 pl-3 text-right font-normal whitespace-nowrap">↑ / ↓ m</th>
          </tr>
        </thead>
        <tbody>
          {track.splits.map((split, index) => {
            const value = splitPace(split);
            // Longer bar = faster; the slowest split still shows a sliver.
            const share = value === null || slowest === quickest ? 1 : 0.25 + (0.75 * (slowest - value)) / (slowest - quickest);
            const through = Math.round((index * unit + split.distance_m / 1000) * 100) / 100;
            return (
              <tr key={index} className="border-t border-line">
                <td className="mono py-2 pr-3 whitespace-nowrap text-ink2">{split.distance_m >= (track.split_m ?? 1000) - 0.5 ? through : through.toLocaleString("sk-SK")}</td>
                <td className="py-2 pr-3 font-semibold whitespace-nowrap tabular">
                  {pace ? formatPace(value) : formatSpeedKmh(value ? 1000 / (value * 60) : null)}
                  {index === fastest && <span className="mono ml-1.5 text-[10.5px] font-normal text-good-ink">najrýchlejší</span>}
                </td>
                <td className="hidden py-2 pr-3 sm:table-cell">
                  <div className="h-2 rounded-full" style={{ width: `${share * 100}%`, background: index === fastest ? "var(--accent)" : mix("var(--accent)", 55) }} />
                </td>
                <td className="mono py-2 pl-3 text-right whitespace-nowrap">{formatInt(split.hr_avg)}</td>
                <td className="mono py-2 pl-3 text-right whitespace-nowrap text-ink2">
                  {split.elevation_gain_m === null ? DASH : `${formatInt(split.elevation_gain_m)} / ${formatInt(split.elevation_loss_m)}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Detail({ workout, track, timeZone }: { workout: Workout; track: WorkoutTrack | null; timeZone: string }) {
  const [active, setActive] = useState<number | null>(null);
  const pace = usesPace(workout.type);
  const speed = track ? speedSeries(track, workout.type) : null;
  const series = track?.series ?? {};
  const charts = track !== null && Object.keys(series).length > 0;
  let tile = 6;

  return (
    <>
      <div className="rise flex flex-wrap items-end justify-between gap-4 px-1">
        <div className="min-w-0">
          <p className="eyebrow">
            Tréning · {capitalize(formatDayLong(workout.day))} · {formatClock(workout.start, timeZone)}–{formatClock(workout.end, timeZone)}
          </p>
          <h1 className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="figure text-[clamp(40px,5vw,64px)] leading-[1.02]">{workoutLabel(workout.type)}</span>
            <span className="text-[17px] font-medium text-ink2">{formatDuration(workout.duration_s / 60)}</span>
          </h1>
        </div>
        <div className="flex gap-2">
          <RoundNav label="Späť na tréningy" href={ROUTES.workouts} transitionTypes={["nav-back"]}>
            <BackArrow />
          </RoundNav>
          <RoundNav label="Otvoriť deň" href={ROUTES.day(workout.day)}>
            <span className="text-[11px] font-semibold">Deň</span>
          </RoundNav>
        </div>
      </div>

      <Summary workout={workout} track={track} />

      {workout.zone_light_min !== null && (
        <TileShell className="rise gap-3 p-5 sm:p-6" style={riseStyle(5)}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="eyebrow">Intenzita · minúty v zónach</h2>
            <span className="mono text-[12px] text-ink2">
              ľahká {workout.zone_light_min} · stredná {workout.zone_moderate_min} · vysoká {workout.zone_vigorous_min} min
            </span>
          </div>
          <ZoneBar
            light={workout.zone_light_min}
            moderate={workout.zone_moderate_min}
            vigorous={workout.zone_vigorous_min}
            height={10}
            label={`Intenzita: ľahká ${workout.zone_light_min} min, stredná ${workout.zone_moderate_min} min, vysoká ${workout.zone_vigorous_min} min`}
          />
        </TileShell>
      )}

      {!charts && (
        <EmptyState title={track === null ? "Priebeh ešte nie je spracovaný" : "K tréningu neprišiel priebeh"}>
          {track === null
            ? "owi priebeh tréningu (tep, tempo, trasa) spracuje pri najbližšej synchronizácii tohto dňa."
            : "Hodinky k tomuto tréningu neposlali tep ani rýchlosť po sekundách, preto tu je len súhrn."}
        </EmptyState>
      )}

      {charts && track && (
        <div className="grid gap-[18px] lg:grid-cols-2">
          {hasAny(series.hr) && (
            <div className="lg:col-span-2">
              <ChartTile title="Tep" note={track.max_hr ? `zóny z max. tepu ${formatInt(track.max_hr)} bpm` : undefined} index={tile++}>
                <TrackChart values={series.hr} stepS={track.step_s} color="var(--heart)" label="Tep" unit="bpm" formatValue={(v) => formatInt(v)} bands={zoneBands(track.max_hr)} hint active={active} onActive={setActive} height={220} />
              </ChartTile>
            </div>
          )}
          {speed && hasAny(speed) && (
            <div className="lg:col-span-2">
              <ChartTile title={pace ? "Tempo" : "Rýchlosť"} note={pace ? "min/km, rýchlejšie je hore" : "km/h"} index={tile++}>
                {pace ? (
                  <TrackChart values={speed} stepS={track.step_s} color="var(--accent)" label="Tempo" unit="/km" formatValue={formatPace} invert range={paceRange(speed)} active={active} onActive={setActive} height={200} />
                ) : (
                  <TrackChart values={speed} stepS={track.step_s} color="var(--accent)" label="Rýchlosť" unit="km/h" formatValue={(v) => formatInt(v)} active={active} onActive={setActive} height={200} />
                )}
              </ChartTile>
            </div>
          )}
          {hasAny(series.elevation) && (
            <ChartTile title="Nadmorská výška" note="m n. m." index={tile++}>
              <TrackChart values={series.elevation} stepS={track.step_s} color="var(--rem)" label="Výška" unit="m" formatValue={(v) => formatInt(v)} active={active} onActive={setActive} height={170} />
            </ChartTile>
          )}
          {hasAny(cadenceSeries(series.cadence)) && (
            <ChartTile title="Kadencia" note={isCycling(workout.type) ? "otáčky za minútu" : "kroky za minútu"} index={tile++}>
              <TrackChart values={cadenceSeries(series.cadence) ?? []} stepS={track.step_s} color="var(--sleep)" label="Kadencia" unit={isCycling(workout.type) ? "ot/min" : "kr/min"} formatValue={(v) => formatInt(v)} active={active} onActive={setActive} height={170} />
            </ChartTile>
          )}
          {hasAny(series.power) && (
            <ChartTile title="Výkon" note="W" index={tile++}>
              <TrackChart values={series.power} stepS={track.step_s} color="var(--deep)" label="Výkon" unit="W" formatValue={(v) => formatInt(v)} floor={0} active={active} onActive={setActive} height={170} />
            </ChartTile>
          )}
        </div>
      )}

      {track && (track.route.length > 1 || track.splits.length > 0) && (
        <div className="grid gap-[18px] lg:grid-cols-2">
          {track.route.length > 1 && (
            <ChartTile title="Trasa" note="tvar bez mapy, sever hore" index={tile++}>
              <RouteShape route={track.route} stepS={track.step_s} active={active} />
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink2">
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-good" />štart</span>
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-ink" />cieľ</span>
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-heart" />miesto z grafu</span>
              </div>
            </ChartTile>
          )}
          {track.splits.length > 0 && (
            <ChartTile title={`Medzičasy · po ${formatDistance(track.split_m ?? 1000)}`} index={tile++}>
              <Splits track={track} type={workout.type} />
            </ChartTile>
          )}
        </div>
      )}

      <VendorLine>{VENDOR.strain} · priebeh z hodiniek, po {track?.step_s ?? 5} s priemeroch · kalórie sú odhad owi</VendorLine>
    </>
  );
}

export function WorkoutDetailView({ id }: { id: string }) {
  const { detail, error } = useWorkout(id);
  if (detail === undefined) {
    if (error) {
      return <EmptyState title="Tréning sa teraz nedá načítať">Zdroj dát je vypnutý alebo sa k nemu nedá pripojiť. Skús to o chvíľu znova.</EmptyState>;
    }
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-[18px]">
        <span className="sr-only">Načítavam tréning…</span>
        <div className="skel h-[92px]" />
        <div className="skel h-[260px]" />
      </div>
    );
  }
  if (detail === null) return <EmptyState title="Tréning sa nenašiel">Možno bol zlúčený s iným záznamom alebo zmazaný.</EmptyState>;
  return (
    <div className="data-in flex flex-col gap-[18px]">
      <Detail workout={detail.workout} track={detail.track} timeZone={detail.timezone} />
    </div>
  );
}
