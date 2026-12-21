#!/usr/bin/env node
/**
 * Answers the phone app from recorded answers, for the phone picture check
 * (#8381): the iPhone simulator on a GitHub Mac runner has no Docker, so no
 * local stack, and recorded answers make every run's pictures the same.
 *
 *   API       :REPLAY_API_PORT (3001)
 *   Supabase  :REPLAY_SUPABASE_PORT (54321), Realtime included
 *
 * The recordings come from record-proxy.mjs walking the real local stack.
 * A request is matched by backend, method, path, query and whether it
 * carries a signed-in user's token; a key recorded more than once answers
 * with its last recording. Supabase Realtime is answered by its protocol:
 * every join succeeds and nothing is ever pushed, as on a quiet chapter. Each
 * socket and join is logged, so a run shows whether chat's Realtime held.
 *
 * A request with no recording gets a 404 and is written to REPLAY_MISSES
 * (default /tmp/phone-pictures-misses.txt), which the check reads: a screen
 * drawn from a 404 would be a picture of an error, so a miss fails the run
 * and names what to record.
 * Two kinds of request are answered without a recording: chat's backfill
 * read (backfill-read.mjs), which some runs make and the recording walk
 * doesn't, and the composer's photo uploads and sends with the reads that
 * follow them (composer-sends.mjs), which no recording can answer.
 *
 *   node scripts/phone-pictures/replay-server.mjs apps/mobile/pictures/recordings.json
 */
import http from "node:http";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { WebSocketServer } from "ws";
import { isBackfillRead } from "./backfill-read.mjs";
import { composerSend } from "./composer-sends.mjs";

const file = process.argv[2] ?? "apps/mobile/pictures/recordings.json";
const MISSES = process.env.REPLAY_MISSES ?? "/tmp/phone-pictures-misses.txt";
const { exchanges, recordedAt } = JSON.parse(readFileSync(file, "utf8"));
writeFileSync(MISSES, "");

/** Query keys in a fixed order, so `?a=1&b=2` and `?b=2&a=1` match. */
function keyOf(backend, method, url, signedIn) {
  const u = new URL(url, "http://replay");
  const params = [...u.searchParams.entries()]
    // The anon key rides in the query on some Supabase calls; it differs per stack.
    .filter(([k]) => k !== "apikey")
    .sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();
  return `${backend} ${method} ${u.pathname}${query ? `?${query}` : ""} ${signedIn ? "user" : "anon"}`;
}

