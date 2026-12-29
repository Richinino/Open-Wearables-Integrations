// The league's own drawings: a planet for every person (the same engraving in the sky, by the
// name and in the constellation) and one crown whose middle point is its discipline.

import type { ReactNode } from "react";
import { CROWN_KEYS, CROWN_LABELS, DISCIPLINE_TONE, type Crown, type League } from "@/lib/league";

/**
 * Gradients the drawings point to. Once per page and never inside a hidden element: a gradient
 * in a `display: none` box paints nothing.
 */
export function LeagueDefs() {
  const stop = (offset: number, color: string, opacity = 1) => <stop offset={offset} style={{ stopColor: `var(${color})`, stopOpacity: opacity }} />;
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lg-champion" x1="0" y1="0" x2="0.8" y2="1">
          <stop stopColor="#f4b52a" /><stop offset="0.38" stopColor="#ffe99c" /><stop offset="0.62" stopColor="#f4b52a" /><stop offset="1" stopColor="#d6870a" />
        </linearGradient>
        <linearGradient id="lg-gold" x1="0" y1="0" x2="0" y2="1">{stop(0, "--lg-gold-1")}{stop(1, "--lg-gold-2")}</linearGradient>
        <linearGradient id="lg-violet" x1="0" y1="0" x2="0" y2="1">{stop(0, "--lg-night-1")}{stop(1, "--lg-night-2")}</linearGradient>
        <linearGradient id="lg-horizon" x1="0" y1="0" x2="1" y2="0">{stop(0, "--lg-horizon", 0.35)}{stop(0.5, "--lg-horizon")}{stop(1, "--lg-horizon", 0.35)}</linearGradient>
      </defs>
    </svg>
  );
}

interface Pen { orbit: React.SVGProps<SVGPathElement>; line: React.SVGProps<SVGPathElement>; fill: React.SVGProps<SVGPathElement> }
interface Engraving { behind?: (pen: Pen) => ReactNode; front: (pen: Pen) => ReactNode }

const TILT = "rotate(-20 24 24)";
const ENGRAVINGS: Engraving[] = [
  { behind: (pen) => <path {...pen.orbit} d="M2.5 24a21.5 6.6 0 0 1 43 0" transform={TILT} />, front: (pen) => <path {...pen.orbit} d="M2.5 24a21.5 6.6 0 0 0 43 0" transform={TILT} /> },
  { front: (pen) => <path {...pen.fill} d="M24 8a16 16 0 0 1 0 32A21 21 0 0 0 24 8Z" transform="rotate(32 24 24)" /> },
  { front: (pen) => <path {...pen.line} d="M10.4 17.6h27.2M9 24h30M10.4 30.4h27.2" transform={TILT} /> },
  { front: (pen) => <path {...pen.fill} d="M14.1 19a4.4 4.4 0 1 0 8.800 0 4.400 4.400 0 1 0-8.800 0ZM26.600 27.600a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM18.400 31.600a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z" /> },
  { front: (pen) => <path {...pen.line} d="M16 24a8 8 0 1 0 16 0 8 8 0 1 0-16 0Z" /> },
  { front: (pen) => <path {...pen.fill} d="M8 24a16 16 0 0 0 32 0Z" transform={TILT} /> },
];
const engraving = (index: number) => ENGRAVINGS[Math.max(0, index) % ENGRAVINGS.length];

const MARK_PEN: Pen = {
  orbit: { fill: "none", stroke: "currentColor", strokeWidth: 3 },
  line: { fill: "none", stroke: "currentColor", strokeWidth: 3 },
  fill: { fill: "currentColor" },
};

export const playerIndex = (league: League, id: string | null): number => league.players.findIndex((player) => player.id === id);

/** The quiet mark of a person next to the name. */
export function Mark({ index }: { index: number }) {
  const { behind, front } = engraving(index);
  return (
    <svg className="lg-mark" viewBox="0 0 48 48" aria-hidden="true">
      {behind?.(MARK_PEN)}
      <circle cx="24" cy="24" r={behind ? 13 : 15.5} fill={behind ? "currentColor" : "none"} fillOpacity={behind ? 0.28 : 0} stroke="currentColor" strokeWidth="3" />
      {front(MARK_PEN)}
    </svg>
  );
}

