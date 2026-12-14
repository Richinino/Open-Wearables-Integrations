import "server-only";

import { currentSession } from "./auth";
import { accountsApi } from "./owi-accounts";
import { IDENTITY_HEADER, parseIdentity, sameIdentity, sessionIdentity, type AccountIdentity } from "./account-identity";

export const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Whose data the request may read: the session's account, or the one an admin views. Any
 * other answer is the response to send instead. The proxy checks the session too; this is
 * the check next to the data. OwiAccountError passes through to the caller.
 */
export async function dataAccess(request: Request): Promise<{ accountId: string; identity: AccountIdentity } | Response> {
  const session = await currentSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  const identity = sessionIdentity(session);
  if (!sameIdentity(parseIdentity(request.headers.get(IDENTITY_HEADER)), identity)) return Response.json({ error: "session_changed" }, { status: 409, headers: NO_STORE });
  if (session.account.status !== "active" || !session.account.paired) return Response.json({ error: "pending" }, { status: 403, headers: NO_STORE });
  const accountId = session.claims.x ?? session.claims.a;
  if (session.claims.x) {
    const target = await accountsApi.getAccount(accountId);
    if (target.status !== "active" || !target.paired || target.id !== accountId) return Response.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  return { accountId, identity };
}
