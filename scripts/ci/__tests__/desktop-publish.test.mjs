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
  parseArgs,
  platformsFound,
  point,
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
const FILES = [
  "Frapp-Setup-0.2.0.exe",
  "Frapp-Setup-0.2.0.exe.blockmap",
  "Frapp-0.2.0-universal-mac.zip",
  "Frapp-0.2.0-universal-mac.zip.blockmap",
  "Frapp-0.2.0-universal.dmg",
  "latest.yml",
  "latest-mac.yml",
  "builder-debug.yml",
];
const RECORD = { fingerprint: "aaaa1111bbbb2222", version: "0.2.0", commit: "c".repeat(40), app: "staging" };
const read = (file) => {
  if (file.endsWith("wrapper.json")) return JSON.stringify(RECORD);
  return file.endsWith("latest-mac.yml") ? MAC_FEED : WIN_FEED;
};

/** A bucket in memory behind the gcloud calls the script makes. */
function fakeBucket(objects) {
  const calls = [];
  const gcloud = async (args) => {
    calls.push(args);
    if (args[0] === "cat") {
      const key = args[1].replace(/^gs:\/\/b\//, "");
      if (!(key in objects)) throw Object.assign(new Error("Command failed"), { stderr: "ERROR: One or more URLs matched no objects." });
      return objects[key];
    }
    return "";
  };
  return { calls, gcloud, copies: () => calls.filter((args) => args[0] === "cp").map((args) => args[2]) };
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
    "desktop/Frapp-Setup-0.2.0.exe",
    "desktop/feeds/0.2.0/latest.yml",
    "desktop/feeds/0.2.0/latest-mac.yml",
    "desktop/feeds/0.2.0/wrapper.json",
    "desktop/beta.yml",
    "desktop/beta-mac.yml",
  ]);
  // Nothing a member's app reads by default moves on a release by hand.
  assert.ok(!targets.includes("desktop/latest.yml"));
  // Blockmaps serve partial downloads, which the app has turned off.
  assert.ok(!targets.some((target) => target.endsWith(".blockmap")));
  assert.ok(steps.slice(3).every((step) => step.cacheControl.startsWith("no-cache")));
  assert.deepEqual(
    steps.map((step) => step.feed),
    ["latest-mac.yml", "latest-mac.yml", "latest.yml", "latest.yml", "latest-mac.yml", null, "latest.yml", "latest-mac.yml"],
  );
});

test("an automatic release moves beta and latest, after everything else", () => {
  const { steps } = releasePlan({ dir: "/out", files: FILES, read, channels: ["beta", "latest"] });
  assert.deepEqual(
    steps.slice(-4).map((step) => step.to),
    ["desktop/beta.yml", "desktop/beta-mac.yml", "desktop/latest.yml", "desktop/latest-mac.yml"],
  );
  assert.throws(() => releasePlan({ dir: "/out", files: FILES, read, channels: ["nightly"] }), /--channels/);
  assert.throws(() => releasePlan({ dir: "/out", files: FILES, read, channels: [] }), /--channels/);
});

test("a record for another version is refused", () => {
  const other = (file) => (file.endsWith("wrapper.json") ? JSON.stringify({ ...RECORD, version: "0.3.0" }) : read(file));
  assert.throws(() => releasePlan({ dir: "/out", files: [...FILES, "wrapper.json"], read: other }), /for 0\.3\.0, not 0\.2\.0/);
});

test("a release folder missing a feed, a named file, or agreement on the version is refused", () => {
  assert.throws(() => releasePlan({ dir: "/out", files: ["latest.yml"], read }), /needs latest.yml and latest-mac.yml/);
  assert.throws(
    () => releasePlan({ dir: "/out", files: FILES.filter((name) => name !== "Frapp-Setup-0.2.0.exe"), read }),
    /lacks: Frapp-Setup-0.2.0.exe/,
  );
  assert.throws(
    () =>
      releasePlan({
        dir: "/out",
        files: FILES,
        read: (file) => (file.endsWith("mac.yml") ? MAC_FEED.replace("0.2.0", "0.3.0") : WIN_FEED),
      }),
    /disagree/,
  );
});

// The Mac app ships while the Windows certificate is still being issued, and
// Windows joins the same version afterwards.
const MAC_FILES = FILES.filter((name) => !name.includes("Setup") && name !== "latest.yml");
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
});

test("a release is refused when its folder holds other feeds than the run asked for", () => {
  // A run for every OS whose Windows build is missing.
  assert.throws(() => releasePlan({ dir: "/out", files: MAC_FILES, read }), /needs latest.yml and latest-mac.yml; it has latest-mac.yml/);
  assert.throws(() => releasePlan({ dir: "/out", files: MAC_FILES, read, platforms: "all" }), /needs latest.yml and latest-mac.yml/);
  // A Mac run that would also publish Windows.
  assert.throws(() => releasePlan({ dir: "/out", files: FILES, read, platforms: "mac" }), /needs latest-mac.yml; it has latest.yml, latest-mac.yml/);
  assert.throws(() => releasePlan({ dir: "/out", files: WIN_FILES, read, platforms: "mac" }), /needs latest-mac.yml/);
  assert.throws(() => releasePlan({ dir: "/out", files: MAC_FILES, read, platforms: "linux" }), /takes all, mac or windows/);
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
});

