"use client";

// The route as a line on a blank canvas: north is up, a scale bar gives the size, and the
// place itself is never known to the page (owi sends metres from a corner, not positions).

import { useWidth } from "@/components/charts/plot";
import { formatDistance } from "@/lib/format";
import { routePointAt, scaleBar } from "@/lib/track";

const PAD = 18;

export function RouteShape({
  route,
  stepS,
  active,
  height = 300,
}: {
  route: [number, number, number][];
  stepS: number;
  active: number | null;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const east = route.map((point) => point[1]);
  const north = route.map((point) => point[2]);
  const spanE = Math.max(...east) - Math.min(...east);
  const spanN = Math.max(...north) - Math.min(...north);
  const span = Math.max(spanE, spanN, 1);
  const scale = Math.min((width - PAD * 2) / Math.max(spanE, 1), (height - PAD * 2) / Math.max(spanN, 1));
  const offsetX = (width - spanE * scale) / 2 - Math.min(...east) * scale;
  const offsetY = (height - spanN * scale) / 2;
  const px = (e: number) => offsetX + e * scale;
  const py = (n: number) => height - offsetY - (n - Math.min(...north)) * scale;
  const path = route.map((point, index) => `${index ? "L" : "M"}${px(point[1]).toFixed(1)},${py(point[2]).toFixed(1)}`).join("");
  const start = route[0];
  const end = route[route.length - 1];
  const marker = active === null ? null : routePointAt(route, active * stepS);
  const bar = scaleBar(span);
  const barPx = bar * scale;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && route.length > 1 && (
        <svg width={width} height={height} role="img" aria-label={`Tvar trasy, rozmer približne ${formatDistance(spanE)} × ${formatDistance(spanN)}`}>
          <path d={path} fill="none" stroke="var(--track)" strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={px(start[1])} cy={py(start[2])} r={6} fill="var(--good)" stroke="var(--surface)" strokeWidth={2} />
          <circle cx={px(end[1])} cy={py(end[2])} r={6} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
          {marker && <circle cx={px(marker[1])} cy={py(marker[2])} r={7} fill="var(--heart)" stroke="var(--surface)" strokeWidth={2.5} />}
          {Number.isFinite(barPx) && barPx > 10 && (
            <g>
              <line x1={PAD} x2={PAD + barPx} y1={height - 8} y2={height - 8} stroke="var(--ink2)" strokeWidth={2} strokeLinecap="round" />
              <text x={PAD} y={height - 14} className="chart-label">
                {formatDistance(bar)}
              </text>
            </g>
          )}
          <text x={width - 10} y={16} textAnchor="end" className="chart-label">
            S ↑
          </text>
        </svg>
      )}
    </div>
  );
}
