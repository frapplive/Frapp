#!/usr/bin/env node
/**
 * Records what the phone app asks the real local stack, for the phone picture
 * check's replay server (#8381).
 *
 * Two pass-through proxies, one per backend the app talks to:
 *
 *   API       :RECORD_API_PORT (3101)       -> http://127.0.0.1:3001
 *   Supabase  :RECORD_SUPABASE_PORT (54421) -> http://127.0.0.1:54321
 *
 * Point the app at the two proxy ports, walk it, then stop this process
 * (Ctrl-C or SIGTERM): it writes every exchange to RECORD_OUT
 * (default apps/mobile/pictures/recordings.json). A JSON body is kept as
 * JSON, so a re-recording reads as a diff; any other body as base64.
 * Websockets (Supabase Realtime) pass through unrecorded: the replay server
 * answers them by the protocol, not from a recording.
 *
 *   node scripts/phone-pictures/record-proxy.mjs
 *
 * Only for the local stack: it refuses any upstream that is not loopback.
 */
import http from "node:http";
import { writeFileSync } from "node:fs";
import { WebSocketServer, WebSocket } from "ws";

const OUT = process.env.RECORD_OUT ?? "apps/mobile/pictures/recordings.json";
const backends = [
  {
    name: "api",
    port: Number(process.env.RECORD_API_PORT ?? 3101),
    upstream: process.env.RECORD_API_UPSTREAM ?? "http://127.0.0.1:3001",
  },
  {
    name: "supabase",
    port: Number(process.env.RECORD_SUPABASE_PORT ?? 54421),
    upstream: process.env.RECORD_SUPABASE_UPSTREAM ?? "http://127.0.0.1:54321",
  },
];
for (const b of backends) {
  const host = new URL(b.upstream).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error(`record-proxy only records the local stack, not ${b.upstream}`);
  }
}

const startedAt = new Date().toISOString();
/** @type {Array<Record<string, unknown>>} */
const exchanges = [];

/** The request carries a signed-in user's token, not only the anon key. */
function isUserToken(authorization) {
  const token = authorization?.replace(/^Bearer /, "");
  if (!token) return false;
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return Boolean(claims.sub);
  } catch {
    return false;
  }
}

function bodyOf(contentType, body) {
  if (contentType?.includes("json") && body.length) {
    try {
      return { contentType, json: JSON.parse(body.toString("utf8")) };
    } catch {
      // Not JSON after all: kept as bytes below.
    }
  }
  return { contentType, base64: body.toString("base64") };
}

const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "host", "content-length"]);

function forwardHeaders(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers)) if (!HOP.has(k.toLowerCase())) out[k] = v;
  return out;
}

for (const b of backends) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const body = Buffer.concat(chunks);
      const at = Date.now();
      try {
        const upstream = await fetch(new URL(req.url, b.upstream), {
          method: req.method,
          headers: forwardHeaders(req.headers),
          body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
          redirect: "manual",
        });
        const resBody = Buffer.from(await upstream.arrayBuffer());
        const headers = {};
        upstream.headers.forEach((v, k) => {
          if (!HOP.has(k) && k !== "content-encoding") headers[k] = v;
        });
        if (req.method !== "OPTIONS") {
          exchanges.push({
            backend: b.name,
            at: new Date(at).toISOString(),
            method: req.method,
            url: req.url,
            signedIn: isUserToken(req.headers.authorization),
            status: upstream.status,
            ...bodyOf(headers["content-type"], resBody),
          });
        }
        res.writeHead(upstream.status, headers);
        res.end(resBody);
      } catch (error) {
        console.error(`[record] ${b.name} ${req.method} ${req.url} failed: ${error}`);
        res.writeHead(502).end();
      }
    });
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const target = new URL(req.url, b.upstream.replace(/^http/, "ws"));
    const upstream = new WebSocket(target, { headers: forwardHeaders(req.headers) });
    upstream.on("open", () => {
      wss.handleUpgrade(req, socket, head, (client) => {
        client.on("message", (data, binary) => {
          upstream.send(data, { binary });
        });
        upstream.on("message", (data, binary) => {
          client.send(data, { binary });
        });
        client.on("close", () => upstream.close());
        upstream.on("close", () => client.close());
      });
    });
    upstream.on("error", (error) => {
      console.error(`[record] ${b.name} websocket ${req.url} failed: ${error}`);
      socket.destroy();
    });
  });

  server.listen(b.port, "0.0.0.0", () =>
    console.log(`[record] ${b.name} :${b.port} -> ${b.upstream}`),
  );
}

