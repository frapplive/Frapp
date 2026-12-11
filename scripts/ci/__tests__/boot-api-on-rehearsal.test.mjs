// boot-api-on-rehearsal.mjs (#7639): the deploy boots the build it ships and
// the build serving today on the rehearsed database, and stops before
// anything is applied when either can't run there.
//
// Docker and the API are simulated: a container is "ready" when every column
// its build reads still exists after the fixture migrations
// (fixtures/migration-risk/) are applied to a small schema. That is the shape
// of the real check, `/health/ready` reading `chapters`. The real image was
// booted on a real local stack when this landed; the PR that added it says how.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  BOOT_PORTS,
  bakedCommit,
  bootOnRehearsal,
  containerEnv,
  dockerRunArgs,
  failureMessage,
  parseStatusEnv,
} from "../boot-api-on-rehearsal.mjs";
import { executableSql } from "../lib/executable-sql.mjs";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "migration-risk");
const NEW_SHA = "1111111111111111111111111111111111111111";
const OLD_SHA = "2222222222222222222222222222222222222222";
const STATUS = [
  'API_URL="http://127.0.0.1:54321"',
  'SERVICE_ROLE_KEY="local-service-key"',
  'ANON_KEY="local-anon-key"',
  'DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"',
].join("\n");

/** The schema after applying `files` (fixtures) to a chapters table. */
function migrate(files) {
  const schema = new Map([["chapters", new Set(["id", "name", "legacy_slug"])]]);
  for (const file of files) {
    const sql = executableSql(readFileSync(join(FIXTURES, file), "utf8")).toLowerCase();
    for (const [, table] of sql.matchAll(/drop table public\.(\w+)/g)) schema.delete(table);
    for (const [, table, column] of sql.matchAll(/alter table public\.(\w+) drop column (\w+)/g)) schema.get(table)?.delete(column);
  }
  return schema;
}

/** What each build reads at readiness: today's build still reads the column the new one stopped using. */
const READS = { [`img:${NEW_SHA}`]: [["chapters", "id"]], [`img:${OLD_SHA}`]: [["chapters", "id"], ["chapters", "legacy_slug"]] };

/**
 * A fake `run` (docker and supabase) and `fetch` over one schema. `exitAtBoot`
 * makes a container die at start. Records every docker call.
 */
function fakeWorld({ pending = [], exitAtBoot = false, statusFails = false, baked = {}, answerCommit = null } = {}) {
  const schema = migrate(pending);
  const containers = new Map();
  const calls = [];
  const run = (command, args, opts = {}) => {
    calls.push({ command, args, env: opts.env });
    if (command === "supabase") return statusFails ? { status: 1, stdout: "", stderr: "not running" } : { status: 0, stdout: STATUS, stderr: "" };
    const [verb] = args;
    if (verb === "image") {
      const image = args.at(-1);
      // Every image bakes its own commit unless the test says otherwise.
      const commit = image in baked ? baked[image] : image.replace(/^img:/, "");
      return { status: 0, stdout: JSON.stringify(commit ? ["PATH=/x", `DEPLOYED_GIT_COMMIT=${commit}`] : ["PATH=/x"]), stderr: "" };
    }
    if (verb === "run") {
      const name = args[args.indexOf("--name") + 1];
      const image = args.at(-1);
      const port = Number(opts.env.PORT);
      const own = image in baked ? baked[image] : image.replace(/^img:/, "");
      containers.set(name, { image, port, running: !exitAtBoot, commit: opts.env.DEPLOYED_GIT_COMMIT ?? own });
      return { status: 0, stdout: "id\n", stderr: "" };
    }
    if (verb === "inspect") {
      const c = containers.get(args.at(-1));
      return c ? { status: 0, stdout: `${c.running}\n`, stderr: "" } : { status: 1, stdout: "", stderr: "No such container" };
    }
    if (verb === "logs") return { status: 0, stdout: "Error: relation \"public.chapters\" does not exist\n", stderr: "" };
    if (verb === "rm") {
      containers.delete(args.at(-1));
      return { status: 0, stdout: "", stderr: "" };
    }
    throw new Error(`unexpected docker ${verb}`);
  };
  const fetchImpl = async (url) => {
    const port = Number(new URL(url).port);
    const c = [...containers.values()].find((x) => x.port === port && x.running);
    if (!c) throw new TypeError("fetch failed");
    const ok = (READS[c.image] ?? []).every(([table, column]) => schema.get(table)?.has(column));
    if (!ok) return Response.json({ code: "DEGRADED", message: "database: error, storage: connected" }, { status: 503 });
    return Response.json({ status: "ok", commit: answerCommit ?? c.commit });
  };
  return { run, fetchImpl, calls, containers };
}

/** A clock that advances on sleep, so the deadline is reached without waiting. */
function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; } };
}

