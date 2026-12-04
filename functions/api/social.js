import { json, getOnly, fetchJSON, cached } from "../../server/http.js";
import { site } from "../../server/site-data.js";
import {socialProfile} from '../../src/social-model.js';
const pending = () => ({
  count: null,
  status: "not_connected",
  updatedAt: null,
});
export function numberOrNull(v) {
  if (typeof v !== 'number' && (typeof v !== 'string' || !/^\d+$/.test(v))) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
export async function collectMetrics(env) {
  const metrics = {
    youtube: pending(),
  };
  const profiles=Object.fromEntries(Object.keys(metrics).map(id=>[id,socialProfile(id,site.socials[id])]));
  const tasks = [];
  const add = (id, work, approximate = false) =>
    tasks.push(
      (async () => {
        try {
          const count = numberOrNull(await work());
          if (count === null) throw Error();
          metrics[id] = {
            count,
            status: "connected",
            updatedAt: new Date().toISOString(),
            approximate,
          };
        } catch {
          metrics[id] = { count: null, status: "error", updatedAt: null };
        }
      })(),
    );
  if (env.YOUTUBE_API_KEY)
    add(
      "youtube",
      async () => {
        const q = new URLSearchParams({
          part: "statistics",
          id: site.youtubeChannelId,
          key: env.YOUTUBE_API_KEY,
        });
        const d = await fetchJSON(
          `https://www.googleapis.com/youtube/v3/channels?${q}`,
        );
        const s = d.items?.[0]?.statistics;
        return s?.hiddenSubscriberCount ? null : s?.subscriberCount;
      },
      true,
    );
  await Promise.all(tasks);
  return { metrics, profiles };
}
export async function onRequest(context) {
  const wrong = getOnly(context.request);
  if (wrong) return wrong;
  return cached(context, "social-v7", async () => {
    const data = await collectMetrics(context.env);
    const error = Object.values(data.metrics).some((m) => m.status === "error");
    return json(
      data,
      200,
      error ? "public, max-age=60" : "public, max-age=3600",
    );
  });
}
