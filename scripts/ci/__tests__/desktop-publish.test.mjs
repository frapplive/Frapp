import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  PREFIX,
  SERVED_FILE,
  assertVersion,
  channelFeedName,
  compareVersions,
  feedFiles,
  feedVersion,
  feedsFor,
  heldWrapper,
  offeredWrapper,
  parseArgs,
  platformsFound,
  point,
  promote,
  readObject,
  release,
  releasePlan,
  withStaging,
} from "../desktop-publish.mjs";

const WIN_FEED = `version: 0.2.0
files:
  - url: Frapp-Setup-0.2.0.exe
    sha512: abc==
    size: 100
path: Frapp-Setup-0.2.0.exe
sha512: abc==
releaseDate: '2026-11-25T00:00:00.000Z'
`;
const MAC_FEED = `version: 0.2.0
files:
  - url: Frapp-0.2.0-universal-mac.zip
    sha512: def==
    size: 200
path: Frapp-0.2.0-universal-mac.zip
sha512: def==
releaseDate: '2026-11-25T00:00:00.000Z'
`;
const LINUX_FEED = `version: 0.2.0
files:
  - url: Frapp-0.2.0.AppImage
    sha512: ghi==
    size: 300
path: Frapp-0.2.0.AppImage
sha512: ghi==
releaseDate: '2026-11-25T00:00:00.000Z'
`;
const FILES = [
  "Frapp-Setup-0.2.0.exe",
  "Frapp-Setup-0.2.0.exe.blockmap",
  "Frapp-0.2.0-universal-mac.zip",
  "Frapp-0.2.0-universal-mac.zip.blockmap",
  "Frapp-0.2.0-universal.dmg",
  "Frapp-0.2.0.AppImage",
  "latest.yml",
  "latest-mac.yml",
  "latest-linux.yml",
  "builder-debug.yml",
];
const RECORD = { fingerprint: "aaaa1111bbbb2222", version: "0.2.0", commit: "c".repeat(40), app: "staging" };
const read = (file) => {
  if (file.endsWith("wrapper.json")) return JSON.stringify(RECORD);
  if (file.endsWith("latest-linux.yml")) return LINUX_FEED;
  return file.endsWith("latest-mac.yml") ? MAC_FEED : WIN_FEED;
};

/**
 * A bucket in memory behind the gcloud calls the script makes. An upload
 * stores what it sent: a release folder's file through `read`, a temporary
 * file as it is on disk at that moment.
 */