const passingSmoke = async () => [{ check: "CORS admits x", verdict: "pass", message: "ok" }];

function boot(world, { label, image, commit, pending, smoke = passingSmoke }) {
  return bootOnRehearsal({
    image,
    label,
    commit,
    revision: label === "previous" ? "frapp-api-2222222-abc" : null,
    pending,
    environment: "staging",
    trustedSha: NEW_SHA,
    run: world.run,
    fetchImpl: world.fetchImpl,
    clock: fakeClock(),
    smoke,
    timeoutMs: 30_000,
    intervalMs: 3_000,
  });
}

describe("the commit the build reports", () => {
  it("fails an image that bakes another commit, before it starts anything", async () => {
    const world = fakeWorld({ baked: { [`img:${NEW_SHA}`]: OLD_SHA } });
    const result = await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending: ["a.sql"] });
    assert.equal(result.ok, false);
    assert.match(result.message, /bakes commit 2222222222222222222222222222222222222222, not 1111111111111111111111111111111111111111/);
    assert.equal(world.calls.filter((c) => c.args?.[0] === "run").length, 0);
  });

  it("never calls ready an answer for another commit, from whatever is on the port", async () => {
    const world = fakeWorld({ answerCommit: OLD_SHA });
    const result = await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending: ["a.sql"] });
    assert.equal(result.ok, false);
    assert.match(result.message, /was not ready for 1{40} within 30s; last answer: HTTP 200, commit 2{40}/);
  });

  it("gives an image that bakes no commit the expected one, and says so", async () => {
    const world = fakeWorld({ baked: { [`img:${OLD_SHA}`]: null } });
    const result = await boot(world, { label: "previous", image: `img:${OLD_SHA}`, commit: OLD_SHA, pending: ["a.sql"] });
    assert.equal(result.ok, true, result.message);
    assert.ok(result.lines.some((l) => /bakes no commit/.test(l)));
    const started = world.calls.find((c) => c.args?.[0] === "run");
    assert.equal(started.env.DEPLOYED_GIT_COMMIT, OLD_SHA);
  });

  it("gives an image that bakes its commit none, so readiness reads the image's own", async () => {
    const world = fakeWorld();
    await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending: ["a.sql"] });
    const started = world.calls.find((c) => c.args?.[0] === "run");
    assert.equal("DEPLOYED_GIT_COMMIT" in started.env, false);
  });
});

describe("each check fires on a fixture migration that breaks its side", () => {
  it("passes both builds on a migration that removes nothing", async () => {
    const pending = ["20991231000004_create_index.sql"];
    for (const [label, commit] of [["new", NEW_SHA], ["previous", OLD_SHA]]) {
      const world = fakeWorld({ pending });
      const result = await boot(world, { label, image: `img:${commit}`, commit, pending });
      assert.equal(result.ok, true, result.message);
      assert.equal(world.containers.size, 0, "the container is removed");
    }
  });

  it("fails the new build when the migration drops what it reads, naming the build and the migration", async () => {
    const pending = ["20991231000001_drop_chapters.sql"];
    const world = fakeWorld({ pending });
    const result = await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending });
    assert.equal(result.ok, false);
    assert.match(result.message, /^The new build \(111111111111\) does not run on the migrated database: it never became ready/);
    assert.match(result.message, /database: error/);
    assert.match(result.message, /Pending: 20991231000001_drop_chapters\.sql\. Nothing has been applied\./);
    assert.ok(result.lines.some((l) => /relation "public\.chapters" does not exist/.test(l)), "the container's log is shown");
    assert.equal(world.containers.size, 0, "the container is removed after a failure too");
  });

  it("passes the new build and fails the previous one when only the previous one reads the dropped column", async () => {
    const pending = ["20991231000002_drop_column.sql"];
    const fresh = await boot(fakeWorld({ pending }), { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending });
    assert.equal(fresh.ok, true, fresh.message);

    const today = await boot(fakeWorld({ pending }), { label: "previous", image: `img:${OLD_SHA}`, commit: OLD_SHA, pending });
    assert.equal(today.ok, false);
    assert.match(today.message, /^The build serving today \(222222222222, revision frapp-api-2222222-abc\) does not run on the migrated database/);
    assert.match(today.message, /The migration is not rollback-safe/);
    assert.match(today.message, /20991231000002_drop_column\.sql/);
  });
});

