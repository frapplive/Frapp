#!/usr/bin/env node

// The console machine's updater. A systemd timer runs it once a minute as
// root (console-release.timer), and each run does two things:
//
//   1. Deploy. It reads `current.json` from the releases bucket. If that
//      names a release the machine is not running, it downloads the release,
//      checks its SHA-256 against the pointer, unpacks it beside the others
//      and points `current` at it in one rename, restarts the console and
//      asks its health route whether the new release is serving. If not, it
//      points `current` back at the release before, restarts again, and
//      remembers the bad release so it is not tried a second time. Nobody
//      logs in to the machine for any of that.
//   2. Watchdog. With nothing to deploy, it asks the console whether it is
//      answering at all, and restarts it after three silent minutes. (Node
//      cannot talk to systemd's own watchdog without a native module.)
//
// A new pointer settles before it is deployed: one published less than
// `settleSeconds` ago (two minutes unless release.json says otherwise) waits
// for a later run. A merge that lands right after another replaces the
// pointer within that time, so the two cost the console one restart, not
// two (#6886). The two minutes count from the first pointer still waiting
// (`waitingSince` in state.json), so merges that keep coming cannot hold a
// deploy back for longer. A first release does not wait, nor one replacing
// a running release known to be bad, nor a pointer with no `publishedAt`.
//
// A release is `releases/<commit sha>.tar.gz` in the bucket, holding what
// `npm run build -w frapp-console` writes: server.mjs, config.json and
// migrations/ (scripts/ci/console-publish.mjs publishes it).
//
// A new release is not started while the running one is unhealthy, because
// then a failing health check would say nothing about the new release: a
// paused database would get every good release marked bad. Three cases do
// not wait: a first release, with nothing running before it; a running
// release that is itself marked bad (a first release that never came up, or
// one a rollback could not bring back), which the new release is there to
// replace; and the watchdog, which still restarts a silent console.
//
// Layout under /opt/console:
//   releases/<sha>/   one unpacked release each; the last few are kept
//   current           symlink to the release that is running
//   state.json        releases that failed their health check, and the watchdog's count
//
// It reads the bucket with the machine's own identity (the metadata server's
// token), over plain HTTPS, and needs nothing but Node.
//
// Usage (console-release-run.mjs is the two-line entry point beside this file):
//   node console-release-run.mjs                 one run
//   node console-release-run.mjs --forget-bad    forget the failed releases, so the next run tries again
//
// Config: /etc/console/release.json  { "source": "gs://<bucket>" | "file:///<dir>", "healthUrl": "http://127.0.0.1:8080", "settleSeconds"?: 120 }
// Unit tests: scripts/ci/__tests__/console-release.test.mjs

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

export const ROOT = "/opt/console";
export const CONFIG_PATH = "/etc/console/release.json";
/** How many unpacked releases stay on disk, the running one included. */
export const KEPT_RELEASES = 5;
/** Silent runs in a row before the watchdog restarts the console. */
export const SILENT_RUNS_BEFORE_RESTART = 3;
/** How long a new pointer waits before it is deployed, so that merges close together restart the console once. */
export const SETTLE_SECONDS = 120;
const SHA = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/** Checks the bucket's pointer. Nothing in it is trusted to name a path. */
export function parsePointer(text) {
  let pointer;
  try {
    pointer = JSON.parse(text);
  } catch {
    throw new Error("current.json is not JSON.");
  }
  if (!SHA.test(pointer?.sha ?? "")) throw new Error("current.json names no commit.");
  if (!SHA256.test(pointer?.sha256 ?? "")) throw new Error("current.json carries no SHA-256.");
  const published = typeof pointer.publishedAt === "string" ? Date.parse(pointer.publishedAt) : NaN;
  return { sha: pointer.sha, sha256: pointer.sha256, object: `releases/${pointer.sha}.tar.gz`, publishedAt: Number.isNaN(published) ? null : new Date(published) };
}

export function readState(root) {
  try {
    const state = JSON.parse(readFileSync(join(root, "state.json"), "utf8"));
    return { bad: state.bad ?? {}, silentRuns: Number(state.silentRuns) || 0, ...(typeof state.waitingSince === "string" ? { waitingSince: state.waitingSince } : {}) };
  } catch {
    return { bad: {}, silentRuns: 0 };
  }
}