/** The claims of a request's bearer token, or null. */
function tokenClaims(authorization) {
  const token = authorization?.replace(/^Bearer /, "");
  if (!token) return null;
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function isUserToken(authorization) {
  return Boolean(tokenClaims(authorization)?.sub);
}

/**
 * A sign-in token with the recorded claims. Nothing checks its signature:
 * every answer is recorded, and the app only reads the claims.
 */
function tokenFor(claims) {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${part({ alg: "ES256", typ: "JWT" })}.${part(claims)}.picture-check`;
}

/** A recorded message, every field a message carries: what a walk's send is written as. */
const MESSAGE_TEMPLATE = exchanges
  .filter((e) => e.backend === "api" && e.method === "GET" && /^\/v1\/channels\/[^/]+\/messages\?/.test(e.url))
  .flatMap((e) => (Array.isArray(e.json) ? e.json : []))[0] ?? null;

const answers = new Map();
for (const e of exchanges) answers.set(keyOf(e.backend, e.method, e.url, e.signedIn), e);

/**
 * `/v1/bootstrap` batches whichever reads are waiting in the same tick, so
 * its `include` list differs from run to run and from web to phone. Its
 * answer is keyed by section, so it is answered section by section from
 * every recorded bootstrap, the last recording of a section winning.
 */
const sections = new Map();
for (const e of exchanges) {
  const u = new URL(e.url, "http://replay");
  if (e.backend !== "api" || e.method !== "GET" || u.pathname !== "/v1/bootstrap" || e.status !== 200) continue;
  for (const [name, value] of Object.entries(e.json ?? {})) sections.set(`${name} ${e.signedIn ? "user" : "anon"}`, value);
}
function bootstrapAnswer(url, signedIn) {
  const u = new URL(url, "http://replay");
  if (u.pathname !== "/v1/bootstrap") return null;
  const who = signedIn ? "user" : "anon";
  const wanted = (u.searchParams.get("include") ?? "").split(",").filter(Boolean);
  const missing = wanted.filter((name) => !sections.has(`${name} ${who}`));
  if (!wanted.length || missing.length) return { missing };
  return { json: Object.fromEntries(wanted.map((name) => [name, sections.get(`${name} ${who}`)])) };
}

/**
 * Writes the app sends and forgets, answered without a recording: what they
 * would have stored never shows on a screen.
 */
const SENT_AND_FORGOTTEN = new Set(["/v1/analytics/events"]);

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
};

function serve(backend, port) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (req.method === "OPTIONS") return res.writeHead(204, CORS).end();
      const signedIn = isUserToken(req.headers.authorization);
      const key = keyOf(backend, req.method, req.url, signedIn);
      const path = new URL(req.url, "http://replay").pathname;
      if (backend === "api" && req.method === "POST" && SENT_AND_FORGOTTEN.has(path)) {
        return res.writeHead(204, CORS).end();
      }
      // A recording, where one was made, answers before the composer's own.
      const own = !answers.has(key) && (signedIn || backend === "supabase")
        ? composerSend({
            backend,
            method: req.method,
            url: req.url,
            headers: req.headers,
            userId: tokenClaims(req.headers.authorization)?.sub ?? null,
            body: Buffer.concat(chunks),
            supabasePort: SUPABASE_PORT,
            template: MESSAGE_TEMPLATE,
            at: recordedAt,
          })
        : null;
      if (own) {
        console.log(`[replay] ${own.status} ${key} (the composer's own)`);
        if (own.bytes) return res.writeHead(own.status, { ...CORS, "content-type": own.contentType }).end(own.bytes);
        return res.writeHead(own.status, { ...CORS, "content-type": "application/json" }).end(JSON.stringify(own.json));
      }
      if (!answers.has(key) && isBackfillRead({ backend, method: req.method, url: req.url, signedIn })) {
        console.log(`[replay] 200 ${key} (nothing newer)`);
        return res.writeHead(200, { ...CORS, "content-type": "application/json" }).end("[]");
      }
      const boot = backend === "api" && req.method === "GET" && !answers.has(key) ? bootstrapAnswer(req.url, signedIn) : null;
      if (boot?.json) {
        console.log(`[replay] 200 ${key} (by section)`);
        return res.writeHead(200, { ...CORS, "content-type": "application/json" }).end(JSON.stringify(boot.json));
      }
      const e = answers.get(key);
      console.log(`[replay] ${e ? e.status : 404} ${key}`);
      if (!e) {
        if (boot?.missing?.length) console.log(`[replay] bootstrap sections never recorded: ${boot.missing.join(", ")}`);
        appendFileSync(MISSES, `${key}\n`);
        return res.writeHead(404, { ...CORS, "content-type": "application/json" }).end(
          JSON.stringify({ message: "not in the phone picture recordings", key }),
        );
      }
      const json = e.accessTokenClaims ? { ...e.json, access_token: tokenFor(e.accessTokenClaims) } : e.json;
      const body = json !== undefined ? Buffer.from(JSON.stringify(json)) : Buffer.from(e.base64 ?? "", "base64");
      res.writeHead(e.status, { ...CORS, ...(e.contentType ? { "content-type": e.contentType } : {}) });
      res.end(body);
    });
  });

  if (backend === "supabase") {
    const wss = new WebSocketServer({ server, path: "/realtime/v1/websocket" });
    let sockets = 0;
    wss.on("connection", (ws) => {
      let id = 1000;
      const socket = ++sockets;
      console.log(`[replay] realtime socket ${socket} opened`);
      ws.on("close", (code) => console.log(`[replay] realtime socket ${socket} closed (${code})`));
      ws.on("message", (data) => {
        let msg;
        try {
          msg = JSON.parse(data.toString());
        } catch {
          return;
        }
        // realtime-js 2.x speaks Phoenix's array form: [join_ref, ref, topic, event, payload].
        const [joinRef, ref, topic, event, payload] = msg;
        const send = (frame) => ws.send(JSON.stringify(frame));
        if (event === "phx_join") {
          console.log(`[replay] realtime socket ${socket} joined ${topic}`);
          const changes = (payload?.config?.postgres_changes ?? []).map((c) => ({ id: ++id, ...c }));
          send([joinRef, ref, topic, "phx_reply", { status: "ok", response: { postgres_changes: changes } }]);
          if (payload?.config?.presence?.enabled) send([joinRef, null, topic, "presence_state", {}]);
          if (changes.length) {
            send([joinRef, null, topic, "system", {
              message: "Subscribed to PostgreSQL",
              status: "ok",
              extension: "postgres_changes",
              channel: topic.replace(/^realtime:/, ""),
            }]);
          }
          return;
        }
        if (ref != null) send([joinRef, ref, topic, "phx_reply", { status: "ok", response: {} }]);
      });
    });
  }

  server.listen(port, "127.0.0.1", () => console.log(`[replay] ${backend} on :${port}`));
}

const SUPABASE_PORT = Number(process.env.REPLAY_SUPABASE_PORT ?? 54321);
serve("api", Number(process.env.REPLAY_API_PORT ?? 3001));
serve("supabase", SUPABASE_PORT);
