import { json } from "../../server/http.js";
import {
  databaseReady,
  serverRPC,
  equalSecret,
  readWebhook,
  minorUnits,
} from "../../server/fundraising.js";
export { minorUnits };
export async function receiveWebhook({ request, env }, environment = "live") {
  if (request.method !== "POST")
    return new Response("Method not allowed", {
      status: 405,
      headers: { allow: "POST" },
    });
  const test = environment === "test",
    token = test
      ? env.KOFI_TEST_VERIFICATION_TOKEN
      : env.KOFI_VERIFICATION_TOKEN;
  if (
    env.FUNDRAISER_ENABLED !== "true" ||
    (test ? env.KOFI_TEST_ENABLED : env.KOFI_LIVE_ENABLED) !== "true" ||
    !token ||
    !databaseReady(env)
  )
    return json({ error: "Not configured" }, 503);
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/x-www-form-urlencoded")
  )
    return json({ error: "Invalid content type" }, 415);
  let data;
  try {
    data = await readWebhook(request);
  } catch (err) {
    return json(
      { error: "Invalid payload" },
      err.message === "Body too large" ? 413 : 400,
    );
  }
  if (
    !data ||
    typeof data.verification_token !== "string" ||
    !(await equalSecret(data.verification_token, token))
  )
    return json({ error: "Unauthorized" }, 401);
  if (
    // Ko-fi's dashboard calls this "Tip"; its legacy examples use "Donation".
    !["Donation", "Tip"].includes(data.type) ||
    data.is_subscription_payment !== false ||
    data.is_first_subscription_payment === true
  )
    return json({
      received: true,
      disposition: "ignored_not_one_time_support",
    });
  const idOK = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,200}$/.test(v);
  const paidAt =
    typeof data.timestamp === "string" &&
    /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(data.timestamp)
      ? Date.parse(data.timestamp)
      : NaN;
  if (
    !idOK(data.message_id) ||
    !idOK(data.kofi_transaction_id) ||
    !Number.isFinite(paidAt) ||
    paidAt > Date.now() + 300000 ||
    typeof data.currency !== "string" ||
    !/^[A-Z]{3}$/.test(data.currency) ||
    typeof data.amount !== "string" ||
    !/^\d{1,8}(\.\d{1,3})?$/.test(data.amount) ||
    Number(data.amount) <= 0 ||
    (data.currency === "USD" && !minorUnits(data.amount))
  )
    return json({ error: "Invalid payment" }, 400);
  try {
    // Whitelist only non-personal payment fields; never persist or log the full payload.
    const disposition = await serverRPC(env, "fund_record_payment", {
      p_environment: environment,
      p_message: data.message_id,
      p_transaction: data.kofi_transaction_id,
      p_paid_at: new Date(paidAt).toISOString(),
      p_currency: data.currency,
      p_amount: data.amount,
    });
    return json({ received: true, disposition });
  } catch {
    return json({ error: "Payment could not be stored. Retry required." }, 503);
  }
}
export const onRequest = (context) => receiveWebhook(context, "live");
