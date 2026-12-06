"use client";

// /pripravenost: Readiness (an estimate without HRV and temperature) or the Samsung Energy
// Score (Samsung's own number, else owi's estimate) with the parts of both, the 30-day
// trend, the two compared, resting heart rate against its baseline and the night signal.

import { useRouter } from "next/navigation";
import { ColumnChart } from "@/components/charts/charts";
import { tickPlain } from "@/components/charts/points";
import { WithData } from "@/components/shell/shell";
import { EmptyState } from "@/components/ui/parts";
import { addDays, dateRange } from "@/lib/dates";
import { ENERGY_KIND_KEY, isEnergyKind, samsungEnergy, type EnergyKind } from "@/lib/detail-energy";
import { readinessDay, restingBaseline, signalNights } from "@/lib/detail-heart";
import { approx, DASH, formatDay, formatDayMonth, formatInt } from "@/lib/format";
import { average, indexByDay } from "@/lib/metrics";
import { formatScore, readinessBand, scoreValue } from "@/lib/scores";
import type { Dataset } from "@/lib/types";
import { DetailHead, riseStyle } from "../common/bits";
import { ChartTile, useStoredChoice } from "../common/controls";
import { focusOf } from "../common/focus";
import { EnergyCompareTile } from "./energy-compare";
import {
  EnergyPartsTile,
  FlaggedNightsTile,
  NightSignalTile,
  ReadinessPartsTile,
  ReadinessTile,
  RestingBaselineTile,
  SamsungEnergyTile,
} from "./readiness-tiles";

const TREND_DAYS = 30;
const SIGNAL_DAYS = 90;

function Readiness({ dataset, now }: { dataset: Dataset; now: Date }) {
  const router = useRouter();
  const [kind, setKind] = useStoredChoice<EnergyKind>(ENERGY_KIND_KEY, isEnergyKind, "readiness");
  const focus = focusOf(dataset, now);
  const byDay = indexByDay(dataset.days);
  const day = readinessDay(dataset.days, focus.date);
  if (!day) {
    return <EmptyState title="Readiness zatiaľ nie je">Skóre sa objaví, keď owi spočíta prvé dni.</EmptyState>;
  }
  const isToday = day.day === focus.today;
  const previous = byDay.get(addDays(day.day, -1)) ?? null;
  const baseline = restingBaseline(dataset.days, day.day);
  const slots = dateRange(addDays(day.day, -(TREND_DAYS - 1)), day.day);
  const samsung = kind === "samsung";
  const trend = slots.map((key) => {
    const found = byDay.get(key);
    const energy = samsungEnergy(found);
    return { key, score: found?.scores?.readiness ?? null, energy };
  });
  const values = trend.map((item) => (samsung ? item.energy.value : scoreValue(item.score)));
  const mean = average(values);
  const nights = signalNights(dataset.days, day.day, SIGNAL_DAYS);

  return (
    <>
      <DetailHead section="Pripravenosť" title={samsung ? "Samsung Energy Score" : "Pripravenosť"}>
        {samsung ? "Koľko energie má telo na deň" : "Ako je telo pripravené na deň"} · {isToday ? "dnes" : formatDay(day.day)} ·{" "}
        {samsung ? "číslo od Samsungu, inak odhad owi" : "odhad z dostupných údajov"}
      </DetailHead>

      <div className="grid gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="rise grid min-w-0" style={riseStyle(1)}>
          {samsung ? (
            <SamsungEnergyTile day={day} isToday={isToday} kind={kind} onKind={setKind} />
          ) : (
            <ReadinessTile day={day} isToday={isToday} kind={kind} onKind={setKind} />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-[18px]">
          <div className="rise grid min-w-0" style={riseStyle(2)}>
            <ReadinessPartsTile day={day} previous={previous} />
          </div>
          <div className="rise grid min-w-0 flex-auto" style={riseStyle(3)}>
            <EnergyPartsTile day={day} />
          </div>
        </div>
      </div>

      <ChartTile
        label={`${samsung ? "Samsung Energy Score" : "Pripravenosť"} · ${TREND_DAYS} dní`}
        note={
          mean === null
            ? "Za toto obdobie zatiaľ bez skóre."
            : samsung
              ? `Priemer ${formatInt(mean)} · číslo od Samsungu, kde chýba, odhad owi (≈)`
              : `Priemer ≈ ${formatInt(mean)} · ${readinessBand(mean)?.label ?? ""} · každý deň je odhad`
        }
        table={{
          columns: samsung ? ["Deň", "Samsung Energy Score", "Zdroj"] : ["Deň", "Pripravenosť", "Pásmo"],
          rows: samsung
            ? trend
                .filter((item) => item.energy.value !== null)
                .map((item) => [
                  formatDay(item.key),
                  item.energy.source === "estimate" ? approx(formatInt(item.energy.value)) : formatInt(item.energy.value),
                  item.energy.source === "samsung" ? "Samsung" : "odhad owi",
                ])
                .reverse()
            : trend
                .filter((item) => scoreValue(item.score) !== null)
                .map((item) => [formatDay(item.key), formatScore(item.score), readinessBand(scoreValue(item.score))?.label ?? DASH])
                .reverse(),
        }}
      >
        <ColumnChart
          points={trend.map((item, index) => ({ key: item.key, label: formatDayMonth(item.key), title: formatDay(item.key), value: values[index] }))}
          color="var(--heart)"
          ticks={[0, 25, 50, 75, 100]}
          reference={mean === null ? null : { value: mean, label: `priemer ${samsung ? "" : "≈ "}${formatInt(mean)}` }}
          ariaLabel={`${samsung ? "Samsung Energy Score" : "Pripravenosť"} za ${TREND_DAYS} dní, priemer ${formatInt(mean)}`}
          formatValue={(value) => (samsung ? formatInt(value) : `≈ ${formatInt(value)}`)}
          formatTick={tickPlain}
          onSelect={(key) => router.push(`/den/${key}`)}
        />
      </ChartTile>

      <EnergyCompareTile days={dataset.days} last={day.day} />

      <div className="grid gap-[18px] lg:grid-cols-2">
        <div className="grid min-w-0">
          <RestingBaselineTile dataset={dataset} day={day} baseline={baseline} />
        </div>
        <div className="grid min-w-0">
          <NightSignalTile day={day} isToday={isToday} />
        </div>
      </div>

      <FlaggedNightsTile nights={nights} length={SIGNAL_DAYS} />
    </>
  );
}

export function ReadinessView() {
  return <WithData>{(dataset, now) => <Readiness dataset={dataset} now={now} />}</WithData>;
}
