import {databaseReady,serverRPC} from '../../server/fundraising.js';
import { json, getOnly, fetchJSON, cached } from "../../server/http.js";
import { catalog, site } from "../../server/site-data.js";
export function classify(title) {
  if (/episode\s*\d|malfoy origins/i.test(title)) return "origins";
  if (/draconia|malfoid|female draco|draco was a girl/i.test(title))
    return "draconia";
  return "beyond";
}
export async function fetchFilms(env) {
  const q = new URLSearchParams({
    part: "contentDetails",
    id: site.youtubeChannelId,
    key: env.YOUTUBE_API_KEY,
  });
  const channel = await fetchJSON(
    `https://www.googleapis.com/youtube/v3/channels?${q}`,
  );
  const uploads = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw Error("Channel unavailable");
  const items = [];
  let token = "";
  let requests = 0;
  do {
    const p = new URLSearchParams({
      part: "snippet,contentDetails",
      playlistId: uploads,
      maxResults: "50",
      key: env.YOUTUBE_API_KEY,
    });
    if (token) p.set("pageToken", token);
    const d = await fetchJSON(
      `https://www.googleapis.com/youtube/v3/playlistItems?${p}`,
    );
    for (const v of d.items || []) {
      const s = v.snippet,
        id = v.contentDetails?.videoId;
      if (
        !/^[a-zA-Z0-9_-]{11}$/.test(id || "") ||
        ["Private video", "Deleted video"].includes(s?.title)
      )
        continue;
      const local = catalog.items.find((x) => x.id === id);
      items.push({
        id,
        title: s.title,
        category: local?.category || classify(s.title),
        duration: local?.duration || "",
        thumbnail:
          local?.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      });
    }
    token = d.nextPageToken || "";
    requests++;
  } while (token && requests < 20);
  return {
    items,
    source: "youtube",
    updatedAt: new Date().toISOString(),
    hasMore: !!token,
  };
}
export async function onRequest(context) {
  const wrong = getOnly(context.request);
  if (wrong) return wrong;
  if (!context.env.YOUTUBE_API_KEY)
    return json({ ...catalog, source: "curated" }, 200, "public, max-age=300");
  return cached(context, "films-v2", async () => {
    try {
      const result=await fetchFilms(context.env);
      if(context.env.MEMBERS_ENABLED==='true'&&databaseReady(context.env)){
        try{await serverRPC(context.env,'portal_sync_catalog',{p_ids:result.items.map(f=>f.id)});result.librarySync='ready';}
        catch{result.librarySync='unavailable';}
      }
      return json(result, 200, "public, max-age=3600");
    } catch {
      return json(
        { ...catalog, source: "curated", syncStatus: "unavailable" },
        200,
        "public, max-age=60",
      );
    }
  });
}
