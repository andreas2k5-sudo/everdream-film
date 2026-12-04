import { json, getOnly, validPublishableKey } from "../../server/http.js";
export function onRequest({ request, env }) {
  const wrong = getOnly(request);
  if (wrong) return wrong;
  const url = env.SUPABASE_URL,
    key = env.SUPABASE_PUBLISHABLE_KEY;
  const enabled =
    env.FUNDRAISER_ENABLED === "true" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || "") &&
    validPublishableKey(key);
  return json(
    enabled ? { enabled: true, url, publishableKey: key } : { enabled: false },
  );
}
