import { json, getOnly, fetchJSON, cached } from "../../server/http.js";
import { site } from "../../server/site-data.js";
import {readSnapshots} from '../../server/social-snapshots.js';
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
    instagram: pending(),
    tiktok: pending(),
    x: pending(),
  };
  const profiles=Object.fromEntries(Object.keys(metrics).map(id=>[id,socialProfile(id,site.socials[id])]));
  const snapshots=readSnapshots(env.SOCIAL_SNAPSHOTS_JSON);
  for(const [id,snapshot] of Object.entries(snapshots)){
    if(profiles[id]&&profiles[id]!==snapshot.profile)continue;
    profiles[id]=snapshot.profile;metrics[id]=snapshot.metric;
  }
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
          if(metrics[id].status!=='snapshot')metrics[id] = { count: null, status: "error", updatedAt: null };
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
  if (
    env.INSTAGRAM_ACCESS_TOKEN &&
    /^\d+$/.test(env.INSTAGRAM_USER_ID || "") &&
    /^v\d+\.\d+$/.test(env.INSTAGRAM_API_VERSION || "")
  )
    add("instagram", async () => {
      const d = await fetchJSON(
        `https://graph.instagram.com/${env.INSTAGRAM_API_VERSION}/${env.INSTAGRAM_USER_ID}?fields=followers_count`,
        { headers: { authorization: `Bearer ${env.INSTAGRAM_ACCESS_TOKEN}` } },
      );
      return d.followers_count;
    });
  if (env.TIKTOK_ACCESS_TOKEN)
    add("tiktok", async () => {
      const d = await fetchJSON(
        "https://open.tiktokapis.com/v2/user/info/?fields=follower_count",
        { headers: { authorization: `Bearer ${env.TIKTOK_ACCESS_TOKEN}` } },
      );
      if (d.error?.code && d.error.code !== "ok") throw Error();
      return d.data?.user?.follower_count;
    });
  // X reads are paid. Keep them explicitly disabled under the free-only policy.
  if (env.X_PAID_API_ENABLED === 'true' && env.X_BEARER_TOKEN && /^[a-zA-Z0-9_]{1,15}$/.test(env.X_USERNAME || ""))
    add("x", async () => {
      const d = await fetchJSON(
        `https://api.x.com/2/users/by/username/${env.X_USERNAME}?user.fields=public_metrics`,
        { headers: { authorization: `Bearer ${env.X_BEARER_TOKEN}` } },
      );
      return d.data?.public_metrics?.followers_count;
    });
  await Promise.all(tasks);
  return { metrics, profiles };
}
export async function onRequest(context) {
  const wrong = getOnly(context.request);
  if (wrong) return wrong;
  return cached(context, "social-v4", async () => {
    const data = await collectMetrics(context.env);
    const error = Object.values(data.metrics).some((m) => m.status === "error");
    return json(
      data,
      200,
      error ? "public, max-age=60" : "public, max-age=3600",
    );
  });
}
