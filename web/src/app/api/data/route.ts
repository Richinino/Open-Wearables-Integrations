import { OwiAccountError } from "@/lib/owi-accounts";
import { DatasetUnavailableError, loadDataset } from "@/lib/owi";
import { IDENTITY_HEADER } from "@/lib/account-identity";
import { dataAccess, NO_STORE } from "@/lib/data-access";

// No `dynamic = "force-dynamic"` here: reading the session cookie already makes every call
// run at request time, and loadDataset asks owi afresh each time.

export async function GET(request: Request): Promise<Response> {
  try {
    const access = await dataAccess(request);
    if (access instanceof Response) return access;
    return Response.json(await loadDataset(access.accountId), { headers: { ...NO_STORE, [IDENTITY_HEADER]: JSON.stringify(access.identity) } });
  } catch (error) {
    if (!(error instanceof DatasetUnavailableError) && !(error instanceof OwiAccountError)) throw error;
    console.error(`api/data: dataset unavailable (${error.message})`);
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
