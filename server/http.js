export function json(data, status = 200, cache = "no-store") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cache,
      "x-content-type-options": "nosniff",
    },
  });
}
export const getOnly = (request) =>
  request.method !== "GET"
    ? new Response("Method not allowed", {
        status: 405,
        headers: { allow: "GET" },
      })
    : null;
export async function fetchJSON(url, options = {}) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("Upstream request failed");
  return r.json();
}
export async function cached(context, key, produce, ttl = 3600) {
  const cache = globalThis.caches?.default;
  const url = new URL(context.request.url);
  url.pathname = `/api/cache/${key}`;
  url.search = "";
  const request = new Request(url, { method: "GET" });
  const hit = cache ? await cache.match(request) : null;
  if (hit) return hit;
  const result = await produce();
  if (
    cache &&
    result.ok &&
    result.headers.get("cache-control")?.includes("public")
  )
    context.waitUntil(cache.put(request, result.clone()));
  return result;
}
export function validPublishableKey(key) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return true;
  try {
    return (
      JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
        .role === "anon"
    );
  } catch {
    return false;
  }
}
