import { afterEach, describe, expect, it } from "vitest";

import { CliProblem, type Cli, type MeterLimit } from "./claude-cli.js";
import type { Db } from "./db.js";
import { BACK_OFF_MS, fullUntil, HISTORY_DAYS, HISTORY_EVERY_MS, HOLD_UNKNOWN_MS, METER_EVERY_MS, meterHistory, outUntil, readMeters, sameReads, type MeterRead } from "./meter.js";
import { DEFAULT_METER_STOPS, setMeterStops } from "./settings.js";
import { OWNER, testDatabase } from "./testing/harness.js";
import { markLimit } from "./usage.js";

const NOW = new Date("2026-12-09T02:40:00Z");
const ADMIN = { githubId: 1, label: "Frapp Devs Admin" };
const BURNER = { githubId: 1, label: "Burner Account" };
const SHAWN = { githubId: 2, label: "Shawn" };
const OTHER = { githubId: 3, label: "Other" };
const WEEK_RESET = "2026-12-11T22:59:59.974913+00:00";
const SESSION_RESET = "2026-12-09T07:09:59.974896+00:00";

const limit = (kind: string, percent: number, resetsAt: string | null = null, model: string | null = null): MeterLimit => ({ kind, percent, resetsAt, model });

/** A CLI whose meter answers what each account is given; an account given nothing has no sign-in. */
const fakeCli = (meters: Map<string, MeterLimit[] | Error>, installed = true, signedOut: ReadonlySet<string> = new Set(), renews = new Map<string, string>(), asked: string[] = []) =>
  ({
    installed: () => installed,
    signedIn: (account: { label: string }) => Promise.resolve(meters.has(account.label) && !signedOut.has(account.label)),
    async meter(account: { label: string }, onRenew?: (how: string) => void) {
      const said = meters.get(account.label);
      asked.push(account.label);
      if (renews.has(account.label)) onRenew?.(renews.get(account.label) as string);
      if (said instanceof Error) throw said;
      return said ?? null;
    },
  }) as unknown as Cli;

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const readings = async (db: Db) =>
  (await db.query<{ label: string; full_until: Date | null; limits: MeterLimit[] }>("select label, full_until, limits from console.account_meters order by label")).rows.map((row) => ({
    label: row.label,
    until: row.full_until ? new Date(row.full_until).toISOString() : null,
    kinds: row.limits.map((one) => one.kind),
  }));