/**
 * Pictures the API names by their stack URL (signed storage links) are
 * fetched straight from Supabase by the app, past the proxy, so they are
 * fetched here once and kept as Supabase answers.
 */
async function fetchNamedStorage() {
  const seen = new Set(exchanges.filter((e) => e.backend === "supabase").map((e) => e.url));
  const found = new Set();
  for (const e of exchanges) {
    const text = e.json ? JSON.stringify(e.json) : Buffer.from(e.base64, "base64").toString("utf8");
    for (const m of text.matchAll(/https?:\/\/(?:127\.0\.0\.1|localhost):54321(\/storage\/v1\/[^"'\s\\]+)/g)) {
      if (!seen.has(m[1])) found.add(m[1]);
    }
  }
  for (const url of found) {
    const res = await fetch(new URL(url, "http://127.0.0.1:54321"));
    exchanges.push({
      backend: "supabase",
      at: new Date().toISOString(),
      method: "GET",
      url,
      signedIn: false,
      status: res.status,
      ...bodyOf(res.headers.get("content-type") ?? undefined, Buffer.from(await res.arrayBuffer())),
    });
  }
  return found.size;
}

/**
 * Keeps sign-in material out of the file: the stack's token becomes a claims
 * object the replay server turns back into a token, the refresh token a
 * fixed word, and each auth user id a fixed id, the same in every answer.
 * The file is committed, and the repo's secret scan would rightly stop a
 * token; these are the local stack's, but nothing here should look like one.
 */
/** The iPhone the check's simulator is (walk-on-mac.sh picks the newest Pro). */
const SIMULATOR_MODEL = "iPhone 17 Pro";

function scrub(list) {
  const authIds = new Map();
  for (const e of list) {
    if (e.json?.access_token) {
      const claims = JSON.parse(Buffer.from(e.json.access_token.split(".")[1], "base64url").toString("utf8"));
      e.accessTokenClaims = claims;
      e.json.access_token = "picture-check-token";
      e.json.refresh_token = "picture-check-refresh";
      if (claims.sub && !authIds.has(claims.sub)) {
        authIds.set(claims.sub, `a0000000-0000-4000-8000-${String(authIds.size + 1).padStart(12, "0")}`);
      }
    }
  }
  // The walk signs in from a browser, which the devices list names by its
  // browser ("Safari on iPhone"); the phone names itself by its model, as the
  // simulator the check runs on would. Only the device in hand is renamed.
  for (const e of list) {
    if (!e.url.startsWith("/v1/users/me/devices") || !Array.isArray(e.json?.devices)) continue;
    for (const d of e.json.devices) if (d.current) d.label = SIMULATOR_MODEL;
  }
  let text = JSON.stringify(list);
  for (const [real, fixed] of authIds) text = text.split(real).join(fixed);
  return JSON.parse(text);
}

async function save() {
  const named = await fetchNamedStorage();
  writeFileSync(
    OUT,
    `${JSON.stringify({ recordedAt: startedAt, exchanges: scrub(exchanges) }, null, 1)}\n`,
  );
  console.log(
    `[record] wrote ${exchanges.length} requests (${named} storage files the API named) to ${OUT}`,
  );
  process.exit(0);
}
process.on("SIGINT", () => void save());
process.on("SIGTERM", () => void save());
