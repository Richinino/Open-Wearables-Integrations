// The quieter tiles of the league: the goal the family shares, most steps, past weeks, rules.

import { TileShell } from "@/components/ui/tile";
import { weekdayIndex } from "@/lib/dates";
import { DASH, formatInt, plural } from "@/lib/format";
import { displayName, type League } from "@/lib/league";
import { count, familyAlt, familyText, namesOf, outOf, weekRange } from "@/lib/league-view";
import { CrownIcon, Mark, Planet, playerIndex } from "./marks";

const WEEKDAYS = ["po", "ut", "st", "št", "pi", "so", "ne"];
const HEIGHT = 118;
const WOBBLE = [5, -6, 4, -4, 6, -5, 3];

interface Point { x: number; y: number; index: number }

/** Nights in goal as stars from Monday to Sunday, and where the missing ones could still go. */
function constellation(league: League): { done: Point[]; next: Point[] } {
  const people = league.players.length;
  const x = (day: number) => ((day + 0.5) / 7) * 100;
  const y = (day: number, index: number) => Math.round(18 + (people < 2 ? 41 : (index * 82) / (people - 1)) + WOBBLE[day] * (index % 2 ? -1 : 1) * (people > 3 ? 0.4 : 1));
  const done = league.family.nights.flatMap((night) => {
    const day = weekdayIndex(night.day);
    return night.met.map((id) => playerIndex(league, id)).filter((index) => index >= 0)
      .sort((a, b) => (day % 2 ? b - a : a - b)).map((index) => ({ x: x(day), y: y(day, index), index }));
  });
  const last = league.family.nights.at(-1);
  const next: Point[] = [];
  let left = Math.max(0, league.family.target - league.family.done);
  for (let day = last ? weekdayIndex(last.day) + 1 : league.week.day - 1; day < 7 && left > 0; day++) {
    const take = Math.min(people, Math.ceil(left / (7 - day)));
    for (let index = 0; index < take; index++) next.push({ x: x(day), y: y(day, (index + day) % people), index });
    left -= take;
  }
  return { done, next };
}

