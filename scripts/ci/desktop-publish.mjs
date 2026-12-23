#!/usr/bin/env node

// Puts a desktop release's files where installed apps look for them, and
// moves the update feeds between versions (#4843, ADR-29 decision 8).
//
// Everything lives under one prefix of one private bucket per environment
// (scripts/gcp/desktop-downloads.sh): production's holds Frapp, staging's
// holds Frapp Staging, and the workflow says which this run writes
// (DESKTOP_BUCKET). Installed apps reach it through their environment's API,
// `GET /v1/desktop/updates/:file`, which redirects to a time-limited link
// (apps/api/src/domain/constants/desktop-updates.ts names the same buckets
// and prefix):
//
//   desktop/Frapp-Setup-0.2.0.exe, Frapp-0.2.0-universal.dmg, Frapp-0.2.0.AppImage, ...  the files
//   desktop/feeds/0.2.0/latest.yml, latest-mac.yml, latest-linux.yml   that release's feeds, kept
//   desktop/feeds/0.2.0/wrapper.json                                   which wrapper and commit it is
//   desktop/beta.yml,   beta-mac.yml,   beta-linux.yml                 what beta apps read
//   desktop/latest.yml, latest-mac.yml, latest-linux.yml               what every other app reads
//   desktop/hold.json                                                  a wrapper pulled back by hand
//
// A feed names its files by bare filename, so it resolves beside itself. Three
// actions:
//
//   release  uploads the signed files, keeps the release's feeds and record,
//            and points the beta channel at it (`--channels beta,latest`:
//            both, which is what Frapp Staging's automatic releases do, #6409). A
//            version's files are never replaced once a channel names it;
//            until then a run that died partway is run again over them.
//            Channels are always given the kept feed, never the run's own,
//            so a channel's checksums are always those of the files in the
//            bucket.
//   point    points a channel at a version already published, from its kept
//            feeds. That is the promotion to everyone (same files, nothing
//            rebuilt or signed again) and also how a bad release is pulled:
//            point the channel back at the one before. `--percent` offers it
//            to that percentage of installs first. Moving a channel back puts
//            the wrapper it moved away from on hold, so the automatic
//            releases don't put it straight back (#6409); pointing a channel
//            at that wrapper again lifts the hold.
//   promote  gives everyone, on each OS, the version beta offers when it is
//            newer and not on hold. The Promote workflow runs it (#7341).
//
// `--platforms mac`, `windows` or `linux` does either action for one OS only:
// its files and its feed, leaving the other OSes' installs where they are.
// That is how the Mac app shipped while the Windows signing certificate was
// still being issued, and how Windows joined the same version afterwards.
// Several joined by commas (`windows,linux`) does it for those. A version
// from before Linux shipped (#6550) has no Linux feed, so `point` at one
// names its OSes.
//
// The uploads go through `gcloud storage`, which the runner has, signed in as
// the environment's deployer with the job's OIDC token and no key
// (lib/gcp.mjs). The token is handed to gcloud in the child's environment
// only.
//
// Env inputs:
//   DESKTOP_BUCKET          required; the bucket's name
//   CLOUD_RUN_PROVIDER      required; the workload identity provider
//   CLOUD_RUN_DEPLOYER      required; the account to act as
//   DESKTOP_RELEASE_DIR     release only; electron-builder's output, every OS's files together
//
// Usage:
//   node scripts/ci/desktop-publish.mjs release [--platforms all|found|mac|windows|linux|windows,linux] [--channels beta,latest]
//   node scripts/ci/desktop-publish.mjs point --channel latest --version 0.2.0 [--percent 20] [--platforms mac]
//   node scripts/ci/desktop-publish.mjs promote
//
// Unit tests: `scripts/ci/__tests__/desktop-publish.test.mjs`.

import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { compareVersions as compareParts } from "./lib/versions.mjs";

export const PREFIX = "desktop";
/** The channels an installed app can read (apps/desktop/src/shared/update-policy.ts). */
export const CHANNELS = ["latest", "beta"];
/** The feed files electron-builder writes, one per OS that updates itself. */
export const FEED_FILES = ["latest.yml", "latest-mac.yml", "latest-linux.yml"];

