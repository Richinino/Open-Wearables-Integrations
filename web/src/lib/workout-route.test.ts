import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/workouts/[id]/route";
import { createSessionToken } from "./session";
import { IDENTITY_HEADER } from "./account-identity";
import { TEST_ACCOUNT, TEST_CLAIMS, TEST_NOW, TEST_SECRET } from "./account-test-fixtures";
import { demoTrack } from "./demo-track";
import type { WorkoutDetail } from "./types";

const mocks = vi.hoisted(() => ({ cookie: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.cookie }) }));

const IDENTITY = JSON.stringify({ actorId: TEST_ACCOUNT.id, dataAccountId: TEST_ACCOUNT.id, viewOnly: false, sessionVersion: TEST_CLAIMS.v });
const DETAIL: WorkoutDetail = {
  timezone: "Europe/Bratislava",
  workout: {
    id: "w-1", day: "2026-10-12", type: "running", start: "2026-10-12T16:00:00+00:00", end: "2026-10-12T16:30:00+00:00",
    duration_s: 1800, source: "samsung", hr_avg: 150, hr_max: 175, hr_min: 110, zone_light_min: 5, zone_moderate_min: 15,
    zone_vigorous_min: 10, distance_m: 5000, kcal_est: 400, strain: 11.2,
  },
  track: demoTrack("w-1", "running", 1800, 150, 5000),
};

const fetchMock = vi.fn<typeof fetch>();
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TEST_NOW);
  vi.stubEnv("SESSION_SECRET", TEST_SECRET);
  vi.stubEnv("OWI_API_URL", "https://owi.example.test");
  vi.stubEnv("OWI_WRITE_TOKEN", "synthetic-write-token");
  vi.stubEnv("OWI_API_TOKEN", "synthetic-read-token");
  mocks.cookie.mockReturnValue({ value: await createSessionToken(TEST_SECRET, TEST_CLAIMS) });
  fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function answer(workout: (url: string) => Response) {
  fetchMock.mockImplementation(async (url) => {
    const text = String(url);
    if (text === `https://owi.example.test/v1/accounts/${TEST_ACCOUNT.id}`) return Response.json(TEST_ACCOUNT);
    return workout(text);
  });
}

function read(id: string, identity = IDENTITY) {
  return GET(new Request(`https://site.example.test/api/workouts/${id}`, { headers: { [IDENTITY_HEADER]: identity } }), { params: Promise.resolve({ id }) });
}

describe("GET /api/workouts/[id]", () => {
  it("passes owi's workout with its track through for the session's account", async () => {
    let asked = "";
    answer((url) => { asked = url; return Response.json(DETAIL); });

    const response = await read("w-1");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get(IDENTITY_HEADER)).toBe(IDENTITY);
    expect(await response.json()).toEqual(DETAIL);
    expect(asked).toBe(`https://owi.example.test/v1/workouts/w-1?account=${TEST_ACCOUNT.id}`);
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes("/v1/workouts/"));
    expect(new Headers(call?.[1]?.headers).get("authorization")).toBe("Bearer synthetic-read-token");
  });

  it("answers 404 for a workout owi does not know and never asks owi for an id that cannot be one", async () => {
    answer(() => Response.json({ error: "not found" }, { status: 404 }));
    expect((await read("w-unknown")).status).toBe(404);
    expect((await read("..%2Fdays")).status).toBe(404);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("days"))).toEqual([]);
  });

  it("is unavailable when owi fails, without leaking its answer", async () => {
    answer(() => new Response("boom", { status: 500 }));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await read("w-1");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(errors.mock.calls.flat().join(" ")).not.toContain("synthetic-read-token");
  });

  it("refuses a request from another session identity", async () => {
    answer(() => Response.json(DETAIL));
    const other = JSON.stringify({ actorId: TEST_ACCOUNT.id, dataAccountId: "someone-else", viewOnly: false, sessionVersion: TEST_CLAIMS.v });
    const response = await read("w-1", other);
    expect(response.status).toBe(409);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/v1/workouts/"))).toEqual([]);
  });

  it("asks a session to log in again when it has none", async () => {
    mocks.cookie.mockReturnValue(undefined);
    expect((await read("w-1")).status).toBe(401);
  });
});