describe("when an account is full, by its own meter (#7467)", () => {
  it("is full from the 5-hour stop line or the weekly one (95% each since pacing), until the latest of those resets", () => {
    const { session: SESSION_FULL, weekly: WEEKLY_FULL } = DEFAULT_METER_STOPS;
    expect([SESSION_FULL, WEEKLY_FULL]).toEqual([95, 95]);
    expect(fullUntil([limit("session", 8, SESSION_RESET), limit("weekly_all", 95, WEEK_RESET), limit("weekly_scoped", 49, WEEK_RESET, "fable")], NOW)?.toISOString()).toBe(new Date(WEEK_RESET).toISOString());
    // Admin at 93% of its week still takes new starts (Paul, 2026-12-09: stop at 95% weekly, 85% of the 5 hours).
    expect(fullUntil([limit("session", 8, SESSION_RESET), limit("weekly_all", 93, WEEK_RESET)], NOW)).toBeNull();
    // Other stop lines, as the owner may set them.
    expect(fullUntil([limit("session", 8, SESSION_RESET), limit("weekly_all", 93, WEEK_RESET)], NOW, { session: 85, weekly: 90 })?.toISOString()).toBe(new Date(WEEK_RESET).toISOString());
    expect(fullUntil([limit("session", SESSION_FULL, SESSION_RESET), limit("weekly_all", WEEKLY_FULL - 1, WEEK_RESET)], NOW)?.toISOString()).toBe(new Date(SESSION_RESET).toISOString());
    expect(fullUntil([limit("session", SESSION_FULL - 1, SESSION_RESET), limit("weekly_all", WEEKLY_FULL - 1, WEEK_RESET)], NOW)).toBeNull();
    // A model's own weekly limit never blocks: starts run on the default model.
    expect(fullUntil([limit("weekly_scoped", 100, WEEK_RESET, "fable")], NOW)).toBeNull();
    // A full window with no reset, or one already past, holds until the next read.
    expect(fullUntil([limit("session", 100, null)], NOW)?.getTime()).toBe(NOW.getTime() + HOLD_UNKNOWN_MS);
    expect(fullUntil([limit("session", 100, "2026-12-09T01:00:00Z")], NOW)?.getTime()).toBe(NOW.getTime() + HOLD_UNKNOWN_MS);
  });

  it("keeps each signed-in account's reading, leaves an account with no sign-in alone, and never touches a limit someone said", async () => {
    const db = await testDatabase();
    open.push(db);
    // Burner was marked by one of its agents until tomorrow: the meter says it has room, and the mark still stands.
    const tomorrow = new Date("2026-12-10T00:00:00Z");
    await markLimit(db, BURNER, { until: tomorrow, by: "burner-agent", byAgent: true }, NOW);
    const meters = new Map<string, MeterLimit[] | Error>([
      [ADMIN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 96, WEEK_RESET)]],
      [BURNER.label, [limit("session", 10, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]],
    ]);
    const read = await readMeters(db, fakeCli(meters), [ADMIN, BURNER, SHAWN], NOW);
    expect(read).toEqual([
      { account: ADMIN.label, state: "full", until: new Date(WEEK_RESET).toISOString(), session: 8, weekly: 96 },
      { account: BURNER.label, state: "room", session: 10, weekly: 20 },
    ]);
    expect(await readings(db)).toEqual([
      { label: BURNER.label, until: null, kinds: ["session", "weekly_all"] },
      { label: ADMIN.label, until: new Date(WEEK_RESET).toISOString(), kinds: ["session", "weekly_all"] },
    ]);
    const { rows } = await db.query<{ label: string; until: Date; set_by_login: string }>("select label, until, set_by_login from console.account_limits");
    expect(rows.map((row) => ({ label: row.label, until: new Date(row.until).toISOString(), by: row.set_by_login }))).toEqual([{ label: BURNER.label, until: tomorrow.toISOString(), by: "burner-agent" }]);

    // A later read replaces the reading: Admin's week reset.
    meters.set(ADMIN.label, [limit("session", 1, SESSION_RESET), limit("weekly_all", 0, WEEK_RESET)]);
    await readMeters(db, fakeCli(meters), [ADMIN], new Date(NOW.getTime() + METER_EVERY_MS));
    expect((await readings(db)).find((one) => one.label === ADMIN.label)?.until).toBeNull();
    // Rounds that say the same need no word on the pages.
    expect(sameReads(read, [...read])).toBe(true);
    expect(sameReads(read, read.slice(1))).toBe(false);
    // A hold with no reset time moves to the next read every round: that is no change either.
    const held = (at: Date): MeterRead[] => [{ account: ADMIN.label, state: "full", until: new Date(at.getTime() + METER_EVERY_MS).toISOString() }];
    expect(sameReads(held(NOW), held(new Date(NOW.getTime() + METER_EVERY_MS)))).toBe(true);
    expect(sameReads(held(NOW), [{ account: ADMIN.label, state: "full", until: WEEK_RESET }])).toBe(false);
    // A percent that moved is news to the rows, and so is any round with an account it could not read: that reading goes stale.
    expect(sameReads([{ account: ADMIN.label, state: "room", session: 8, weekly: 20 }], [{ account: ADMIN.label, state: "room", session: 40, weekly: 20 }])).toBe(false);
    const unread: MeterRead[] = [{ account: ADMIN.label, state: "unread", why: "403" }];
    expect(sameReads(unread, [...unread])).toBe(false);
  });

  it("drops a reading whose sign-in was removed while its meter was asked (Disconnect during a round)", async () => {
    const db = await testDatabase();
    open.push(db);
    const meters = new Map<string, MeterLimit[] | Error>([[ADMIN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]]]);
    await readMeters(db, fakeCli(meters), [ADMIN], NOW);
    expect(await readings(db)).toHaveLength(1);
    expect(await readMeters(db, fakeCli(meters, true, new Set([ADMIN.label])), [ADMIN], NOW)).toEqual([]);
    expect(await readings(db)).toEqual([]);
  });

  it("keeps a usage history: a row when a percent moved, one every HISTORY_EVERY_MS when none did, nothing past HISTORY_DAYS", async () => {
    const db = await testDatabase();
    open.push(db);
    const meters = new Map<string, MeterLimit[] | Error>([[SHAWN.label, [limit("session", 5, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]]]);
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
    // An old row from before the window is dropped by the next round.
    await db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) values ($1, $2, $3, 1, 1)", [SHAWN.githubId, SHAWN.label, new Date(NOW.getTime() - (HISTORY_DAYS + 1) * 86_400_000)]);
    await db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) values ($1, 'Gone', $2, 1, 1)", [SHAWN.githubId, new Date(NOW.getTime() - (HISTORY_DAYS + 1) * 86_400_000)]);
    await readMeters(db, fakeCli(meters), [SHAWN], at(0));
    await readMeters(db, fakeCli(meters), [SHAWN], at(1));
    meters.set(SHAWN.label, [limit("session", 40, SESSION_RESET), limit("weekly_all", 31.6, WEEK_RESET)]);
    await readMeters(db, fakeCli(meters), [SHAWN], at(2));
    await readMeters(db, fakeCli(meters), [SHAWN], at(3));
    await readMeters(db, fakeCli(meters), [SHAWN], at(3 + HISTORY_EVERY_MS / 60_000));
    expect((await meterHistory(db, SHAWN, at(60))).map((one) => [one.at.toISOString(), one.session, one.weekly])).toEqual([
      [at(0).toISOString(), 5, 20],
      [at(2).toISOString(), 40, 31],
      [at(3 + HISTORY_EVERY_MS / 60_000).toISOString(), 40, 31],
    ]);
    // Down, never up, like the bars; and an account that no longer reads loses its old rows too.
    expect((await db.query("select 1 from console.account_meter_readings where label = 'Gone'")).rows).toEqual([]);
  });

  it("calls an account out only at 100%, not at its stop line (#7467)", () => {
    expect(outUntil([limit("session", 90, SESSION_RESET), limit("weekly_all", 98, WEEK_RESET)], NOW)).toBeNull();
    expect(outUntil([limit("session", 100, SESSION_RESET), limit("weekly_all", 40, WEEK_RESET)], NOW)?.toISOString()).toBe(new Date(SESSION_RESET).toISOString());
  });

  it("reads each round with the stop lines the owner stored", async () => {
    const db = await testDatabase();
    open.push(db);
    const meters = new Map<string, MeterLimit[] | Error>([[ADMIN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 93, WEEK_RESET)]]]);
    expect(await readMeters(db, fakeCli(meters), [ADMIN], NOW)).toEqual([{ account: ADMIN.label, state: "room", session: 8, weekly: 93 }]);
    await setMeterStops(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { session: 85, weekly: 90 }, NOW);
    expect(await readMeters(db, fakeCli(meters), [ADMIN], NOW)).toEqual([{ account: ADMIN.label, state: "full", until: new Date(WEEK_RESET).toISOString(), session: 8, weekly: 93 }]);
    // Only the owner sets them, and only to whole percents from 50 to 100.
    await expect(setMeterStops(db, { githubId: OWNER.id, login: OWNER.login, owner: false }, { session: 80, weekly: 90 }, NOW)).rejects.toThrow(/owner/);
    await expect(setMeterStops(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { session: 40, weekly: 90 }, NOW)).rejects.toThrow(/50 to 100/);
    await expect(setMeterStops(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { session: 85, weekly: 90.5 }, NOW)).rejects.toThrow(/50 to 100/);
  });

  it("says an account it could not read, keeps its last reading, goes on to the next, and reads nothing where the machine has no CLI", async () => {
    const db = await testDatabase();
    open.push(db);
    const meters = new Map<string, MeterLimit[] | Error>([
      [ADMIN.label, new CliProblem("The usage meter answered HTTP 401.")],
      [BURNER.label, new Error("anything at all, Bearer secret")],
      [SHAWN.label, [limit("session", 96, SESSION_RESET), limit("weekly_all", 2, WEEK_RESET)]],
      // No weekly window: never read as room.
      [OTHER.label, [limit("session", 3, SESSION_RESET)]],
    ]);
    expect(await readMeters(db, fakeCli(meters), [ADMIN, BURNER, SHAWN, OTHER], NOW)).toEqual([
      { account: ADMIN.label, state: "unread", why: "The usage meter answered HTTP 401." },
      // Anything else is named by its kind alone: its message could carry the token.
      { account: BURNER.label, state: "unread", why: "Error" },
      { account: SHAWN.label, state: "full", until: new Date(SESSION_RESET).toISOString(), session: 96, weekly: 2 },
      { account: OTHER.label, state: "unread", why: "The usage meter's answer has no 5-hour or no weekly window (it has: session)." },
    ]);
    expect((await readings(db)).map((one) => one.label)).toEqual([SHAWN.label]);
    expect(await readMeters(db, fakeCli(meters, false), [ADMIN], NOW)).toEqual([]);
  });

  it("logs each sign-in renewal, and leaves an account whose meter said 429 for five minutes", async () => {
    const db = await testDatabase();
    open.push(db);
    const meters = new Map<string, MeterLimit[] | Error>([
      [ADMIN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]],
      [SHAWN.label, new CliProblem("The usage meter answered HTTP 429.")],
    ]);
    const asked: string[] = [];
    const at = (minutes: number) => new Date(NOW.getTime() + 24 * 3_600_000 + minutes * 60_000);
    await readMeters(db, fakeCli(meters, true, new Set(), new Map([[ADMIN.label, "cloud"]]), asked), [ADMIN, SHAWN], at(0));
    const { rows } = await db.query<{ detail: Record<string, string> }>("select detail from console.audit_log where action = 'claude_renewed'");
    expect(rows.map((row) => row.detail)).toEqual([{ account: ADMIN.label, how: "cloud" }]);
    // The next rounds within BACK_OFF_MS skip Shawn; the one after asks again.
    await readMeters(db, fakeCli(meters, true, new Set(), new Map(), asked), [ADMIN, SHAWN], at(1));
    await readMeters(db, fakeCli(meters, true, new Set(), new Map(), asked), [ADMIN, SHAWN], at(BACK_OFF_MS / 60_000));
    expect(asked).toEqual([ADMIN.label, SHAWN.label, ADMIN.label, ADMIN.label, SHAWN.label]);
    // A person's Connect asks at once, back-off or not.
    meters.set(SHAWN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]);
    await readMeters(db, fakeCli(meters, true, new Set(), new Map(), asked), [SHAWN], at(BACK_OFF_MS / 60_000 + 1));
    const resting = new CliProblem("The usage meter answered HTTP 429.");
    meters.set(ADMIN.label, resting);
    await readMeters(db, fakeCli(meters, true, new Set(), new Map(), asked), [ADMIN], at(20));
    meters.set(ADMIN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]);
    expect(await readMeters(db, fakeCli(meters, true, new Set(), new Map(), asked), [ADMIN], at(21))).toEqual([]);
    expect(await readMeters(db, fakeCli(meters, true, new Set(), new Map(), asked), [ADMIN], at(21), true)).toEqual([{ account: ADMIN.label, state: "room", session: 8, weekly: 20 }]);
  });
});