function writeState(root, state) {
  const path = join(root, "state.json");
  writeFileSync(`${path}.new`, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(`${path}.new`, path);
}

/** The release `current` points at, or null before the first one. */
export function activeRelease(root) {
  try {
    const sha = basename(readlinkSync(join(root, "current")));
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/** Points `current` at a release in one rename, so there is never a moment without one. */
export function pointAt(root, sha) {
  const next = join(root, "current.new");
  rmSync(next, { force: true });
  symlinkSync(join("releases", sha), next);
  renameSync(next, join(root, "current"));
}

async function sha256Of(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/** Downloads and unpacks one release into `releases/<sha>`, or throws and leaves nothing behind. */
export async function fetchRelease({ root, pointer, source, exec = run }) {
  const releases = join(root, "releases");
  const target = join(releases, pointer.sha);
  if (existsSync(target)) return;
  mkdirSync(releases, { recursive: true });
  const archive = join(releases, `.incoming-${pointer.sha}.tar.gz`);
  const unpacked = join(releases, `.incoming-${pointer.sha}`);
  try {
    await source.download(pointer.object, archive);
    const actual = await sha256Of(archive);
    if (actual !== pointer.sha256) {
      throw new Error(`Release ${pointer.sha} has SHA-256 ${actual}, and current.json says ${pointer.sha256}.`);
    }
    rmSync(unpacked, { recursive: true, force: true });
    mkdirSync(unpacked);
    await exec("tar", ["-xzf", archive, "-C", unpacked, "--no-same-owner", "--no-same-permissions"]);
    const config = JSON.parse(readFileSync(join(unpacked, "config.json"), "utf8"));
    if (config.release !== pointer.sha) {
      throw new Error(`Release ${pointer.sha} was built as ${JSON.stringify(config.release)}.`);
    }
    if (!existsSync(join(unpacked, "server.mjs"))) throw new Error(`Release ${pointer.sha} has no server.mjs.`);
    // The console's own user reads these; root owns them.
    await exec("chmod", ["-R", "u=rwX,go=rX", unpacked]);
    // Unpacking gave the directory the build's own date; pruning goes by when it arrived here.
    const arrived = new Date();
    utimesSync(unpacked, arrived, arrived);
    renameSync(unpacked, target);
  } finally {
    rmSync(archive, { force: true });
    rmSync(unpacked, { recursive: true, force: true });
  }
}

/** Removes old unpacked releases, never the running one or the one to fall back to. */
export function prune(root, keep) {
  const releases = join(root, "releases");
  const all = readdirSync(releases)
    .filter((name) => SHA.test(name))
    .map((name) => ({ name, at: statSync(join(releases, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  const kept = new Set(keep.filter(Boolean));
  for (const { name } of all) {
    if (kept.size < KEPT_RELEASES) kept.add(name);
  }
  for (const { name } of all) {
    if (!kept.has(name)) rmSync(join(releases, name), { recursive: true, force: true });
  }
}

/** Waits for the console to say it is serving `sha`, for up to `seconds`. */
export async function waitHealthy({ service, sha, seconds = 90, sleep }) {
  for (let waited = 0; waited < seconds; waited += 2) {
    const health = await service.health();
    if (health.ok && health.release === sha) return true;
    await sleep(2000);
  }
  return false;
}

/**
 * One run. Returns what happened, for the log and the tests:
 * `deployed`, `rolled_back`, `first_release_unhealthy`, `waiting_for_health`,
 * `settling`, `restarted`, `idle`.
 */
export async function tick({
  root = ROOT,
  source,
  service,
  log = () => {},
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  exec = run,
  now = () => new Date(),
  settleSeconds = SETTLE_SECONDS,
}) {
  const state = readState(root);
  let pointer = null;
  try {
    pointer = parsePointer(await source.pointer());
  } catch (error) {
    log({ event: "pointer_unreadable", reason: error.message });
  }

  const active = activeRelease(root);
  if (pointer && pointer.sha !== active && !state.bad[pointer.sha]) {
    // See the header: a deploy onto an unhealthy console proves nothing, so
    // it waits. Two things must not wait with it. A running release that is
    // itself known bad (a first release that never came up, or one a rollback
    // could not bring back) is exactly what the new release is for, so the
    // deploy goes ahead. And a console that has stopped answering is still
    // restarted while the release waits.
    // See the header: a pointer published moments ago may be replaced by the next merge's. The wait
    // counts from the first pointer still waiting, so a run of merges cannot hold deploys back for
    // ever, and a running release known to be bad is replaced at once.
    if (active && !state.bad[active] && pointer.publishedAt) {
      const since = state.waitingSince ? Math.min(Date.parse(state.waitingSince), pointer.publishedAt.getTime()) : pointer.publishedAt.getTime();
      const age = (now().getTime() - since) / 1000;
      if (age < settleSeconds) {
        if (!state.waitingSince) writeState(root, { ...state, waitingSince: new Date(since).toISOString() });
        log({ event: "settling", release: pointer.sha, running: active, seconds_left: Math.ceil(settleSeconds - age) });
        return (await watchdog({ root, state: readState(root), service, log })) === "restarted" ? "restarted" : "settling";
      }
    }
    delete state.waitingSince;
    if (active && !state.bad[active] && !(await service.health()).ok) {
      log({ event: "waiting_for_health", release: pointer.sha, running: active });
      return (await watchdog({ root, state, service, log })) === "restarted" ? "restarted" : "waiting_for_health";
    }
    await fetchRelease({ root, pointer, source, exec });
    pointAt(root, pointer.sha);
    await service.restart();
    if (await waitHealthy({ service, sha: pointer.sha, sleep })) {
      writeState(root, { ...state, silentRuns: 0 });
      prune(root, [pointer.sha, active]);
      log({ event: "deployed", release: pointer.sha, before: active });
      return "deployed";
    }
    state.bad[pointer.sha] = "failed its health check";
    if (!active) {
      writeState(root, { ...state, silentRuns: 0 });
      log({ event: "first_release_unhealthy", release: pointer.sha });
      return "first_release_unhealthy";
    }
    pointAt(root, active);
    await service.restart();
    const back = await waitHealthy({ service, sha: active, sleep });
    // A release the rollback could not bring back must not hold up the next one.
    if (!back) state.bad[active] = "did not come back after a rollback";
    writeState(root, { ...state, silentRuns: 0 });
    log({ event: "rolled_back", from: pointer.sha, to: active, healthy: back });
    return "rolled_back";
  }

  // Nothing waits any more (the pointer went back to what runs, or names a release known bad).
  if (state.waitingSince) {
    delete state.waitingSince;
    writeState(root, state);
  }
  if (!active) return "idle";
  return watchdog({ root, state, service, log });
}

/** Restarts a console that has not answered for several runs in a row. Returns `idle` or `restarted`. */
async function watchdog({ root, state, service, log }) {
  if ((await service.alive()).ok) {
    if (state.silentRuns) writeState(root, { ...state, silentRuns: 0 });
    return "idle";
  }
  const silentRuns = state.silentRuns + 1;
  if (silentRuns < SILENT_RUNS_BEFORE_RESTART) {
    writeState(root, { ...state, silentRuns });
    log({ event: "silent", runs: silentRuns });
    return "idle";
  }
  writeState(root, { ...state, silentRuns: 0 });
  await service.restart();
  log({ event: "restarted", reason: `no answer for ${silentRuns} runs` });
  return "restarted";
}

// ── The real machine ────────────────────────────────────────────────────────

const METADATA_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

/** Reads the releases bucket as the machine's own identity. */
export function bucketSource(bucket, fetchImpl = fetch) {
  const object = async (name) => {
    const token = await fetchImpl(METADATA_TOKEN_URL, { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(5000) });
    if (!token.ok) throw new Error(`The metadata server answered HTTP ${token.status} for a token.`);
    const { access_token: accessToken } = await token.json();
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}?alt=media`;
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`The bucket answered HTTP ${response.status} for ${name}.`);
    return response;
  };
  return {
    pointer: async () => (await object("current.json")).text(),
    download: async (name, to) => pipeline(Readable.fromWeb((await object(name)).body), createWriteStream(to)),
  };
}

/** A directory laid out like the bucket. The CI job that runs the machine script uses it. */
export function directorySource(directory) {
  return {
    pointer: async () => readFileSync(join(directory, "current.json"), "utf8"),
    download: (name, to) => copyFile(join(directory, name), to),
  };
}

export function sourceFor(location) {
  if (location?.startsWith("gs://")) return bucketSource(location.slice("gs://".length).replace(/\/$/, ""));
  if (location?.startsWith("file://")) return directorySource(fileURLToPath(location));
  throw new Error(`${CONFIG_PATH}: "source" must be gs://<bucket> or file:///<directory>.`);
}

/** The console service, asked over its own port and restarted through systemd. */
export function consoleService(healthUrl, { fetchImpl = fetch, exec = run } = {}) {
  const ask = async (path) => {
    try {
      const response = await fetchImpl(new URL(path, healthUrl), { signal: AbortSignal.timeout(8000) });
      const body = await response.json().catch(() => ({}));
      return { ok: response.ok && body.ok === true, release: body.release ?? null };
    } catch {
      return { ok: false, release: null };
    }
  };
  return {
    health: () => ask("/healthz"),
    alive: () => ask("/livez"),
    restart: () => exec("systemctl", ["restart", "console.service"]),
  };
}

/** The command line: one run, or `--forget-bad`. console-release-run.mjs calls it. */
export async function main(argv) {
  const log = (entry) => console.log(JSON.stringify(entry));
  if (argv.includes("--forget-bad")) {
    writeState(ROOT, { ...readState(ROOT), bad: {} });
    log({ event: "forgot_bad_releases" });
    return;
  }
  const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
  const settleSeconds = Number.isFinite(config.settleSeconds) && config.settleSeconds >= 0 ? config.settleSeconds : SETTLE_SECONDS;
  const result = await tick({ source: sourceFor(config.source), service: consoleService(config.healthUrl), log, settleSeconds });
  if (result !== "idle") log({ event: "run", result });
}
