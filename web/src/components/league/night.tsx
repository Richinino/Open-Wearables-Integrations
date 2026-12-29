"use client";

// Last night as a sky: your own sleep goal is the horizon. Whoever reached it stands above it,
// all at the same height (sleeping longer earns nothing); the others hang below by their gap.

import type { CSSProperties, ReactNode } from "react";
import { useFirstTime } from "@/components/ui/motion";
import { TileShell } from "@/components/ui/tile";
import { DASH, formatDay, formatDuration } from "@/lib/format";
import { displayName, type League, type LeaguePlayer, type NightRow } from "@/lib/league";
import { nightWords, reachedGoal, type Rich } from "@/lib/league-view";
import { Mark, MoonIcon, Planet } from "./marks";

const NB = "\u00a0";
const vars = (values: Record<`--${string}`, string | number>) => values as CSSProperties;

export function RichText({ text }: { text: Rich }) {
  return text.map((part, index) => (typeof part === "string" ? part : <strong key={index}>{part.strong}</strong>));
}

function Arc({ kind, at = 0, children }: { kind: string; at?: number; children?: ReactNode }) {
  return (
    <svg className={`lg-arc ${kind}`} viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true" style={vars({ "--at": at })}>
      {children ?? <path d="M0 1Q50-1 100 1" />}
    </svg>
  );
}

/** Where star `index` of the week stands: near the top edge or between two columns, never on a body. */
function starAt(index: number, columns: number): [number, number] {
  if (index % 2 === 0) return [((9 + index * 30.9) % 96) + 2, [3, 9, 1, 12, 6][(index / 2) % 5]];
  const half = (index - 1) / 2;
  const column = half % (columns + 1);
  return [Math.max(2.5, Math.min(97.5, (column / columns) * 100 + [2.5, -2, 3, -3][column % 4])), [30, 52, 22, 60, 40, 14][(half + (index > 2 * columns ? 2 : 0)) % 6]];
}

const shareOf = (row: NightRow) => (row.sleep_minutes / row.goal_minutes) * 100;

/** The lowest line of the scale, so the shortest night still fits above the numbers. */
function scaleFloor(rows: NightRow[]): number {
  const low = Math.min(100, ...rows.map(shareOf));
  if (low >= 77) return 75;
  if (low >= 62) return 60;
  return Math.max(20, Math.floor(low / 10) * 10 - (low % 10 < 3 ? 10 : 0));
}

export function Sky({ league, size, play = false }: { league: League; size: "full" | "mini"; play?: boolean }) {
  const players = league.players;
  const columns = players.length;
  const mini = size === "mini";
  const rows = new Map((league.night?.rows ?? []).map((row) => [row.player, row]));
  const order = [...rows.values()].sort((x, y) => x.place - y.place).map((row) => row.player);
  const floor = scaleFloor([...rows.values()]);
  const step = 100 - floor <= 30 ? 10 : 20;
  const ticks: number[] = [];
  for (let tick = 100 - step; tick > floor; tick -= step) ticks.push(tick);
  const labelAt = columns > 1 ? (columns - 1) / columns : 0.92;

  return (
    <div
      className="lg-sky"
      data-size={size}
      data-play={play || undefined}
      data-many={columns > 3 || undefined}
      data-empty={rows.size === 0 || undefined}
      style={vars({ "--n": columns, "--tx": labelAt, "--tk": (2 * labelAt - 1) ** 2 })}
    >
      <div className="lg-dawn" aria-hidden="true" />
      <Arc kind="bloom"><path d="M0 1Q50-1 100 1" /><path d="M0 1Q50-1 100 1" /></Arc>
      {Array.from({ length: Math.min(28, league.family.done) }, (_, index) => {
        const [left, top] = starAt(index, columns);
        return <span key={index} className="lg-star" data-big={index % 3 === 0 || undefined} aria-hidden="true" style={{ left: `${left}%`, top: `calc(var(--h) * ${top / 100})` }} />;
      })}
      <Arc kind="fill"><path d="M0 1Q50-1 100 1Z" /></Arc>
      <div className="lg-ground" aria-hidden="true" />
      {!mini && rows.size > 0 && ticks.map((tick) => {
        const at = (100 - tick) / (100 - floor);
        return (
          <span key={tick} aria-hidden="true">
            <Arc kind="scale" at={at} />
            <span className="lg-tick mono" style={vars({ "--at": at })}>{tick}{NB}%</span>
          </span>
        );
      })}
      <Arc kind="line" />
      {!mini && <span className="lg-tick mono" data-goal aria-hidden="true">cieľ</span>}
      <ul className="lg-bodies">
        {players.map((player, index) => (
          <Body key={player.id} league={league} player={player} index={index} row={rows.get(player.id)} order={order.indexOf(player.id)} floor={floor} mini={mini} empty={rows.size === 0} />
        ))}
      </ul>
    </div>
  );
}

