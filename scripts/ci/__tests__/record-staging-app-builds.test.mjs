import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INSTALLABLE_ON_UPLOAD,
  assertStagingSupabase,
  main,
  rowsFor,
} from "../record-staging-app-builds.mjs";

const REF = "abcdefghijklmnopqrst";
const RUNTIME = "0.15.0-0123456789ab";
const SHA = "a".repeat(40);
const BASE = {
  RUNTIME,
  SHA,
  SUPABASE_URL: `https://${REF}.supabase.co`,
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
};

describe("rowsFor (#6487)", () => {
  it("records a finished Android upload", () => {
    const { rows, warnings: problems } = rowsFor({
      ...BASE,
      ANDROID_UPLOADED: "true",
      ANDROID_VERSION: "0.15.0",
      ANDROID_BUILD: "31",
    });
    assert.deepEqual(problems, []);
    assert.deepEqual(rows, [{ platform: "android", build: 31, version: "0.15.0", runtime: RUNTIME, sha: SHA }]);
  });

  // A TestFlight build reaches the public link only once a person adds it to
  // the external group (#6622): recording it on upload would send members to a
  // build they can't install.
  it("never records an iOS upload until CI can see the external group", () => {
    assert.equal(INSTALLABLE_ON_UPLOAD.ios, false);
    const { rows, lines, warnings: problems } = rowsFor({
      ...BASE,
      IOS_UPLOADED: "true",
      IOS_VERSION: "0.15.0",
      IOS_BUILD: "27",
    });
    assert.deepEqual(rows, []);
    assert.deepEqual(problems, []);
    assert.ok(lines.some((line) => /#6622/.test(line)));
  });

  it("records nothing for an upload that didn't finish", () => {
    const { rows, warnings: problems } = rowsFor({ ...BASE, ANDROID_UPLOADED: "false", ANDROID_VERSION: "0.15.0", ANDROID_BUILD: "31" });
    assert.deepEqual(rows, []);
    assert.deepEqual(problems, []);
  });

  it("warns about a finished upload whose build number wasn't read", () => {
    const { rows, warnings } = rowsFor({ ...BASE, ANDROID_UPLOADED: "true", ANDROID_VERSION: "0.15.0", ANDROID_BUILD: "" });
    assert.deepEqual(rows, []);
    assert.equal(warnings.length, 1);
  });

  // A revert can take main back to an earlier runtime, so the floor reads the
  // runtime published for, not the newest build's.
  it("records the published runtime, and only once the update was published", () => {
    assert.deepEqual(rowsFor({ ...BASE, PUBLISHED: "true" }).published, { id: true, runtime: RUNTIME, sha: SHA });
    assert.equal(rowsFor({ ...BASE, PUBLISHED: "false" }).published, null);
  });
});

describe("assertStagingSupabase", () => {
  it("accepts staging's own project only", () => {
    assert.doesNotThrow(() => assertStagingSupabase(`https://${REF}.supabase.co`, REF));
    assert.throws(() => assertStagingSupabase("https://zzzzzzzzzzzzzzzzzzzz.supabase.co", REF), /refusing/);
    assert.throws(() => assertStagingSupabase(`https://${REF}.supabase.co.evil.example`, REF), /refusing/);
    assert.throws(() => assertStagingSupabase("", REF), /refusing/);
  });

  it("reads staging's ref from .github/environments.json by default", () => {
    assert.throws(() => assertStagingSupabase("https://zzzzzzzzzzzzzzzzzzzz.supabase.co"), /refusing/);
  });
});

describe("main", () => {
  const env = { ...BASE, PUBLISHED: "true", ANDROID_UPLOADED: "true", ANDROID_VERSION: "0.15.0", ANDROID_BUILD: "31" };
  const quiet = { write: () => {}, log: () => {}, stagingRef: REF, sleep: async () => {} };

  it("upserts the builds and the runtime with the service key", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      return new Response(null, { status: 201 });
    };
    const code = await main({ env, fetchImpl, ...quiet });
    assert.equal(code, 0);
    assert.deepEqual(
      calls.map((c) => c.url),
      [
        `https://${REF}.supabase.co/rest/v1/staging_app_builds?on_conflict=platform,build`,
        `https://${REF}.supabase.co/rest/v1/staging_app_runtime?on_conflict=id`,
      ],
    );
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.apikey, "service-key");
    assert.match(calls[0].init.headers.Prefer, /resolution=merge-duplicates/);
    assert.deepEqual(JSON.parse(calls[0].init.body), [
      { platform: "android", build: 31, version: "0.15.0", runtime: RUNTIME, sha: SHA },
    ]);
    assert.deepEqual(JSON.parse(calls[1].init.body), [{ id: true, runtime: RUNTIME, sha: SHA }]);
  });

  it("retries a transient failure, since an upsert is safe to repeat", async () => {
    let attempts = 0;
    const fetchImpl = async () => {
      attempts += 1;
      return new Response(null, { status: attempts === 1 ? 503 : 201 });
    };
    const code = await main({ env: { ...BASE, PUBLISHED: "true" }, fetchImpl, ...quiet });
    assert.equal(code, 0);
    assert.equal(attempts, 2);
  });

  it("fails the step when the write is refused", async () => {
    const fetchImpl = async () => new Response('{"message":"relation does not exist"}', { status: 404 });
    const logs = [];
    const code = await main({ env, fetchImpl, ...quiet, log: (l) => logs.push(l) });
    assert.equal(code, 1);
    assert.ok(logs.some((l) => l.includes("404")));
  });

  it("writes nothing to a project that isn't staging's", async () => {
    let called = false;
    const fetchImpl = async () => {
      called = true;
      return new Response(null, { status: 201 });
    };
    const code = await main({
      env: { ...env, SUPABASE_URL: "https://zzzzzzzzzzzzzzzzzzzz.supabase.co" },
      fetchImpl,
      ...quiet,
    });
    assert.equal(code, 1);
    assert.equal(called, false);
  });

  it("succeeds without a write when there is nothing to record", async () => {
    const code = await main({
      env: { ...BASE, IOS_UPLOADED: "true", IOS_VERSION: "0.15.0", IOS_BUILD: "27" },
      fetchImpl: async () => assert.fail("no write expected"),
      ...quiet,
    });
    assert.equal(code, 0);
  });

  it("passes with a warning when a build number is missing", async () => {
    const logs = [];
    const code = await main({
      env: { ...env, ANDROID_BUILD: "" },
      fetchImpl: async () => new Response(null, { status: 201 }),
      ...quiet,
      log: (l) => logs.push(l),
    });
    assert.equal(code, 0);
    assert.ok(logs.some((l) => l.startsWith("::warning::")));
  });
});
