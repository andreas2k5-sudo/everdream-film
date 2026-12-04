import { json, getOnly, cached } from "../../server/http.js";
import {
  databaseReady,
  serverRPC,
  defaultGoal,
  kofiURL,
} from "../../server/fundraising.js";
export async function onRequest(context) {
  const { request, env } = context;
  const wrong = getOnly(request);
  if (wrong) return wrong;
  if (env.FUNDRAISER_ENABLED !== "true")
    return json({
      status: "not_connected",
      goal: defaultGoal,
      supportUrl: null,
    });
  if (!databaseReady(env))
    return json({ error: "Fundraising temporarily unavailable" }, 503);
  return cached(context, "episode-funding-v2", async () => {
    try {
      const goal = await serverRPC(env, "fund_public_goal");
      if (
        !goal ||
        !Number.isSafeInteger(Number(goal.targetMinor)) ||
        !Number.isSafeInteger(Number(goal.raisedMinor)) ||
        goal.currency !== "USD"
      )
        throw Error();
      const supportUrl =
        env.KOFI_LIVE_ENABLED === "true" ? kofiURL(env.KOFI_URL) : null;
      return json(
        { status: "connected", goal, supportUrl },
        200,
        "public, max-age=15",
      );
    } catch {
      return json({ error: "Fundraising temporarily unavailable" }, 503);
    }
  });
}
