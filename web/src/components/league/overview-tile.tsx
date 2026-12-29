"use client";

import { ROUTES } from "@/components/shell/nav";
import { TileShell, TileTitle } from "@/components/ui/tile";
import { playerById, type League } from "@/lib/league";
import { count } from "@/lib/league-view";
import "./league.css";
import { TrialBadge } from "./league-page";
import { Crowns } from "./marks";
import { Sky } from "./night";

/** Last night of the family in small, and the viewer's place in the week. */
export function LeagueTile({ league }: { league: League }) {
  const mine = league.standings.find((standing) => standing.player === league.me);
  const started = league.standings.some((standing) => standing.points > 0);
  return (
    <TileShell className="lg-mini">
      <div className="lg-mini-head"><TileTitle href={ROUTES.league}>Liga · noc</TileTitle>{league.mode === "preview" && <TrialBadge short />}</div>
      <Sky league={league} size="mini" />
      <div className="lg-mini-foot">
        <span>Týždeň: <strong>{!mine ? "–" : started ? `${mine.place}. miesto, ${count(mine.points, "point")}` : "všetci od nuly"}</strong></span>
        <Crowns crowns={playerById(league, league.me)?.crowns ?? []} />
      </div>
    </TileShell>
  );
}
