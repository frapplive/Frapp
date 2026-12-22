// api-watch.mjs (#7641): watch a new API revision once it takes traffic, and
// move traffic back to the last proven one by itself when it fails. These pin
// the verdicts: two failed rounds in a row or a new Sentry issue roll back; a
// lost traffic split ends the watch without touching anything; a refused
// rollback is a person's; a clean watch moves the known-good tag, never while
// a deploy is mid-check.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  FAILED_ROUNDS_TO_ROLL_BACK,
  PASSING_VERDICTS,
  VERDICTS,
  findWatchTarget,
  judgeRound,
  readNewIssues,
  retagTraffic,
  rollbackTraffic,
  sentryReleaseUrl,
  summarize,
  watchRevision,
} from "../api-watch.mjs";
import { CANDIDATE_TAG, KNOWN_GOOD_TAG, REVISION } from "../deploy-cloud-run.mjs";

const NEW = "frapp-api-bbbbbbb-new";
const OLD = "frapp-api-aaaaaaa-old";
const SHA = "b".repeat(40);

/** A service whose traffic, as written and as observed, is `targets`. */
const service = (targets, etag = '"e1"') => ({
  etag,
  traffic: targets,
  trafficStatuses: targets.map((t) => ({ ...t })),
});
const watched = (etag) =>
  service(
    [
      { type: REVISION, revision: NEW, percent: 100 },
      { type: REVISION, revision: OLD, tag: KNOWN_GOOD_TAG },
    ],
    etag,
  );

/** A clock that only moves when the watch sleeps. */
function fakeClock() {
  let t = 1_700_000_000_000;
  return { now: () => t, sleep: async (ms) => void (t += ms) };
}

const quiet = { log() {} };
const pass = { ok: true, failures: [] };
const failing = (why = "client policy: HTTP 500") => ({ ok: false, failures: [why] });

/**
 * Run a watch over a script of rounds. `services` is read in order (the last
 * repeats); `probes` and `sentry` likewise.
 */
async function run({ services = [watched()], probes = [pass], sentry = [{ count: 0 }], write = async () => {}, minutes = 3, ...rest } = {}) {
  const writes = [];
  let s = 0;
  let p = 0;
  let q = 0;
  const pick = (list, i) => list[Math.min(i, list.length - 1)];
  const result = await watchRevision({
    revision: NEW,
    minutes,
    intervalMs: 60_000,
    readService: async () => {
      const next = pick(services, s++);
      if (next instanceof Error) throw next;
      return next;
    },
    probe: async () => pick(probes, p++),
    readSentry: async () => pick(sentry, q++),
    writeTraffic: async (w) => {
      writes.push(w);
      await write(w);
    },
    clock: fakeClock(),
    logger: quiet,
    tagMoveWaitMs: 60_000,
    tagMovePollMs: 20_000,
    ...rest,
  });
  return { result, writes };
}

describe("judgeRound", () => {
  it("rolls back on the second failed round in a row, not the first", () => {
    assert.equal(FAILED_ROUNDS_TO_ROLL_BACK, 2);
    const first = judgeRound({ probe: failing(), sentry: { count: 0 }, baseline: { count: 0 }, failedRounds: 0 });
    assert.deepEqual(first, { failedRounds: 1, rollBackBecause: null });
    const second = judgeRound({ probe: failing(), sentry: { count: 0 }, baseline: { count: 0 }, failedRounds: 1 });
    assert.match(second.rollBackBecause, /2 probe rounds in a row failed: client policy: HTTP 500/);
  });

  it("forgives a failed round followed by a passing one", () => {
    assert.deepEqual(judgeRound({ probe: pass, sentry: { count: 0 }, baseline: { count: 0 }, failedRounds: 1 }), {
      failedRounds: 0,
      rollBackBecause: null,
    });
  });

  it("rolls back on a new Sentry issue first seen on the release", () => {
    const judged = judgeRound({ probe: pass, sentry: { count: 4 }, baseline: { count: 3 }, failedRounds: 0 });
    assert.match(judged.rollBackBecause, /Sentry saw 1 new issue first seen on this release during the watch \(3 → 4\)/);
  });

  it("never rolls back on a Sentry answer it can't judge", () => {
    for (const [baseline, sentry] of [
      [{ count: null, note: "unverifiable: HTTP 403" }, { count: 9 }],
      [{ count: 0 }, { count: null, note: "unverifiable: HTTP 500" }],
    ]) {
      assert.equal(judgeRound({ probe: pass, sentry, baseline, failedRounds: 0 }).rollBackBecause, null);
    }
  });
});

