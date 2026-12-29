"use client";

// The week and its six disciplines on one board. The numerals of the places stand still and
// people move between them; the keys next to it say who holds which crown.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion, useFirstTime } from "@/components/ui/motion";
import { CROWN_KEYS, CROWN_LABELS, DISCIPLINE_LABELS, DISCIPLINE_TONE, displayName, playerById, type Crown, type League } from "@/lib/league";
import {
  BOARD_VIEWS, boardRows, boardSentence, crownHolders, crownMove, crownNews, holdersText, MAX_POINTS, weekRange, yesterdaysOrder,
  type BoardRow, type BoardView, type CrownHolders, type CrownMove,
} from "@/lib/league-view";
import { flyCrown, giveWay, type Flight } from "./board-motion";
import { CrownIcon, Crowns, Mark } from "./marks";
import { RichText } from "./night";

const CROWNS_KEY = "zdravie-liga:koruny";
const vars = (values: Record<`--${string}`, string | number>) => values as CSSProperties;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Who held what when this browser last showed the board. */
function readCrowns(): CrownHolders | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CROWNS_KEY) ?? "null");
    return typeof value === "object" && value !== null && Object.values(value).every(Array.isArray) ? (value as CrownHolders) : null;
  } catch {
    return null;
  }
}

function writeCrowns(league: League) {
  try {
    localStorage.setItem(CROWNS_KEY, JSON.stringify(crownHolders(league)));
  } catch {
    // Storage blocked: crowns then simply appear without the flight.
  }
}

/** Crowns of a player while a move has not been shown yet: still where they were. */
function wornBy(league: League, player: string, pending: CrownMove | null): Crown[] {
  const crowns = playerById(league, player)?.crowns ?? [];
  if (!pending) return crowns;
  if (player === pending.to) return crowns.filter((crown) => crown !== pending.crown);
  return player === pending.from ? [...crowns, pending.crown] : crowns;
}

