import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname } from "node:path";
const root = process.cwd();
const portIndex = process.argv.indexOf("--port");
const port = Number(
  portIndex >= 0 ? process.argv[portIndex + 1] : process.env.PORT || 5173,
);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const apiNames = new Set([
  "visits",
  "films",
  "account-config",
  "quiz",
  "daily-quiz",
  "arcade",
  "rune-trial",
  "social",
  "forum-config",
  "support",
  "kofi",
  "kofi-test",
  "admin-config",
  "contact",
]);
http
  .createServer(async (req, res) => {
    try {
      const origin = `http://${req.headers.host}`,
        url = new URL(req.url, origin),
        api = url.pathname.match(/^\/api\/([a-z-]+)$/);
      if (api && apiNames.has(api[1])) {
        const module = await import(`../functions/api/${api[1]}.js`);
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const request = new Request(url, {
          method: req.method,
          headers: req.headers,
          ...(req.method !== "GET" && req.method !== "HEAD"
            ? { body: Buffer.concat(chunks) }
            : {}),
        });
        const result = await module.onRequest({
          request,
          env: process.env,
          waitUntil: (p) => p.catch(() => {}),
        });
        res.writeHead(result.status, Object.fromEntries(result.headers));
        res.end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      let path = decodeURIComponent(url.pathname);
      if (path === "/") path = "/index.html";
      if (!extname(path)) path += ".html";
      if (
        !/^\/(?:[a-z-]+\.html|(?:assets|css|js|data)\/[^\0]+)$/.test(path) ||
        path.includes("..")
      ) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const target = resolve(root, "." + path);
      if (!target.startsWith(root + "/")) throw Error();
      const bytes = await readFile(target);
      res.writeHead(200, {
        "content-type": types[extname(target)] || "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(bytes);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  })
  .listen(port, "0.0.0.0", () =>
    console.log(`Draconia preview listening on ${port}`),
  );