describe("watchRevision", () => {
  it("passes a revision whose every round passes, and moves known-good to it", async () => {
    const { result, writes } = await run();
    assert.equal(result.verdict, "clean");
    // Rounds at 0, 1, 2 and 3 minutes: the whole watch.
    assert.equal(result.rounds.length, 4);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].etag, '"e1"');
    assert.deepEqual(writes[0].traffic, [{ type: REVISION, revision: NEW, percent: 100, tag: KNOWN_GOOD_TAG }]);
    assert.match(result.reason, /known-good moved to frapp-api-bbbbbbb-new/);
  });

  it("rolls back to known-good after two failed rounds in a row, with that round's etag", async () => {
    const { result, writes } = await run({ services: [watched('"e1"'), watched('"e2"')], probes: [failing(), failing()] });
    assert.equal(result.verdict, "rolled-back");
    assert.equal(result.rolledBackTo, OLD);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].etag, '"e2"');
    assert.deepEqual(writes[0].traffic, [{ type: REVISION, revision: OLD, percent: 100, tag: KNOWN_GOOD_TAG }]);
    assert.match(result.reason, /2 probe rounds in a row failed/);
  });

  it("does not call a revision clean on a failed last round: one more round settles it", async () => {
    const { result } = await run({ minutes: 1, probes: [pass, failing(), pass] });
    assert.equal(result.verdict, "clean");
    assert.equal(result.rounds.length, 3);
    const rolled = await run({ minutes: 1, probes: [pass, failing(), failing()] });
    assert.equal(rolled.result.verdict, "rolled-back");
  });

  it("rolls back on a Sentry rise above the count it began with", async () => {
    const { result } = await run({ sentry: [{ count: 2 }, { count: 2 }, { count: 3 }] });
    assert.equal(result.verdict, "rolled-back");
    assert.match(result.reason, /2 → 3/);
  });

  it("ends superseded, writing nothing, when a newer revision takes the traffic", async () => {
    const newer = service([
      { type: REVISION, revision: "frapp-api-ccccccc-newer", percent: 100 },
      { type: REVISION, revision: OLD, tag: KNOWN_GOOD_TAG },
    ]);
    const { result, writes } = await run({ services: [watched(), newer], probes: [failing()] });
    assert.equal(result.verdict, "superseded");
    assert.equal(writes.length, 0);
  });

  it("ends moved-by-hand when traffic went back to known-good", async () => {
    const back = service([{ type: REVISION, revision: OLD, percent: 100, tag: KNOWN_GOOD_TAG }, { type: REVISION, revision: NEW }]);
    const { result, writes } = await run({ services: [watched(), back] });
    assert.equal(result.verdict, "moved-by-hand");
    assert.equal(writes.length, 0);
  });

  it("leaves a refused rollback to a person when the revision still serves", async () => {
    const { result } = await run({
      probes: [failing(), failing()],
      write: async () => {
        throw new Error("Cloud Run answered HTTP 409: etag mismatch");
      },
    });
    assert.equal(result.verdict, "not-rolled-back");
    assert.match(result.reason, /refused \(Cloud Run answered HTTP 409: etag mismatch\): the service changed under the watch/);
  });

  it("calls a refused rollback superseded when a newer deploy took the traffic first", async () => {
    const newer = service([{ type: REVISION, revision: "frapp-api-ccccccc-newer", percent: 100 }, { type: REVISION, revision: OLD, tag: KNOWN_GOOD_TAG }]);
    const { result } = await run({
      services: [watched(), watched(), newer],
      probes: [failing(), failing()],
      write: async () => {
        throw new Error("HTTP 409");
      },
    });
    assert.equal(result.verdict, "superseded");
    assert.match(result.reason, /before the rollback landed/);
  });

  it("does not roll back with nowhere to go", async () => {
    const alone = service([{ type: REVISION, revision: NEW, percent: 100 }]);
    const { result, writes } = await run({ services: [alone], probes: [failing(), failing()] });
    assert.equal(result.verdict, "not-rolled-back");
    assert.equal(writes.length, 0);
    assert.match(result.reason, /no proven revision to move back to/);
  });

  it("drops a deploy's candidate tag in a rollback, so no unproven revision answers on the candidate host", async () => {
    assert.deepEqual(rollbackTraffic(OLD), [{ type: REVISION, revision: OLD, percent: 100, tag: KNOWN_GOOD_TAG }]);
    const midDeploy = service([
      { type: REVISION, revision: NEW, percent: 100 },
      { type: REVISION, revision: OLD, tag: KNOWN_GOOD_TAG },
      { type: REVISION, revision: "frapp-api-ccccccc-next", tag: CANDIDATE_TAG },
    ]);
    const { writes } = await run({ services: [midDeploy], probes: [failing(), failing()] });
    assert.ok(writes[0].traffic.every((t) => t.tag !== CANDIDATE_TAG));
  });

  it("does not roll a revision back onto itself when it already carries known-good", async () => {
    const self = service([{ type: REVISION, revision: NEW, percent: 100, tag: KNOWN_GOOD_TAG }, { type: REVISION, revision: OLD }]);
    const { result, writes } = await run({ services: [self], probes: [failing(), failing()] });
    assert.equal(result.verdict, "not-rolled-back");
    assert.equal(writes.length, 0);
  });

  it("waits for a deploy's candidate check before moving the tag, then gives up and says so", async () => {
    const midDeploy = service([
      { type: REVISION, revision: NEW, percent: 100 },
      { type: REVISION, revision: OLD, tag: KNOWN_GOOD_TAG },
      { type: REVISION, revision: "frapp-api-ccccccc-next", tag: CANDIDATE_TAG },
    ]);
    const { result, writes } = await run({ minutes: 1, services: [watched(), watched(), midDeploy] });
    assert.equal(result.verdict, "clean");
    assert.equal(writes.length, 0);
    assert.match(result.reason, /known-good was NOT moved \(a deploy is checking frapp-api-ccccccc-next/);
  });

  it("counts only failed reads in a row: three scattered ones don't stop it", async () => {
    const e = () => new Error("blip");
    const { result } = await run({ minutes: 6, services: [watched(), e(), watched(), e(), watched(), e(), watched()] });
    assert.equal(result.verdict, "clean");
  });

  it("never ends a watch on rounds whose read failed: it reads on past the deadline", async () => {
    const { result } = await run({ minutes: 1, services: [watched(), new Error("x"), new Error("y"), watched()], probes: [pass, failing(), pass] });
    // Round 1 at 0, two failed reads at 1 and 2 minutes (past the deadline),
    // then a round that probes and fails, then one more that settles it.
    assert.equal(result.rounds.length, 3);
    assert.equal(result.rounds[1].ok, false);
    assert.equal(result.verdict, "clean");
  });

  it("tolerates a failed read of the service, and stops after three in a row", async () => {
    const blip = await run({ services: [watched(), new Error("socket hang up"), watched()] });
    assert.equal(blip.result.verdict, "clean");
    const down = await run({ services: [new Error("a"), new Error("b"), new Error("c")] });
    assert.equal(down.result.verdict, "error");
    assert.match(down.result.reason, /could not be read 3 times in a row/);
  });
});

