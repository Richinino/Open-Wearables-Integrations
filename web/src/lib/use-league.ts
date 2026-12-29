"use client";

import useSWR from "swr";
import { useAccount } from "./account-context";
import { IDENTITY_HEADER, parseIdentity, sameIdentity, type AccountIdentity } from "./account-identity";
import { reloadChangedIdentity } from "./identity-client";
import type { League, LeagueAnswer } from "./league";

const LEAGUE_URL = "/api/league";
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

async function fetchLeague(url: string, identity: AccountIdentity): Promise<LeagueAnswer> {
  const response = await fetch(url, { cache: "no-store", credentials: "same-origin", headers: { [IDENTITY_HEADER]: JSON.stringify(identity) } });
  // The dataset request on the same page handles an ended session (use-dataset.ts).
  if (response.status !== 200) throw new Error(String(response.status));
  if (!sameIdentity(identity, parseIdentity(response.headers.get(IDENTITY_HEADER)))) reloadChangedIdentity();
  return (await response.json()) as LeagueAnswer;
}

/** `available` is undefined until the first answer, so nothing flashes in and out of the menu. */
export function useLeague(): { league: League | undefined; available: boolean | undefined; error: Error | undefined } {
  const account = useAccount();
  const active = account && !account.viewOnly && account.account.status === "active" && account.account.paired;
  const key = active ? [LEAGUE_URL, account.account.id, account.account.session_version] as const : null;
  const { data, error } = useSWR<LeagueAnswer, Error>(
    key,
    (value: readonly [string, string, number]) => fetchLeague(value[0], { actorId: value[1], dataAccountId: value[1], viewOnly: false, sessionVersion: value[2] }),
    // No league, nothing to poll for; coming back to the page still asks again.
    { refreshInterval: (latest) => (latest?.available ? REFRESH_INTERVAL_MS : 0), revalidateOnFocus: true },
  );
  return { league: data?.available ? data.league : undefined, available: account && !active ? false : data?.available, error };
}