/** The feed each OS's installs read (#6550 added Linux, an AppImage). */
export const OS_FEED = { windows: "latest.yml", mac: "latest-mac.yml", linux: "latest-linux.yml" };

/**
 * The feed files for `platforms`: `all` (also unset), one OS, or several
 * joined by commas (`windows,linux`), which is how `platformsFound` names
 * the OSes of a run where one failed to sign.
 */
export function feedsFor(platforms) {
  if (platforms === undefined || platforms === "" || platforms === "all") return FEED_FILES;
  const names = platforms.split(",");
  if (new Set(names).size !== names.length || names.some((name) => !Object.hasOwn(OS_FEED, name))) {
    throw new Error(`--platforms takes all, or any of ${Object.keys(OS_FEED).join(", ")} joined by commas, not "${platforms}".`);
  }
  return FEED_FILES.filter((feed) => names.some((name) => OS_FEED[name] === feed));
}

/**
 * The `platforms` a folder of signed files is: an automatic run publishes
 * whichever OSes signed, so one OS failing never holds the others back.
 */
export function platformsFound(files) {
  const found = Object.keys(OS_FEED).filter((os) => files.includes(OS_FEED[os]));
  if (found.length === 0) throw new Error("The release folder holds no feed: no OS signed.");
  return found.length === FEED_FILES.length ? "all" : found.join(",");
}

/** " for mac only", for the log line of a run that named one OS. */
function onlyFor(platforms) {
  return feedsFor(platforms).length === FEED_FILES.length ? "" : ` for ${platforms} only`;
}

/** A feed is re-read on every check, so nothing may keep a copy. */
const FEED_CACHE = "no-cache, max-age=0";

const VERSION = /^\d+\.\d+\.\d+$/;

/**
 * The file names the API will hand a link out for (`RELEASE_FILE` in
 * apps/api/src/domain/constants/desktop-updates.ts; the test holds the two
 * together). A file named any other way would upload fine and then answer
 * 404 to every installed app, so a release that has one stops here.
 */
export const SERVED_FILE = /^Frapp-[A-Za-z0-9.-]{1,60}\.(exe|dmg|zip|AppImage)$/;

/** A plain `1.2.3`: channels are feeds here, never version suffixes. */
export function assertVersion(version) {
  if (!VERSION.test(version ?? "")) {
    throw new Error(`"${version}" is not a plain version like 0.2.0.`);
  }
  return version;
}

/** The `version:` a feed names. */
export function feedVersion(text) {
  const match = /^version:\s*['"]?([^'"\s]+)['"]?\s*$/m.exec(text);
  if (!match) throw new Error("The feed has no version line.");
  return match[1];
}

/** Every file a feed tells an app to download. */
export function feedFiles(text) {
  const names = new Set();
  for (const match of text.matchAll(/^\s*(?:-\s+)?(?:url|path):\s*['"]?([^'"\s]+)['"]?\s*$/gm)) {
    names.add(match[1]);
  }
  return [...names];
}

/** The feed a channel reads on an OS: `latest-mac.yml` becomes `beta-mac.yml`. */
export function channelFeedName(feedFile, channel) {
  if (!FEED_FILES.includes(feedFile)) throw new Error(`${feedFile} is not a feed file.`);
  if (!CHANNELS.includes(channel)) throw new Error(`"${channel}" is not a channel (${CHANNELS.join(", ")}).`);
  return feedFile.replace(/^latest/, channel);
}

/**
 * A feed offered to `percentage` of installs (electron-updater's
 * `stagingPercentage`), or to all of them when it is null or 100.
 */
export function withStaging(text, percentage) {
  const without = text.replace(/^stagingPercentage:.*\n?/gm, "");
  if (percentage === null || percentage === 100) return without;
  if (!Number.isInteger(percentage) || percentage < 1 || percentage > 99) {
    throw new Error(`--percent takes a whole number from 1 to 100, not "${percentage}".`);
  }
  return `${without.replace(/\n*$/, "\n")}stagingPercentage: ${percentage}\n`;
}

/** Below zero, zero or above as plain version `a` is below, equal to or above `b`. */
export function compareVersions(a, b) {
  return compareParts(assertVersion(a), assertVersion(b));
}

