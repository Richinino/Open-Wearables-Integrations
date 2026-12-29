// Public on purpose (see proxy.ts): the login page asks too. It says only whether owi answers.
// The CDN keeps a good answer for a few seconds, so many open pages cost owi one request.
// A bad one is never kept: the page's second check has to be a new one, not a copy of the first.
const UP_HEADERS = { "Cache-Control": "no-store", "CDN-Cache-Control": "max-age=4" };
const DOWN_HEADERS = { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };
// The first connection after a quiet while can take over five seconds.
const TIMEOUT_MS = 9_000;

export async function GET(): Promise<Response> {
  const base = process.env.OWI_API_URL;
  // Without a server there is nothing to wait for (local demo).
  if (!base) return Response.json({ up: true }, { headers: UP_HEADERS });
  let up = false;
  try {
    const response = await fetch(`${base.replace(/\/+$/, "")}/ready`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    up = response.ok;
  } catch {
    // Refused, unreachable or too slow: all mean down.
  }
  return Response.json({ up }, { headers: up ? UP_HEADERS : DOWN_HEADERS });
}
