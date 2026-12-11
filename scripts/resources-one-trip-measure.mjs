#!/usr/bin/env node

// Times the two Resources reads three ways on the local stack, with a
// simulated network between the API and the database (#7606, PROOF ONLY).
//
//   node scripts/resources-one-trip-measure.mjs --chapter <id> --token <jwt> \
//     --reader-url <postgres url of a resources_reader login> \
//     [--warm 200] [--cold 20] [--min 40] [--max 60] [--out <file.json>]
//     [--api-log <file>] [--gap-ms 650]
//
// For each way (today, a, b) it starts two latency proxies
// (`latency-proxy.mjs`: PostgREST :54321 → :64321, Postgres :54322 → :64322,
// each answer held back 40–60 ms), boots the built API (`apps/api/dist`) on
// one CPU (`taskset -c 0`) pointed at them, and reads `GET /v1/documents
// ?minutes=true` and `GET /v1/documents/folders` as the screens do:
//
// - warm: --warm reads of each, back to back;
// - cold: --cold reads of each with no open connection and no held request
//   context, made by restarting both proxies (which drops every connection)
//   and waiting past the 5 s context hold.
//
// Each read's time is the client's, from request to the last byte, so it
// includes the guards' sign-in and membership checks, which are the same for
// every way. Its database trips, Auth and Storage calls come from the API's
// own count (`LOG_REQUEST_TRIPS=1`). The numbers are SIMULATED: the proxies
// model a round trip, not Supabase's edge, PostgREST's own work on a hosted
// project, the pooler, or Cloud Run's CPU.
//
// Local only: it refuses a reader URL or token issuer that is not on this
// machine.

import { spawn } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API_PORT = 3011;
const REST_PROXY = 64321;
const PG_PROXY = 64322;
const HOLD_MS = 5_000;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function args() {
  const options = {
    warm: "200",
    cold: "20",
    min: "40",
    max: "60",
    "gap-ms": "650",
  };
  const rest = process.argv.slice(2);
  for (let i = 0; i < rest.length; i += 2) {
    if (!rest[i].startsWith("--") || rest[i + 1] === undefined)
      fail(`Unreadable argument: ${rest[i]}`);
    options[rest[i].slice(2)] = rest[i + 1];
  }
  for (const key of ["chapter", "token", "reader-url"]) {
    if (!options[key]) fail(`--${key} is required`);
  }
  const host = new URL(options["reader-url"]).hostname;
  if (host !== "127.0.0.1" && host !== "localhost")
    fail("--reader-url must be a database on this machine");
  return options;
}