/**
 * The release's record, `wrapper.json`, which the workflow writes beside the
 * signed files: which wrapper (scripts/ci/desktop-fingerprint.mjs) and commit
 * this version was built from. Kept with the version's feeds, it is how a
 * later run tells "this build is already out" from "another build of this
 * version is out" (#6409).
 */
export function readRecord(text, version) {
  const record = JSON.parse(text);
  if (typeof record?.fingerprint !== "string" || !record.fingerprint) throw new Error("wrapper.json names no fingerprint.");
  if (version !== undefined && record.version !== version) {
    throw new Error(`wrapper.json is for ${record.version}, not ${version}.`);
  }
  return record;
}

/**
 * What a release uploads, in order: files first, then the version's kept
 * feeds and record, then the channel feeds, so no app is ever told about a
 * file that isn't there yet. Each step names the feed (the OS) it belongs to,
 * or none for the shared record.
 */
export function releasePlan({ dir, files, read, platforms, channels = ["beta"] }) {
  const wanted = feedsFor(platforms);
  const feeds = FEED_FILES.filter((name) => files.includes(name));
  // Exactly the feeds the run is about: a missing one means a build failed,
  // and an extra one means the run would publish an OS nobody asked for.
  if (feeds.length !== wanted.length || feeds.some((name) => !wanted.includes(name))) {
    throw new Error(`The release folder needs ${wanted.join(" and ")}; it has ${feeds.join(", ") || "none"}.`);
  }
  if (channels.length === 0 || channels.some((channel) => !CHANNELS.includes(channel))) {
    throw new Error(`--channels takes ${CHANNELS.join(" and/or ")}, not "${channels.join(",")}".`);
  }
  const texts = new Map(feeds.map((name) => [name, read(path.join(dir, name))]));
  const versions = new Set([...texts.values()].map(feedVersion));
  if (versions.size !== 1) {
    throw new Error(`The feeds disagree on the version: ${[...versions].join(", ")}.`);
  }
  const version = assertVersion([...versions][0]);
  const record = files.includes("wrapper.json") ? readRecord(read(path.join(dir, "wrapper.json")), version) : null;

  // Which feed names each file. The installer people download by hand (the
  // dmg) rides along with the Mac feed though no feed names it. Blockmaps
  // are left behind: they serve partial downloads, which the app has turned
  // off (apps/desktop/src/main/updater.ts).
  const owner = new Map();
  for (const [feed, text] of texts) for (const name of feedFiles(text)) owner.set(name, feed);
  const missing = [...owner.keys()].filter((name) => !files.includes(name));
  if (missing.length > 0) throw new Error(`The feeds name files the release folder lacks: ${missing.join(", ")}.`);
  if (feeds.includes("latest-mac.yml")) {
    for (const name of files) if (name.endsWith(".dmg") && !owner.has(name)) owner.set(name, "latest-mac.yml");
  }

  const unserved = [...owner.keys()].filter((name) => !SERVED_FILE.test(name));
  if (unserved.length > 0) {
    throw new Error(`The API serves no file named like ${unserved.join(", ")}; see SERVED_FILE.`);
  }

  const steps = [];
  for (const name of [...owner.keys()].sort()) {
    steps.push({ feed: owner.get(name), from: path.join(dir, name), to: `${PREFIX}/${name}` });
  }
  for (const name of feeds) {
    steps.push({ feed: name, from: path.join(dir, name), to: `${PREFIX}/feeds/${version}/${name}`, cacheControl: FEED_CACHE });
  }
  if (record) {
    steps.push({ feed: null, from: path.join(dir, "wrapper.json"), to: `${PREFIX}/feeds/${version}/wrapper.json`, cacheControl: FEED_CACHE });
  }
  // A channel gets the version's kept feed, read back from the bucket. When a
  // retried run finds the version already out, it skips the files, and its
  // own feed would carry the checksums of files it never uploaded.
  for (const channel of channels) {
    for (const name of feeds) {
      steps.push({
        feed: name,
        channel,
        kept: `${PREFIX}/feeds/${version}/${name}`,
        to: `${PREFIX}/${channelFeedName(name, channel)}`,
        cacheControl: FEED_CACHE,
      });
    }
  }
  return { version, record, feeds, steps };
}

