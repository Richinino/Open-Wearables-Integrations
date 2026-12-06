"use client";

// Readiness and the Samsung Energy Score side by side: both curves over the chosen period
// and, for 30 and 90 days, how far apart they are on the days that have both numbers.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { approx, DASH, formatDay, formatDayMonth, formatDecimal, formatInt, plural } from "@/lib/format";
import { compare, comparisonSeries, type Comparison, type ComparePoint } from "@/lib/detail-energy";
import { TileShell } from "@/components/ui/tile";
import type { Day } from "@/lib/types";
import { Figure, Keys, NoteLine } from "../common/bits";
import { ChartTile, Switch } from "../common/controls";
import { TrendChart } from "../common/trend-chart";

const PERIODS = [
  { value: 30, label: "30 dní" },
  { value: 90, label: "90 dní" },
];
const SUMMARY_LENGTHS = [30, 90] as const;

function signed(value: number | null): string {
  if (value === null) return DASH;
  return `${value >= 0 ? "+" : "−"}${formatDecimal(Math.abs(value), 1)}`;
}

function daysWord(count: number) {
  return plural(count, "deň", "dni", "dní");
}

/** Summary of one period: days with both numbers, mean difference, MAE and correlation. */
function SummaryColumn({ length, summary }: { length: number; summary: Comparison }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="eyebrow">Posledných {length} dní</h3>
      {summary.days === 0 ? (
        <p className="text-[13px] text-ink2">Zatiaľ žiadny deň, keď Samsung poslal číslo aj owi má Readiness.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Figure size="sm" label="Dní s oboma" value={formatInt(summary.days)} unit={daysWord(summary.days)} />
          <Figure size="sm" label="Priemerný rozdiel" value={signed(summary.meanDifference)} note="Samsung − Readiness" />
          <Figure size="sm" label="MAE" value={summary.mae === null ? DASH : formatDecimal(summary.mae, 1)} note="priemerná odchýlka v bodoch" />
          <Figure
            size="sm"
            label="Korelácia"
            value={summary.correlation === null ? DASH : formatDecimal(summary.correlation, 2)}
            note={summary.correlation === null ? "od 5 dní" : "Pearson, −1 až 1"}
          />
        </div>
      )}
    </div>
  );
}

export function EnergyCompareTile({ days, last }: { days: Day[]; last: string }) {
  const router = useRouter();
  const [period, setPeriod] = useState<number>(30);
  const series = comparisonSeries(days, last, Math.max(period, ...SUMMARY_LENGTHS));
  const shown: ComparePoint[] = series.slice(series.length - period);
  const summaries = SUMMARY_LENGTHS.map((length) => ({ length, summary: compare(series.slice(series.length - length)) }));
  const anyEstimate = shown.some((point) => point.source === "estimate");
  const anySent = shown.some((point) => point.source === "samsung");
  const anyData = shown.some((point) => point.readiness !== null || point.samsung !== null);

  return (
    <div className="flex flex-col gap-[18px]">
      <ChartTile
        label={`Readiness a Samsung Energy Score · ${period} dní`}
        note={
          anyData
            ? `${anySent ? "Samsung kreslí svoje čísla" : "Samsung zatiaľ neposlal žiadne číslo"}${anyEstimate ? ", kde chýbajú, odhad owi (≈)" : ""}.`
            : "Za toto obdobie zatiaľ bez skóre."
        }
        legend={
          <Keys
            items={[
              { label: "Readiness (odhad podľa Oura)", color: "var(--heart)", line: true },
              { label: "Samsung Energy Score", color: "var(--sleep)", line: true },
            ]}
          />
        }
        table={{
          columns: ["Deň", "Readiness", "Samsung", "Zdroj Samsungu"],
          rows: shown
            .filter((point) => point.readiness !== null || point.samsung !== null)
            .map((point) => [
              formatDay(point.day),
              point.readiness === null ? DASH : approx(formatInt(point.readiness)),
              point.samsung === null ? DASH : point.source === "estimate" ? approx(formatInt(point.samsung)) : formatInt(point.samsung),
              point.source === "samsung" ? "Samsung" : point.source === "estimate" ? "odhad owi" : DASH,
            ])
            .reverse(),
        }}
      >
        <div className="flex justify-end">
          <Switch options={PERIODS} value={period} onChange={setPeriod} label="Obdobie porovnania" />
        </div>
        <TrendChart
          keys={shown.map((point) => point.day)}
          labels={shown.map((point) => formatDayMonth(point.day))}
          titles={shown.map((point) => formatDay(point.day))}
          series={[
            { label: "Readiness", color: "var(--heart)", values: shown.map((point) => point.readiness) },
            { label: "Samsung Energy Score", color: "var(--sleep)", values: shown.map((point) => point.samsung) },
          ]}
          notes={(index) => (shown[index].source === "estimate" ? "Samsung: odhad owi" : undefined)}
          ticks={[0, 25, 50, 75, 100]}
          formatValue={(value) => formatInt(value)}
          formatTick={(value) => formatInt(value)}
          ariaLabel={`Readiness a Samsung Energy Score za ${period} dní`}
          onSelect={(key) => router.push(`/den/${key}`)}
          endLabel={false}
        />
      </ChartTile>

      <TileShell className="gap-5 p-6 sm:p-[30px]">
        <div className="flex flex-col gap-1">
          <h2 className="eyebrow">Porovnanie · Samsung oproti Readiness</h2>
          <p className="text-[13px] text-ink2">Počíta sa len z dní, keď Samsung poslal vlastné číslo a owi má Readiness.</p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          {summaries.map((item) => (
            <SummaryColumn key={item.length} length={item.length} summary={item.summary} />
          ))}
        </div>
        <NoteLine>
          Rozdiel je Samsung − Readiness: kladný znamená, že Samsung dáva viac. MAE je priemerná absolútna odchýlka v bodoch.
          Korelácia ukazuje, či obe skóre stúpajú a klesajú spolu, nie či sa čísla rovnajú; počíta sa od 5 dní.
        </NoteLine>
      </TileShell>
    </div>
  );
}
