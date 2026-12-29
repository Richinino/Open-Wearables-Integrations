// Public on purpose (see proxy.ts): the login page asks too. It says only whether owi answers.
// The CDN keeps an answer for a few seconds, so many open pages cost owi one request.
const HEADERS = { "Cache-Control": "no-store", "CDN-Cache-Control": "max-age=4" };
const TIMEOUT_MS = 5_000;

export async function GET(): Promise<Response> {
  const base = process.env.OWI_API_URL;
  // Without a server there is nothing to wait for (local demo).
  if (!base) return Response.json({ up: true }, { headers: HEADERS });
  let up = false;
  try {
    const response = await fetch(`${base.replace(/\/+$/, "")}/ready`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    up = response.ok;
  } catch {
    // Refused, unreachable or too slow: all mean down.
  }
  return Response.json({ up }, { headers: HEADERS });
}
