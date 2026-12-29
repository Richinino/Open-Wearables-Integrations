import { useEffect, useRef, useState } from "react";
import { DASH } from "@/lib/format";
import { DISCIPLINE_LABELS, displayName, type DisciplineTable, type League } from "@/lib/league";
import { count, MAX_POINTS, weekRange } from "@/lib/league-view";
import { CrownIcon } from "./marks";

/** Native modal keeps keyboard focus and the phone's Back action inside the comparison. */
export function Profile({ league, player, close }: { league: League; player: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rival, setRival] = useState("");
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const compare = league.players.some((p) => p.id === rival);
  const people = compare ? [player, rival] : [player];
  const name = displayName(league, player);
  return (
    <dialog className="lg-profile" ref={dialog} aria-labelledby="lg-profile-title" onCancel={close}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div>
        <header>
          <div>
            <p className="eyebrow">{weekRange(league.week.start, league.week.end)}</p>
            <h2 className="figure" id="lg-profile-title">{player === league.me ? "Moje body" : name}</h2>
          </div>
          <button type="button" onClick={close} aria-label="Zavrieť detail">×</button>
        </header>
        <div className="lg-compare" role="group" aria-label="Porovnať s hráčom">
          {league.players.length > 1 && <span>Porovnať</span>}
          {league.players.filter((p) => p.id !== player).map((p) => (
            <button key={p.id} type="button" aria-pressed={p.id === rival} onClick={() => setRival(p.id === rival ? "" : p.id)}>
              {displayName(league, p.id)}
            </button>
          ))}
        </div>
        <table className="tabular" aria-live="polite">
          <thead>
            <tr>
              <th scope="col">Disciplína</th>
              {people.map((id) => {
                const total = league.standings.find((s) => s.player === id);
                return (
                  <th scope="col" key={id}>
                    {displayName(league, id)}
                    <strong>{total?.points ?? 0}/{MAX_POINTS} b</strong>
                    {total && league.standings.some((s) => s.points > 0) && <small>{total.place}. miesto</small>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {league.disciplines.map((table) => (
              <tr key={table.key}>
                <th scope="row"><CrownIcon crown={table.key} />{DISCIPLINE_LABELS[table.key].short}</th>
                {people.map((id) => <Result key={id} id={id} table={table} />)}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="lg-hint">Pri krokoch a aktivite znamená 100 % bežný deň každého hráča. Pri zhodnom výkone získajú obaja rovnaký počet bodov.</p>
      </div>
    </dialog>
  );
}

function Result({ table, id }: { table: DisciplineTable; id: string }) {
  const row = table.rows.find((r) => r.player === id);
  if (!row) return <td>{DASH}</td>;
  const value = row.value === null ? DASH : table.unit === "days" ? count(row.value, "day") :
    table.unit === "index" ? `${row.value}/100` : `${row.value} %`;
  return (
    <td>
      <strong>{value}</strong>
      <small>{row.state === "rookie" ? "Rozbeh" : row.place ? `${row.place}. miesto` : "Bez poradia"}</small>
      <span>{row.points}/{table.weight * 3} b</span>
    </td>
  );
}
