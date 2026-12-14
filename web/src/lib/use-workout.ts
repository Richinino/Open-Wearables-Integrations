"use client";

import useSWR from "swr";
import { useAccount } from "./account-context";
import { AccountIdentityMismatchError, IDENTITY_HEADER, parseIdentity, sameIdentity, type AccountIdentity } from "./account-identity";
import { reloadChangedIdentity } from "./identity-client";
import type { WorkoutDetail } from "./types";

/** null: owi does not know the workout. */
export async function fetchWorkout(url: string, identity: AccountIdentity): Promise<WorkoutDetail | null> {
  const response = await fetch(url, { cache: "no-store", credentials: "same-origin", headers: { [IDENTITY_HEADER]: JSON.stringify(identity) } });
  if (response.status === 401) {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
    return new Promise<WorkoutDetail | null>(() => {});
  }
  if (response.status === 409) reloadChangedIdentity();
  if (response.status !== 200 && response.status !== 404) throw new Error(String(response.status));
  if (!sameIdentity(identity, parseIdentity(response.headers.get(IDENTITY_HEADER)))) reloadChangedIdentity();
  if (response.status === 404) return null;
  return (await response.json()) as WorkoutDetail;
}

export function useWorkout(id: string): { detail: WorkoutDetail | null | undefined; error: Error | undefined } {
  const account = useAccount();
  const key = account ? [`/api/workouts/${encodeURIComponent(id)}`, account.account.id, account.dataAccount.id, account.viewOnly, account.account.session_version] as const : null;
  const { data, error } = useSWR<WorkoutDetail | null, Error>(
    key,
    (value: readonly [string, string, string, boolean, number]) =>
      fetchWorkout(value[0], { actorId: value[1], dataAccountId: value[2], viewOnly: value[3], sessionVersion: value[4] }),
    { revalidateOnFocus: false },
  );
  return { detail: error instanceof AccountIdentityMismatchError ? undefined : data, error };
}
