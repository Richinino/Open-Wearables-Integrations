// What the league page says: rows of the board, the gaps between people and the sentences.
// Pure functions, so every Slovak form is tested. Texts never assume the viewer's gender and
// bend a nickname only when the ending is safe; otherwise they name the place instead.

import { addDays, weekdayIndex } from "./dates";
import { DASH, formatDayMonth, formatDuration, formatInt, plural } from "./format";
import {
  DISCIPLINE_KEYS, DISCIPLINE_TONE, displayName, playerById,
  type Crown, type Discipline, type DisciplineRow, type DisciplineTable, type League, type LeagueNight,
} from "./league";

/** Text with emphasised parts. */
export type Rich = (string | { strong: string })[];
export const plain = (text: Rich): string => text.map((part) => (typeof part === "string" ? part : part.strong)).join("");
const b = (strong: string) => ({ strong });

export type BoardView = "week" | Discipline;
export const BOARD_VIEWS: BoardView[] = ["week", ...DISCIPLINE_KEYS];
/** 3 disciplines × 3 points × 2 and 3 × 3 × 1. */
export const MAX_POINTS = 27;

const NB = "\u00a0";
const WEEKDAYS = ["po", "ut", "st", "št", "pi", "so", "ne"];

type Form = readonly [string, string, string];
const FORMS = {
  point: ["bod", "body", "bodov"],
  night: ["noc", "noci", "nocí"],
  day: ["deň", "dni", "dní"],
  minute: ["minúta", "minúty", "minút"],
  week: ["týždeň", "týždne", "týždňov"],
  percent: ["%", "%", "%"],
} as const satisfies Record<string, Form>;