export function Board({ league }: { league: League }) {
  const [view, setView] = useState<BoardView>("week");
  const firstToday = useFirstTime(`liga-poradie:${league.today}`);
  const [phase, setPhase] = useState<"yesterday" | "today" | null>(() => (firstToday && yesterdaysOrder(league) && !prefersReducedMotion() ? "yesterday" : null));
  // The move waits in the old place until the board is on screen; `news` stays under it after.
  const [pending, setPending] = useState<CrownMove | null>(() => {
    const before = readCrowns();
    return before ? crownMove(before, league, CROWN_KEYS) : null;
  });
  const [news, setNews] = useState<CrownMove | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  const flight = useRef<Flight | null>(null);

  const stop = useCallback(() => {
    run.current++;
    flight.current?.cancel();
    flight.current = null;
  }, []);

  /** A tap ends whatever is playing: the board lands in its final state, then changes. */
  const show = (next: BoardView) => {
    stop();
    setPhase(null);
    setPending(null);
    setNews(null);
    setView(next);
  };

  // Plays once, when the board first comes on screen: yesterday's order, then the crown.
  const plan = useRef({ phase, pending });
  useEffect(() => {
    const element = board.current;
    const { phase: opening, pending: move } = plan.current;
    if (!element) return;
    const play = async () => {
      const id = ++run.current;
      const stale = () => id !== run.current;
      if (opening) {
        await wait(560);
        if (stale()) return;
        setPhase("today");
        await wait(1000);
        if (stale()) return;
        setPhase(null);
      }
      if (!move) return;
      if (!opening) await wait(500);
      if (stale()) return;
      const source = element.querySelector(`[data-player="${CSS.escape(move.from)}"] [data-crown="${move.crown}"] svg`)?.getBoundingClientRect();
      flushSync(() => { setPending(null); });
      const target = element.querySelector<HTMLElement>(`[data-player="${CSS.escape(move.to)}"] [data-crown="${move.crown}"]`);
      if (source && target && layer.current && !prefersReducedMotion()) {
        flight.current = flyCrown(layer.current, source, target);
        await flight.current.done;
        if (stale()) return;
        flight.current = null;
      }
      setNews(move);
    };
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void play();
    }, { threshold: 0.6 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [stop]);

  // Seen crowns are remembered only after they were shown in their new place.
  useEffect(() => {
    if (!pending) writeCrowns(league);
  }, [league, pending]);

  const rows = useMemo(() => boardRows(league, view), [league, view]);
  const order = (phase === "yesterday" && view === "week" && yesterdaysOrder(league)) || rows.map((row) => row.player);
  const tone = view === "week" ? "mix" : DISCIPLINE_TONE[view];
  const sentence = news && view === "week" ? crownNews(league, news) : boardSentence(league, view);
  const title = view === "week" ? "Týždeň" : DISCIPLINE_LABELS[view].name;
  const about = view === "week" ? "Body zo šiestich disciplín, spánok má dvojitú váhu." : DISCIPLINE_LABELS[view].about;
  const words = `${view}:${news?.crown ?? ""}`;

  return (
    <section className="lg-stage" aria-labelledby="lg-board-title">
      <div>
        <div className="lg-stage-head">
          <h2 className="figure" id="lg-board-title"><span key={view} className="lg-swap">{title}</span></h2>
          <p className="mono text-[12px] text-ink2">{weekRange(league.week.start, league.week.end)}</p>
        </div>
        <p className="lg-stage-about"><span key={view} className="lg-swap">{about}</span></p>
      </div>

      <div>
        <div className="lg-board" ref={board} data-tone={tone} data-intro={phase ?? undefined} aria-hidden="true">
          <div className="lg-slots">
            {rows.map((row, slot) => <Slot key={slot} place={phase === "yesterday" ? slot + 1 : row.place} mine={order[slot] === league.me} />)}
          </div>
          <ul className="lg-rows">
            {league.players.map((player, index) => {
              const row = rows.find((item) => item.player === player.id);
              return row && <Row key={player.id} league={league} index={index} row={row} slot={order.indexOf(player.id)} view={view} slow={phase === "today"} crowns={wornBy(league, player.id, pending)} />;
            })}
          </ul>
          <div className="lg-fx" ref={layer} />
        </div>
        <BoardTable league={league} rows={rows} title={title} about={about} />
      </div>

      <div className="lg-word" role="status">
        <p className="lead"><span key={words} className="lg-swap"><RichText text={sentence.lead} /></span></p>
        <p className="way"><span key={words} className="lg-swap">{sentence.way}</span></p>
      </div>

      <div className="lg-keys glass">
        <div className="lg-keys-in">
          <div className="lg-keygrid" role="group" aria-label="Čo tabuľa ukazuje">
            {BOARD_VIEWS.map((key) => (
              <button key={key} type="button" className="lg-key" data-key={key} aria-pressed={key === view} onClick={() => show(key)}>
                <KeyFace league={league} view={key} />
              </button>
            ))}
          </div>
          <div className="lg-lit lg-keygrid" aria-hidden="true" style={litStyle(view)}>
            {BOARD_VIEWS.map((key) => <div key={key} className="lg-key" data-key={key}><KeyFace league={league} view={key} /></div>)}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Where the pressed key is: on a phone the week over two columns, then sleep and movement. */
function litStyle(view: BoardView): CSSProperties {
  const index = BOARD_VIEWS.indexOf(view);
  const cell = index === 0 ? { row: 0, col: 0, to: 1 } : { row: ((index - 1) % 3) + 1, col: index > 3 ? 1 : 0, to: index > 3 ? 1 : 0 };
  return vars({ "--i": index, "--row": cell.row, "--col": cell.col, "--to": cell.to });
}

function KeyFace({ league, view }: { league: League; view: BoardView }) {
  return (
    <>
      <CrownIcon crown={view} />
      <span className="t"><b>{view === "week" ? "Týždeň" : DISCIPLINE_LABELS[view].short}</b><span>{holdersText(league, view)}</span></span>
    </>
  );
}

const NUMERALS = ["–", 1, 2, 3, 4, 5, 6];

function Slot({ place, mine }: { place: number | null; mine: boolean }) {
  return (
    <div className="lg-slot">
      <span className="lg-rank" data-me={mine}>
        <span style={vars({ "--n": place === null ? 0 : Math.min(6, place) })}>
          {NUMERALS.map((numeral) => <b key={numeral}>{numeral === "–" ? <i>–</i> : numeral}</b>)}
        </span>
      </span>
    </div>
  );
}

function Row({ league, index, row, slot, view, slow, crowns }: { league: League; index: number; row: BoardRow; slot: number; view: BoardView; slow: boolean; crowns: Crown[] }) {
  const ref = useRef<HTMLLIElement>(null);
  const last = useRef(slot);
  useLayoutEffect(() => {
    if (ref.current && slot > last.current && !prefersReducedMotion()) giveWay(ref.current, slow);
    last.current = slot;
  }, [slot, slow]);
  const name = displayName(league, row.player);
  const week = view === "week";
  return (
    <li ref={ref} className="lg-row" data-player={row.player} data-me={row.player === league.me} style={vars({ "--slot": slot, "--delay": `${[0, 50, 90, 120][slot] ?? 140}ms` })}>
      <div className="lg-row-in">
        <div className="lg-l1">
          <div className="lg-who">
            <Mark index={index} />
            <span className="lg-name" data-long={name.length > 9 || undefined}>{name}</span>
            {!week && row.holder && <span key={view} className="lg-won lg-swap"><CrownIcon crown={view} /></span>}
            {row.aside && <span key={row.aside} className="lg-was lg-swap">{row.aside}</span>}
          </div>
          <div className="lg-val">
            <span key={`${view}${row.number}`} className="lg-swap">{row.number}{row.unit && <small><span className="lg-short">{row.unitShort}</span><span className="lg-long">{row.unit}</span></small>}</span>
          </div>
        </div>
        <div className="lg-l2">
          <div className="lg-sub">
            {week ? <Crowns crowns={crowns} /> : <span key={view} className="lg-swap" style={{ gap: 10 }}><Days days={row.days} dots={view === "sport"} />{row.have && <span>{row.have}</span>}</span>}
          </div>
          {row.gap && <div className="lg-diff"><span key={`${view}${row.gap}`} className="lg-swap">{row.gap}</span></div>}
        </div>
      </div>
      <div className="lg-measure">
        <span className="six">{row.parts.map((part) => <i key={part.key} data-tone={part.tone} style={vars({ "--p": part.points / MAX_POINTS })} />)}</span>
        <span className="one" style={vars({ "--v": week ? 0 : row.measure })} />
      </div>
    </li>
  );
}

function Days({ days, dots }: { days: (number | null)[]; dots: boolean }) {
  if (days.length === 0) return null;
  return (
    <span className="lg-days" data-dots={dots || undefined}>
      {days.map((day, index) => <i key={index} data-off={day === null || undefined} data-no={(dots && day === 0) || undefined} style={vars({ "--h": Math.max(0.1, day ?? 0) })} />)}
    </span>
  );
}

/** The same numbers as a real table for screen readers; the board above is decoration to them. */
function BoardTable({ league, rows, title, about }: { league: League; rows: BoardRow[]; title: string; about: string }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{title}. {about}</caption>
        <thead><tr><th scope="col">Miesto</th><th scope="col">Meno</th><th scope="col">Hodnota</th><th scope="col">Rozdiel</th><th scope="col">Koruny</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.player}>
              <td>{row.place === null ? "bez poradia" : `${row.place}.`}</td>
              <th scope="row">{displayName(league, row.player)}</th>
              <td>{`${row.number} ${row.unit}`.trim()}{row.have && `, ráta sa ${row.have}`}</td>
              <td>{row.gap || "–"}</td>
              <td>{(playerById(league, row.player)?.crowns ?? []).map((crown) => CROWN_LABELS[crown]).join(", ") || "žiadna"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

