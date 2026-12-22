import assert from "node:assert/strict";
import { test } from "node:test";

import { createClock } from "../lib/polling.mjs";
import { outdated, ship, signingUnderWay, waitForJob } from "../desktop-production.mjs";

const FP = "0123456789abcdef";
const feed = (version) => `version: ${version}\npath: x\n`;

/** A gcloud stand-in over an object map. */
function bucket(objects) {
  return async (args) => {
    const key = args[1].replace(/^gs:\/\/b\//, "");
    if (args[0] === "cat" && key in objects) return objects[key];
    throw Object.assign(new Error("Command failed"), { stderr: "One or more URLs matched no objects." });
  };
}

test("an OS is up to date when latest's kept record names this wrapper", async () => {
  const gcloud = bucket({
    "desktop/latest.yml": feed("0.1.2900"),
    "desktop/feeds/0.1.2900/wrapper.json": JSON.stringify({ fingerprint: FP }),
    "desktop/latest-mac.yml": feed("0.1.2800"),
    "desktop/feeds/0.1.2800/wrapper.json": JSON.stringify({ fingerprint: "ffffffffffffffff" }),
  });
  assert.deepEqual(await outdated({ gcloud, bucket: "b", fingerprint: FP }), [
    { os: "mac", version: "0.1.2800" },
    { os: "linux", version: null },
  ]);
  // Nothing published yet, or published by hand before records existed.
  assert.deepEqual(await outdated({ gcloud: bucket({ "desktop/latest.yml": feed("0.1.0") }), bucket: "b", fingerprint: FP }), [
    { os: "mac", version: null },
    { os: "windows", version: "0.1.0" },
    { os: "linux", version: null },
  ]);
});

const ENV = {
  SHA: "a".repeat(40),
  GITHUB_REPOSITORY: "o/r",
  GITHUB_REPOSITORY_ID: "7",
  GITHUB_TOKEN: "t",
  RUN_ID: "1",
  RUN_ATTEMPT: "1",
  DEPLOY_JOB: "Migrate, then ship Render + Vercel",
  DESKTOP_BUCKET: "b",
  CLOUD_RUN_PROVIDER: "p",
  CLOUD_RUN_DEPLOYER: "d",
  TREE: "/tree",
};

function deps(over = {}) {
  const published = [];
  const fetched = [];
  const outputs = [];
  return {
    published,
    outputs,
    fetched,
    options: {
      env: ENV,
      log: () => {},
      fingerprint: () => FP,
      wait: async () => ({ status: "success", message: "ok" }),
      signIn: async () => "token",
      makeGcloud: () => bucket({}),
      find: async ({ name }) => ({ name, workflow_run: { id: 9 } }),
      count: async () => 3000,
      underWay: async () => null,
      output: (line) => outputs.push(line),
      fetchArtifact: async ({ artifact, dir }) => fetched.push([artifact.name, dir]),
      publish: async ({ platforms, channels }) => {
        published.push([platforms, channels.join(",")]);
        return { version: "0.1.3000", released: ["x"], skipped: [] };
      },
      temp: () => "/tmp/x",
      ...over,
    },
  };
}

test("a failed deploy releases nothing", async () => {
  const { options, published } = deps({ wait: async () => ({ status: "failure", message: "deploy ended failure" }) });
  assert.equal(await ship(options), 1);
  assert.deepEqual(published, []);
});

test("a changed wrapper is published from its kept signed build, to beta and latest", async () => {
  const { options, published, fetched } = deps();
  assert.equal(await ship(options), 0);
  assert.deepEqual(fetched.map(([name]) => name), [
    `desktop-production-signed-mac-${FP}`,
    `desktop-production-signed-windows-${FP}`,
    `desktop-production-signed-linux-${FP}`,
  ]);
  assert.deepEqual(published, [["mac", "beta,latest"], ["windows", "beta,latest"], ["linux", "beta,latest"]]);
});

test("an unchanged wrapper publishes nothing", async () => {
  const objects = {};
  for (const [file, version] of [["latest.yml", "0.1.1"], ["latest-mac.yml", "0.1.1"], ["latest-linux.yml", "0.1.1"]]) {
    objects[`desktop/${file}`] = feed(version);
  }
  objects["desktop/feeds/0.1.1/wrapper.json"] = JSON.stringify({ fingerprint: FP });
  const { options, published } = deps({ makeGcloud: () => bucket(objects) });
  assert.equal(await ship(options), 0);
  assert.deepEqual(published, []);
});

const noMac = async ({ name }) => (name.includes("-mac-") ? null : { name, workflow_run: { id: 9 } });

test("a wrapper with no kept build, and nothing left to sign it, fails for that OS and still ships the others", async () => {
  const logs = [];
  const { options, published, outputs } = deps({ find: noMac, log: (line) => logs.push(line) });
  assert.equal(await ship(options), 1);
  assert.deepEqual(outputs, []);
  assert.deepEqual(published, [["windows", "beta,latest"], ["linux", "beta,latest"]]);
  assert.match(logs.join("\n"), /::error::No signed Frapp build .* for mac .*re-run the failed jobs of the last Desktop release that failed/);
});

// Production v0.49.0 on 2026-12-22 shipped while the Mac build still waited for a machine.
test("a build that is still being signed is late, not lost: a warning, and the others ship", async () => {
  const logs = [];
  const { options, published, outputs } = deps({ find: noMac, underWay: async () => "https://github.com/o/r/actions/runs/9", log: (line) => logs.push(line) });
  assert.equal(await ship(options), 0);
  assert.deepEqual(published, [["windows", "beta,latest"], ["linux", "beta,latest"]]);
  assert.match(logs.join("\n"), /::warning::No signed Frapp build .* for mac .*runs\/9 hasn't finished.*next Deploy production publishes/);
  assert.deepEqual(outputs, ["late=true"]);
  assert.doesNotMatch(logs.join("\n"), /::error::/);
});

test("not being able to tell whether a build is coming fails for that OS", async () => {
  const { options, published } = deps({
    find: noMac,
    underWay: async () => {
      throw new Error("GitHub answered 500 for desktop-release.yml's runs");
    },
  });
  assert.equal(await ship(options), 1);
  assert.equal(published.length, 2);
});

test("signing is under way while a Desktop release, or the staging deploy before it, is unfinished", async () => {
  const run = (id, status) => ({ status, html_url: `https://github.com/o/r/actions/runs/${id}` });
  const ask = (release, staging) => {
    const seen = [];
    const fetchImpl = async (url) => {
      seen.push(String(url));
      return new Response(JSON.stringify({ workflow_runs: String(url).includes("desktop-release.yml") ? release : staging }));
    };
    return signingUnderWay({ repo: "o/r", token: "t", fetchImpl }).then((result) => ({ result, seen }));
  };
  const done = run(1, "completed");
  assert.equal((await ask([done, run(2, "in_progress")], [done])).result, run(2).html_url);
  // `pending` is a run held by its concurrency group, `queued` one waiting for a machine.
  assert.equal((await ask([run(3, "pending")], [])).result, run(3).html_url);
  assert.equal((await ask([done], [run(4, "queued"), done])).result, run(4).html_url);
  const none = await ask([done], [done]);
  assert.equal(none.result, null);
  // Automatic runs of main only: a run by hand signs just what it was asked for.
  for (const url of none.seen) assert.match(url, /branch=main&event=workflow_run/);
  // The deploy first: one that ends between the two reads has its release in the second.
  assert.deepEqual(none.seen.map((url) => /workflows\/([^/]+)\//.exec(url)[1]), ["deploy-staging.yml", "desktop-release.yml"]);
  await assert.rejects(
    signingUnderWay({ repo: "o/r", token: "t", fetchImpl: async () => new Response("no", { status: 404 }) }),
    /GitHub answered 404/,
  );
});

test("waiting for the deploy reads this run's jobs by name, a called job's included", async () => {
  const pages = [
    { jobs: [{ name: "Migrate, then ship Render + Vercel / deploy", status: "waiting" }] },
    { jobs: [{ name: "Migrate, then ship Render + Vercel / deploy", status: "completed", conclusion: "success" }, { name: "other", status: "in_progress" }] },
  ];
  let i = 0;
  const fetchImpl = async () => new Response(JSON.stringify(pages[Math.min(i++, pages.length - 1)]), { status: 200 });
  let now = 0;
  const clock = createClock({ now: () => now, sleep: async (ms) => (now += ms) });
  const ok = await waitForJob({ token: "t", repo: "o/r", runId: 1, attempt: 1, jobName: ENV.DEPLOY_JOB, fetchImpl, clock, logger: {} });
  assert.equal(ok.status, "success");
  const failed = await waitForJob({
    token: "t",
    repo: "o/r",
    runId: 1,
    attempt: 1,
    jobName: ENV.DEPLOY_JOB,
    fetchImpl: async () => new Response(JSON.stringify({ jobs: [{ name: `${ENV.DEPLOY_JOB} / deploy`, status: "completed", conclusion: "failure" }] })),
    clock,
    logger: {},
  });
  assert.equal(failed.status, "failure");
  assert.match(failed.message, /ended failure/);
});

// Production's latest offers 0.1.2900 of another wrapper on every OS.
const OTHER = "ffffffffffffffff";
const offering = (extra = {}) =>
  bucket({
    "desktop/latest.yml": feed("0.1.2900"),
    "desktop/latest-mac.yml": feed("0.1.2900"),
    "desktop/latest-linux.yml": feed("0.1.2900"),
    "desktop/feeds/0.1.2900/wrapper.json": JSON.stringify({ fingerprint: OTHER }),
    ...extra,
  });

test("a rollback to a commit older than latest's version publishes nothing, and passes", async () => {
  const logs = [];
  const { options, published } = deps({ makeGcloud: () => offering(), count: async () => 2500, log: (line) => logs.push(line) });
  assert.equal(await ship(options), 0);
  assert.deepEqual(published, []);
  assert.match(logs.join("\n"), /rollback/);
});

test("a wrapper pulled back by hand stays off Frapp", async () => {
  const hold = { "desktop/hold.json": JSON.stringify({ fingerprint: FP }) };
  const { options, published } = deps({ makeGcloud: () => offering(hold) });
  assert.equal(await ship(options), 0);
  assert.deepEqual(published, []);
  // Another wrapper's hold changes nothing.
  const other = deps({ makeGcloud: () => offering({ "desktop/hold.json": JSON.stringify({ fingerprint: OTHER }) }) });
  assert.equal(await ship(other.options), 0);
  assert.equal(other.published.length, 3);
});

// A kept build older than what latest offers can't reach anyone: release() leaves latest on
// the newer version, and the job must say so rather than pass.
test("a kept build that latest is already past fails for that OS", async () => {
  const logs = [];
  const { options } = deps({
    makeGcloud: () => offering(),
    log: (line) => logs.push(line),
    publish: async ({ platforms }) => ({
      version: "0.1.2000",
      released: [],
      skipped: [{ feed: { mac: "latest-mac.yml", windows: "latest.yml", linux: "latest-linux.yml" }[platforms], channel: "latest", offered: "0.1.2900" }],
    }),
  });
  assert.equal(await ship(options), 1);
  assert.match(logs.join("\n"), /older than what latest offers/);
});

test("one OS throwing still ships the others", async () => {
  const { options, published } = deps({
    fetchArtifact: async ({ artifact }) => {
      if (artifact.name.includes("-mac-")) throw new Error("download failed");
    },
  });
  assert.equal(await ship(options), 1);
  assert.deepEqual(published, [["windows", "beta,latest"], ["linux", "beta,latest"]]);
});
