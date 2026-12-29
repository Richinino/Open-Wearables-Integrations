// The family league as owi serves it (GET /v1/league/{account}) and the words around it.
// owi decides places, points and crowns; the web only shows them. Names are nicknames people
// choose themselves, so every sentence keeps them in the nominative.

import { formatInt, plural } from "./format";

export type Discipline = "duration" | "regularity" | "score" | "steps" | "active" | "sport";
export type Crown = Discipline | "week" | "most_steps";
export type RowState = "ok" | "rookie" | "none";

export interface LeaguePlayer { id: string; name: string; sex: "male" | "female" | null; crowns: Crown[] }
export interface NightRow { player: string; place: number; sleep_minutes: number; goal_minutes: number; share: number; score: number | null }
export interface LeagueNight { day: string; rows: NightRow[]; missing: string[] }
export interface Standing { player: string; place: number; previous_place: number | null; points: number }
export interface DisciplineRow {
  player: string;
  state: RowState;
  place: number | null;
  points: number;
  value: number | null;
  /** Nights or days that count so far, out of `need`. */
  have: number;
  need: number;
  /** Monday to Sunday in the unit of the discipline. */
  days: (number | null)[];
}
export interface DisciplineTable { key: Discipline; weight: 1 | 2; unit: "percent" | "index" | "days"; holders: string[]; rows: DisciplineRow[] }
export interface LeagueWeek { start: string; end: string; winners: string[]; rows: { player: string | null; place: number; points: number | null }[] }

export interface League {
  mode: "preview" | "on";
  today: string;
  week: { start: string; end: string; day: number };
  me: string | null;
  computed_at: string;
  players: LeaguePlayer[];
  night: LeagueNight | null;
  standings: Standing[];
  disciplines: DisciplineTable[];
  most_steps: { holders: string[]; rows: { player: string; average: number }[] };
  family: { done: number; target: number; streak: number; nights: { day: string; met: string[] }[] };
  history: LeagueWeek[];
}

/** What /api/league answers: the league, or that this account does not see one. */
export type LeagueAnswer = { available: false } | { available: true; league: League };

export const DISCIPLINE_KEYS: Discipline[] = ["duration", "regularity", "score", "steps", "active", "sport"];

export const DISCIPLINE_LABELS: Record<Discipline, { name: string; short: string; how: string }> = {
  duration: { name: "Dĺžka spánku", short: "Dĺžka", how: "Koľko z cieľa spánku splníš. Ráta sa 5 najlepších nocí, viac než 100 % sa získať nedá." },
  regularity: { name: "Pravidelnosť spánku", short: "Pravidelnosť", how: "Ako podobne zaspávaš a vstávaš deň čo deň. 100 je úplne rovnako." },
  score: { name: "Skóre spánku", short: "Skóre", how: "Priemer Sleep Performance z 5 najlepších nocí." },
  steps: { name: "Kroky", short: "Kroky", how: "Tvojich 5 najlepších dní oproti tvojmu bežnému dňu. 100 % je tvoj zvyk." },
  active: { name: "Aktívne minúty", short: "Aktivita", how: "Tvojich 5 najlepších dní oproti tvojmu bežnému dňu. 100 % je tvoj zvyk." },
  sport: { name: "Šport", short: "Šport", how: "Dni s tréningom aspoň 20 minút, najviac 5 za týždeň." },
};