/** `--name value` pairs after the action. */
export function parseArgs(argv) {
  const [action, ...rest] = argv;
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i];
    if (!name?.startsWith("--") || rest[i + 1] === undefined) throw new Error(`Unreadable argument: ${name}`);
    options[name.slice(2)] = rest[i + 1];
  }
  return { action, options };
}

const run = promisify(execFile);

export function gcloudFor({ token, exec = run }) {
  const env = { ...process.env, CLOUDSDK_AUTH_ACCESS_TOKEN: token, CLOUDSDK_CORE_DISABLE_PROMPTS: "1" };
  return async (args) => {
    const { stdout } = await exec("gcloud", ["storage", ...args], { env, maxBuffer: 16 * 1024 * 1024 });
    return stdout;
  };
}

async function upload(gcloud, bucket, step, log) {
  log(`set  gs://${bucket}/${step.to}`);
  await gcloud([
    "cp",
    step.from,
    `gs://${bucket}/${step.to}`,
    ...(step.cacheControl ? [`--cache-control=${step.cacheControl}`] : []),
    ...(step.to.endsWith(".yml") ? ["--content-type=text/yaml"] : []),
  ]);
}

/**
 * gcloud's words for an object that isn't there, and nothing looser: a
 * missing bucket or a failed sign-in must not read as "no release yet".
 */
const ABSENT = /matched no objects|No URLs matched/i;

/**
 * An object's text, or null when it doesn't exist. Any other failure (sign-in,
 * network) is thrown, because "couldn't look" must never read as "nothing
 * there".
 */
export async function readObject(gcloud, bucket, key) {
  try {
    return await gcloud(["cat", `gs://${bucket}/${key}`]);
  } catch (error) {
    if (ABSENT.test(String(error.stderr ?? ""))) return null;
    throw error;
  }
}

/** The version each channel offers for `feeds`: { feed: { channel: version or null } }. */
export async function channelVersions(gcloud, bucket, feeds) {
  const out = {};
  for (const feed of feeds) {
    out[feed] = {};
    for (const channel of CHANNELS) {
      const text = await readObject(gcloud, bucket, `${PREFIX}/${channelFeedName(feed, channel)}`);
      out[feed][channel] = text === null ? null : feedVersion(text);
    }
  }
  return out;
}

/**
 * What `channel` offers on the OS `feed` stands for: `{ version,
 * fingerprint }`, either null when there is no release, or none recorded (one
 * from before #6409).
 */
export async function offeredWrapper(gcloud, bucket, feed, channel = "latest") {
  const text = await readObject(gcloud, bucket, `${PREFIX}/${channelFeedName(feed, channel)}`);
  const version = text === null ? null : feedVersion(text);
  const kept = version === null ? null : await readObject(gcloud, bucket, `${PREFIX}/feeds/${version}/wrapper.json`);
  return { version, fingerprint: kept === null ? null : readRecord(kept).fingerprint };
}

export const HOLD = `${PREFIX}/hold.json`;

/** The wrapper pulled back by hand, which the automatic releases leave alone, or null. */
export async function heldWrapper(gcloud, bucket) {
  const text = await readObject(gcloud, bucket, HOLD);
  return text === null ? null : (JSON.parse(text).fingerprint ?? null);
}

/**
 * Uploads a release folder and points `channels` (beta unless told) at it.
 *
 * A version's files are in use from the moment a channel names it, and are
 * never replaced after that: a second build of one version is signed again,
 * so its bytes no longer match the checksums installs hold. Until then
 * nothing points at them, so a run that died partway is simply run again and
 * its leftovers are written over (#6409). When a channel already names this
 * version, the release goes ahead only if it is the same wrapper (its
 * `wrapper.json` matches the one kept with the version): it then uploads
 * nothing of its own and gives the channels it hadn't moved the kept feed,
 * whose checksums are those of the files already there.
 *
 * A channel already on a higher version is left on it: installs never move to
 * an older version, and `point` is how a release is pulled. Returns
 * `{ version, released, skipped }`: the feeds (OSes) a channel now offers this
 * version on, and `{ feed, channel, offered }` for each channel left alone.
 */
