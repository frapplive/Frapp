#!/usr/bin/env node
/**
 * Throwaway, never merged: answers the phone app from a recorded walk, so a
 * GitHub Mac, which has no Docker, can film it. A write moves the walk along:
 * a read is answered with what the stack said after the last write, so an
 * account has no chapter until it has made one.
 *
 *   node proof/onboarding/replay.mjs <recording.json>
 */
import http from "node:http";
import { readFileSync } from "node:fs";
import { WebSocketServer } from "ws";

const { exchanges } = JSON.parse(readFileSync(process.argv[2], "utf8"));
/** Sent and forgotten: what they store never shows on a screen. */
const FORGOTTEN = /^\/v1\/analytics\/events|^\/v1\/push-tokens|^\/auth\/v1\/logout/;

function keyOf(backend, method, url, signedIn) {
  const u = new URL(url, "http://replay");
  const query = new URLSearchParams(
    [...u.searchParams.entries()].filter(([k]) => k !== "apikey").sort(([a], [b]) => a.localeCompare(b)),
  ).toString();
  return `${backend} ${method} ${u.pathname}${query ? `?${query}` : ""} ${signedIn ? "user" : "anon"}`;
}
function isUser(authorization) {
  try {
    return Boolean(JSON.parse(Buffer.from(authorization.replace(/^Bearer /, "").split(".")[1], "base64url").toString("utf8")).sub);
  } catch {
    return false;
  }
}
/** Nothing checks its signature: the app only reads the claims, moved to now. */
function tokenFor(claims) {
  const now = Math.floor(Date.now() / 1000);
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${part({ alg: "ES256", typ: "JWT" })}.${part({ ...claims, iat: now, exp: now + 86400 })}.film`;
}

const answers = new Map();
exchanges.forEach((e, at) => {
  const key = keyOf(e.backend, e.method, e.url, e.signedIn);
  answers.set(key, [...(answers.get(key) ?? []), { ...e, at }]);
});
/** How far along the walk is: the last write that was answered. */
let along = -1;
/** Saving a name changes only what is read about its owner: they are in no chapter until one is made. */
const NAME = / PATCH \/v1\/users\/me /;
let named = -1;

function answerTo(key, write) {
  const all = answers.get(key);
  if (!all) return null;
  const from = / GET \/v1\/users\/me /.test(key) ? Math.max(along, named) : along;
  const next = all.find((e) => e.at > from) ?? all.at(-1);
  if (NAME.test(key)) named = next.at;
  else if (write) along = Math.max(along, next.at);
  return next;
}
/** `/v1/bootstrap` is asked for in whatever sections are wanted at once. */
function bootstrap(url, signedIn) {
  const u = new URL(url, "http://replay");
  if (u.pathname !== "/v1/bootstrap") return null;
  const wanted = (u.searchParams.get("include") ?? "").split(",").filter(Boolean);
  const from = exchanges.map((e, at) => ({ ...e, at })).filter((e) => e.signedIn === signedIn && e.status === 200 && e.url.startsWith("/v1/bootstrap"));
  const json = {};
  for (const name of wanted) {
    const having = from.filter((e) => name in (e.json ?? {}));
    const e = having.find((each) => each.at > along) ?? having.at(-1);
    if (!e) return null;
    json[name] = e.json[name];
  }
  return json;
}

/** The school search asks at every pause in the typing, so it is answered by what was typed. */
function schools(url) {
  const u = new URL(url, "http://replay");
  if (u.pathname !== "/v1/schools") return null;
  const q = (u.searchParams.get("q") ?? "").toLowerCase();
  return [{ id: "0c3f3a52-5a1e-4c0e-9f0a-3a4d5e6f7a81", name: "Cyprus-Rhodes University", short_name: "CRU", slug: "cru", verifiable: true, email_domains: ["cru.example"] }].filter((s) => s.name.toLowerCase().includes(q));
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
function serve(backend, port) {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (part) => (body += part));
    req.on("end", () => {
      if (req.url.startsWith("/auth/v1/verify")) console.log(`TOKEN ${JSON.parse(body).token}`);
      if (req.method === "OPTIONS") return res.writeHead(204, CORS).end();
      const signedIn = isUser(req.headers.authorization ?? "");
      const key = keyOf(backend, req.method, req.url, signedIn);
      const { pathname } = new URL(req.url, "http://replay");
      if (req.method !== "GET" && FORGOTTEN.test(pathname)) return res.writeHead(204, CORS).end();
      const e = answerTo(key, req.method !== "GET");
      const boot = e ? null : (schools(req.url) ?? bootstrap(req.url, signedIn));
      console.log(`${new Date().toISOString()} ${e?.status ?? (boot ? "200 by section" : 404)} ${key}`);
      if (boot) return res.writeHead(200, { ...CORS, "content-type": "application/json" }).end(JSON.stringify(boot));
      if (!e) return res.writeHead(404, { ...CORS, "content-type": "application/json" }).end(JSON.stringify({ message: "not recorded" }));
      let json = e.json;
      if (e.accessTokenClaims) {
        const exp = Math.floor(Date.now() / 1000) + 86400;
        json = { ...json, access_token: tokenFor(e.accessTokenClaims), expires_at: exp, expires_in: 86400 };
      }
      res.writeHead(e.status, { ...CORS, ...(e.contentType ? { "content-type": e.contentType } : {}) });
      res.end(json !== undefined ? JSON.stringify(json) : Buffer.from(e.base64 ?? "", "base64"));
    });
  });
  if (backend === "supabase") {
    const wss = new WebSocketServer({ server, path: "/realtime/v1/websocket" });
    wss.on("connection", (ws) =>
      ws.on("message", (data) => {
        let id = 1000;
        const [joinRef, ref, topic, event, payload] = JSON.parse(data.toString());
        const send = (frame) => ws.send(JSON.stringify(frame));
        if (event === "phx_join") {
          const changes = (payload?.config?.postgres_changes ?? []).map((c) => ({ id: ++id, ...c }));
          send([joinRef, ref, topic, "phx_reply", { status: "ok", response: { postgres_changes: changes } }]);
        } else if (ref != null) send([joinRef, ref, topic, "phx_reply", { status: "ok", response: {} }]);
      }),
    );
  }
  server.listen(port, "127.0.0.1", () => console.log(`${backend} on :${port}`));
}
serve("api", Number(process.env.REPLAY_API_PORT ?? 3001));
serve("supabase", Number(process.env.REPLAY_SUPABASE_PORT ?? 54321));
