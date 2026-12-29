import { describe, expect, it } from "vitest";

import { DEMO_LEAGUE } from "./demo-league";
import { CROWN_KEYS, displayName, type Discipline, type DisciplineRow, type League } from "./league";
import {
  archivedBoard, archiveSentence, personalAverage, boardRows, boardSentence, count, crownHolders, crownMove, crownNews, familyAlt, familyText, holdersText, nightWords, outOf, plain, weekRange, yesterdaysOrder,
  type BoardView,
} from "./league-view";

// Jana (p1), Eva (p2, the viewer) and Peter (p3); see demo-league.ts.
const league = (change: (copy: League) => void = () => {}): League => {
  const copy = structuredClone(DEMO_LEAGUE);
  change(copy);
  return copy;
};
const row = (copy: League, key: Discipline, player: string): DisciplineRow =>
  copy.disciplines.find((table) => table.key === key)!.rows.find((item) => item.player === player)!;
const say = (copy: League, view: BoardView): string => {
  const { lead, way } = boardSentence(copy, view);
  return `${plain(lead)} ${way}`.trim().replaceAll("\u00a0", " ");
};
const clean = (text: string) => text.replaceAll("\u00a0", " ");
const monday = () => league((copy) => {
  copy.today = "2027-01-11";
  copy.week = { start: "2027-01-11", end: "2027-01-17", day: 1 };
  copy.night = null;
  copy.standings = copy.standings.map((item) => ({ ...item, place: 1, previous_place: null, points: 0 }));
  for (const table of copy.disciplines) table.rows = table.rows.map((item) => ({ ...item, state: "none", place: null, points: 0, value: null, have: 0, days: Array(7).fill(null) }));
  copy.most_steps.rows = [];
  copy.family = { done: 0, target: 9, streak: 3, nights: [] };
});

describe("Slovak forms", () => {
  it("counts", () => {
    expect([1, 2, 5, 0].map((n) => clean(count(n, "point")))).toEqual(["1 bod", "2 body", "5 bodov", "0 bodov"]);
    expect([5, 4, 7, 11].map((n) => clean(outOf(n)))).toEqual(["z 5", "zo 4", "zo 7", "z 11"]);
    expect(clean(weekRange("2027-01-04", "2027-01-10"))).toBe("4. – 10. 1.");
    expect(clean(weekRange("2026-12-28", "2027-01-03"))).toBe("28. 12. – 3. 1.");
  });


});

describe("the night", () => {
  const words = (copy: League) => { const { one, two, tip } = nightWords(copy); return clean([one, two, tip ? plain(tip) : ""].join(" ").trim()); };

  it("names the best night and what was missing to the goal", () => {
    expect(words(league())).toBe("Najlepšiu noc má Jana. Tebe do cieľa chýbalo 49 min. Zaspi dnes o 50 min skôr a vyjdeš nad horizont.");
  });

  it("has words for a reached goal, everyone above, a missing night and none at all", () => {
    expect(words(league((copy) => { Object.assign(copy.night!.rows[1], { place: 1, sleep_minutes: 480 }); }))).toContain("Najlepšiu noc máte ty a Jana. Cieľ máš splnený.");
    expect(words(league((copy) => { for (const item of copy.night!.rows) Object.assign(item, { place: 1, sleep_minutes: item.goal_minutes }); }))).toContain("Všetci sú nad horizontom. Zlato má dnes každý.");
    expect(words(league((copy) => { copy.night!.rows.splice(1, 1); copy.night!.missing = ["p2"]; }))).toContain("Tvoja noc ešte neprišla.");
    expect(words(monday())).toContain("Nový týždeň, čistá obloha.");
    expect(words(league((copy) => { copy.night = null; }))).toContain("Dnešné noci ešte neprišli.");
  });

  it("does not ask for an impossible bedtime after a very short night", () => {
    expect(words(league((copy) => { copy.night!.rows[1].sleep_minutes = 240; }))).toContain("aspoň o hodinu skôr");
  });
});

