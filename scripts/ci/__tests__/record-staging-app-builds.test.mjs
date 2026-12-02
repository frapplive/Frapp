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
    const { rows, problems } = rowsFor({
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
    const { rows, lines, problems } = rowsFor({
      ...BASE,
      IOS_UPLOADED: "true",
      IOS_VERSION: "0.15.0",
      IOS_BUILD: "27",
    });
    assert.deepEqual(rows, []);
    assert.deepEqual(problems, []);
    assert.match(lines[0], /#6622/);
  });

  it("records nothing for an upload that didn't finish", () => {
    const { rows, problems } = rowsFor({ ...BASE, ANDROID_UPLOADED: "false", ANDROID_VERSION: "0.15.0", ANDROID_BUILD: "31" });
    assert.deepEqual(rows, []);
    assert.deepEqual(problems, []);
  });

  it("reports a finished upload whose build number wasn't read", () => {
    const { rows, problems } = rowsFor({ ...BASE, ANDROID_UPLOADED: "true", ANDROID_VERSION: "0.15.0", ANDROID_BUILD: "" });
    assert.deepEqual(rows, []);
    assert.equal(problems.length, 1);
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
  const env = { ...BASE, ANDROID_UPLOADED: "true", ANDROID_VERSION: "0.15.0", ANDROID_BUILD: "31" };

  it("upserts on (platform, build) with the service key", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      return new Response(null, { status: 201 });
    };
    const code = await main({ env, fetchImpl, write: () => {}, log: () => {}, stagingRef: REF });
    assert.equal(code, 0);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `https://${REF}.supabase.co/rest/v1/staging_app_builds?on_conflict=platform,build`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.apikey, "service-key");
    assert.match(calls[0].init.headers.Prefer, /resolution=merge-duplicates/);
    assert.deepEqual(JSON.parse(calls[0].init.body), [
      { platform: "android", build: 31, version: "0.15.0", runtime: RUNTIME, sha: SHA },
    ]);
  });

  it("fails the step when the write is refused", async () => {
    const fetchImpl = async () => new Response('{"message":"relation does not exist"}', { status: 404 });
    const logs = [];
    const code = await main({ env, fetchImpl, write: () => {}, log: (l) => logs.push(l), stagingRef: REF });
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
      write: () => {},
      log: () => {},
      stagingRef: REF,
    });
    assert.equal(code, 1);
    assert.equal(called, false);
  });

  it("succeeds without a write when nothing is installable", async () => {
    const code = await main({
      env: { ...BASE, IOS_UPLOADED: "true", IOS_VERSION: "0.15.0", IOS_BUILD: "27" },
      fetchImpl: async () => assert.fail("no write expected"),
      write: () => {},
      log: () => {},
      stagingRef: REF,
    });
    assert.equal(code, 0);
  });
});
