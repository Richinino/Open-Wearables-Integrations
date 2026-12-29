import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/league/route";
import { IDENTITY_HEADER } from "./account-identity";
import { DEMO_LEAGUE } from "./demo-league";
import { displayName, familyText, isLeague, leagueHint, missingText, movement, nightsText, pointsText, progressText, valueText, type Discipline, type DisciplineRow, type League } from "./league";

const mocks = vi.hoisted(() => ({ currentSession: vi.fn() }));
vi.mock("./auth", () => ({ currentSession: mocks.currentSession }));

const league = (change: (copy: League) => void = () => {}): League => {
  const copy = structuredClone(DEMO_LEAGUE);
  change(copy);
  return copy;
};
const row = (copy: League, key: Discipline, player: string): DisciplineRow =>
  copy.disciplines.find((table) => table.key === key)!.rows.find((item) => item.player === player)!;

describe("league words", () => {
  it("counts in Slovak", () => {
    expect([1, 2, 5, 0].map(pointsText)).toEqual(["1 bod", "2 body", "5 bodov", "0 bodov"]);
    expect([1, 3, 5].map(nightsText)).toEqual(["1 noc", "3 noci", "5 nocí"]);
    expect([1, 3, 5].map((days) => valueText("sport", days))).toEqual(["1 deň", "3 dni", "5 dní"]);
    expect(valueText("duration", null)).toBe("–");
    expect(valueText("duration", 98)).toBe("98 %");
    expect(valueText("regularity", 86)).toBe("86");
  });

  it("says who is ahead, by how much, and what closes the gap", () => {
    // Eva (me, goal 480): 91 % against 98 % of Jana, 7 % of 480 min = 34 min.
    expect(leagueHint(league(), "duration")).toBe("Jana je pred tebou o 34 minút spánku za noc. Stačí zaspať o niečo skôr.");
    expect(leagueHint(league((copy) => { row(copy, "score", "p1").value = 82; }), "score")).toContain("Jana je pred tebou o 1 bod.");
  });

  it("points at the nearest rival, not at the leader", () => {
    expect(leagueHint(league(), "regularity")).toContain("Jana je pred tebou o 8 bodov.");
  });

  it("tells the leader how close the next one is", () => {
    expect(leagueHint(league(), "steps")).toBe("Vedieš. Jana je za tebou o 22 percent.");
    expect(leagueHint(league(), "active")).toBe("Na čele si spolu s ďalším hráčom: Jana.");
  });

  it("has words for a full goal, a rookie, no data, no sport and nobody else", () => {
    expect(leagueHint(league((copy) => { row(copy, "duration", "p2").value = 100; }), "duration")).toBe("Cieľ spánku máš splnený na 100 %. Lepšie sa už nedá.");
    expect(leagueHint(league((copy) => { copy.me = "p3"; }), "steps")).toContain("Zbierame tvoj priemer");
    expect(leagueHint(league((copy) => { Object.assign(row(copy, "score", "p2"), { state: "none", value: null }); }), "score")).toBe("Tento týždeň tu ešte nemáš dosť dát.");
    expect(leagueHint(league((copy) => { row(copy, "sport", "p2").value = 0; }), "sport")).toBe("Tento týždeň ešte bez tréningu. Stačí 20 minút.");
    expect(leagueHint(league((copy) => { for (const table of copy.disciplines) table.rows = table.rows.filter((item) => item.player === "p2"); }), "steps")).toBe("Zatiaľ si tu jediný hráč s dátami.");
  });

  it("names those whose night has not come yet", () => {
    expect(missingText(league())).toBeNull();
    expect(missingText(league((copy) => { copy.night!.missing = ["p3"]; }))).toBe("Peter ešte nemá dáta za túto noc.");
    expect(missingText(league((copy) => { copy.night!.missing = ["p2"]; }))).toBe("Tvoja noc ešte neprišla.");
    expect(missingText(league((copy) => { copy.night = null; }))).toBeNull();
  });

  it("counts down to the family goal", () => {
    expect(familyText(league())).toBe("Ešte 1 noc do rodinného cieľa.");
    expect(familyText(league((copy) => { copy.family.done = 9; }))).toBe("Splnené! Reťaz bude mať 3 týždne.");
  });

  it("hides who left and shows progress until enough nights are in", () => {
    expect(displayName(league(), "p2")).toBe("Ty");
    expect(displayName(league(), null)).toBe("Skrytý hráč");
    expect(progressText("duration", row(league(), "duration", "p3"))).toBe("3 z 5 nocí");
    expect(progressText("duration", { ...row(league(), "duration", "p3"), have: 5 })).toBeNull();
    expect(movement({ player: "p1", place: 1, previous_place: 2, points: 3 })).toBe(1);
    expect(movement({ player: "p1", place: 1, previous_place: null, points: 3 })).toBe(0);
  });
});

describe("GET /api/league", () => {
  const session = (viewed?: string) => ({
    account: { id: "a1", status: "active", paired: true, session_version: 1 },
    claims: { a: "a1", ...(viewed ? { x: viewed } : {}) },
  });
  const call = (viewed?: string) =>
    GET(new Request("https://zdravie.example.test/api/league", {
      headers: { [IDENTITY_HEADER]: JSON.stringify({ actorId: "a1", dataAccountId: viewed ?? "a1", viewOnly: Boolean(viewed), sessionVersion: 1 }) },
    }));
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv("OWI_API_URL", "https://owi.example.test/owi");
    vi.stubEnv("OWI_WRITE_TOKEN", "unit-test-write-token-0123456789-abcdefghij");
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.currentSession.mockResolvedValue(session());
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("asks owi for the signed-in account", async () => {
    fetchMock.mockResolvedValue(Response.json(DEMO_LEAGUE));
    const response = await call();
    expect(await response.json()).toEqual({ available: true, league: DEMO_LEAGUE });
    expect(fetchMock.mock.calls[0][0]).toBe("https://owi.example.test/owi/v1/league/a1");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("answers that there is no league when owi says 404", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "league_off" }, { status: 404 }));
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ available: false });
  });

  it("shows no league while an admin views another account", async () => {
    mocks.currentSession.mockResolvedValue(session("a2"));
    fetchMock.mockImplementation(async (url) => {
      expect(String(url)).toContain("/v1/accounts/a2");
      return Response.json({ id: "a2", role: "user", status: "active", paired: true, has_samsung: false, session_version: 1, settings: {}, first_name: "Jana", email: "jana@example.test" });
    });
    expect(await (await call("a2")).json()).toEqual({ available: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("needs a session and survives a broken owi", async () => {
    fetchMock.mockResolvedValue(Response.json({ surprise: true }));
    expect((await call()).status).toBe(503);
    mocks.currentSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
  });

  it("knows a league from anything else", () => {
    expect(isLeague(DEMO_LEAGUE)).toBe(true);
    expect(isLeague({ ...DEMO_LEAGUE, night: null })).toBe(true);
    expect([null, [], {}, { ...DEMO_LEAGUE, mode: "off" }, { ...DEMO_LEAGUE, standings: null }].some(isLeague)).toBe(false);
  });
});
