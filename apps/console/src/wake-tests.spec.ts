import { afterEach, describe, expect, it } from "vitest";

import { checkIn } from "./agent-door.js";
import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { createQueue } from "./queue.js";
import { accountNeeds, AFTER_RESET_MINUTES, BUILD_HOLD_MINUTES, createStarts, flaggedAccounts, nextTest, nextTestWords, PROMPT_VERSION, RETEST_HOURS, ROOM_RETEST_HOURS, sealKey, SILENT_MINUTES, testDue, WAKE_TEST_HOURS, WAKE_TEST_MINUTES, type Fire, type Fired } from "./starts.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, signedIn, testDatabase } from "./testing/harness.js";
import { dueTests, sendDueTests } from "./wake-tests.js";

/**
 * The console tests a silent account by itself (#7347): when, how often, and what its test's check-in sets going. Anthropic is
 * never called: `fire` is a stand-in.
 */

const NOON = new Date("2026-12-07T17:00:00Z");
const minutes = (count: number, from = NOON) => new Date(from.getTime() + count * 60_000);

describe("when the console tests an account (`nextTest`)", () => {
  const silent = { ready: true, silentSince: minutes(-15), refusedFor: null, limitUntil: null, lastTestAt: null, testOut: false, buildUntakenAt: null };

  it("tests a silent account at once, then every WAKE_TEST_MINUTES while it stays silent", () => {
    expect(nextTest(silent)).toEqual(minutes(-15));
    expect(testDue(silent, NOON)).toBe(true);
    // A test that went out and failed (Anthropic refused it): the next goes WAKE_TEST_MINUTES after it.
    const tried = { ...silent, lastTestAt: minutes(-10) };
    expect(nextTest(tried)).toEqual(minutes(WAKE_TEST_MINUTES - 10));
    expect(testDue(tried, NOON)).toBe(false);
    expect(testDue(tried, minutes(WAKE_TEST_MINUTES - 10))).toBe(true);
  });

  it("waits on a test that may still check in, as long as a 5-hour window can hold it paused (RETEST_HOURS)", () => {
    const out = { ...silent, lastTestAt: minutes(-60), testOut: true };
    expect(nextTest(out)).toEqual(minutes(RETEST_HOURS * 60 - 60));
    expect(testDue(out, minutes(4 * 60))).toBe(false);
    expect(testDue(out, minutes(RETEST_HOURS * 60 - 60))).toBe(true);
    // A known limit that lifts later holds it past that, for the paused test to check in first.
    expect(nextTest({ ...out, limitUntil: minutes(8 * 60) })).toEqual(minutes(8 * 60 + WAKE_TEST_MINUTES));
  });

  it("lets the account's own meter say what became of an untaken test (#7467)", () => {
    // Shawn, 2026-12-08: test 506 went at 22:37Z and sat untaken; without a reading the console waits on it WAKE_TEST_HOURS.
    const out = { ...silent, lastTestAt: minutes(-60), testOut: true };
    expect(nextTest({ ...out, meterRead: false })).toEqual(minutes(RETEST_HOURS * 60 - 60));
    // A fresh reading with room: nothing is paused at a limit, so the test was lost and the next goes ROOM_RETEST_HOURS after it.
    expect(nextTest({ ...out, meterRead: true, meterFullUntil: null })).toEqual(minutes(ROOM_RETEST_HOURS * 60 - 60));
    expect(testDue({ ...out, meterRead: true, meterFullUntil: null }, minutes(ROOM_RETEST_HOURS * 60 - 60))).toBe(true);
    expect(testDue({ ...out, meterRead: true, meterFullUntil: null }, NOON)).toBe(false);
    const lost = { ...out, lastTestAt: minutes(-6 * 60), meterRead: true, meterFullUntil: null };
    expect(testDue(lost, NOON)).toBe(true);
    // Near full until a reset: the test may be paused there, so the next waits WAKE_TEST_MINUTES past the reset for it.
    expect(nextTest({ ...out, meterRead: true, meterFullUntil: minutes(300) })).toEqual(minutes(300 + WAKE_TEST_MINUTES));
    // A hold that lifted long ago changes nothing.
    expect(nextTest({ ...lost, meterFullUntil: minutes(-5 * 60) })).toEqual(minutes(ROOM_RETEST_HOURS * 60 - 6 * 60));
    // With no test out, the meter changes nothing: a quiet account is tested at once, as before.
    expect(nextTest({ ...silent, meterRead: true, meterFullUntil: minutes(300) })).toEqual(minutes(-15));
  });

  it("tests a limited account once, AFTER_RESET_MINUTES after its known reset, and not before", () => {
    const limited = { ...silent, limitUntil: minutes(90) };
    expect(nextTest(limited)).toEqual(minutes(90 + AFTER_RESET_MINUTES));
    expect(testDue(limited, minutes(90))).toBe(false);
    expect(testDue(limited, minutes(90 + AFTER_RESET_MINUTES))).toBe(true);
    // A test that failed before the reset does not move it, and the 30 minutes do not apply to the test at the reset.
    expect(nextTest({ ...limited, lastTestAt: minutes(80) })).toEqual(minutes(90 + AFTER_RESET_MINUTES));
    // Once a test went after the reset, the usual WAKE_TEST_MINUTES follow.
    expect(nextTest({ ...limited, lastTestAt: minutes(95) })).toEqual(minutes(95 + WAKE_TEST_MINUTES));
  });

  it("never tests an account that is not silent, has no address, or refuses starts until its token is stored again", () => {
    expect(nextTest({ ...silent, silentSince: null })).toBeNull();
    expect(nextTest({ ...silent, ready: false })).toBeNull();
    expect(testDue({ ...silent, ready: false }, NOON)).toBe(false);
    expect(nextTest({ ...silent, refusedFor: "http_401" })).toBeNull();
  });

  it("waits past a build no session took, so the test's check-in cannot keep it from being given back", () => {
    const build = { ...silent, buildUntakenAt: minutes(-12) };
    expect(nextTest(build)).toEqual(minutes(BUILD_HOLD_MINUTES - 12));
    expect(testDue(build, NOON)).toBe(false);
    expect(testDue(build, minutes(BUILD_HOLD_MINUTES - 12))).toBe(true);
  });

  it("says when it tries again, on the silent flag", () => {
    expect(nextTestWords(null, NOON)).toBe("");
    expect(nextTestWords("waiting", NOON)).toBe("A test start went to it, and checks in once the account is back.");
    expect(nextTestWords(minutes(-1), NOON)).toBe("The console sends it a test within 5 minutes.");
    // With the date: a reset can be days away.
    expect(nextTestWords(minutes(52), NOON)).toBe("The console tests it again on Dec 7, 12:52.");
    expect(nextTestWords(minutes(2 * 24 * 60), NOON)).toBe("The console tests it again on Dec 9, 12:00.");
    const flagged = { label: "Account A", ready: true, signedIn: true, refusedFor: null, silentSince: minutes(-15), promptVersion: PROMPT_VERSION };
    expect(accountNeeds(flagged, { at: NOON, facts: { limitUntil: null, lastTestAt: minutes(-8), testOut: false, buildUntakenAt: null } })?.words).toMatch(
      /^Account A has not picked up a start since .+\. The console tests it again on Dec 7, 12:22\. Open its scheduled task\.$/,
    );
    // Without the test facts, the flag reads as before.
    expect(accountNeeds(flagged)?.words).toMatch(/^Account A has not picked up a start since .+\. Open its scheduled task\.$/);
  });
});

