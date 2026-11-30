import assert from "node:assert/strict";
import { test } from "node:test";

import { createClock } from "../lib/polling.mjs";
import { outdated, ship, waitForJob } from "../desktop-production.mjs";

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
  assert.deepEqual(await outdated({ gcloud, bucket: "b", fingerprint: FP }), [{ os: "mac", version: "0.1.2800" }]);
  // Nothing published yet, or published by hand before records existed.
  assert.deepEqual(await outdated({ gcloud: bucket({ "desktop/latest.yml": feed("0.1.0") }), bucket: "b", fingerprint: FP }), [
    { os: "mac", version: null },
    { os: "windows", version: "0.1.0" },
  ]);
});

const ENV = {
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
  return {
    published,
    fetched,
    options: {
      env: ENV,
      log: () => {},
      fingerprint: () => FP,
      wait: async () => ({ status: "success", message: "ok" }),
      signIn: async () => "token",
      makeGcloud: () => bucket({}),
      find: async ({ name }) => ({ name, workflow_run: { id: 9 } }),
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
  assert.deepEqual(fetched.map(([name]) => name), [`desktop-production-signed-mac-${FP}`, `desktop-production-signed-windows-${FP}`]);
  assert.deepEqual(published, [["mac", "beta,latest"], ["windows", "beta,latest"]]);
});

test("an unchanged wrapper publishes nothing", async () => {
  const objects = {};
  for (const [file, version] of [["latest.yml", "0.1.1"], ["latest-mac.yml", "0.1.1"]]) {
    objects[`desktop/${file}`] = feed(version);
  }
  objects["desktop/feeds/0.1.1/wrapper.json"] = JSON.stringify({ fingerprint: FP });
  const { options, published } = deps({ makeGcloud: () => bucket(objects) });
  assert.equal(await ship(options), 0);
  assert.deepEqual(published, []);
});

test("a wrapper with no kept build fails for that OS and still ships the other", async () => {
  const { options, published } = deps({ find: async ({ name }) => (name.includes("-mac-") ? null : { name, workflow_run: { id: 9 } }) });
  assert.equal(await ship(options), 1);
  assert.deepEqual(published, [["windows", "beta,latest"]]);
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
