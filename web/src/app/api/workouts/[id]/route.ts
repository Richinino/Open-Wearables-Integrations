import { OwiAccountError } from "@/lib/owi-accounts";
import { DatasetUnavailableError, loadWorkout } from "@/lib/owi";
import { IDENTITY_HEADER } from "@/lib/account-identity";
import { dataAccess, NO_STORE } from "@/lib/data-access";

/** One workout with its track (heart rate, speed, splits, the route's shape). */
export async function GET(request: Request, { params }: RouteContext<"/api/workouts/[id]">): Promise<Response> {
  try {
    const access = await dataAccess(request);
    if (access instanceof Response) return access;
    const { id } = await params;
    const headers = { ...NO_STORE, [IDENTITY_HEADER]: JSON.stringify(access.identity) };
    const detail = await loadWorkout(access.accountId, id);
    if (detail === null) return Response.json({ error: "not_found" }, { status: 404, headers });
    return Response.json(detail, { headers });
  } catch (error) {
    if (!(error instanceof DatasetUnavailableError) && !(error instanceof OwiAccountError)) throw error;
    console.error(`api/workouts: workout unavailable (${error.message})`);
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