function fakeBucket(objects) {
  const calls = [];
  const gcloud = async (args) => {
    calls.push(args);
    const key = (url) => url.replace(/^gs:\/\/b\//, "");
    if (args[0] === "cat") {
      if (!(key(args[1]) in objects)) throw Object.assign(new Error("Command failed"), { stderr: "ERROR: One or more URLs matched no objects." });
      return objects[key(args[1])];
    }
    if (args[0] === "cp") objects[key(args[2])] = args[1].startsWith("/out/") ? read(args[1]) : readFileSync(args[1], "utf8");
    if (args[0] === "rm") delete objects[key(args[1])];
    return "";
  };
  return { calls, gcloud, objects, copies: () => calls.filter((args) => args[0] === "cp").map((args) => args[2]) };
}

test("a feed's version and files are read from its own lines", () => {
  assert.equal(feedVersion(WIN_FEED), "0.2.0");
  assert.deepEqual(feedFiles(WIN_FEED), ["Frapp-Setup-0.2.0.exe"]);
  assert.throws(() => feedVersion("files: []\n"), /no version/);
});

test("only a plain version is published: a channel is a feed, not a suffix", () => {
  assert.equal(assertVersion("0.2.0"), "0.2.0");
  for (const bad of ["0.2.0-beta.1", "v0.2.0", "", undefined, "0.2"]) {
    assert.throws(() => assertVersion(bad), /plain version/);
  }
});

test("each channel reads its own feed per OS", () => {
  assert.equal(channelFeedName("latest.yml", "beta"), "beta.yml");
  assert.equal(channelFeedName("latest-mac.yml", "beta"), "beta-mac.yml");
  assert.equal(channelFeedName("latest-mac.yml", "latest"), "latest-mac.yml");
  assert.equal(channelFeedName("latest-linux.yml", "beta"), "beta-linux.yml");
  assert.throws(() => channelFeedName("latest.yml", "nightly"), /not a channel/);
  assert.throws(() => channelFeedName("builder-debug.yml", "beta"), /not a feed/);
});

test("a staged feed carries the percentage, and a full one drops it", () => {
  const staged = withStaging(WIN_FEED, 20);
  assert.match(staged, /\nstagingPercentage: 20\n$/);
  assert.equal(withStaging(staged, 100), WIN_FEED);
  assert.equal(withStaging(staged, null), WIN_FEED);
  assert.equal(withStaging(staged, 50).match(/stagingPercentage/g).length, 1);
  assert.throws(() => withStaging(WIN_FEED, 0), /whole number/);
  assert.throws(() => withStaging(WIN_FEED, Number.NaN), /whole number/);
});

test("a release uploads files before feeds, keeps its feeds and record, and lands on beta only", () => {
  const { version, record, steps } = releasePlan({ dir: "/out", files: [...FILES, "wrapper.json"], read });
  assert.equal(version, "0.2.0");
  assert.equal(record.fingerprint, "aaaa1111bbbb2222");
  const targets = steps.map((step) => step.to);
  assert.deepEqual(targets, [
    "desktop/Frapp-0.2.0-universal-mac.zip",
    "desktop/Frapp-0.2.0-universal.dmg",
    "desktop/Frapp-0.2.0.AppImage",
    "desktop/Frapp-Setup-0.2.0.exe",
    "desktop/feeds/0.2.0/latest.yml",
    "desktop/feeds/0.2.0/latest-mac.yml",
    "desktop/feeds/0.2.0/latest-linux.yml",
    "desktop/feeds/0.2.0/wrapper.json",
    "desktop/beta.yml",
    "desktop/beta-mac.yml",
    "desktop/beta-linux.yml",
  ]);
  // Nothing a member's app reads by default moves on a release by hand.
  assert.ok(!targets.includes("desktop/latest.yml"));
  // Blockmaps serve partial downloads, which the app has turned off.
  assert.ok(!targets.some((target) => target.endsWith(".blockmap")));
  assert.ok(steps.slice(4).every((step) => step.cacheControl.startsWith("no-cache")));
  assert.deepEqual(
    steps.map((step) => step.feed),
    [
      "latest-mac.yml",
      "latest-mac.yml",
      "latest-linux.yml",
      "latest.yml",
      "latest.yml",
      "latest-mac.yml",
      "latest-linux.yml",
      null,
      "latest.yml",
      "latest-mac.yml",
      "latest-linux.yml",
    ],
  );
});

test("an automatic release moves beta and latest, after everything else", () => {
  const { steps } = releasePlan({ dir: "/out", files: FILES, read, channels: ["beta", "latest"] });
  assert.deepEqual(
    steps.slice(-6).map((step) => step.to),
    [
      "desktop/beta.yml",
      "desktop/beta-mac.yml",
      "desktop/beta-linux.yml",
      "desktop/latest.yml",
      "desktop/latest-mac.yml",
      "desktop/latest-linux.yml",
    ],
  );
  assert.throws(() => releasePlan({ dir: "/out", files: FILES, read, channels: ["nightly"] }), /--channels/);
  assert.throws(() => releasePlan({ dir: "/out", files: FILES, read, channels: [] }), /--channels/);
});

test("a record for another version is refused", () => {
  const other = (file) => (file.endsWith("wrapper.json") ? JSON.stringify({ ...RECORD, version: "0.3.0" }) : read(file));
  assert.throws(() => releasePlan({ dir: "/out", files: [...FILES, "wrapper.json"], read: other }), /for 0\.3\.0, not 0\.2\.0/);
});

test("a release folder missing a feed, a named file, or agreement on the version is refused", () => {
  assert.throws(() => releasePlan({ dir: "/out", files: ["latest.yml"], read }), /needs latest.yml and latest-mac.yml and latest-linux.yml/);
  assert.throws(
    () => releasePlan({ dir: "/out", files: FILES.filter((name) => name !== "Frapp-Setup-0.2.0.exe"), read }),
    /lacks: Frapp-Setup-0.2.0.exe/,
  );
  assert.throws(
    () =>
      releasePlan({
        dir: "/out",
        files: FILES,
        read: (file) => (file.endsWith("mac.yml") ? MAC_FEED.replace("0.2.0", "0.3.0") : read(file)),
      }),
    /disagree/,
  );
});

// One OS can ship alone, and another joins the same version afterwards (how
// the Mac app shipped while the Windows certificate was still being issued).
const MAC_FILES = FILES.filter((name) => /mac|\.dmg$/.test(name));
const LINUX_FILES = FILES.filter((name) => name.endsWith(".AppImage") || name === "latest-linux.yml");
const WIN_FILES = FILES.filter((name) => name.includes("Setup") || name === "latest.yml");

test("a one-OS release uploads that OS's files and feed, and moves only its beta feed", () => {
  const mac = releasePlan({ dir: "/out", files: MAC_FILES, read, platforms: "mac" });
  assert.deepEqual(
    mac.steps.map((step) => step.to),
    [
      "desktop/Frapp-0.2.0-universal-mac.zip",
      "desktop/Frapp-0.2.0-universal.dmg",
      "desktop/feeds/0.2.0/latest-mac.yml",
      "desktop/beta-mac.yml",
    ],
  );
  const windows = releasePlan({ dir: "/out", files: WIN_FILES, read, platforms: "windows" });
  assert.deepEqual(
    windows.steps.map((step) => step.to),
    ["desktop/Frapp-Setup-0.2.0.exe", "desktop/feeds/0.2.0/latest.yml", "desktop/beta.yml"],
  );
  // Linux is an AppImage, and a run where one OS failed names the rest by commas.
  const linux = releasePlan({ dir: "/out", files: LINUX_FILES, read, platforms: "linux" });
  assert.deepEqual(
    linux.steps.map((step) => step.to),
    ["desktop/Frapp-0.2.0.AppImage", "desktop/feeds/0.2.0/latest-linux.yml", "desktop/beta-linux.yml"],
  );
  const two = releasePlan({ dir: "/out", files: [...WIN_FILES, ...LINUX_FILES], read, platforms: "windows,linux" });
  assert.deepEqual(two.feeds, ["latest.yml", "latest-linux.yml"]);
});

test("a release is refused when its folder holds other feeds than the run asked for", () => {
  // A run for every OS whose Windows build is missing.
  assert.throws(() => releasePlan({ dir: "/out", files: MAC_FILES, read }), /needs latest.yml and latest-mac.yml and latest-linux.yml; it has latest-mac.yml/);
  assert.throws(() => releasePlan({ dir: "/out", files: MAC_FILES, read, platforms: "all" }), /needs latest.yml and latest-mac.yml and latest-linux.yml/);
  // A Mac run that would also publish Windows.
  assert.throws(() => releasePlan({ dir: "/out", files: FILES, read, platforms: "mac" }), /needs latest-mac.yml; it has latest.yml, latest-mac.yml, latest-linux.yml/);
  assert.throws(() => releasePlan({ dir: "/out", files: WIN_FILES, read, platforms: "mac" }), /needs latest-mac.yml/);
  for (const bad of ["bsd", "mac,mac", "mac,", "all,mac"]) {
    assert.throws(() => releasePlan({ dir: "/out", files: MAC_FILES, read, platforms: bad }), /--platforms takes all, or any of windows, mac, linux/);
  }
  assert.deepEqual(feedsFor("linux,windows"), ["latest.yml", "latest-linux.yml"]);
  assert.deepEqual(feedsFor(""), feedsFor("all"));
});

test("Windows can join a version the Mac app already shipped from the same build", async () => {
  const bucket = fakeBucket({
    "desktop/beta-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/wrapper.json": JSON.stringify(RECORD),
    "desktop/Frapp-0.2.0-universal-mac.zip": "zip",
  });
  const result = await release({ bucket: "b", dir: "/out", platforms: "windows", gcloud: bucket.gcloud, log: () => {}, list: () => [...WIN_FILES, "wrapper.json"], read });
  assert.deepEqual(result.released, ["latest.yml"]);
  assert.deepEqual(bucket.copies(), [
    "gs://b/desktop/Frapp-Setup-0.2.0.exe",
    "gs://b/desktop/feeds/0.2.0/latest.yml",
    "gs://b/desktop/feeds/0.2.0/wrapper.json",
    "gs://b/desktop/beta.yml",
  ]);
  assert.equal(bucket.objects["desktop/beta.yml"], WIN_FEED);
});

test("point for one OS moves only that OS's feed", async () => {
  const bucket = fakeBucket({
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/latest.yml": WIN_FEED,
    "desktop/feeds/0.2.0/latest-linux.yml": LINUX_FEED,
  });
  await point({ bucket: "b", channel: "latest", version: "0.2.0", staging: null, platforms: "mac", gcloud: bucket.gcloud, log: () => {} });
  assert.ok(!bucket.calls.some((args) => args[1].includes("latest.yml") && !args[1].includes("mac")));
  assert.deepEqual(bucket.copies(), ["gs://b/desktop/latest-mac.yml"]);
});

// A version is live once a channel names it: installs may hold its
// checksums, so its files are never replaced by another build.
test("release refuses a version a channel already offers from another build", async () => {
  for (const kept of [undefined, JSON.stringify({ ...RECORD, fingerprint: "ffff0000ffff0000" })]) {
    const bucket = fakeBucket({
      "desktop/latest.yml": WIN_FEED,
      ...(kept ? { "desktop/feeds/0.2.0/wrapper.json": kept } : {}),
    });
    await assert.rejects(
      release({ bucket: "b", dir: "/out", gcloud: bucket.gcloud, log: () => {}, list: () => [...FILES, "wrapper.json"], read }),
      /already published \(latest\.yml\) from another build/,
    );
    assert.deepEqual(bucket.copies(), []);
  }
});

// Until a channel names a version nothing points at its files, so a run that
// died partway is run again over them (#6409): a re-run of one commit keeps
// its version.
test("release writes over what a dead run left of a version no channel offers", async () => {
  const bucket = fakeBucket({
    "desktop/Frapp-Setup-0.2.0.exe": "old bytes",
    "desktop/feeds/0.2.0/latest.yml": WIN_FEED,
    "desktop/beta.yml": WIN_FEED.replaceAll("0.2.0", "0.1.9"),
  });
  const result = await release({ bucket: "b", dir: "/out", gcloud: bucket.gcloud, log: () => {}, list: () => [...FILES, "wrapper.json"], read });
  assert.deepEqual(result.released, ["latest.yml", "latest-mac.yml", "latest-linux.yml"]);
  assert.ok(bucket.copies().includes("gs://b/desktop/Frapp-Setup-0.2.0.exe"));
  assert.ok(bucket.calls.filter((args) => args[0] === "cp").every((args) => !args.includes("--no-clobber")));
});

// A retried automatic run whose first attempt moved beta and died before
// latest: same wrapper, so only latest moves and nothing is uploaded again.
// The retry signed again, so its own feeds carry other checksums: latest
// gets the kept feed, which matches the files the bucket holds.
test("a retried run of the same build moves only the channels it hadn't", async () => {
  const KEPT_WIN = WIN_FEED.replace("sha512: ", "sha512: first-run-");
  const KEPT_MAC = MAC_FEED.replace("sha512: ", "sha512: first-run-");
  const KEPT_LINUX = LINUX_FEED.replace("sha512: ", "sha512: first-run-");
  const bucket = fakeBucket({
    "desktop/beta.yml": KEPT_WIN,
    "desktop/beta-mac.yml": KEPT_MAC,
    "desktop/beta-linux.yml": KEPT_LINUX,
    "desktop/feeds/0.2.0/latest.yml": KEPT_WIN,
    "desktop/feeds/0.2.0/latest-mac.yml": KEPT_MAC,
    "desktop/feeds/0.2.0/latest-linux.yml": KEPT_LINUX,
    "desktop/feeds/0.2.0/wrapper.json": JSON.stringify(RECORD),
  });
  const result = await release({
    bucket: "b",
    dir: "/out",
    channels: ["beta", "latest"],
    gcloud: bucket.gcloud,
    log: () => {},
    list: () => [...FILES, "wrapper.json"],
    read,
  });
  assert.deepEqual(result.released, ["latest.yml", "latest-mac.yml", "latest-linux.yml"]);
  assert.deepEqual(bucket.copies(), ["gs://b/desktop/latest.yml", "gs://b/desktop/latest-mac.yml", "gs://b/desktop/latest-linux.yml"]);
  assert.equal(bucket.objects["desktop/latest.yml"], KEPT_WIN);
  assert.equal(bucket.objects["desktop/latest-mac.yml"], KEPT_MAC);
});

// Installs never move to an older version; `point` is how a release is pulled.
test("release leaves an OS alone when a channel already offers a higher version", async () => {
  const notes = [];
  const bucket = fakeBucket({ "desktop/latest.yml": WIN_FEED.replaceAll("0.2.0", "0.2.10") });
  const result = await release({
    bucket: "b",
    dir: "/out",
    channels: ["beta", "latest"],
    gcloud: bucket.gcloud,
    log: (line) => notes.push(line),
    list: () => [...FILES, "wrapper.json"],
    read,
  });
  assert.deepEqual(result.skipped, [{ feed: "latest.yml", channel: "latest", offered: "0.2.10" }]);
  // Windows still moves beta, which offers nothing higher; latest stays on 0.2.10.
  assert.deepEqual(result.released, ["latest.yml", "latest-mac.yml", "latest-linux.yml"]);
  assert.ok(bucket.copies().includes("gs://b/desktop/beta.yml"));
  assert.ok(!bucket.copies().includes("gs://b/desktop/latest.yml"));
  assert.equal(bucket.objects["desktop/latest.yml"], WIN_FEED.replaceAll("0.2.0", "0.2.10"));
  assert.ok(notes.some((line) => line.startsWith("::notice::latest.yml already offers 0.2.10")));
  // Every channel above it: that OS is left out entirely, files included.
  const both = fakeBucket({
    "desktop/latest.yml": WIN_FEED.replaceAll("0.2.0", "0.2.10"),
    "desktop/beta.yml": WIN_FEED.replaceAll("0.2.0", "0.2.11"),
  });
  const out = await release({ bucket: "b", dir: "/out", channels: ["beta", "latest"], gcloud: both.gcloud, log: () => {}, list: () => [...FILES, "wrapper.json"], read });
  assert.deepEqual(out.released, ["latest-mac.yml", "latest-linux.yml"]);
  assert.ok(!both.copies().some((to) => /Setup|\/feeds\/0\.2\.0\/latest\.yml/.test(to)));
});

test("release stops when it cannot read the bucket, and uploads nothing", async () => {
  const calls = [];
  const gcloud = async (args) => {
    calls.push(args);
    if (args[0] === "cat") throw Object.assign(new Error("Command failed"), { stderr: "ERROR: 403 forbidden" });
    return "";
  };
  await assert.rejects(
    release({ bucket: "b", dir: "/out", gcloud, log: () => {}, list: () => FILES, read }),
    /Command failed/,
  );
  assert.equal(calls.filter((args) => args[0] === "cp").length, 0);
});

test("release uploads the plan with gcloud into an empty bucket", async () => {
  const bucket = fakeBucket({});
  const { version } = await release({ bucket: "b", dir: "/out", gcloud: bucket.gcloud, log: () => {}, list: () => FILES, read });
  assert.equal(version, "0.2.0");
  const copies = bucket.calls.filter((args) => args[0] === "cp");
  assert.equal(copies.length, 10);
  assert.deepEqual(copies[3], ["cp", "/out/Frapp-Setup-0.2.0.exe", "gs://b/desktop/Frapp-Setup-0.2.0.exe"]);
  assert.deepEqual(copies[9].slice(2), [
    "gs://b/desktop/beta-linux.yml",
    "--cache-control=no-cache, max-age=0",
    "--content-type=text/yaml",
  ]);
});

test("versions compare part by part, and a folder's feeds say which OSes signed", () => {
  assert.ok(compareVersions("0.1.2972", "0.1.1") > 0);
  assert.ok(compareVersions("0.1.9", "0.1.10") < 0);
  assert.ok(compareVersions("1.0.0", "0.9.99") > 0);
  assert.equal(compareVersions("0.2.0", "0.2.0"), 0);
  assert.throws(() => compareVersions("0.2.0-beta", "0.2.0"), /plain version/);
  assert.equal(platformsFound(FILES), "all");
  assert.equal(platformsFound(WIN_FILES), "windows");
  assert.equal(platformsFound(MAC_FILES), "mac");
  assert.equal(platformsFound(LINUX_FILES), "linux");
  // One OS failed to sign: the others still go out.
  assert.equal(platformsFound([...LINUX_FILES, ...WIN_FILES]), "windows,linux");
  assert.throws(() => platformsFound(["wrapper.json"]), /no OS signed/);
});

test("point copies a published version's kept feeds onto a channel, staged when asked", async () => {
  const bucket = fakeBucket({
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/latest.yml": WIN_FEED,
    "desktop/feeds/0.2.0/latest-linux.yml": LINUX_FEED,
  });
  await point({ bucket: "b", channel: "latest", version: "0.2.0", staging: 20, gcloud: bucket.gcloud, log: () => {} });
  assert.deepEqual(bucket.copies(), ["gs://b/desktop/latest.yml", "gs://b/desktop/latest-mac.yml", "gs://b/desktop/latest-linux.yml"]);
  assert.equal(bucket.objects["desktop/latest.yml"], `${WIN_FEED}stagingPercentage: 20\n`);
  assert.equal(bucket.objects["desktop/latest-mac.yml"], `${MAC_FEED}stagingPercentage: 20\n`);
});

// Pulling latest back must stick: otherwise the next automatic release sees
// "this wrapper isn't out" and puts the bad one straight back (#6409).
test("pulling latest back holds the wrapper it moved away from, and pointing at it again lifts the hold", async () => {
  const BAD = { ...RECORD, fingerprint: "bad0bad0bad0bad0", version: "0.2.5" };
  const bad = (feed) => feed.replaceAll("0.2.0", "0.2.5");
  const bucket = fakeBucket({
    "desktop/latest.yml": bad(WIN_FEED),
    "desktop/latest-mac.yml": bad(MAC_FEED),
    "desktop/latest-linux.yml": bad(LINUX_FEED),
    "desktop/feeds/0.2.5/latest.yml": bad(WIN_FEED),
    "desktop/feeds/0.2.5/latest-mac.yml": bad(MAC_FEED),
    "desktop/feeds/0.2.5/latest-linux.yml": bad(LINUX_FEED),
    "desktop/feeds/0.2.5/wrapper.json": JSON.stringify(BAD),
    "desktop/feeds/0.2.0/latest.yml": WIN_FEED,
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/latest-linux.yml": LINUX_FEED,
    "desktop/feeds/0.2.0/wrapper.json": JSON.stringify(RECORD),
  });
  const notes = [];
  await point({ bucket: "b", channel: "latest", version: "0.2.0", staging: null, gcloud: bucket.gcloud, log: (line) => notes.push(line) });
  assert.equal(await heldWrapper(bucket.gcloud, "b"), BAD.fingerprint);
  assert.ok(notes.some((line) => line.includes("on hold")));
  // The hold is written after the feeds, so a run that dies between them holds nothing it didn't pull.
  assert.equal(bucket.copies().at(-1), "gs://b/desktop/hold.json");
  // Pointing beta at a good version leaves the hold.
  await point({ bucket: "b", channel: "beta", version: "0.2.0", staging: null, gcloud: bucket.gcloud, log: () => {} });
  assert.equal(await heldWrapper(bucket.gcloud, "b"), BAD.fingerprint);
  // Pointing latest forward at the held wrapper again lifts it.
  await point({ bucket: "b", channel: "latest", version: "0.2.5", staging: null, gcloud: bucket.gcloud, log: () => {} });
  assert.equal(await heldWrapper(bucket.gcloud, "b"), null);
});

// Every deploy gives beta the newest wrapper, so a pull from beta has to stick too (#7341).
test("pulling beta back holds the wrapper it moved away from", async () => {
  const bucket = fakeBucket({
    "desktop/beta-mac.yml": MAC_FEED.replaceAll("0.2.0", "0.2.5"),
    "desktop/feeds/0.2.5/wrapper.json": JSON.stringify({ ...RECORD, fingerprint: "bad0bad0bad0bad0", version: "0.2.5" }),
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/wrapper.json": JSON.stringify(RECORD),
  });
  await point({ bucket: "b", channel: "beta", version: "0.2.0", staging: null, platforms: "mac", gcloud: bucket.gcloud, log: () => {} });
  assert.equal(await heldWrapper(bucket.gcloud, "b"), "bad0bad0bad0bad0");
});

test("promote gives everyone the newer version beta offers, OS by OS", async () => {
  const older = (feed) => feed.replaceAll("0.2.0", "0.1.0");
  const objects = {
    // Windows is behind beta, Mac already has it, Linux has never been given to everyone.
    "desktop/beta.yml": WIN_FEED,
    "desktop/latest.yml": older(WIN_FEED),
    "desktop/beta-mac.yml": MAC_FEED,
    "desktop/latest-mac.yml": MAC_FEED,
    "desktop/beta-linux.yml": LINUX_FEED,
    "desktop/feeds/0.2.0/latest.yml": WIN_FEED,
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/latest-linux.yml": LINUX_FEED,
    "desktop/feeds/0.2.0/wrapper.json": JSON.stringify(RECORD),
  };
  const bucket = fakeBucket({ ...objects });
  await promote({ bucket: "b", gcloud: bucket.gcloud, log: () => {} });
  assert.deepEqual(bucket.copies(), ["gs://b/desktop/latest.yml", "gs://b/desktop/latest-linux.yml"]);
  assert.equal(bucket.objects["desktop/latest.yml"], WIN_FEED);

  // A wrapper pulled back by hand stays off, and its hold stays on.
  const held = fakeBucket({ ...objects, "desktop/hold.json": JSON.stringify({ fingerprint: RECORD.fingerprint }) });
  await promote({ bucket: "b", gcloud: held.gcloud, log: () => {} });
  assert.deepEqual(held.copies(), []);

  // One OS that can't move fails the run after the others have.
  const broken = fakeBucket({ ...objects, "desktop/feeds/0.2.0/latest.yml": "version: 9.9.9\n" });
  await assert.rejects(promote({ bucket: "b", gcloud: broken.gcloud, log: () => {} }), /Not promoted on windows/);
  assert.deepEqual(broken.copies(), ["gs://b/desktop/latest-linux.yml"]);
});

test("what latest offers is read from the record kept with its version", async () => {
  const bucket = fakeBucket({
    "desktop/latest.yml": WIN_FEED,
    "desktop/feeds/0.2.0/wrapper.json": JSON.stringify(RECORD),
    "desktop/latest-mac.yml": MAC_FEED.replaceAll("0.2.0", "0.1.0"),
  });
  assert.deepEqual(await offeredWrapper(bucket.gcloud, "b", "latest.yml"), { version: "0.2.0", fingerprint: RECORD.fingerprint });
  // A release from before records were kept, and no release at all.
  assert.deepEqual(await offeredWrapper(bucket.gcloud, "b", "latest-mac.yml"), { version: "0.1.0", fingerprint: null });
  assert.deepEqual(await offeredWrapper(fakeBucket({}).gcloud, "b", "latest.yml"), { version: null, fingerprint: null });
});

// "Couldn't look" must never read as "nothing there": a missing bucket or a
// failed sign-in is thrown, even when the key or command line holds "404".
test("only gcloud's own no-such-object words read as absent", async () => {
  const failing = (stderr, message = "Command failed: gcloud storage cat gs://b/desktop/feeds/0.1.4041/wrapper.json") => async () => {
    throw Object.assign(new Error(message), { stderr });
  };
  assert.equal(await readObject(failing("ERROR: One or more URLs matched no objects."), "b", "k"), null);
  await assert.rejects(readObject(failing("ERROR: 404 bucket not found"), "b", "k"), /Command failed/);
  await assert.rejects(readObject(failing("ERROR: Gaia id not found for email"), "b", "k"), /Command failed/);
  await assert.rejects(readObject(failing("ERROR: network"), "b", "k"), /Command failed/);
});

test("point at beta writes the beta feeds, whole", async () => {
  const bucket = fakeBucket({
    "desktop/feeds/0.2.0/latest-mac.yml": MAC_FEED,
    "desktop/feeds/0.2.0/latest.yml": WIN_FEED,
    "desktop/feeds/0.2.0/latest-linux.yml": LINUX_FEED,
  });
  await point({ bucket: "b", channel: "beta", version: "0.2.0", staging: null, gcloud: bucket.gcloud, log: () => {} });
  assert.deepEqual(bucket.copies(), ["gs://b/desktop/beta.yml", "gs://b/desktop/beta-mac.yml", "gs://b/desktop/beta-linux.yml"]);
  assert.equal(bucket.objects["desktop/beta.yml"], WIN_FEED);
});

// One OS's installs must never end up on another version than the rest. A
// version from before Linux shipped (#6550) is pointed at by naming its OSes.
test("point writes no feed when the version lacks one", async () => {
  const bucket = fakeBucket({ "desktop/feeds/0.2.0/latest.yml": WIN_FEED });
  await assert.rejects(
    point({ bucket: "b", channel: "latest", version: "0.2.0", staging: null, gcloud: bucket.gcloud, log: () => {} }),
    /Command failed/,
  );
  assert.deepEqual(bucket.copies(), []);
});

test("point refuses a version whose kept feed names another", async () => {
  const gcloud = async () => WIN_FEED;
  await assert.rejects(
    point({ bucket: "b", channel: "latest", version: "0.1.0", staging: null, gcloud, log: () => {} }),
    /names another version/,
  );
});

test("arguments are --name value pairs after the action", () => {
  assert.deepEqual(parseArgs(["point", "--channel", "latest", "--version", "0.2.0"]), {
    action: "point",
    options: { channel: "latest", version: "0.2.0" },
  });
  assert.throws(() => parseArgs(["point", "latest"]), /Unreadable/);
});

// The bucket and prefix are written in places that can't import each other:
// this script's workflow, the script, the Cloud Shell setup, and the API route
// that hands installed apps their links.
test("the workflow, this script and the API name the same bucket and prefix", () => {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const api = readFileSync(join(repo, "apps/api/src/domain/constants/desktop-updates.ts"), "utf8");
  const workflow = readFileSync(join(repo, ".github/workflows/desktop-release.yml"), "utf8");
  const builder = readFileSync(join(repo, "apps/desktop/electron-builder.base.yml"), "utf8");
  const controller = readFileSync(join(repo, "apps/api/src/interface/controllers/desktop-update.controller.ts"), "utf8");
  const gcp = readFileSync(join(repo, "scripts/gcp/lib.sh"), "utf8");
  const deployProduction = readFileSync(join(repo, ".github/workflows/deploy-production.yml"), "utf8");
  // One bucket per environment. Each job picks by the app it builds or
  // writes, and anything that isn't production gets staging's; every place
  // that picks a value must pick the same one.
  const picked = (name) => {
    const lines = [
      ...workflow.matchAll(new RegExp(`^ +${name}: \\$\\{\\{ [\\w.]+ == 'production' && '([^']+)' \\|\\| '([^']+)' \\}\\}$`, "gm")),
    ];
    assert.ok(lines.length > 0, `the workflow picks ${name} by environment`);
    const values = new Set(lines.map((line) => `${line[1]} ${line[2]}`));
    assert.equal(values.size, 1, `every job picks the same ${name}`);
    return { production: lines[0][1], staging: lines[0][2] };
  };
  const buckets = picked("DESKTOP_BUCKET");
  // Deploy production's desktop job writes production's bucket only.
  assert.equal(/^ +DESKTOP_BUCKET: (\S+)$/m.exec(deployProduction)?.[1], buckets.production);
  for (const environment of ["production", "staging"]) {
    const bucket = new RegExp(`^  ${environment}: '([^']+)',$`, "m").exec(api)?.[1];
    assert.ok(bucket, `the API constant names ${environment}'s bucket`);
    assert.equal(buckets[environment], bucket);
    assert.match(gcp, new RegExp(`^DESKTOP_RELEASES_BUCKET_${environment.toUpperCase()}="${bucket}"$`, "m"));
  }
  assert.notEqual(buckets.production, buckets.staging);
  assert.equal(/^export const DESKTOP_RELEASES_PREFIX = '([^']+)';$/m.exec(api)?.[1], PREFIX);
  assert.ok(api.includes(`const RELEASE_FILE = ${SERVED_FILE};`), "the API's file-name rule is SERVED_FILE");
  // Only the release workflow gives a build its update address (an unsigned
  // CI build gets none and never updates), and it is the API route in front
  // of that environment's bucket, on the host the Cloud Shell scripts name.
  assert.match(builder, /^publish: null$/m);
  const urls = picked("DESKTOP_UPDATE_URL");
  for (const environment of ["production", "staging"]) {
    const host = new RegExp(`^GCP_${environment.toUpperCase()}_HOST="([^"]+)"$`, "m").exec(gcp)?.[1];
    assert.equal(urls[environment], `https://${host}/v1/desktop/updates`);
  }
  // Each app is packaged from its own file, under the name and id that file
  // gives it (apps/desktop/src/shared/variant.spec.ts holds those to the app).
  const configs = picked("DESKTOP_BUILDER_CONFIG");
  const names = picked("DESKTOP_APP_NAME");
  const ids = picked("DESKTOP_APP_ID");
  const installers = picked("DESKTOP_INSTALLER_PREFIX");
  for (const environment of ["production", "staging"]) {
    const packaging = readFileSync(join(repo, "apps/desktop", configs[environment]), "utf8");
    assert.match(packaging, new RegExp(`^productName: ${names[environment]}$`, "m"));
    assert.match(packaging, new RegExp(`^appId: ${ids[environment].replaceAll(".", "\\.")}$`, "m"));
    assert.match(packaging, new RegExp(`^  artifactName: ${installers[environment]}\\$\\{version\\}\\.\\$\\{ext\\}$`, "m"));
  }
  assert.match(controller, /@Controller\(['"]desktop\/updates['"]\)/);
});

test("a release with a file the API would not serve is refused", () => {
  const files = FILES.map((name) => name.replace("Frapp-0.2.0-universal.dmg", "Frapp 0.2.0.dmg"));
  assert.throws(() => releasePlan({ dir: "/out", files, read }), /serves no file named like Frapp 0\.2\.0\.dmg/);
});
