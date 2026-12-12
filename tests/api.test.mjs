import test from "node:test";
import assert from "node:assert/strict";
import { onRequest as config } from "../functions/api/forum-config.js";
import {
  collectMetrics,
  numberOrNull,
  onRequest as social,
} from "../functions/api/social.js";
import { fetchFilms, classify } from "../functions/api/films.js";
import { minorUnits, onRequest as kofi } from "../functions/api/kofi.js";
import { onRequest as support } from "../functions/api/support.js";
const req = (method) =>
  new Request("https://everdreamfilm.com/api/forum-config", { method });
test("forum config never leaks a service-role key and stays disabled until explicitly enabled", async () => {
  const secret = "sb_secret_not_public";
  for (const env of [
    {
      SUPABASE_URL: "https://test.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: secret,
      FORUM_ENABLED: "true",
    },
    {
      SUPABASE_URL: "https://test.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    },
  ]) {
    assert.deepEqual(await config({ request: req("GET"), env }).json(), {
      enabled: false,
    });
  }
  const result = await config({
    request: req("GET"),
    env: {
      SUPABASE_URL: "https://test.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      FORUM_ENABLED: "true",
    },
  }).json();
  assert.equal(result.enabled, true);
  assert.equal(config({ request: req("POST"), env: {} }).status, 405);
});
test("unconnected and failed social sources never masquerade as zero followers", async () => {
  assert.equal(numberOrNull(null), null);
  assert.equal(numberOrNull(""), null);
  assert.equal(numberOrNull("unknown"), null);
  assert.equal(numberOrNull("0"), 0);
  const data = await collectMetrics({});
  assert.equal(data.metrics.youtube.count, null);
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("denied", { status: 403 });
  try {
    const result = await collectMetrics({ YOUTUBE_API_KEY: "secret" });
    assert.equal(result.metrics.youtube.status, "error");
    assert.equal(result.metrics.youtube.count, null);
    assert.ok(!JSON.stringify(result).includes("secret"));
  } finally {
    globalThis.fetch = original;
  }
});
test("YouTube import follows pagination and ignores inaccessible videos", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    if (String(url).includes("/channels?"))
      return Response.json({
        items: [{ contentDetails: { relatedPlaylists: { uploads: "UU123" } } }],
      });
    if (String(url).includes("pageToken=next"))
      return Response.json({
        items: [
          {
            contentDetails: { videoId: "abcdefghij2" },
            snippet: { title: "Draconia — Episode 3" },
          },
        ],
      });
    return Response.json({
      nextPageToken: "next",
      items: [
        {
          contentDetails: { videoId: "abcdefghij1" },
          snippet: { title: "A new fan film" },
        },
        {
          contentDetails: { videoId: "abcdefghij0" },
          snippet: { title: "Private video" },
        },
      ],
    });
  };
  try {
    const r = await fetchFilms({ YOUTUBE_API_KEY: "secret" });
    assert.equal(r.items.length, 2);
    assert.equal(calls, 3);
    assert.equal(r.hasMore, false);
    assert.equal(r.items[1].category, "origins");
    assert.ok(!JSON.stringify(r).includes("secret"));
  } finally {
    globalThis.fetch = original;
  }
});

test('verified YouTube imports extend the member catalogue server-side without exposing credentials',async()=>{
 const {onRequest}=await import('../functions/api/films.js');const original=globalThis.fetch;let sync=[];
 globalThis.fetch=async(url,options)=>{
 if(String(url).includes('/channels?'))return Response.json({items:[{contentDetails:{relatedPlaylists:{uploads:'UU123'}}}]});
 if(String(url).includes('/playlistItems?'))return Response.json({items:[{contentDetails:{videoId:'abcdefghij1'},snippet:{title:'A new verified channel upload'}}]});
 assert.equal(String(url),'https://test.supabase.co/rest/v1/rpc/portal_sync_catalog');assert.equal(options.headers.apikey,'sb_secret_test_only');sync.push(JSON.parse(options.body));return Response.json(null);
 };
 try{const response=await onRequest({request:new Request('https://example.test/api/films'),env:{YOUTUBE_API_KEY:'youtube_test_only',MEMBERS_ENABLED:'true',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_test_only'},waitUntil:()=>{}});const data=await response.json();assert.equal(data.librarySync,'ready');assert.deepEqual(sync,[{p_ids:['abcdefghij1']}]);assert(!JSON.stringify(data).includes('test_only'));}finally{globalThis.fetch=original;}
});