test("point for one OS moves only that OS's feed", async () => {
  const cats = [];
  const written = [];
  const gcloud = async (args) => {
    if (args[0] === "cat") {
      cats.push(args[1]);
      return MAC_FEED;
    }
    written.push(args[2]);
    return "";
  };
  await point({ bucket: "b", channel: "latest", version: "0.2.0", staging: null, platforms: "mac", gcloud, log: () => {} });
  assert.deepEqual(cats, ["gs://b/desktop/feeds/0.2.0/latest-mac.yml"]);
  assert.deepEqual(written, ["gs://b/desktop/latest-mac.yml"]);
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
  assert.deepEqual(result.released, ["latest.yml", "latest-mac.yml"]);
  assert.ok(bucket.copies().includes("gs://b/desktop/Frapp-Setup-0.2.0.exe"));
  assert.ok(bucket.calls.filter((args) => args[0] === "cp").every((args) => !args.includes("--no-clobber")));
});

// A retried automatic run whose first attempt moved beta and died before
// latest: same build, so only latest moves and nothing is uploaded again.
test("a retried run of the same build moves only the channels it hadn't", async () => {
  const bucket = fakeBucket({
    "desktop/beta.yml": WIN_FEED,
    "desktop/beta-mac.yml": MAC_FEED,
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
  assert.deepEqual(result.released, ["latest.yml", "latest-mac.yml"]);
  assert.deepEqual(bucket.copies(), ["gs://b/desktop/latest.yml", "gs://b/desktop/latest-mac.yml"]);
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
  assert.deepEqual(result.skipped, ["latest.yml"]);
  assert.deepEqual(result.released, ["latest-mac.yml"]);
  assert.ok(!bucket.copies().some((to) => /Setup|\/latest\.yml|\/beta\.yml/.test(to)));
  assert.ok(notes.some((line) => line.startsWith("::notice::latest.yml")));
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
  assert.equal(copies.length, 7);
  assert.deepEqual(copies[2], ["cp", "/out/Frapp-Setup-0.2.0.exe", "gs://b/desktop/Frapp-Setup-0.2.0.exe"]);
  assert.deepEqual(copies[6].slice(2), [
    "gs://b/desktop/beta-mac.yml",
    "--cache-control=no-cache, max-age=0",
    "--content-type=text/yaml",
  ]);
});

test("versions compare part by part, and a folder's feeds say which OSes signed", () => {
  assert.equal(compareVersions("0.1.2972", "0.1.1"), 1);
  assert.equal(compareVersions("0.1.9", "0.1.10"), -1);
  assert.equal(compareVersions("0.2.0", "0.2.0"), 0);
  assert.equal(platformsFound(FILES), "all");
  assert.equal(platformsFound(WIN_FILES), "windows");
  assert.equal(platformsFound(MAC_FILES), "mac");
  assert.throws(() => platformsFound(["wrapper.json"]), /no OS signed/);
});

test("point copies a published version's kept feeds onto a channel, staged when asked", async () => {
  const written = [];
  const gcloud = async (args) => {
    if (args[0] === "cat") return args[1].endsWith("mac.yml") ? MAC_FEED : WIN_FEED;
    // The staged file is gone once point returns, so read it as it is uploaded.
    written.push({ to: args[2], text: readFileSync(args[1], "utf8") });
    return "";
  };
  await point({ bucket: "b", channel: "latest", version: "0.2.0", staging: 20, gcloud, log: () => {} });
  assert.deepEqual(
    written.map((upload) => upload.to),
    ["gs://b/desktop/latest.yml", "gs://b/desktop/latest-mac.yml"],
  );
  assert.equal(written[0].text, `${WIN_FEED}stagingPercentage: 20\n`);
  assert.equal(written[1].text, `${MAC_FEED}stagingPercentage: 20\n`);
});

test("point at beta writes the beta feeds, whole", async () => {
  const written = [];
  const gcloud = async (args) => {
    if (args[0] === "cat") return args[1].endsWith("mac.yml") ? MAC_FEED : WIN_FEED;
    written.push({ to: args[2], text: readFileSync(args[1], "utf8") });
    return "";
  };
  await point({ bucket: "b", channel: "beta", version: "0.2.0", staging: null, gcloud, log: () => {} });
  assert.deepEqual(
    written.map((upload) => upload.to),
    ["gs://b/desktop/beta.yml", "gs://b/desktop/beta-mac.yml"],
  );
  assert.equal(written[0].text, WIN_FEED);
});

// Windows and Mac installs must never end up on different versions.
test("point writes neither feed when the version lacks one", async () => {
  const written = [];
  const gcloud = async (args) => {
    if (args[0] === "cat") {
      if (args[1].endsWith("mac.yml")) throw new Error("matched no objects");
      return WIN_FEED;
    }
    written.push(args);
    return "";
  };
  await assert.rejects(
    point({ bucket: "b", channel: "latest", version: "0.2.0", staging: null, gcloud, log: () => {} }),
    /matched no objects/,
  );
  assert.equal(written.length, 0);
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