export const count = (n: number, form: keyof typeof FORMS): string => `${formatInt(n)}${NB}${plural(n, ...(FORMS[form] as Form))}`;
const missing = (n: number) => plural(n, "chýba", "chýbajú", "chýba");
const missed = (n: number) => plural(n, "chýbala", "chýbali", "chýbalo");
/** "z 5", but "zo 4", "zo 6", "zo 7". */
export const outOf = (n: number): string => `${/^(4|6|7|1[467]|[467]\d)$/.test(String(n)) ? "zo" : "z"}${NB}${n}`;
const join = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} a${NB}${names.at(-1)}`);

/** The viewer first, then the others: "Ty a Jana". */
export function namesOf(league: League, ids: (string | null)[]): string {
  return join([...ids].sort((x, y) => Number(y === league.me) - Number(x === league.me)).map((id) => displayName(league, id)));
}

const IRREGULAR = new Map([["Peter", "Petra"], ["Alexander", "Alexandra"], ["Pavol", "Pavla"], ["Otec", "Otca"], ["Ocko", "Ocka"], ["Dedo", "Deda"]]);

/** Accusative of a nickname ("na Janu"), or null when the ending is not safe to bend. */
export function accusative(name: string, sex: "male" | "female" | null): string | null {
  const known = IRREGULAR.get(name);
  if (known) return known;
  if (!sex || !/^\p{L}\p{Ll}+$/u.test(name)) return null;
  if (name.endsWith("a")) return `${name.slice(0, -1)}u`;
  if (sex === "female") return null;
  if (name.endsWith("o")) return `${name.slice(0, -1)}a`;
  if (name.endsWith("ec")) return `${name.slice(0, -2)}ca`;
  return /[bcčdďfghjkľlmnňprsštťvzž]$/.test(name) ? `${name}a` : null;
}

export function weekRange(start: string, end: string): string {
  const from = start.slice(5, 7) === end.slice(5, 7) ? `${Number(start.slice(8, 10))}.` : formatDayMonth(start);
  return `${from} – ${formatDayMonth(end)}`.replaceAll(" ", NB);
}

// ---------------------------------------------------------------------------------- night

export const reachedGoal = (row: { sleep_minutes: number; goal_minutes: number }): boolean => row.sleep_minutes >= row.goal_minutes;

export function nightWords(league: League): { one: string; two: string; tip: Rich | null } {
  const night: LeagueNight | null = league.night;
  if (!night || night.rows.length === 0) {
    return league.week.day === 1
      ? { one: "Nový týždeň, čistá obloha.", two: "Prvá noc sa ukáže, hneď ako ju pošlú hodinky.", tip: ["Každá noc v cieli rozsvieti na oblohe jednu hviezdu."] }
      : { one: "Dnešné noci ešte neprišli.", two: "Ukážu sa, hneď ako ich pošlú hodinky.", tip: null };
  }
  const best = night.rows.filter((row) => row.place === 1).map((row) => row.player);
  const mine = night.rows.find((row) => row.player === league.me);
  const all = night.rows.length > 1 && night.missing.length === 0 && night.rows.every(reachedGoal);
  const others = best.filter((id) => id !== league.me).map((id) => displayName(league, id));
  const iAmBest = others.length < best.length;
  const one = all ? "Všetci sú nad horizontom."
    : iAmBest ? (others.length ? `Najlepšiu noc máte ty a${NB}${join(others)}.` : "Najlepšiu noc máš ty.")
    : `Najlepšiu noc ${others.length > 1 ? "majú" : "má"} ${join(others)}.`;
  if (!league.me) return { one, two: "", tip: null };
  if (!mine) return { one, two: "Tvoja noc ešte neprišla.", tip: ["Otvor v telefóne appku od hodiniek, nech noc pošle. Kým nepríde, nič nestrácaš."] };
  const gap = mine.goal_minutes - mine.sleep_minutes;
  if (gap <= 0) {
    return { one, two: all ? "Zlato má dnes každý." : iAmBest ? "Cieľ máš splnený." : "Aj ty máš cieľ splnený.", tip: ["Zaspi dnes v rovnakom čase a ostaneš hore. Pomôže to aj pravidelnosti."] };
  }
  const tip: Rich = gap > 90
    ? ["Skús dnes zaspať aspoň o ", b("hodinu skôr"), ". Ráta sa 5 najlepších nocí, jedna slabšia neprekáža."]
    : ["Zaspi dnes o ", b(`${Math.ceil(gap / 5) * 5}${NB}min skôr`), " a vyjdeš nad horizont."];
  return { one, two: `Tebe do cieľa ${missed(gap % 60 || Math.floor(gap / 60))} ${formatDuration(gap).replaceAll(" ", NB)}.`, tip };
}

// ---------------------------------------------------------------------------------- board

export interface BoardRow {
  player: string;
  /** Null while there is nothing to rank. */
  place: number | null;
  number: string;
  unit: string;
  unitShort: string;
  /** "4 body na 1. miesto", "náskok 4 body", or why there is no place. */
  gap: string;
  /** Points of a discipline, or yesterday's place of the week. */
  aside: string;
  /** 0..1, the length of the measuring line. */
  measure: number;
  /** Points per discipline for the week, in their colours. */
  parts: { key: Discipline; tone: "sleep" | "move"; points: number }[];
  days: (number | null)[];
  /** Nights or days that count so far. */
  have: string;
  holder: boolean;
}

export const tableOf = (league: League, key: Discipline): DisciplineTable | undefined => league.disciplines.find((table) => table.key === key);
const pointsOf = (table: DisciplineTable, player: string): number => table.rows.find((row) => row.player === player)?.points ?? 0;
const weekStarted = (league: League): boolean => league.standings.some((standing) => standing.points > 0);

function gapForm(view: BoardView): "point" | "percent" | "day" {
  return view === "week" || view === "regularity" ? "point" : view === "sport" ? "day" : "percent";
}

function waitingText(league: League, key: Discipline, row: DisciplineRow): string {
  if (row.state === "rookie") return row.player === league.me ? "zbierame tvoj bežný deň" : "zbiera sa bežný deň";
  return key === "regularity" ? "treba 5 nocí po sebe" : "zatiaľ málo dát";
}

function haveText(key: Discipline, row: DisciplineRow): string {
  if (key === "sport" || key === "regularity" || row.have === 0) return "";
  return `${Math.min(row.have, row.need)}${NB}${outOf(row.need)}${NB}${DISCIPLINE_TONE[key] === "sleep" ? "nocí" : "dní"}`;
}

/** Everyone in the order of the board; people without a place stay at the end. */
export function boardRows(league: League, view: BoardView): BoardRow[] {
  const ranked: { row: BoardRow; value: number | null }[] = [];
  if (view === "week") {
    const started = weekStarted(league);
    for (const standing of league.standings) {
      const { previous_place: was, place, points } = standing;
      ranked.push({
        value: started ? points : null,
        row: {
          player: standing.player, place: started ? place : null, number: formatInt(points),
          unit: plural(points, ...FORMS.point), unitShort: "b", gap: "",
          aside: started && was !== null && was !== place ? `${was > place ? "↑" : "↓"}${NB}včera${NB}${was}.` : "",
          measure: Math.min(1, points / MAX_POINTS),
          parts: league.disciplines.map((table) => ({ key: table.key, tone: DISCIPLINE_TONE[table.key], points: pointsOf(table, standing.player) })).filter((part) => part.points > 0),
          days: [], have: "", holder: false,
        },
      });
    }
  } else {
    const table = tableOf(league, view);
    const values = (table?.rows ?? []).flatMap((row) => [row.value ?? 0, ...row.days.map((day) => day ?? 0)]);
    const top = view === "sport" ? 5 : Math.max(100, ...values);
    for (const row of table?.rows ?? []) {
      const value = row.state === "ok" && row.place !== null && row.value !== null ? Math.round(row.value) : null;
      const unit = value === null ? "" : view === "sport" ? plural(value, ...FORMS.day) : view === "regularity" ? "" : "%";
      ranked.push({
        value,
        row: {
          player: row.player, place: value === null ? null : row.place, number: value === null ? DASH : formatInt(value), unit, unitShort: unit,
          gap: value === null ? waitingText(league, view, row) : "",
          aside: row.points ? `+${row.points}${NB}b` : "",
          measure: Math.max(0, Math.min(1, (value ?? 0) / top)), parts: [],
          days: row.days.some((day) => day !== null) ? row.days.map((day) => (day === null ? null : Math.max(0, Math.min(1, day / (view === "sport" ? 1 : top))))) : [],
          have: value === null && row.state === "none" && row.have === 0 ? "" : haveText(view, row),
          holder: table?.holders.includes(row.player) ?? false,
        },
      });
    }
  }
  const form = gapForm(view);
  ranked.forEach(({ row, value }, index) => {
    if (row.place === null || value === null) return;
    const ahead = ranked.slice(0, index).reverse().find((other) => other.row.place !== null && other.row.place < row.place!);
    if (ahead) {
      row.gap = `${count(ahead.value! - value, form)} na${NB}${ahead.row.place}.${NB}miesto`;
      return;
    }
    const behind = ranked.slice(index + 1).find((other) => other.row.place !== null && other.row.place > row.place!);
    const tied = ranked.some((other) => other.row !== row && other.row.place === row.place);
    row.gap = tied ? `spoločné ${row.place}.${NB}miesto` : behind ? `náskok ${count(value - behind.value!, form)}` : "";
  });
  return ranked.map((item) => item.row);
}

/** Yesterday's order of the week, or null when nobody moved. */
export function yesterdaysOrder(league: League): string[] | null {
  if (!weekStarted(league) || league.standings.some((standing) => standing.previous_place === null)) return null;
  const now = league.standings.map((standing) => standing.player);
  const before = [...league.standings].sort((x, y) => x.previous_place! - y.previous_place! || x.place - y.place).map((standing) => standing.player);
  return before.join() === now.join() ? null : before;
}

/** Whose crown a key of the board stands for. */
export function holdersText(league: League, view: BoardView): string {
  if (view === "week") {
    const lead = weekStarted(league) ? league.standings.filter((standing) => standing.place === 1).map((standing) => standing.player) : [];
    return lead.length ? namesOf(league, lead) : "ešte bez bodov";
  }
  const holders = tableOf(league, view)?.holders ?? [];
  return holders.length ? namesOf(league, holders) : "voľná koruna";
}

// ------------------------------------------------------------------------------ sentences

export interface Sentence { lead: Rich; way: string }

const myGoal = (league: League): number => league.night?.rows.find((row) => row.player === league.me)?.goal_minutes ?? 450;
/** Percent of the sleep goal as minutes per night, in fives. */
const nightMinutes = (league: League, percent: number): number => Math.max(5, Math.round(((percent / 100) * myGoal(league)) / 5) * 5);

/** "Na Janu", or "Na 1. miesto" when the name cannot be bent. */
function towards(league: League, player: string, place: number): string {
  const person = playerById(league, player);
  const bent = person && accusative(person.name, person.sex);
  return `Na ${bent ?? `${place}.${NB}miesto`}`;
}

const VALUE_CAP: Partial<Record<Discipline, number>> = { duration: 100, sport: 5 };

/** Points of everybody in one discipline if the viewer had `value`. Mirrors league_rules.py. */
function pointsWith(table: DisciplineTable, me: string, value: number): Map<string, number> {
  const values = table.rows.filter((row) => row.place !== null && row.value !== null).map((row) => ({ player: row.player, value: row.player === me ? value : Math.round(row.value!) }));
  const points = new Map(table.rows.map((row) => [row.player, row.points]));
  for (const row of values) points.set(row.player, Math.max(0, 3 - values.filter((other) => other.value > row.value).length) * table.weight);
  return points;
}

const COST: Record<Discipline, number> = { duration: 1, regularity: 1.2, score: 1.1, steps: 0.8, active: 0.8, sport: 12 };

/** The cheapest overtaking that helps most against `rival`: what it takes and the points left. */
function bestMove(league: League, rival: string): { effort: string; left: number } | null {
  const me = league.me;
  if (!me) return null;
  const moves = league.disciplines.flatMap((table) => {
    const mine = table.rows.find((row) => row.player === me);
    if (!mine || mine.place === null || mine.value === null) return [];
    const next = table.rows.filter((row) => row.place !== null && row.value !== null && row.place < mine.place!).sort((x, y) => x.value! - y.value!)[0];
    if (!next) return [];
    const goal = Math.min(Math.round(next.value!) + 1, VALUE_CAP[table.key] ?? Infinity);
    const after = pointsWith(table, me, goal);
    const total = (player: string) => league.disciplines.reduce((sum, other) => sum + (other.key === table.key ? (after.get(player) ?? 0) : pointsOf(other, player)), 0);
    const n = Math.max(1, Math.round(next.value!) - Math.round(mine.value));
    const effort: Record<Discipline, string> = {
      duration: `Asi ${count(nightMinutes(league, next.value! - mine.value), "minute")} spánku za noc navyše`,
      regularity: `Pravidelnosť vyššia o ${count(n, "point")}`,
      score: `Skóre spánku vyššie o ${count(n, "percent")}`,
      steps: `O ${count(n, "percent")} viac krokov`,
      active: `O ${count(n, "percent")} viac pohybu`,
      sport: `Ešte ${count(n, "day")} so športom`,
    };
    return [{ effort: effort[table.key], left: total(rival) - total(me), cost: n * COST[table.key] }];
  });
  moves.sort((x, y) => Number(x.left > 0) - Number(y.left > 0) || (x.left > 0 ? x.left - y.left : 0) || x.cost - y.cost);
  return moves[0] ?? null;
}

function weekSentence(league: League, rows: BoardRow[]): Sentence {
  const mine = league.standings.find((standing) => standing.player === league.me);
  if (!weekStarted(league)) {
    const closed = league.history[0]?.end;
    const waiting = league.week.day === 1 && closed !== undefined && closed < addDays(league.week.start, -1);
    return { lead: ["Nový týždeň, všetci od nuly."], way: `Koruny ostávajú, kde sú, kým ich niekto neprevezme.${waiting ? " Výsledok minulého týždňa príde dnes o 12:00." : ""}` };
  }
  if (!mine) return { lead: [`${rows.filter((row) => row.place === 1).length > 1 ? "Vedú" : "Vedie"} ${holdersText(league, "week")}.`], way: "" };
  if (league.players.length === 1) return { lead: ["Zatiaľ hráš bez súpera."], way: "Poradie ožije, len čo sa pridá niekto ďalší." };
  const ahead = league.standings.filter((standing) => standing.points > mine.points).at(-1);
  if (!ahead) {
    const tied = league.standings.filter((standing) => standing.place === mine.place);
    if (tied.length > 1) return { lead: [`${namesOf(league, tied.map((standing) => standing.player))} máte rovnako, `, b(count(mine.points, "point")), "."], way: "Prvé miesto je zatiaľ spoločné. Rozhodne pár ďalších nocí." };
    const behind = league.standings.find((standing) => standing.points < mine.points);
    return { lead: behind ? ["Vedieš o ", b(count(mine.points - behind.points, "point")), "."] : ["Zatiaľ si na čele."], way: "Rozhodne nedeľa, poradie sa môže ešte otočiť." };
  }
  const gap = ahead.points - mine.points;
  const lead: Rich = [`${towards(league, ahead.player, ahead.place)} ti ${missing(gap)} `, b(count(gap, "point")), "."];
  const move = bestMove(league, ahead.player);
  if (!move) return { lead, way: "Do nedele je ešte čas." };
  const after = move.left > 0 ? (move.left < gap ? `a rozdiel klesne na ${count(move.left, "point")}` : "ťa posunie bližšie") : move.left === 0 ? "a máte rovnako bodov" : "a si vyššie";
  return { lead, way: `${move.effort} ${after}.` };
}

const TIPS: Record<Exclude<Discipline, "duration">, string> = {
  regularity: "Skús tri noci po sebe zaspať aj vstať v rovnakom čase.",
  score: "Rastie, keď pospíš celú svoju potrebu na danú noc.",
  steps: "Prechádzka po večeri to pohne.",
  active: "Pohne to aj svižná chôdza.",
  sport: "Ráta sa každý tréning aspoň 20 minút.",
};

/** The sentence under the board: how much is missing, then the way to close it. */
export function boardSentence(league: League, view: BoardView): Sentence {
  const rows = boardRows(league, view);
  if (view === "week") return weekSentence(league, rows);
  const table = tableOf(league, view);
  const mine = table?.rows.find((row) => row.player === league.me);
  const ranked = (table?.rows ?? []).filter((row) => row.place !== null && row.value !== null);
  if (!table || !mine) return { lead: [ranked.length ? `Vedie ${namesOf(league, ranked.filter((row) => row.place === 1).map((row) => row.player))}.` : "Zatiaľ bez poradia."], way: "" };
  if (mine.state === "rookie") return { lead: ["Zbierame tvoj bežný deň."], way: `Porovnáva sa s tvojím priemerom, naň treba aspoň 7 dní s hodinkami.${mine.points ? ` Dovtedy máš ${count(mine.points, "point")} za rozbeh.` : ""}` };
  if (mine.place === null || mine.value === null) {
    return ranked.length === 0
      ? { lead: ["Začína sa od nuly."], way: table.holders.length ? "Koruna zatiaľ ostáva, kde bola." : "" }
      : { lead: ["Tu ešte nemáš dosť dát."], way: view === "regularity" ? "Pravidelnosť potrebuje 5 nocí po sebe." : "Stačí nosiť hodinky aj v noci, miesto sa doplní samo." };
  }
  const value = Math.round(mine.value);
  const open = view !== "sport" && view !== "regularity" && mine.have < mine.need ? `Ráta sa ${mine.need} najlepších ${DISCIPLINE_TONE[view] === "sleep" ? "nocí" : "dní"}, zatiaľ máš ${mine.have}.` : "";
  const ahead = ranked.filter((row) => row.place! < mine.place!).at(-1);
  if (!ahead) {
    if (view === "duration" && value >= 100) return { lead: ["Máš plný cieľ a s ním zlato."], way: "To isté môžu mať všetci." };
    const tied = ranked.filter((row) => row.place === mine.place);
    if (view === "sport" && value === 0) return { lead: ["Tento týždeň ešte nikto nešportoval."], way: TIPS.sport };
    if (tied.length > 1) return { lead: [`${namesOf(league, tied.map((row) => row.player))} máte rovnako.`], way: `${table.holders.includes(mine.player) && table.holders.length > 1 ? "Koruna je zatiaľ spoločná. " : ""}${open}`.trim() };
    const behind = ranked.find((row) => row.place! > mine.place!);
    return { lead: behind ? ["Vedieš o ", b(count(value - Math.round(behind.value!), gapForm(view))), "."] : ["Zatiaľ si tu na čele."], way: `${table.holders.includes(mine.player) ? "Koruna je tvoja. " : ""}${open}`.trim() };
  }
  const to = towards(league, ahead.player, ahead.place!);
  if (view === "duration") {
    const minutes = nightMinutes(league, ahead.value! - mine.value);
    return { lead: [`${to} ti ${missing(minutes)} asi `, b(count(minutes, "minute")), " spánku za noc."], way: open || "Stačí zaspať o toľko skôr." };
  }
  const n = Math.max(1, Math.round(ahead.value!) - value);
  const what: Record<Exclude<Discipline, "duration">, string> = { regularity: " pravidelnosti.", score: " skóre.", steps: " krokov.", active: " pohybu.", sport: " so športom." };
  return { lead: [`${to} ti ${missing(n)} `, b(count(n, gapForm(view))), what[view]], way: `${TIPS[view]} ${open}`.trim() };
}

// --------------------------------------------------------------------------- crown changes

export type CrownHolders = Partial<Record<Crown, string[]>>;

export function crownHolders(league: League): CrownHolders {
  const holders: CrownHolders = {};
  for (const player of league.players) for (const crown of player.crowns) (holders[crown] ??= []).push(player.id);
  return holders;
}

export interface CrownMove { crown: Crown; from: string; to: string }

/**
 * The crown whose journey is worth showing: one that went from one person to one other. The
 * viewer's own gains come first, then losses, then the order of the crowns.
 */
export function crownMove(before: CrownHolders, league: League, order: Crown[]): CrownMove | null {
  const now = crownHolders(league);
  const here = new Set(league.players.map((player) => player.id));
  const moves = order.flatMap((crown) => {
    const from = before[crown], to = now[crown];
    return from?.length === 1 && to?.length === 1 && from[0] !== to[0] && here.has(from[0]) ? [{ crown, from: from[0], to: to[0] }] : [];
  });
  return moves.find((move) => move.to === league.me) ?? moves.find((move) => move.from === league.me) ?? moves[0] ?? null;
}

const CROWN_ACC: Record<Crown, string> = {
  week: "týždeň", duration: "dĺžku spánku", regularity: "pravidelnosť", score: "skóre spánku", steps: "kroky", active: "aktívne minúty", sport: "šport", most_steps: "najviac krokov",
};

export function crownNews(league: League, move: CrownMove): Sentence {
  const what = move.crown === "week" ? "Koruna víťaza týždňa" : `Koruna za ${CROWN_ACC[move.crown]}`;
  if (move.to === league.me) return { lead: ["Super! ", b(what), " je tvoja."], way: "Udržíš ju aj po dnešnej noci?" };
  const lead: Rich = [`${what} zmenila majiteľa. Má ju `, b(displayName(league, move.to)), "."];
  if (move.from !== league.me) return { lead, way: "" };
  return { lead: ["Ojoj, ", b(what.toLowerCase()), ` ti ušla. Má ju ${displayName(league, move.to)}.`], way: move.crown === "week" || move.crown === "most_steps" ? "Zajtra je nový pokus." : plain(boardSentence(league, move.crown).lead) };
}

// --------------------------------------------------------------------------------- family

export function familyText(league: League): string {
  const { done, target, streak } = league.family;
  const left = target - done;
  if (left <= 0) return `Súhvezdie je hotové. Reťaz sa v${NB}pondelok predĺži na ${count(streak + 1, "week")}.`;
  if (done === 0) return `Do nedele treba ${count(left, "night")} v${NB}cieli. Je jedno čie, svietia všetkým.`;
  const lead = left === 1 ? "Chýba už len jedna noc. Je jedno čia, svieti všetkým." : `${plural(left, "Chýba", "Chýbajú", "Chýba")} ešte ${count(left, "night")}. Je jedno čie, svietia všetkým.`;
  const mine = league.night?.rows.find((row) => row.player === league.me);
  const short = mine ? Math.ceil(mine.goal_minutes * 0.9) - mine.sleep_minutes : 0;
  return short > 0 && short <= 10 ? `${lead} Dnes ti do hviezdy ${missed(short)} ${short === 1 ? "jediná minúta" : count(short, "minute")}.` : lead;
}

/** Nights in goal per weekday, for screen readers. */
export function familyAlt(league: League): string {
  return league.family.nights.map((night) => `${WEEKDAYS[weekdayIndex(night.day)]}: ${night.met.length ? namesOf(league, night.met) : "nikto"}`).join("; ") || "Zatiaľ žiadna noc v cieli";
}
