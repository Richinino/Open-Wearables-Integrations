import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/status/route";
import { fetchServerUp, nextCheckMs, nextServerState, SERVER_UP } from "./server-status";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("api/status", () => {
  const status = async (answer: () => Promise<Response>) => {
    vi.stubEnv("OWI_API_URL", "https://owi.example/owi/");
    const fetcher = vi.fn(answer);
    vi.stubGlobal("fetch", fetcher);
    const body = await (await GET()).json();
    return { body, url: fetcher.mock.calls[0] as unknown[] };
  };

  it("is up when owi is ready", async () => {
    const { body, url } = await status(async () => Response.json({ status: "ok" }));
    expect(body).toEqual({ up: true });
    expect(url[0]).toBe("https://owi.example/owi/ready");
  });

  it("is down when owi refuses, or the proxy in front of it answers 502", async () => {
    expect((await status(async () => { throw new TypeError("refused"); })).body).toEqual({ up: false });
    expect((await status(async () => new Response("", { status: 502 }))).body).toEqual({ up: false });
  });
});

describe("api/status caching", () => {
  it("lets the CDN keep only a good answer, so two failed checks are two real ones", async () => {
    vi.stubEnv("OWI_API_URL", "https://owi.example/owi");
    vi.stubGlobal("fetch", async () => Response.json({ status: "ok" }));
    expect((await GET()).headers.get("CDN-Cache-Control")).toBe("max-age=4");
    vi.stubGlobal("fetch", async () => { throw new DOMException("slow", "TimeoutError"); });
    expect((await GET()).headers.get("CDN-Cache-Control")).toBe("no-store");
  });
});

describe("server state", () => {
  it("needs two failed checks in a row, then waits for one good one", () => {
    const once = nextServerState(SERVER_UP, false);
    expect(once.down).toBe(false);
    expect(nextCheckMs(once)).toBeLessThan(nextCheckMs(SERVER_UP));
    const twice = nextServerState(once, false);
    expect(twice.down).toBe(true);
    expect(nextServerState(twice, true)).toEqual(SERVER_UP);
    expect(nextServerState(nextServerState(once, true), false).down).toBe(false);
  });

  it("does not blame the server when this device is offline", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    expect(await fetchServerUp()).toBeNull();
    expect(nextServerState(SERVER_UP, null)).toBe(SERVER_UP);
  });
});