function Body({ league, player, index, row, order, floor, mini, empty }: {
  league: League; player: LeaguePlayer; index: number; row: NightRow | undefined; order: number; floor: number; mini: boolean; empty: boolean;
}) {
  const x = (index + 0.5) / league.players.length;
  const bow = (2 * x - 1) ** 2;
  const mine = player.id === league.me || undefined;
  const name = displayName(league, player.id);
  if (!row) {
    return (
      <li className="lg-body" data-me={mine}>
        <div className="lg-at" style={vars({ "--k": bow, "--d": 0.5 })} aria-hidden="true">
          {empty
            ? <span className="lg-asleep"><Mark index={index} /></span>
            : <svg className="lg-cloud" viewBox="0 0 60 40"><path d="M16 31h29a9 9 0 0 0 1-17.900A14 14 0 0 0 19 15.500 8 8 0 0 0 16 31Z" /></svg>}
        </div>
        <div className="lg-num">
          <p className="who"><span className="lg-name">{name}</span></p>
          <p className="lg-dur">{DASH}</p>
          {!mini && <p className="sub"><span>noc ešte</span><span>neprišla</span></p>}
        </div>
      </li>
    );
  }
  const met = reachedGoal(row);
  const depth = met ? 0 : Math.min(1, (100 - shareOf(row)) / (100 - floor));
  const gap = formatDuration(row.goal_minutes - row.sleep_minutes).replaceAll(" ", NB);
  return (
    <li className="lg-body" data-me={mine}>
      <div
        className="lg-at"
        data-met={met || undefined}
        aria-hidden="true"
        style={vars({
          "--k": bow, "--d": depth,
          "--s": `${[0, 70, 120, 150][order] ?? 170}ms`,
          "--t": `${met ? 900 : Math.round(860 - depth * 180)}ms`,
          "--from": met ? "calc(var(--range) + var(--lift) + 24px)" : `calc(${1 - depth} * var(--range) + 64px)`,
        })}
      >
        {!met && <span className="lg-thread" />}
        <div className="lg-orb-pos">
          <div className="lg-orb-rise">
            {met && <span className="lg-orb-glow" />}
            <svg className="lg-orb" viewBox="0 0 48 48"><Planet index={index} gold={false} />{met && <Planet index={index} gold />}</svg>
            {!mini && <span className="lg-gap">{met ? "v cieli" : <><span className="long">chýba </span><span className="short">−</span>{gap}</>}</span>}
          </div>
        </div>
      </div>
      <div className="lg-num">
        <p className="who"><span className="pl"><span className="sr-only">miesto </span>{row.place}.</span><span className="lg-name">{name}</span></p>
        <p className="lg-dur tabular">{Math.floor(row.sleep_minutes / 60)}<small>h</small> {row.sleep_minutes % 60}<small className="min">min</small></p>
        {!mini && (
          <p className="sub">
            <span>cieľ {formatDuration(row.goal_minutes).replace(/ min$/, "")}</span>
            <span>{row.score === null ? "bez skóre" : `skóre ${Math.round(row.score)}`}</span>
            <span className="sr-only">{met ? "Cieľ splnený." : `Do cieľa chýba ${gap}.`}</span>
          </p>
        )}
      </div>
    </li>
  );
}

export function NightTile({ league }: { league: League }) {
  const words = nightWords(league);
  const day = league.night?.day ?? league.today;
  const first = useFirstTime(`liga-noc:${day}:${league.night?.rows.length ?? 0}`);
  return (
    <TileShell className="lg-night">
      <div className="lg-night-head">
        <div className="row"><h2 className="eyebrow">Minulá noc</h2><p className="eyebrow">{formatDay(day)}</p></div>
        <p className="lg-say">{words.one} <span>{words.two}</span></p>
      </div>
      <Sky league={league} size="full" play={first && league.night !== null} />
      {words.tip && <p className="lg-tip lg-hint"><MoonIcon /><span><RichText text={words.tip} /></span></p>}
    </TileShell>
  );
}