describe("bootOnRehearsal's other verdicts", () => {
  it("fails at once when the container exits before it is ready", async () => {
    const world = fakeWorld({ exitAtBoot: true });
    const result = await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending: ["a.sql"] });
    assert.equal(result.ok, false);
    assert.match(result.message, /the container exited before it was ready/);
    assert.ok(result.seconds < 5, "it doesn't wait out the deadline");
  });

  it("fails when the build is ready but a client check is red", async () => {
    const world = fakeWorld();
    const smoke = async () => [
      { check: "CORS admits x", verdict: "pass", message: "ok" },
      { check: "client policy serves ios/1.0.0+1", verdict: "fail", message: "HTTP 500" },
    ];
    const result = await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending: ["a.sql"], smoke });
    assert.equal(result.ok, false);
    assert.match(result.message, /1 of its client checks failed/);
    assert.ok(result.lines.some((l) => l.startsWith("::error::[new build on the rehearsal] client policy")));
  });

  it("asks the smoke for the rehearsal's own address, and for no copy-function check", async () => {
    let asked;
    const smoke = async (opts) => {
      asked = opts;
      return passingSmoke();
    };
    await boot(fakeWorld(), { label: "previous", image: `img:${OLD_SHA}`, commit: OLD_SHA, pending: ["a.sql"], smoke });
    assert.equal(asked.copyFunction, false);
    assert.deepEqual(asked.env, {
      TARGET_ENVIRONMENT: "staging",
      API_HEALTHCHECK_URL: `http://127.0.0.1:${BOOT_PORTS.previous}/health`,
      TRUSTED_SHA: NEW_SHA,
    });
  });

  it("fails, and starts nothing, when the disposable stack isn't up", async () => {
    const world = fakeWorld({ statusFails: true });
    const result = await boot(world, { label: "new", image: `img:${NEW_SHA}`, commit: NEW_SHA, pending: ["a.sql"] });
    assert.equal(result.ok, false);
    assert.match(result.message, /the disposable stack isn't up/);
    assert.equal(world.calls.filter((c) => c.command === "docker").length, 0);
  });

  it("refuses a label it doesn't know", async () => {
    await assert.rejects(boot(fakeWorld(), { label: "other", image: "x", commit: NEW_SHA, pending: [] }), /new or previous/);
  });
});

describe("what the container gets", () => {
  it("only the stack's address and key, placeholders, the environment and the commit", () => {
    const env = containerEnv({ status: parseStatusEnv(STATUS), environment: "production", commit: OLD_SHA, port: 3912 });
    assert.deepEqual(env, {
      NODE_ENV: "production",
      PORT: "3912",
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_SERVICE_ROLE_KEY: "local-service-key",
      SUPABASE_ANON_KEY: "local-anon-key",
      STRIPE_SECRET_KEY: "sk_test_ci_not_real",
      STRIPE_WEBHOOK_SECRET: "whsec_ci_not_real",
      STRIPE_PRICE_ID: "price_ci_not_real",
      DEPLOYED_GIT_COMMIT: OLD_SHA,
      RENDER_GIT_COMMIT: OLD_SHA,
    });
  });

  it("leaves the commit out when the image bakes one", () => {
    const env = containerEnv({ status: parseStatusEnv(STATUS), environment: "staging", commit: null, port: 3911 });
    assert.equal("DEPLOYED_GIT_COMMIT" in env, false);
    assert.equal("RENDER_GIT_COMMIT" in env, false);
    assert.equal(bakedCommit('["PATH=/x","DEPLOYED_GIT_COMMIT=ABC"]'), "abc");
    assert.equal(bakedCommit('["PATH=/x"]'), null);
    assert.equal(bakedCommit("not json"), null);
  });

  it("passes every variable by name, so no value is on the command line", () => {
    const args = dockerRunArgs({ name: "n", image: "img", env: { SUPABASE_SERVICE_ROLE_KEY: "local-service-key", PORT: "1" } });
    assert.deepEqual(args, ["run", "-d", "--name", "n", "--network", "host", "-e", "SUPABASE_SERVICE_ROLE_KEY", "-e", "PORT", "img"]);
  });

  it("refuses a stack address that isn't local, so a hosted database is never booted against", () => {
    const status = parseStatusEnv('API_URL="https://abc.supabase.co"\nSERVICE_ROLE_KEY="k"');
    assert.throws(() => containerEnv({ status, environment: "staging", commit: NEW_SHA, port: 1 }), /not a local address/);
  });

  it("refuses a status with no key", () => {
    assert.throws(
      () => containerEnv({ status: parseStatusEnv('API_URL="http://127.0.0.1:54321"'), environment: "staging", commit: NEW_SHA, port: 1 }),
      /disposable stack isn't up/,
    );
  });
});

describe("failureMessage", () => {
  it("says what a failure of each build means", () => {
    const base = { commit: OLD_SHA, revision: null, reason: "x.", pending: [] };
    assert.match(failureMessage({ ...base, label: "new" }), /would leave the API down. Pending: \(none listed\)\./);
    assert.match(failureMessage({ ...base, label: "previous" }), /not rollback-safe/);
  });
});