describe("retagTraffic", () => {
  it("moves the tag onto the revision's own target and drops the empty one it leaves", () => {
    assert.deepEqual(retagTraffic(watched(), KNOWN_GOOD_TAG, NEW), [{ type: REVISION, revision: NEW, percent: 100, tag: KNOWN_GOOD_TAG }]);
  });

  it("adds a 0% target when the revision no longer serves, leaving other targets alone", () => {
    const now = service([
      { type: REVISION, revision: "frapp-api-ccccccc-newer", percent: 100 },
      { type: REVISION, revision: OLD, tag: KNOWN_GOOD_TAG },
    ]);
    assert.deepEqual(retagTraffic(now, KNOWN_GOOD_TAG, NEW), [
      { type: REVISION, revision: "frapp-api-ccccccc-newer", percent: 100 },
      { type: REVISION, revision: NEW, percent: 0, tag: KNOWN_GOOD_TAG },
    ]);
  });
});

describe("findWatchTarget", () => {
  const readCommit = async () => SHA;
  it("watches the revision taking all traffic when it runs this commit", async () => {
    assert.deepEqual(await findWatchTarget({ service: watched(), sha: SHA, readCommit }), { revision: NEW });
  });

  it("watches nothing when the service serves another commit, a split, or an already proven revision", async () => {
    const other = await findWatchTarget({ service: watched(), sha: "c".repeat(40), readCommit });
    assert.match(other.reason, /this run moved no API traffic/);
    const split = service([
      { type: REVISION, revision: NEW, percent: 50 },
      { type: REVISION, revision: OLD, percent: 50 },
    ]);
    assert.match((await findWatchTarget({ service: split, sha: SHA, readCommit })).reason, /no single revision takes all traffic/);
    const proven = service([{ type: REVISION, revision: NEW, percent: 100, tag: KNOWN_GOOD_TAG }]);
    assert.match((await findWatchTarget({ service: proven, sha: SHA, readCommit })).reason, /already finished a clean watch/);
  });
});

