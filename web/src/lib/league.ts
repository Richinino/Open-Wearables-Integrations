// The family league as owi serves it (GET /v1/league/{account}).
// owi decides places, points and crowns; the web only shows them (sentences: league-view.ts).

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
  /** Viewer only, in steps or active minutes. */
  baseline?: number | null;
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
export interface LeagueWeek {
  start: string;
  end: string;
  winners: string[];
  rows: { player: string | null; place: number; points: number | null }[];
  disciplines?: DisciplineTable[];
  standings?: Standing[];
}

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
export const CROWN_KEYS: Crown[] = ["week", ...DISCIPLINE_KEYS, "most_steps"];

export const DISCIPLINE_TONE: Record<Discipline, "sleep" | "move" | "sport"> = {
  duration: "sleep", regularity: "sleep", score: "sleep", steps: "move", active: "move", sport: "sport",
};

export const DISCIPLINE_LABELS: Record<Discipline, { name: string; short: string; about: string }> = {
  duration: { name: "Dĺžka spánku", short: "Dĺžka", about: "5 najlepších nocí oproti vlastnému cieľu. Kto má 100 %, má zlato." },
  regularity: { name: "Pravidelnosť", short: "Pravidelnosť", about: "Za posledných 8 dní porovnávame spánok v rovnakom čase. Úplná zhoda je 100." },
  score: { name: "Skóre spánku", short: "Skóre", about: "Priemer z 5 najlepších nocí. 100 % znamená splnenú potrebu spánku." },
  steps: { name: "Kroky", short: "Kroky", about: "Priemer z 5 najlepších ukončených dní. 100 % je tvoj bežný deň (medián za 28 dní pred týždňom)." },
  active: { name: "Aktívne minúty", short: "Aktivita", about: "Priemer z 5 najlepších ukončených dní. 100 % je tvoj bežný deň (medián za 28 dní pred týždňom)." },
  sport: { name: "Šport", short: "Šport", about: "Aspoň jeden 20-minútový tréning za deň. Ráta sa najviac 5 dní." },
};

export const CROWN_LABELS: Record<Crown, string> = {
  week: "víťaz minulého týždňa",
  duration: "koruna za dĺžku spánku",
  regularity: "koruna za pravidelnosť",
  score: "koruna za skóre spánku",
  steps: "koruna za kroky",
  active: "koruna za aktívne minúty",
  sport: "koruna za šport",
  most_steps: "koruna za najviac krokov",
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
  return playerById(league, id)?.name ?? "skrytý hráč";
}