describe("the console's test of a silent account (#7347)", () => {
  const open: Db[] = [];
  afterEach(async () => {
    await Promise.all(open.splice(0).map((db) => db.close()));
  });

  const owner = { githubId: OWNER.id, login: OWNER.login };
  const LABEL = "Account A";

  async function setUp(answer: () => Fired = () => ({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" })) {
    const db = await testDatabase();
    open.push(db);
    await storeItems(db, [issue(1), issue(2)], NOON);
    let clock = NOON;
    const fired: string[] = [];
    const fire: Fire = (_url, _token, text) => {
      fired.push(text);
      return Promise.resolve(answer());
    };
    const starts = createStarts({ db, fire, key: () => sealKey("a secret only the machine holds"), now: () => clock, hub: false });
    const { rows } = await db.query<{ id: string | number }>(
      "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
      [OWNER.id, OWNER.login, LABEL, NOON],
    );
    const connection = Number(rows[0]?.id);
    await signedIn(db, connection);
    await starts.setAddress(owner, LABEL, "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire", "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = $2", [NOON, PROMPT_VERSION]);
    // A plan the account never picked up, made before it hit its limit: the account is silent.
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values ($1, $2, $3, 'plan', 1, $1, $2, 'started', $4)",
      [OWNER.id, OWNER.login, LABEL, minutes(-(SILENT_MINUTES + 5))],
    );
    const queue = createQueue({ db, starts, now: () => clock, hub: false });
    const lines: string[] = [];
    const tick = () => sendDueTests({ db, starts, now: clock, log: (line) => lines.push(line) });
    const later = (count: number) => {
      clock = minutes(count, clock);
    };
    return { db, starts, queue, fired, connection, tick, later, lines, now: () => clock };
  }

  it("sends one test, which wakes the account and lets the queue start what waits", async () => {
    const { db, starts, queue, fired, connection, tick, later, lines, now } = await setUp();
    // A plan asked for while the account is silent waits in the queue.
    const placed = await queue.add({ kind: "plan", issue: 2, account: null, by: owner });
    expect(placed.state).toBe("waiting");
    expect(fired).toHaveLength(0);

    // The tick sends exactly one test, in the account, as its own person, and an audit row says the console sent it.
    const [test] = await tick();
    expect(test).toBeDefined();
    expect(fired).toHaveLength(1);
    expect(JSON.parse(fired[0] ?? "{}")).toMatchObject({ kind: "test", account: LABEL, started_by: OWNER.login, issue: null });
    expect(lines.map((line) => JSON.parse(line) as { event: string })).toEqual([expect.objectContaining({ event: "wake_test_sent", start: test, account: LABEL })]);
    const { rows: audited } = await db.query<{ actor_login: string; detail: { by_console: boolean } }>("select actor_login, detail from console.audit_log where action = 'agent_started'");
    expect(audited).toEqual([{ actor_login: OWNER.login, detail: expect.objectContaining({ start: test, kind: "test", by_console: true }) }]);

    // While that test may still check in, later ticks send no other, until RETEST_HOURS after it.
    later(WAKE_TEST_MINUTES + 1);
    expect(await tick()).toEqual([]);
    expect((await starts.accounts())[0]?.testOut).toBe(true);
    later(60);
    expect(await tick()).toEqual([]);
    expect(fired).toHaveLength(1);

    // The account comes back: the test's session reads its steps and checks in. The account is no longer silent.
    // The Inbox's flag says a test is out, and the account is still silent while its session has not checked in.
    expect((await flaggedAccounts(db, OWNER.id, now()))[0]?.flag.words).toContain("The console tests it again on");
    await db.query("insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at) values ('mcp-test', $1, 'claude', $2, $2)", [connection, now()]);
    expect((await starts.accounts())[0]?.silentSince).not.toBeNull();
    await starts.steps(test ?? 0, { githubId: OWNER.id, label: LABEL }, "mcp-test", PROMPT_VERSION);
    await checkIn(db, "mcp-test", { state: "done", issue: null, branch: null, sessionLink: null }, now());
    expect((await starts.accounts())[0]).toMatchObject({ silentSince: null, testOut: false });

    // The queue's next pass (nudged by that check-in) starts the waiting plan, and no further test goes.
    await queue.runOnce();
    expect(fired).toHaveLength(2);
    expect(JSON.parse(fired[1] ?? "{}")).toMatchObject({ kind: "plan", issue: 2 });
    expect(await tick()).toEqual([]);
  });

  it("lets a fresh meter reading, not untaken starts, say whether the account is alive (#7467)", async () => {
    const { db, starts, fired, tick, later, now } = await setUp();
    const read = (full: Date | null) =>
      db.query(
        "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, $3, $4, $5::jsonb) " +
          "on conflict (github_id, label) do update set read_at = excluded.read_at, full_until = excluded.full_until, limits = excluded.limits",
        [OWNER.id, LABEL, now(), full, JSON.stringify([{ kind: "session", percent: full ? 100 : 20, resetsAt: full?.toISOString() ?? null, model: null }])],
      );
    const untaken = (ago: number) =>
      db.query(
        "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values ($1, $2, $3, 'plan', 2, $1, $2, 'started', $4)",
        [OWNER.id, OWNER.login, LABEL, minutes(-ago, now())],
      );
    // No reading yet: the untaken plan is all the console has, so it tests the account.
    expect(await tick()).toHaveLength(1);
    // Out by its own meter until a reset: the untaken plan and test are paused there, not lost. Nothing is silent and no test goes.
    later(ROOM_RETEST_HOURS * 60);
    const reset = minutes(60, now());
    await read(reset);
    expect((await starts.accounts())[0]).toMatchObject({ silentSince: null, meterRead: true, meterFullUntil: reset });
    expect(await tick()).toEqual([]);
    expect((await flaggedAccounts(db, OWNER.id, now())).map((one) => one.flag.words).join(" ")).not.toContain("not picking up");
    // The reset passed and the meter has room: two untaken starts may only be slow, so the account is open to starts again.
    later(60 + WAKE_TEST_MINUTES);
    await read(null);
    expect((await starts.accounts())[0]).toMatchObject({ silentSince: null, meterRead: true, meterFullUntil: null });
    expect(await tick()).toEqual([]);
    // A third untaken start with room to spare means its start address is broken: silent again, and tested.
    await untaken(SILENT_MINUTES + 1);
    expect((await starts.accounts())[0]?.silentSince).not.toBeNull();
    // A reading that is no longer fresh says nothing: the untaken starts alone decide, as before the meter.
    later(ROOM_RETEST_HOURS * 60);
    expect((await starts.accounts())[0]).toMatchObject({ meterRead: false });
    expect((await starts.accounts())[0]?.silentSince).not.toBeNull();
    expect(fired.length).toBeGreaterThanOrEqual(1);
  });

  it("tries again WAKE_TEST_MINUTES after a test Anthropic refused", async () => {
    const { fired, tick, later, lines } = await setUp(() => ({ ok: false, reason: "http_429" }));
    expect(await tick()).toEqual([]);
    expect(fired).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ event: "wake_test_failed", reason: "http_429" });
    later(WAKE_TEST_MINUTES - 1);
    expect(await tick()).toEqual([]);
    expect(fired).toHaveLength(1);
    later(1);
    await tick();
    expect(fired).toHaveLength(2);
  });

  it("tests again RETEST_HOURS after an untaken test (Shawn, 2026-12-08), and the silence lapses a day after the last", async () => {
    const { starts, fired, tick, later } = await setUp();
    expect(await tick()).toHaveLength(1);
    later(RETEST_HOURS * 60 - 1);
    expect(await tick()).toEqual([]);
    expect((await starts.accounts())[0]).toMatchObject({ testOut: true });
    later(1);
    expect(await tick()).toHaveLength(1);
    expect(fired).toHaveLength(2);
    // Every RETEST_HOURS while nothing checks in; a day after the last test, the silence lapses and none goes.
    for (let i = 0; i < 3; i++) {
      later(RETEST_HOURS * 60);
      await tick();
    }
    expect(fired).toHaveLength(5);
    later(WAKE_TEST_HOURS * 60 + 1);
    expect((await starts.accounts())[0]).toMatchObject({ silentSince: null, testOut: false });
    expect(await tick()).toEqual([]);
    expect(fired).toHaveLength(5);
  });

  it("skips a person no longer on the allowlist", async () => {
    const { db, starts, fired } = await setUp();
    expect(await sendDueTests({ db, starts, now: NOON, allowed: () => false, log: () => undefined })).toEqual([]);
    expect(fired).toHaveLength(0);
  });

  it("waits for a known reset, then tests once", async () => {
    const { db, fired, tick, later, starts } = await setUp();
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login, by_agent) values ($1, $2, $3, $4, $5, true)", [
      OWNER.id,
      LABEL,
      minutes(-20),
      minutes(60),
      OWNER.login,
    ]);
    expect(await tick()).toEqual([]);
    later(60 + AFTER_RESET_MINUTES - 1);
    expect(await tick()).toEqual([]);
    later(1);
    expect(await tick()).toHaveLength(1);
    expect(fired).toHaveLength(1);
    // The test made at the reset is waited on: no second one goes WAKE_TEST_MINUTES later.
    later(WAKE_TEST_MINUTES + 1);
    expect(dueTests(await starts.accounts(), minutes(WAKE_TEST_MINUTES + 1, minutes(60 + AFTER_RESET_MINUTES)))).toEqual([]);
    expect(fired).toHaveLength(1);
  });

  it("leaves an account that picks up its starts alone", async () => {
    const { db, fired, tick, connection } = await setUp();
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, state, checked_in_at) values ('mcp-1', $1, 'claude', $2, $2, 'done', $2)",
      [connection, NOON],
    );
    expect(await tick()).toEqual([]);
    expect(fired).toHaveLength(0);
  });
});