const options = args();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function startProxy(listen, target) {
  const child = spawn(
    process.execPath,
    [
      join(ROOT, "scripts/latency-proxy.mjs"),
      "--listen",
      String(listen),
      "--target",
      target,
      "--min",
      options.min,
      "--max",
      options.max,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  return new Promise((resolve) =>
    child.stdout.once("data", () => resolve(child)),
  );
}

async function startProxies() {
  return Promise.all([
    startProxy(REST_PROXY, "127.0.0.1:54321"),
    startProxy(PG_PROXY, "127.0.0.1:54322"),
  ]);
}

async function stop(children) {
  await Promise.all(
    children.map(
      (child) =>
        new Promise((resolve) => {
          if (child.exitCode !== null) return resolve();
          child.once("exit", resolve);
          child.kill("SIGTERM");
        }),
    ),
  );
}

/** Boots the built API for `path`; resolves with it and its trip log. */
async function startApi(path) {
  const readerUrl = new URL(options["reader-url"]);
  readerUrl.port = String(PG_PROXY);
  const trips = new Map();
  const child = spawn(
    "taskset",
    ["-c", "0", process.execPath, "dist/main.js"],
    {
      cwd: join(ROOT, "apps/api"),
      env: {
        ...process.env,
        PORT: String(API_PORT),
        SUPABASE_URL: `http://127.0.0.1:${REST_PROXY}`,
        RESOURCES_READ_PATH: path,
        RESOURCES_PROOF_DATABASE_URL: readerUrl.toString(),
        LOG_REQUEST_TRIPS: "1",
        // No colour codes in the log lines read below.
        NO_COLOR: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let buffer = "";
  const read = (chunk) => {
    if (options["api-log"]) appendFileSync(options["api-log"], chunk);
    buffer += chunk.toString();
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      const match = line.match(/\[RequestTrips ([^\]]+)\]\s+(\{.*\})/);
      if (match) trips.set(match[1], JSON.parse(match[2]));
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${API_PORT}/health`);
      if (response.ok) return { child, trips };
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  await stop([child]);
  throw new Error(`The API for path ${path} did not start`);
}

// The API allows a member 100 reads a minute (`ThrottlerModule`, `read`), so
// reads start at least --gap-ms apart; a faster way would otherwise be
// answered 429 and look like it failed. The gap is not part of a read's time.
let lastStart = 0;

async function read(url, trips) {
  const wait = lastStart + Number(options["gap-ms"]) - performance.now();
  if (wait > 0) await sleep(wait);
  lastStart = performance.now();
  const id = `req_${randomUUID()}`;
  const started = performance.now();
  const response = await fetch(`http://127.0.0.1:${API_PORT}${url}`, {
    headers: {
      authorization: `Bearer ${options.token}`,
      "x-chapter-id": options.chapter,
      "x-request-id": id,
    },
  });
  const body = await response.text();
  const ms = performance.now() - started;
  // A failed read is counted, not timed (the proxies drop every connection
  // between cold reads, so a read can meet a socket closed under it).
  if (!response.ok) return { failed: response.status };
  // The log line is written as the response finishes; give it a moment.
  for (let i = 0; i < 50 && !trips.has(id); i += 1) await sleep(10);
  const count = trips.get(id) ?? {};
  return {
    ms,
    bytes: body.length,
    db: count["db.trips"],
    auth: count["auth.calls"],
    storage: count["storage.calls"],
    calls: count.calls,
  };
}

const ROUTES = {
  documents: "/v1/documents?minutes=true",
  folders: "/v1/documents/folders",
};

function summary(all) {
  const samples = all.filter((s) => !s.failed);
  const sorted = samples.map((s) => s.ms).sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const mode = (key) => {
    const counts = new Map();
    for (const s of samples) counts.set(s[key], (counts.get(s[key]) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  return {
    n: samples.length,
    failed: all.length - samples.length,
    median_ms: Math.round(at(0.5)),
    p95_ms: Math.round(at(0.95)),
    db_trips: mode("db"),
    auth_calls: mode("auth"),
    storage_calls: mode("storage"),
    bytes: samples[0]?.bytes,
    // What one read called, in the order the calls ended.
    sample_calls: samples[samples.length - 1]?.calls,
  };
}

const results = {};
for (const path of ["today", "a", "b"]) {
  let proxies = await startProxies();
  const api = await startApi(path).catch(async (error) => {
    await stop(proxies);
    throw error;
  });
  const warm = { documents: [], folders: [] };
  const cold = { documents: [], folders: [] };
  try {
    for (let i = 0; i < 5; i += 1) {
      for (const url of Object.values(ROUTES)) await read(url, api.trips);
    }
    for (let i = 0; i < Number(options.warm); i += 1) {
      for (const [name, url] of Object.entries(ROUTES))
        warm[name].push(await read(url, api.trips));
    }
    for (let i = 0; i < Number(options.cold); i += 1) {
      for (const [name, url] of Object.entries(ROUTES)) {
        await stop(proxies);
        proxies = await startProxies();
        await sleep(HOLD_MS + 1_000);
        cold[name].push(await read(url, api.trips));
      }
    }
  } finally {
    await stop([api.child, ...proxies]);
  }
  results[path] = Object.fromEntries(
    Object.keys(ROUTES).map((name) => [
      name,
      { warm: summary(warm[name]), cold: summary(cold[name]) },
    ]),
  );
  console.log(path, JSON.stringify(results[path]));
}

const report = {
  simulated: `+${options.min}-${options.max} ms per answer on every PostgREST and Postgres round trip; API on one CPU`,
  at: new Date().toISOString(),
  results,
};
if (options.out) writeFileSync(options.out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