describe("the board", () => {
  it("shows the gap to first place and the lead", () => {
    expect(boardRows(league(), "week").map((item) => [item.player, item.place, item.number, clean(item.gap), clean(item.aside)])).toEqual([
      ["p1", 1, "23", "náskok 4 body", "↑ včera 2."],
      ["p2", 2, "19", "4 body na 1. miesto", "↓ včera 1."],
      ["p3", 3, "16", "7 bodov na 1. miesto", ""],
    ]);
    expect(boardRows(league(), "duration").map((item) => clean(item.have))).toEqual(["4 z 5 nocí", "4 z 5 nocí", "3 z 5 nocí"]);
  });

  it("splits the week line into the points of each discipline", () => {
    for (const item of boardRows(league(), "week")) expect(item.parts.reduce((sum, part) => sum + part.points, 0)).toBe(Number(item.number));
  });

  it("keeps rookies and people without data on the board without a place", () => {
    const steps = boardRows(league(), "steps");
    expect(steps.at(-1)).toMatchObject({ player: "p3", place: null, number: "–", gap: "zbiera sa bežný deň" });
    expect(boardRows(monday(), "week").every((item) => item.place === null && item.gap === "")).toBe(true);
    expect(boardRows(monday(), "duration")).toHaveLength(3);
  });

  it("shares a place", () => {
    expect(clean(boardRows(league(), "active")[0].gap)).toBe("spoločné 1. miesto");
    expect(holdersText(league(), "active").replaceAll("\u00a0", " ")).toBe("Ty a Jana");
  });

  it("remembers yesterday's order only when somebody moved", () => {
    expect(yesterdaysOrder(league())).toEqual(["p2", "p1", "p3"]);
    expect(yesterdaysOrder(league((copy) => { for (const item of copy.standings) item.previous_place = item.place; }))).toBeNull();
    expect(yesterdaysOrder(monday())).toBeNull();
  });
});

describe("the sentence under the board", () => {
  it("counts the way to the rival ahead", () => {
    expect(say(league(), "week")).toBe("Na 1. miesto ti chýbajú 4 body. Dĺžka spánku · tu na lídra strácaš 2 body.");
    expect(say(league(), "duration")).toBe("Na 1. miesto ti chýba asi 35 minút spánku v priemere na noc. Ráta sa 5 najlepších nocí, zatiaľ máš 4.");
    expect(say(league(), "regularity")).toContain("Na 1. miesto ti chýba 12 bodov.");
  });

  it("shows a real zero in sport without awarding a rank", () => {
    const copy = league((copy) => { Object.assign(row(copy, "sport", "p1"), { place: null, points: 0, value: 0 }); });
    const zero = boardRows(copy, "sport")[1];
    expect(zero).toMatchObject({ number: "0", place: null, aside: "0/3 b" });
    expect(clean(zero.gap)).toBe("3 dni na 1. miesto");
  });

  it("tells the leader about the lead and the crown", () => {
    expect(say(league(), "steps")).toContain("Vedieš o 22 percentuálnych bodov. Koruna je tvoja.");
    expect(say(league(), "active")).toContain("Ty a Jana máte rovnako. Koruna je zatiaľ spoločná.");
    expect(say(league((copy) => { copy.me = "p1"; }), "week")).toBe("Vedieš o 4 body. Rozhodne nedeľa, poradie sa môže ešte otočiť.");
  });

  it("never promises more than a full sleep goal", () => {
    const full = league((copy) => { row(copy, "duration", "p1").value = 100; });
    expect(say(full, "duration")).toContain("45 minút");
    const both = league((copy) => { for (const player of ["p1", "p2"]) Object.assign(row(copy, "duration", player), { value: 100, place: 1, points: 6 }); });
    expect(say(both, "duration")).toBe("Máš plný cieľ a s ním zlato. To isté môžu mať všetci.");
  });

  it("has words for a rookie, no data, an empty week, no sport, one player and a visitor", () => {
    expect(say(league((copy) => { copy.me = "p3"; }), "steps")).toBe("Zbierame tvoj bežný deň. Na výpočet mediánu treba aspoň 7 dní s hodinkami. Dovtedy máš 2 body za rozbeh.");
    expect(say(league((copy) => { Object.assign(row(copy, "score", "p2"), { state: "none", place: null, value: null }); }), "score")).toContain("Tu ešte nemáš dosť dát.");
    expect(say(monday(), "week")).toContain("Nový týždeň, všetci od nuly.");
    expect(say(monday(), "week")).toContain("príde dnes o 12:00.");
    const closed = monday();
    closed.history.unshift({ start: "2027-01-04", end: "2027-01-10", winners: ["p1"], rows: [] });
    expect(say(closed, "week")).not.toContain("12:00");
    expect(say(monday(), "duration")).toBe("Začína sa od nuly. Koruna zatiaľ ostáva, kde bola.");
    expect(say(league((copy) => { for (const item of copy.disciplines[5].rows) Object.assign(item, { value: 0, place: 1 }); }), "sport")).toContain("Tento týždeň ešte nikto nešportoval.");
    expect(say(league((copy) => { copy.players = [copy.players[1]]; copy.standings = [{ player: "p2", place: 1, previous_place: null, points: 9 }]; }), "week")).toContain("Zatiaľ hráš bez súpera.");
    expect(say(league((copy) => { copy.me = null; }), "week")).toBe("Vedie Jana.");
  });

  it("works for every view and every viewer", () => {
    for (const me of ["p1", "p2", "p3", null]) for (const data of [league(), monday()]) {
      data.me = me;
      for (const view of ["week", "duration", "regularity", "score", "steps", "active", "sport"] as const) {
        expect(say(data, view)).not.toMatch(/undefined|NaN|null|Infinity/);
        expect(boardRows(data, view)).toHaveLength(3);
      }
    }
  });
});

