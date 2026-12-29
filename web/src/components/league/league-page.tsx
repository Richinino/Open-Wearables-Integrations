"use client";

import { useState } from "react";
import { EmptyState } from "@/components/ui/parts";
import { PageHead } from "@/components/ui/tile";
import { useLeague } from "@/lib/use-league";
import { archivedBoard, weekRange, type BoardView } from "@/lib/league-view";
import { weekdayIndex } from "@/lib/dates";
import { Board } from "./board";
import "./league.css";
import { LeagueDefs } from "./marks";
import { NightTile } from "./night";
import { FamilyTile, HistoryTile, RulesTile, StepsTile } from "./tiles";

const WEEKDAYS = ["pondelok", "utorok", "streda", "štvrtok", "piatok", "sobota", "nedeľa"];

export function TrialBadge({ short = false }: { short?: boolean }) {
  return <span className="lg-trial">{short ? "Skúšobná verzia" : "Skúšobná verzia · vidíš ju len ty"}</span>;
}

export function LeaguePage() {
  const { league, available, error } = useLeague();
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<BoardView>("week");
  if (!league) {
    if (available === false) return <EmptyState title="Liga tu zatiaľ nie je">Rodinná liga sa ešte len chystá.</EmptyState>;
    if (error) return <EmptyState title="Liga je teraz nedostupná">Zdroj dát neodpovedá. Stránka to skúsi znova sama.</EmptyState>;
    return <LeagueSkeleton />;
  }
  const weeks = league.history.filter((week) => week.disciplines?.length && week.standings?.length);
  const index = weeks.findIndex((week) => week.start === selected);
  const archive = index >= 0 ? archivedBoard(league, weeks[index]) : null;
  const openWeek = (start: string) => {
    setView("week");
    setSelected(start);
    requestAnimationFrame(() => {
      const board = document.getElementById("lg-board");
      board?.focus({ preventScroll: true });
      board?.scrollIntoView({ block: "start" });
    });
  };
  return (
    <>
      <LeagueDefs />
      <div className="lg-head">
        <PageHead eyebrow={`Týždeň ${weekRange(league.week.start, league.week.end)} · ${WEEKDAYS[weekdayIndex(league.today)]}`} title="Liga" />
        {league.mode === "preview" && <TrialBadge />}
      </div>
      <div className="lg-page">
        <div data-area="night"><NightTile league={league} /></div>
        <div data-area="board"><Board key={archive?.week.start ?? "current"} league={archive ?? league} live={league}
          view={view} setView={setView} older={weeks[index + 1]?.start} newer={weeks[index - 1]?.start} selectWeek={setSelected} /></div>
        <div data-area="family"><FamilyTile league={league} /></div>
        <div data-area="steps"><StepsTile league={league} /></div>
        <div data-area="hist"><HistoryTile league={league} selected={archive?.week.start} openWeek={openWeek} /></div>
        <div data-area="rules"><RulesTile /></div>
      </div>
    </>
  );
}

function LeagueSkeleton() {
  const block = (height: number) => <div className="glass flex flex-col gap-3 p-6" style={{ minHeight: height }}><span className="skel h-3 w-28" /><span className="skel mt-2 h-12 w-3/5" style={{ borderRadius: 14 }} /></div>;
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-[18px]">
      <span className="sr-only">Načítavam ligu…</span>
      <div className="flex flex-col gap-3 px-1"><span className="skel h-3 w-40" /><span className="skel h-14 w-40" style={{ borderRadius: 16 }} /></div>
      <div className="lg-page"><div data-area="night">{block(560)}</div><div data-area="board">{block(420)}</div><div data-area="family">{block(420)}</div></div>
    </div>
  );
}