export async function release({
  bucket,
  dir,
  platforms,
  channels = ["beta"],
  gcloud,
  log = console.log,
  list = readdirSync,
  read = readText,
  temp = tempDir,
}) {
  const { version, record, feeds, steps } = releasePlan({ dir, files: list(dir), read, platforms, channels });
  const offered = await channelVersions(gcloud, bucket, feeds);

  const live = feeds.filter((feed) => Object.values(offered[feed]).includes(version));
  if (live.length > 0) {
    const kept = await readObject(gcloud, bucket, `${PREFIX}/feeds/${version}/wrapper.json`);
    const same = record && kept !== null && readRecord(kept).fingerprint === record.fingerprint;
    if (!same) {
      throw new Error(
        `Frapp ${version} is already published (${live.join(", ")}) from another build. ` +
          "Release from a newer commit of main: the version comes from it.",
      );
    }
  }

  const skipped = [];
  for (const feed of feeds) {
    for (const channel of channels) {
      const now = offered[feed][channel];
      if (now !== null && compareVersions(now, version) > 0) {
        skipped.push({ feed, channel, offered: now });
        log(`::notice::${channelFeedName(feed, channel)} already offers ${now}, above ${version}; it stays there.`);
      }
    }
  }
  const leftAlone = (feed, channel) => skipped.some((s) => s.feed === feed && s.channel === channel);
  const released = feeds.filter((feed) => channels.some((channel) => !leftAlone(feed, channel)));
  if (released.length === 0) return { version, released, skipped };

  const dirForKept = temp();
  try {
    for (const step of steps) {
      // Another OS's step, or one this OS already did in the run being retried.
      if (step.feed !== null && !released.includes(step.feed)) continue;
      if (step.feed === null && released.every((feed) => live.includes(feed))) continue;
      if (step.channel === undefined && live.includes(step.feed)) continue;
      if (step.channel !== undefined && (offered[step.feed][step.channel] === version || leftAlone(step.feed, step.channel))) continue;
      if (step.kept) {
        const text = await readObject(gcloud, bucket, step.kept);
        if (text === null || feedVersion(text) !== version) throw new Error(`The kept ${step.kept} is missing or names another version.`);
        const from = path.join(dirForKept, path.basename(step.to));
        writeFileSync(from, text);
        await upload(gcloud, bucket, { ...step, from }, log);
      } else {
        await upload(gcloud, bucket, step, log);
      }
    }
  } finally {
    rmSync(dirForKept, { recursive: true, force: true });
  }
  log(`Frapp ${version} is on ${channels.join(" and ")} for ${released.join(" and ")}${skipped.length ? " (except where noted)" : ""}.`);
  return { version, released, skipped };
}

/**
 * Points a channel at a published version, optionally to a share of installs.
 *
 * Moving a channel to an older version than it offers is a pull-back: the
 * wrapper it moved away from goes on hold (`hold.json`), so the automatic
 * releases, which would otherwise see "this wrapper isn't out" and put it
 * back, leave it alone until it changes. Pointing a channel at that wrapper
 * again lifts the hold.
 */