const wire = (points: Point[]) => points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(2)} ${point.y}`).join("");
const at = (point: Point) => ({ left: `${point.x}%`, top: `${(point.y / HEIGHT) * 100}%` });

export function FamilyTile({ league }: { league: League }) {
  const { done, target, streak } = league.family;
  const stars = constellation(league);
  return (
    <TileShell className="lg-tile">
      <div className="lg-tile-head"><h2 className="eyebrow">Rodinný cieľ</h2><p className="lg-aside">noc aspoň na 90 % cieľa</p></div>
      <p className="lg-fam-fig"><b className="tabular">{done}</b><span>{outOf(target)} {plural(target, "noci", "nocí", "nocí")} v cieli</span></p>
      <div className="lg-sky-map">
        <div className="lg-const" role="img" aria-label={familyAlt(league)}>
          <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
            {stars.done.length > 1 && <path d={wire(stars.done)} />}
            {stars.next.length > 0 && <path className="next" d={wire([...stars.done.slice(-1), ...stars.next])} />}
          </svg>
          {stars.done.map((point) => (
            <span key={`${point.x}-${point.index}`} className="lg-node" style={at(point)}>
              <svg viewBox="0 0 48 48" aria-hidden="true"><circle className="bg" cx="24" cy="24" r="20" /><Planet index={point.index} gold /></svg>
            </span>
          ))}
          {stars.next.map((point) => <span key={`${point.x}-${point.index}`} className="lg-node" data-next style={at(point)} />)}
        </div>
        <div className="lg-weekdays mono" aria-hidden="true">
          {WEEKDAYS.map((day, index) => <span key={day} className={index === league.week.day - 1 ? "today" : undefined}>{day}</span>)}
        </div>
      </div>
      <p className="lg-hint">{familyText(league)}</p>
      <div className="lg-chain"><span>Rodinná reťaz: <strong>{streak ? count(streak, "week") : "začína sa teraz"}</strong></span><Chain links={Math.min(streak, 8)} /></div>
    </TileShell>
  );
}

function Chain({ links }: { links: number }) {
  const step = 17, width = (links + 1) * step + 12;
  return (
    <svg viewBox={`0 0 ${width} 18`} width={width} aria-hidden="true">
      {Array.from({ length: links }, (_, index) => <rect key={index} x={index * step + 1} y="3" width="20" height="12" rx="6" />)}
      <rect x={links * step + (links ? 6 : 1)} y="3" width="20" height="12" rx="6" stroke="var(--ink2)" strokeDasharray="2.5 3" strokeWidth="1.4" />
    </svg>
  );
}

export function StepsTile({ league }: { league: League }) {
  const { rows, holders } = league.most_steps;
  const top = Math.max(1, ...rows.map((row) => row.average));
  return (
    <TileShell className="lg-tile">
      <div className="lg-tile-head"><h2 className="eyebrow">Najviac krokov</h2><p className="lg-aside">koruna bez bodov</p></div>
      {rows.length > 0 ? (
        <>
          <ol className="lg-steps">
            {rows.map((row) => (
              <li key={row.player}>
                <span className="who">
                  <Mark index={playerIndex(league, row.player)} />
                  <span className="lg-name">{displayName(league, row.player)}</span>
                  {holders.includes(row.player) && <CrownIcon crown="most_steps" />}
                </span>
                <span className="v tabular">{formatInt(row.average)}</span>
                <span className="b" aria-hidden="true"><i style={{ width: `${(row.average / top) * 100}%` }} /></span>
              </li>
            ))}
          </ol>
          <p className="lg-aside mt-auto">Priemer na deň, bez prepočtu na bežný deň.</p>
        </>
      ) : (
        <p className="lg-hint">Kroky sa rátajú z ukončených dní, prvý bude v utorok ráno.{holders.length > 0 && ` Koruna zatiaľ ostáva: ${namesOf(league, holders)}.`}</p>
      )}
    </TileShell>
  );
}

export function HistoryTile({ league }: { league: League }) {
  const hidden = league.history.some((week) => week.rows.some((row) => row.player === null));
  const columns = [...league.players.map((player) => player.id), ...(hidden ? [null] : [])];
  return (
    <TileShell className="lg-tile">
      <h2 className="eyebrow">Minulé týždne</h2>
      {league.history.length === 0 ? <p className="lg-hint">Prvý výsledok bude v pondelok o 12:00.</p> : (
        <table className="lg-hist">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Týždeň</span></th>
              {columns.map((id) => <th key={id} scope="col"><span className="p">{id !== null && <Mark index={playerIndex(league, id)} />}<span className="lg-name">{displayName(league, id)}</span></span></th>)}
            </tr>
          </thead>
          <tbody>
            {league.history.map((week) => (
              <tr key={week.start}>
                <th scope="row">{weekRange(week.start, week.end)}</th>
                {columns.map((id) => {
                  const row = week.rows.find((item) => item.player === id);
                  const won = id !== null && week.winners.includes(id);
                  return (
                    <td key={id}>
                      <span className="n tabular" data-win={won || undefined}>
                        {row && row.points !== null ? row.points : DASH}
                        {won && <><svg viewBox="0 0 18 12" aria-hidden="true"><path d="M1.500 1.800 5.600 5.400 9 .6l3.400 4.800 4.100-3.600-1.400 9.200H2.900Z" /></svg><span className="sr-only">, víťaz týždňa</span></>}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TileShell>
  );
}

function More({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="lg-more">
      <summary>
        {title}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.500 4.500 3.500 3.500 3.500-3.500" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <ul>{children}</ul>
    </details>
  );
}

export function RulesTile() {
  return (
    <TileShell className="lg-tile" style={{ gap: 8 }}>
      <h2 className="eyebrow">Dobré vedieť</h2>
      <div>
        <More title="Ako sa rátajú body">
          <li>V každej disciplíne dostane prvý <strong>3 body</strong>, druhý 2 a tretí 1. Spánok sa ráta dvakrát.</li>
          <li>Ráta sa <strong>5 najlepších</strong> nocí a dní. Jedna slabá noc nič nepokazí.</li>
          <li>V dĺžke spánku má zlato každý, kto splní svoj cieľ. Spať dlhšie než cieľ nič nepridá.</li>
          <li>Kroky a aktívne minúty sa porovnávajú s <strong>vlastným bežným dňom</strong>, nie medzi sebou.</li>
          <li>Týždeň sa uzavrie v pondelok o 12:00.</li>
        </More>
        <More title="Čo je rodinný cieľ">
          <li>Každá noc aspoň na 90 % vlastného cieľa rozsvieti <strong>hviezdu</strong>. Je jedno, komu patrí.</li>
          <li>Keď ich je za týždeň dosť, reťaz sa predĺži. Ďalší cieľ je potom o jednu noc vyšší.</li>
        </More>
        <More title="Čo o tebe vidia ostatní">
          <li><strong>Vidia:</strong> dĺžku a skóre noci, pravidelnosť, kroky, aktívne minúty, dni so športom, body a koruny.</li>
          <li><strong>Nevidia:</strong> kedy zaspávaš a vstávaš, fázy spánku, tep, váhu ani jednotlivé tréningy.</li>
        </More>
      </div>
    </TileShell>
  );
}
