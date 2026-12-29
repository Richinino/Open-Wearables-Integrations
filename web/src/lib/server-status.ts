/** Whether owi answers; null when this device cannot tell (offline, or the web itself failed). */
export async function fetchServerUp(): Promise<boolean | null> {
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const up = body && typeof body === "object" ? (body as { up?: unknown }).up : undefined;
    return typeof up === "boolean" ? up : null;
  } catch {
    return null;
  }
}

export type ServerState = { down: boolean; failures: number };
export const SERVER_UP: ServerState = { down: false, failures: 0 };

/** One failed check may be a hiccup, so only the second in a row counts as down. */
export function nextServerState(state: ServerState, up: boolean | null): ServerState {
  if (up === null) return state;
  if (up) return SERVER_UP;
  const failures = state.failures + 1;
  return { down: state.down || failures >= 2, failures };
}

export function nextCheckMs(state: ServerState): number {
  if (state.down) return 5_000;
  return state.failures > 0 ? 1_500 : 30_000;
}
