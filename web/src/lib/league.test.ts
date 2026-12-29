import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/league/route";
import { IDENTITY_HEADER } from "./account-identity";
import { DEMO_LEAGUE } from "./demo-league";
import { isLeague } from "./league";

const mocks = vi.hoisted(() => ({ currentSession: vi.fn() }));
vi.mock("./auth", () => ({ currentSession: mocks.currentSession }));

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