describe("a crown changes hands", () => {
  const before = crownHolders(league());

  it("finds the move, the viewer's own first", () => {
    const now = league((copy) => {
      copy.players[0].crowns = copy.players[0].crowns.filter((crown) => crown !== "duration" && crown !== "score");
      copy.players[1].crowns.push("score");
      copy.players[2].crowns.push("duration");
    });
    expect(crownMove(before, now, CROWN_KEYS)).toEqual({ crown: "score", from: "p1", to: "p2" });
    expect(clean(plain(crownNews(now, { crown: "score", from: "p1", to: "p2" }).lead))).toBe("Super! Koruna za skóre spánku je tvoja.");
  });

  it("stays quiet when nothing moved, for shared crowns and for people who left", () => {
    expect(crownMove(before, league(), CROWN_KEYS)).toBeNull();
    expect(crownMove({ active: ["p1"] }, league(), CROWN_KEYS)).toBeNull();
    expect(crownMove({ duration: ["p9"] }, league(), CROWN_KEYS)).toBeNull();
  });

  it("says who took it and how to get it back", () => {
    const news = crownNews(league(), { crown: "duration", from: "p2", to: "p1" });
    expect(clean(`${plain(news.lead)} ${news.way}`)).toBe("Ojoj, koruna za dĺžku spánku ti ušla. Má ju Jana. Na 1. miesto ti chýba asi 35 minút spánku v priemere na noc.");
  });
});

describe("the family goal", () => {
  it("counts down, notices a near miss and celebrates", () => {
    expect(clean(familyText(league()))).toBe("Chýba už len jedna noc. Je jedno čia, svieti všetkým. Dnes ti do hviezdy chýbala jediná minúta.");
    expect(clean(familyText(league((copy) => { copy.family.done = 5; copy.me = null; })))).toBe("Chýbajú ešte 3 noci. Je jedno čie, svietia všetkým.");
    expect(clean(familyText(league((copy) => { copy.family.done = 9; })))).toContain("predĺži na 3 týždne");
    expect(clean(familyText(monday()))).toBe("Do nedele treba 9 nocí v cieli. Je jedno čie, svietia všetkým.");
  });

  it("lists the nights for screen readers", () => {
    expect(clean(familyAlt(league()))).toBe("po: Jana a Peter; ut: Ty a Jana; st: Ty a Jana; št: Jana");
  });
});

describe("names", () => {
  it("hides who left", () => {
    expect([displayName(league(), "p2"), displayName(league(), "p1"), displayName(league(), null)]).toEqual(["Ty", "Jana", "skrytý hráč"]);
  });
});

describe("archive and baseline", () => {
  it("shows only the snapshot's crowns, standings and discipline results", () => {
    const live = league();
    const previous = live.history[1];
    expect(archivedBoard(live, previous)).toBeNull();
    previous.standings = previous.rows.map((r) => ({ player: r.player!, points: r.points!, place: r.place, previous_place: null }));
    previous.disciplines = structuredClone(live.disciplines);
    const old = archivedBoard(live, previous)!;
    expect(old.night).toBeNull();
    expect(crownHolders(old).week).toEqual(["p2"]);
    expect(crownHolders(live).week).toEqual(["p1"]);
    expect(plain(archiveSentence(old, "week").lead)).toContain("Ty");
    expect(boardRows(old, "week")[0].number).toBe("24");
    expect(clean(archiveSentence(old, "regularity").way)).toContain("12 bodov");
  });

  it("uses only my own baseline and labels estimates", () => {
    const live = league();
    row(live, "steps", "p1").baseline = 9000;
    expect(personalAverage(live, "steps")).toBe("");
    row(live, "steps", "p2").baseline = 8000;
    expect(clean(personalAverage(live, "steps"))).toBe("Tvoj základ 8 000 krokov · priemer ≈ 9 440 krokov");
  });
});
