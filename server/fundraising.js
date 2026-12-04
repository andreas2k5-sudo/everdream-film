import { fetchJSON } from "./http.js";
export const defaultGoal = {
  id: null,
  title: "The next Draconia episode",
  targetMinor: 35000,
  raisedMinor: 0,
  currency: "USD",
  updatedAt: null,
};
export function databaseReady(env) {
  return (
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL || "") &&
    !!env.SUPABASE_SERVICE_ROLE_KEY
  );
}
export function kofiURL(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      u.hostname === "ko-fi.com" &&
      /^\/[a-zA-Z0-9_-]{1,60}\/?$/.test(u.pathname) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export async function serverRPC(env, name, args = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return fetchJSON(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
}
export async function equalSecret(a, b) {
  const hash = (v) =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  const p = new Uint8Array(x),
    q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}
export function minorUnits(value) {
  if (typeof value !== "string" || !/^\d{1,8}(\.\d{1,2})?$/.test(value))
    return null;
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 100000000
    ? cents
    : null;
}
export async function readWebhook(request) {
  let bytes = 0,
    parts = [];
  const reader = request.body?.getReader();
  if (!reader) throw Error("Missing body");
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 65536) {
      await reader.cancel();
      throw Error("Body too large");
    }
    parts.push(value);
  }
  const all = new Uint8Array(bytes);
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  const values = new URLSearchParams(new TextDecoder().decode(all)).getAll(
    "data",
  );
  if (values.length !== 1) throw Error("Invalid payload");
  return JSON.parse(values[0]);
}