export async function point({
  bucket,
  channel,
  version,
  staging,
  platforms,
  gcloud,
  log = console.log,
  temp = tempDir,
}) {
  assertVersion(version);
  const dir = temp();
  try {
    // Every feed the run is about is read and checked before any is written,
    // so a version missing one never leaves one OS's installs on
    // different versions unless the run asked for one OS by name.
    const steps = [];
    const before = [];
    for (const name of feedsFor(platforms)) {
      const text = await gcloud(["cat", `gs://${bucket}/${PREFIX}/feeds/${version}/${name}`]);
      if (feedVersion(text) !== version) throw new Error(`The kept ${name} for ${version} names another version.`);
      before.push(await offeredWrapper(gcloud, bucket, name, channel));
      const file = path.join(dir, name);
      writeFileSync(file, withStaging(text, staging));
      steps.push({
        from: file,
        to: `${PREFIX}/${channelFeedName(name, channel)}`,
        cacheControl: FEED_CACHE,
      });
    }
    const hold = await holdChange({ gcloud, bucket, version, before, dir });
    for (const step of steps) await upload(gcloud, bucket, step, log);
    if (hold?.put) {
      await upload(gcloud, bucket, hold.put, log);
      log(`::notice::Wrapper ${hold.fingerprint} is on hold: automatic releases leave it alone until it changes, or a channel is pointed at it.`);
    }
    if (hold?.lift) {
      log(`rm   gs://${bucket}/${HOLD}`);
      await gcloud(["rm", `gs://${bucket}/${HOLD}`]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  log(
    `The ${channel} channel offers Frapp ${version}${staging && staging !== 100 ? ` to ${staging}% of installs` : ""}${onlyFor(platforms)}.`,
  );
}

/**
 * What pointing a channel at `version` does to the hold: `{ put, fingerprint }`
 * when it moves back from a recorded wrapper, `{ lift: true }` when it gives
 * out the held wrapper again, otherwise null.
 */
async function holdChange({ gcloud, bucket, version, before, dir }) {
  const back = before.find((now) => now.version !== null && compareVersions(now.version, version) > 0);
  if (back) {
    if (back.fingerprint === null) return null;
    const file = path.join(dir, "hold.json");
    writeFileSync(file, `${JSON.stringify({ fingerprint: back.fingerprint, version: back.version, pulledBackTo: version })}\n`);
    return { put: { from: file, to: HOLD, cacheControl: FEED_CACHE }, fingerprint: back.fingerprint };
  }
  const held = await heldWrapper(gcloud, bucket);
  if (held === null) return null;
  const kept = await readObject(gcloud, bucket, `${PREFIX}/feeds/${version}/wrapper.json`);
  return kept !== null && readRecord(kept).fingerprint === held ? { lift: true } : null;
}

/** Gives everyone what beta offers, OS by OS. One OS failing never holds back the others. */
export async function promote({ bucket, gcloud, log = console.log, temp = tempDir }) {
  const held = await heldWrapper(gcloud, bucket);
  const failed = [];
  for (const [os, feed] of Object.entries(OS_FEED)) {
    try {
      const beta = await offeredWrapper(gcloud, bucket, feed, "beta");
      const latest = await offeredWrapper(gcloud, bucket, feed);
      if (beta.version === null || (latest.version !== null && compareVersions(beta.version, latest.version) <= 0)) {
        log(`Everyone on ${os} already has what beta offers (${latest.version ?? "nothing"}).`);
      } else if (held !== null && beta.fingerprint === held) {
        log(`::notice::Frapp ${beta.version} on ${os} was pulled back by hand, so everyone stays on ${latest.version ?? "nothing"}.`);
      } else {
        await point({ bucket, channel: "latest", version: beta.version, staging: null, platforms: os, gcloud, log, temp });
      }
    } catch (error) {
      failed.push(os);
      log(`::error::Frapp's desktop app was not promoted on ${os}: ${error.message}`);
    }
  }
  if (failed.length > 0) throw new Error(`Not promoted on ${failed.join(" and ")}.`);
}

const readText = (file) => readFileSync(file, "utf8");
const tempDir = () => mkdtempSync(path.join(tmpdir(), "desktop-feed-"));

async function main() {
  const { action, options } = parseArgs(process.argv.slice(2));
  if (action !== "release" && action !== "point" && action !== "promote") {
    throw new Error(`Unknown action "${action}". Use release, point or promote.`);
  }
  const bucket = requireEnv("DESKTOP_BUCKET");
  const token = await deployerAccessToken({
    provider: requireEnv("CLOUD_RUN_PROVIDER"),
    serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER"),
  });
  const gcloud = gcloudFor({ token });
  if (action === "promote") {
    await promote({ bucket, gcloud });
    return;
  }
  if (action === "release") {
    const dir = requireEnv("DESKTOP_RELEASE_DIR");
    const platforms = options.platforms === "found" ? platformsFound(readdirSync(dir)) : options.platforms;
    const channels = (options.channels ?? "beta").split(",").filter(Boolean);
    await release({ bucket, dir, platforms, channels, gcloud });
    return;
  }
  const staging = options.percent === undefined || options.percent === "" ? null : Number(options.percent);
  await point({
    bucket,
    channel: options.channel,
    version: options.version,
    staging,
    platforms: options.platforms,
    gcloud,
  });
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