export const CROWN_LABELS: Record<Crown, string> = {
  duration: "koruna za dĺžku spánku",
  regularity: "koruna za pravidelnosť spánku",
  score: "koruna za skóre spánku",
  steps: "koruna za kroky",
  active: "koruna za aktívne minúty",
  sport: "koruna za šport",
  week: "víťaz minulého týždňa",
  most_steps: "najviac krokov",
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** The fields every view relies on; anything else means a version the web does not know. */
export function isLeague(body: unknown): body is League {
  if (!isRecord(body) || !isRecord(body.week) || !isRecord(body.most_steps) || !isRecord(body.family)) return false;
  return (
    (body.mode === "preview" || body.mode === "on") &&
    typeof body.week.start === "string" &&
    [body.players, body.standings, body.disciplines, body.history, body.most_steps.rows, body.family.nights].every(Array.isArray) &&
    (body.night === null || (isRecord(body.night) && Array.isArray(body.night.rows) && Array.isArray(body.night.missing)))
  );
}

export function playerById(league: League, id: string | null): LeaguePlayer | null {
  return league.players.find((player) => player.id === id) ?? null;
}

export function displayName(league: League, id: string | null): string {
  if (id !== null && id === league.me) return "Ty";
  return playerById(league, id)?.name ?? "Skrytý hráč";
}

export function pointsText(points: number): string {
  return `${formatInt(points)} ${plural(points, "bod", "body", "bodov")}`;
}

export function nightsText(count: number): string {
  return `${formatInt(count)} ${plural(count, "noc", "noci", "nocí")}`;
}

/** "3 z 5 nocí" while fewer nights or days than the closing asks for are in. */
export function progressText(key: Discipline, row: DisciplineRow): string | null {
  if (key === "sport" || row.have >= row.need) return null;
  const unit = key === "duration" || key === "score" || key === "regularity" ? "nocí" : "dní";
  // Four pairs of neighbouring nights are five nights.
  return key === "regularity" ? "treba 5 nocí po sebe" : `${row.have} z ${row.need} ${unit}`;
}

export function valueText(key: Discipline, value: number | null): string {
  if (value === null) return "–";
  if (key === "sport") return `${formatInt(value)} ${plural(value, "deň", "dni", "dní")}`;
  return key === "regularity" || key === "score" ? formatInt(value) : `${formatInt(value)} %`;
}

/** The gap as an accusative after "o": "o 1 minútu", "o 2 body", "o 5 percent". */
function gapText(key: Discipline, gap: number, goalMinutes: number): string {
  switch (key) {
    case "duration": {
      const minutes = Math.max(1, Math.round((gap / 100) * goalMinutes));
      return `${minutes} ${plural(minutes, "minútu", "minúty", "minút")} spánku za noc`;
    }
    case "steps":
    case "active":
      return `${gap} ${plural(gap, "percento", "percentá", "percent")}`;
    case "sport":
      return `${gap} ${plural(gap, "deň", "dni", "dní")} so športom`;
    default:
      return `${gap} ${plural(gap, "bod", "body", "bodov")}`;
  }
}

const ADVICE: Record<Discipline, string> = {
  duration: "Stačí zaspať o niečo skôr.",
  regularity: "Pomôže zaspať dnes v rovnakom čase ako včera.",
  score: "Pomôže dlhšia noc v obvyklom čase.",
  steps: "Pomôže krátka prechádzka navyše.",
  active: "Pomôže pár minút rýchlejšej chôdze.",
  sport: "Stačí tréning na 20 minút.",
};

/** One sentence on where the viewer stands in a discipline and what would close the gap. */
export function leagueHint(league: League, key: Discipline): string {
  const table = league.disciplines.find((item) => item.key === key);
  const mine = table?.rows.find((row) => row.player === league.me);
  if (!table || !mine) return "";
  if (mine.state === "rookie") return "Zbierame tvoj priemer. Treba naň aspoň 7 dní s hodinkami.";
  if (mine.state === "none" || mine.value === null) return "Tento týždeň tu ešte nemáš dosť dát.";
  if (key === "sport" && mine.value === 0) return "Tento týždeň ešte bez tréningu. Stačí 20 minút.";
  const value = mine.value;
  const goal = league.night?.rows.find((row) => row.player === league.me)?.goal_minutes ?? 450;
  const others = table.rows.filter((row) => row.player !== league.me && row.value !== null && row.place !== null);
  const ahead = others.filter((row) => (row.value as number) > value).sort((a, b) => (a.value as number) - (b.value as number))[0];
  if (ahead) {
    const gap = (ahead.value as number) - value;
    return `${displayName(league, ahead.player)} je pred tebou o ${gapText(key, gap, goal)}. ${ADVICE[key]}`;
  }
  if (key === "duration" && value >= 100) return "Cieľ spánku máš splnený na 100 %. Lepšie sa už nedá.";
  const equal = others.find((row) => row.value === value);
  if (equal) return `Na čele si spolu s ďalším hráčom: ${displayName(league, equal.player)}.`;
  const behind = others.sort((a, b) => (b.value as number) - (a.value as number))[0];
  if (!behind) return "Zatiaľ si tu jediný hráč s dátami.";
  return `Vedieš. ${displayName(league, behind.player)} je za tebou o ${gapText(key, value - (behind.value as number), goal)}.`;
}

/** Who has no night yet: "Peter ešte nemá dnešnú noc." */
export function missingText(league: League): string | null {
  const missing = league.night?.missing ?? [];
  if (missing.length === 0) return null;
  const others = missing.filter((id) => id !== league.me).map((id) => displayName(league, id));
  if (missing.includes(league.me ?? "")) {
    return others.length === 0 ? "Tvoja noc ešte neprišla." : `Tvoja noc ešte neprišla a chýba aj ${others.join(", ")}.`;
  }
  return others.length === 1 ? `${others[0]} ešte nemá dáta za túto noc.` : `Ešte nemajú dáta za túto noc: ${others.join(", ")}.`;
}

export function familyText(league: League): string {
  const { done, target, streak } = league.family;
  const left = target - done;
  if (left <= 0) return `Splnené! Reťaz bude mať ${streak + 1} ${plural(streak + 1, "týždeň", "týždne", "týždňov")}.`;
  return `Ešte ${nightsText(left)} do rodinného cieľa.`;
}

/** Steps up (+) or down (-) since the end of yesterday; 0 when there is nothing to compare. */
export function movement(standing: Standing): number {
  return standing.previous_place === null ? 0 : standing.previous_place - standing.place;
}
