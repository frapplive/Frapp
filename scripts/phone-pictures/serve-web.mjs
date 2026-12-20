#!/usr/bin/env node
/**
 * Serves the phone app's static web export for record-walk.mjs: a route's
 * own .html when there is one, else the app's index.html.
 *
 *   node scripts/phone-pictures/serve-web.mjs <export dir> [port, default 3002]
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "dist");
const port = Number(process.argv[3] ?? 3002);
const TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

http
  .createServer(async (req, res) => {
    const want = decodeURIComponent(new URL(req.url, "http://web").pathname);
    for (const candidate of [want, `${want}.html`, path.join(want, "index.html"), "/index.html"]) {
      const file = path.join(root, path.normalize(candidate));
      if (!file.startsWith(root)) break;
      try {
        if ((await stat(file)).isFile()) {
          res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
          return res.end(await readFile(file));
        }
      } catch {
        // Try the next candidate.
      }
    }
    res.writeHead(404).end();
  })
  .listen(port, "127.0.0.1", () => console.log(`[web] ${root} on :${port}`));