/** The body of a person, violet at night, gold once the goal is reached. */
export function Planet({ index, gold }: { index: number; gold: boolean }) {
  const { behind, front } = engraving(index);
  const cut = gold ? "var(--lg-gold-cut)" : "var(--lg-night-cut)", rim = gold ? "var(--lg-gold-rim)" : "var(--lg-night-rim)";
  const pen: Pen = {
    orbit: { fill: "none", stroke: rim, strokeWidth: 1.7, strokeLinecap: "round" },
    line: { fill: "none", stroke: cut, strokeWidth: 1.8, strokeOpacity: 0.55 },
    fill: { fill: cut, fillOpacity: 0.42 },
  };
  return (
    <g className={gold ? "gold" : "night"}>
      {behind?.(pen)}
      <circle cx="24" cy="24" r="16" fill={`url(#${gold ? "lg-gold" : "lg-violet"})`} />
      {front(pen)}
      <circle cx="24" cy="24" r="15.6" fill="none" stroke={rim} strokeWidth="0.8" strokeOpacity="0.7" />
    </g>
  );
}

const BAND = <path d="M6.2 21.700h11.600" />;
/** The middle point of the crown. The winner of the week wears the plain crown. */
const POINTS: Record<Crown, ReactNode> = {
  week: <><path d="M5.400 18.400 3.300 8.200l5 3.800L12 5l3.700 7 5-3.800-2.100 10.200Z" /><circle className="g" cx="12" cy="2.300" r="1.100" /></>,
  duration: <path className="g" d="M13 .7a4.300 4.300 0 1 0 3.300 6.200A4 4 0 0 1 13 .7Z" />,
  regularity: <><circle className="o" cx="12" cy="4.900" r="4.100" /><path className="o" d="M12 2.800v2.200l1.400.9" /></>,
  score: <path className="g" d="m12 .5 1.400 2.900 3.200.4-2.300 2.200.6 3.200L12 7.600 9.100 9.200l.6-3.200-2.300-2.200 3.200-.4Z" />,
  steps: <path className="g" d="M10.300 5.800C9.600 3 10.300.4 12.100.4s2.600 2.500 1.700 5.200Zm.3 1.500 2.900-.2c.1 1.400-.4 2.300-1.400 2.300s-1.600-.9-1.500-2.100Z" />,
  active: <path className="g" d="M13.200.1 8.500 5.700h2.900l-.9 3.900 4.900-5.700h-3Z" />,
  sport: <path className="o" d="M9.300 5h5.400M8.900 2.200v5.600M15.100 2.200v5.600M6.500 3.600v2.800M17.500 3.600v2.800" />,
  most_steps: <path className="g" d="M7.900 4.700C7.300 2.300 7.900 0 9.400 0s2.200 2.200 1.500 4.500Zm.3 1.400 2.400-.2c.1 1.200-.3 1.900-1.200 1.900S8.200 7 8.200 6.100ZM13.100 6.300c-.6-2.400 0-4.700 1.500-4.700s2.200 2.200 1.500 4.500Zm.3 1.400 2.400-.2c.1 1.200-.3 1.900-1.200 1.900s-1.200-.8-1.200-1.700Z" />,
};
const TONES = { ...DISCIPLINE_TONE, week: "gold", most_steps: "move" };

export function CrownIcon({ crown }: { crown: Crown }) {
  return (
    <svg className="lg-ico" viewBox="0 0 24 24" data-tone={TONES[crown]} aria-hidden="true">
      {crown !== "week" && <path d="M5.400 18.600 3.200 9.800l5 4.300L12 11.300l3.800 2.800 5-4.300-2.200 8.800Z" />}
      {POINTS[crown]}
      {BAND}
    </svg>
  );
}

/** Everything a person wears now, always in the same order. */
export function Crowns({ crowns }: { crowns: Crown[] }) {
  const worn = CROWN_KEYS.filter((crown) => crowns.includes(crown));
  if (worn.length === 0) return null;
  return (
    <ul className="lg-crowns" data-many={worn.length > 5 || undefined} aria-label="Koruny">
      {worn.map((crown) => (
        <li key={crown} data-crown={crown} title={CROWN_LABELS[crown]}>
          <span className="sr-only">{CROWN_LABELS[crown]}</span>
          <CrownIcon crown={crown} />
        </li>
      ))}
    </ul>
  );
}

export function MoonIcon() {
  return <svg className="lg-ico" viewBox="0 0 24 24" data-tone="sleep" aria-hidden="true"><path className="o" d="M19.500 14.200A7.800 7.800 0 0 1 9.800 4.500a7.800 7.800 0 1 0 9.700 9.700Z" /></svg>;
}
