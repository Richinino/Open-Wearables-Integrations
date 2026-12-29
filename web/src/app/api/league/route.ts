import { IDENTITY_HEADER } from "@/lib/account-identity";
import { dataAccess, NO_STORE } from "@/lib/data-access";
import { DEMO_LEAGUE } from "@/lib/demo-league";
import { isLeague, type LeagueAnswer } from "@/lib/league";
import { accountsApi, OwiAccountError } from "@/lib/owi-accounts";

const demoMode = () => !process.env.OWI_API_URL && process.env.NODE_ENV !== "production" && process.env.OWI_LOCAL_DEMO === "1";

/**
 * The league as the signed-in account sees it. owi decides who may; an admin looking at
 * somebody else's account gets none, because joining is that person's own choice.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const access = await dataAccess(request);
    if (access instanceof Response) return access;
    const answer = (body: LeagueAnswer) => Response.json(body, { headers: { ...NO_STORE, [IDENTITY_HEADER]: JSON.stringify(access.identity) } });
    if (access.identity.viewOnly) return answer({ available: false });
    if (demoMode() && access.accountId === "local-demo") return answer({ available: true, league: DEMO_LEAGUE });
    let league: unknown;
    try {
      league = await accountsApi.league(access.accountId);
    } catch (error) {
      // Also an owi from before the league: its unknown path answers 404 "not found".
      if (error instanceof OwiAccountError && error.status === 404) return answer({ available: false });
      throw error;
    }
    if (!isLeague(league)) throw new OwiAccountError("unavailable", 503);
    return answer({ available: true, league });
  } catch (error) {
    if (!(error instanceof OwiAccountError)) throw error;
    console.error(`api/league: league unavailable (${error.message})`);
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
