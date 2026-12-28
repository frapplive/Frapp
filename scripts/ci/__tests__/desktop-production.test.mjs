import assert from "node:assert/strict";
import { test } from "node:test";

import { outdated, ship, signingUnderWay } from "../desktop-production.mjs";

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

test("an OS is up to date when beta's kept record names this wrapper", async () => {
  const gcloud = bucket({
    "desktop/beta.yml": feed("0.1.2900"),
    "desktop/feeds/0.1.2900/wrapper.json": JSON.stringify({ fingerprint: FP }),
    "desktop/beta-mac.yml": feed("0.1.2800"),
    "desktop/feeds/0.1.2800/wrapper.json": JSON.stringify({ fingerprint: "ffffffffffffffff" }),
  });
  assert.deepEqual(await outdated({ gcloud, bucket: "b", fingerprint: FP }), [
    { os: "mac", version: "0.1.2800" },
    { os: "linux", version: null },
  ]);
  // Nothing published yet, or published by hand before records existed.
  assert.deepEqual(await outdated({ gcloud: bucket({ "desktop/beta.yml": feed("0.1.0") }), bucket: "b", fingerprint: FP }), [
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

test("a changed wrapper is published from its kept signed build, to beta only", async () => {
  const { options, published, fetched } = deps();
  assert.equal(await ship(options), 0);
  assert.deepEqual(fetched.map(([name]) => name), [
    `desktop-production-signed-mac-${FP}`,
    `desktop-production-signed-windows-${FP}`,
    `desktop-production-signed-linux-${FP}`,
  ]);
  assert.deepEqual(published, [["mac", "beta"], ["windows", "beta"], ["linux", "beta"]]);
});

test("an unchanged wrapper publishes nothing", async () => {
  const objects = {};
  for (const [file, version] of [["beta.yml", "0.1.1"], ["beta-mac.yml", "0.1.1"], ["beta-linux.yml", "0.1.1"]]) {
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
  assert.deepEqual(published, [["windows", "beta"], ["linux", "beta"]]);
  assert.match(logs.join("\n"), /::error::No signed Frapp build .* for mac .*re-run the failed jobs of the last Desktop release that failed/);
});

// Production v0.49.0 on 2026-12-22 shipped while the Mac build still waited for a machine.
test("a build that is still being signed is late, not lost: a warning, and the others ship", async () => {
  const logs = [];
  const { options, published, outputs } = deps({ find: noMac, underWay: async () => "https://github.com/o/r/actions/runs/9 hasn't finished", log: (line) => logs.push(line) });
  assert.equal(await ship(options), 0);
  assert.deepEqual(published, [["windows", "beta"], ["linux", "beta"]]);
  assert.match(logs.join("\n"), /::warning::No signed Frapp build .* for mac .*runs\/9 hasn't finished.*next Deploy production publishes/);
  assert.deepEqual(outputs, ["late=true"]);
  assert.doesNotMatch(logs.join("\n"), /::error::/);
});

test("not being able to tell whether a build is coming fails for that OS", async () => {
  const { options, published } = deps({
    find: noMac,
    underWay: async () => {
      throw new Error("GitHub answered 500 for Desktop release's runs");
    },
  });
  assert.equal(await ship(options), 1);
  assert.equal(published.length, 2);
});

test("signing is under way while an automatic Desktop release is unfinished", async () => {
  const run = (id, status) => ({ status, conclusion: status === "completed" ? "success" : null, html_url: `https://github.com/o/r/actions/runs/${id}` });
  const ask = (runs) => {
    const seen = [];
    const fetchImpl = async (url) => {
      seen.push(String(url));
      return new Response(JSON.stringify({ workflow_runs: runs }));
    };
    return signingUnderWay({ repo: "o/r", token: "t", fetchImpl }).then((result) => ({ result, seen }));
  };
  const done = run(1, "completed");
  assert.equal((await ask([done, run(2, "in_progress")])).result, `${run(2).html_url} hasn't finished`);
  // `pending` is a run held by its concurrency group, `queued` one waiting for a machine.
  assert.equal((await ask([run(3, "pending")])).result, `${run(3).html_url} hasn't finished`);
  assert.equal((await ask([run(4, "queued"), done])).result, `${run(4).html_url} hasn't finished`);
  const none = await ask([done]);
  assert.equal(none.result, null);
  // Automatic runs of main only: a run by hand signs just what it was asked for.
  assert.equal(none.seen.length, 1);
  assert.match(none.seen[0], /workflows\/desktop-release\.yml\/runs\?branch=main&event=workflow_run/);
  await assert.rejects(
    signingUnderWay({ repo: "o/r", token: "t", fetchImpl: async () => new Response("no", { status: 404 }) }),
    /GitHub answered 404/,
  );
});

// Production deploy 51820395988 on 2026-12-25 emailed the owner about a Mac build the next merge signed.
test("a build GitHub had no machine for is still coming, for a day", async () => {
  const lost = { name: "package and sign (mac)", conclusion: "cancelled", steps: [] };
  const signed = { name: "package and sign (linux)", conclusion: "success", steps: [{ name: "Upload", conclusion: "success" }] };
  const broke = { name: "package and sign (windows)", conclusion: "failure", steps: [{ name: "Sign", conclusion: "failure" }] };
  const run = (id, conclusion, created_at) => ({ id, status: "completed", conclusion, created_at, html_url: `https://github.com/o/r/actions/runs/${id}` });
  const ask = (runs, jobs, now) =>
    signingUnderWay({
      repo: "o/r",
      token: "t",
      now: Date.parse(now),
      fetchImpl: async (url) => new Response(JSON.stringify(String(url).includes("/runs/8/jobs") ? { jobs } : { workflow_runs: runs })),
    });
  const runs = [
    run(10, "skipped", "2026-12-25T17:20:00Z"),
    run(9, "cancelled", "2026-12-25T17:10:00Z"),
    run(8, "failure", "2026-12-25T17:03:43Z"),
    run(7, "failure", "2026-12-25T16:54:01Z"),
    run(6, "success", "2026-12-25T16:12:25Z"),
  ];
  assert.match(await ask(runs, [signed, lost], "2026-12-25T17:33:00Z"), /no machine for .*runs\/8, so the next merge signs it/);
  // Counted from the first run since the last that signed everything, not from the newest.
  assert.match(await ask(runs, [signed, lost], "2026-12-26T16:54:00Z"), /no machine/);
  assert.equal(await ask(runs, [signed, lost], "2026-12-26T16:55:00Z"), null);
  // Something else broke as well, or nothing says what failed.
  assert.equal(await ask(runs, [broke, lost], "2026-12-25T17:33:00Z"), null);
  assert.equal(await ask(runs, [signed], "2026-12-25T17:33:00Z"), null);
  // The last run signed everything it was asked to, so nothing is coming.
  assert.equal(await ask([run(8, "success", "2026-12-25T17:03:43Z"), ...runs.slice(3)], [signed, lost], "2026-12-25T17:33:00Z"), null);
});

// Production's beta offers 0.1.2900 of another wrapper on every OS.
const OTHER = "ffffffffffffffff";
const offering = (extra = {}) =>
  bucket({
    "desktop/beta.yml": feed("0.1.2900"),
    "desktop/beta-mac.yml": feed("0.1.2900"),
    "desktop/beta-linux.yml": feed("0.1.2900"),
    "desktop/feeds/0.1.2900/wrapper.json": JSON.stringify({ fingerprint: OTHER }),
    ...extra,
  });

test("a rollback to a commit older than beta's version publishes nothing, and passes", async () => {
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

// A kept build older than what beta offers can't reach anyone: release() leaves beta on
// the newer version, and the job must say so rather than pass.
test("a kept build that beta is already past fails for that OS", async () => {
  const logs = [];
  const { options } = deps({
    makeGcloud: () => offering(),
    log: (line) => logs.push(line),
    publish: async ({ platforms }) => ({
      version: "0.1.2000",
      released: [],
      skipped: [{ feed: { mac: "latest-mac.yml", windows: "latest.yml", linux: "latest-linux.yml" }[platforms], channel: "beta", offered: "0.1.2900" }],
    }),
  });
  assert.equal(await ship(options), 1);
  assert.match(logs.join("\n"), /older than what beta offers/);

  // A wrapper that came back is being signed again: late, not failed.
  logs.length = 0;
  const outputs = [];
  const signing = { ...options, underWay: async () => "https://github.com/o/r/actions/runs/1", output: (line) => outputs.push(line) };
  assert.equal(await ship(signing), 0);
  assert.ok(outputs.length > 0 && outputs.every((line) => line === "late=true"), outputs.join());
  assert.match(logs.join("\n"), /::warning::.*older than what beta offers.*still coming/);
});

test("one OS throwing still ships the others", async () => {
  const { options, published } = deps({
    fetchArtifact: async ({ artifact }) => {
      if (artifact.name.includes("-mac-")) throw new Error("download failed");
    },
  });
  assert.equal(await ship(options), 1);
  assert.deepEqual(published, [["windows", "beta"], ["linux", "beta"]]);
});