describe("readNewIssues", () => {
  const answer = (status, body) => async () => new Response(JSON.stringify(body), { status });
  // The web app reports under the same commit, so the release's own total counts its issues too.
  const release = (newGroups) => [
    { version: SHA, newGroups: 9, projects: [{ slug: "frapp-web", newGroups: 7 }, { slug: "frapp-api", newGroups }] },
  ];
  it("reads the API project's count, for the environment being watched", async () => {
    assert.equal(
      sentryReleaseUrl({ release: SHA, environment: "production" }),
      `https://sentry.io/api/0/organizations/frapp-live/releases/?projectSlug=frapp-api&environment=production&query=${SHA}`,
    );
    const asked = [];
    const fetchImpl = async (url) => (asked.push(String(url)), Response.json(release(2)));
    assert.deepEqual(await readNewIssues({ token: "t", sha: SHA, environment: "production", fetchImpl }), { count: 2 });
    assert.match(asked[0], /environment=production/);
  });
  it("is unverifiable, not zero, when nobody says which environment", async () => {
    const got = await readNewIssues({ token: "t", sha: SHA, fetchImpl: answer(200, []) });
    assert.equal(got.count, null);
    assert.match(got.note, /no environment/);
  });

  it("counts a release Sentry has no event for yet as zero", async () => {
    assert.equal((await readNewIssues({ token: "t", sha: SHA, environment: "staging", fetchImpl: answer(200, []) })).count, 0);
  });

  it("is unverifiable, never a number, on anything else", async () => {
    for (const fetchImpl of [answer(403, {}), answer(404, {}), answer(200, { version: SHA }), answer(200, release(undefined)), async () => Promise.reject(new Error("down"))]) {
      const read = await readNewIssues({ token: "t", sha: SHA, environment: "staging", fetchImpl });
      assert.equal(read.count, null);
      assert.match(read.note, /^unverifiable/);
    }
    assert.match((await readNewIssues({ token: "", sha: SHA })).note, /no SENTRY_AUTH_TOKEN/);
  });
});

describe("the report", () => {
  it("passes only the verdicts that leave nothing for a person", () => {
    assert.deepEqual([...PASSING_VERDICTS].sort(), ["clean", "moved-by-hand", "nothing-to-watch", "superseded"]);
    for (const verdict of VERDICTS) assert.match(verdict, /^[a-z-]+$/, "a bare word, so no masked value can ride on it");
  });

  it("says what it watched, for how long, and why", async () => {
    const { result } = await run({ probes: [failing(), failing()] });
    const text = summarize(result, { label: "frapp-api-staging" });
    assert.match(text, /API watch — `rolled-back`/);
    assert.match(text, /Watched \*\*frapp-api-bbbbbbb-new\*\* for up to 3 minutes/);
    assert.match(text, /\| 2 \| 1m00s \| failed: client policy: HTTP 500 \| 0 \|/);
    assert.match(text, /What it can't see/);
  });
});
