// The quieter tiles of the league: the goal the family shares, most steps, past weeks, rules.

import { TileShell } from "@/components/ui/tile";
import { weekdayIndex } from "@/lib/dates";
import { DASH, formatInt, plural } from "@/lib/format";
import { displayName, type League } from "@/lib/league";
import { count, familyAlt, familyText, namesOf, outOf, weekRange } from "@/lib/league-view";
import { CrownIcon, Mark, Planet, playerIndex } from "./marks";

const WEEKDAYS = ["po", "ut", "st", "št", "pi", "so", "ne"];
export function FamilyTile({ league }: { league: League }) {
  const { done, target, streak } = league.family;
  const nights = new Map(league.family.nights.map((night) => [weekdayIndex(night.day), night.met]));
  return (
    <TileShell className="lg-tile">
      <div className="lg-tile-head"><h2 className="eyebrow">Rodinný cieľ</h2><p className="lg-aside">tento týždeň</p></div>
      <p className="lg-fam-fig"><b className="tabular">{done}</b><span>{outOf(target)} {plural(target, "noci", "nocí", "nocí")} v cieli</span></p>
      <div className="lg-family-progress" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, done / Math.max(1, target))})` }} /></div>
      <p className="lg-hint">Za každého, kto dosiahne aspoň <strong>90 % svojho spánkového cieľa</strong>, svieti jedna planétka. {league.players.length === 3 && "Za jedinú noc tak môžete spolu získať tri."}</p>
      <div className="lg-calendar" role="img" aria-label={familyAlt(league)}>
        <div className="mono">
          <span />
          {WEEKDAYS.map((day, i) => <span key={day} className={i === league.week.day - 1 ? "today" : undefined}>{day}</span>)}
        </div>
        {league.players.map((person, index) => (
          <div key={person.id}>
            <strong className="lg-name">{displayName(league, person.id)}</strong>
            {WEEKDAYS.map((day, i) => (
              nights.get(i)?.includes(person.id)
                ? <svg viewBox="0 0 48 48" key={day} aria-hidden="true"><Planet index={index} gold /></svg>
                : <i key={day} data-future={i >= league.week.day || undefined} />
            ))}
          </div>
        ))}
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
      <div className="lg-tile-head"><h2 className="eyebrow">Najviac krokov</h2><p className="lg-aside">tento týždeň · bez bodov</p></div>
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

export function HistoryTile({ league, openWeek, selected }: { league: League; openWeek: (start: string) => void; selected?: string }) {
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
              <tr key={week.start} data-active={selected === week.start || undefined}>
                <th scope="row">
                  {week.disciplines?.length && week.standings?.length ? (
                    <button type="button" onClick={() => openWeek(week.start)} aria-current={selected === week.start ? "true" : undefined}>
                      {weekRange(week.start, week.end)} ›
                    </button>
                  ) : weekRange(week.start, week.end)}
                </th>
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
          <li>Pri dĺžke a skóre spánku, krokoch a aktivite sa ráta <strong>5 najlepších</strong> nocí alebo dní. Počas týždňa je poradie priebežné. Pri uzávierke treba všetkých päť.</li>
          <li>V dĺžke spánku má zlato každý, kto splní svoj cieľ. Spať dlhšie než cieľ nič nepridá.</li>
          <li>Kroky a aktívne minúty porovnávame s <strong>vlastným bežným dňom</strong> za 28 dní pred týždňom. Treba aspoň 7 dní s hodinkami. Pri 120 % ide o výkon o pätinu nad vlastným základom.</li>
          <li>Rozdiel medzi 120 % a 110 % je 10 percentuálnych bodov (p. b.).</li>
          <li>Pravidelnosť porovnáva spánok v rovnakú minútu počas susedných dní v posledných 8 dňoch. Potrebujeme aspoň 4 takéto dvojice dní.</li>
          <li>V športe sa ráta najviac 5 dní s aspoň jedným tréningom dlhým 20 minút.</li>
          <li>Týždeň sa uzavrie v pondelok o 12:00.</li>
        </More>
        <More title="Čo je rodinný cieľ">
          <li>Sčítame noci všetkých hráčov, ktorí splnili aspoň 90 % svojho cieľa. Traja hráči môžu za týždeň získať až 21 nocí.</li>
          <li>Na začiatku rátame 2,7 noci na hráča a výsledok zaokrúhlime. Pri troch ľuďoch je to <strong>8 nocí</strong>.</li>
          <li>Po úspešnom týždni sa reťaz predĺži a cieľ stúpne o jednu noc. Inak klesne o jednu, najmenej na 5.</li>
        </More>
        <More title="Čo o tebe vidia ostatní">
          <li><strong>Vidia:</strong> dĺžku a skóre noci, pravidelnosť, kroky, aktívne minúty, dni so športom, body a koruny.</li>
          <li><strong>Nevidia:</strong> kedy zaspávaš a vstávaš, fázy spánku, tep, váhu ani jednotlivé tréningy.</li>
        </More>
      </div>
    </TileShell>
  );
}
