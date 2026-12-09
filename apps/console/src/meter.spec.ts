import { afterEach, describe, expect, it } from "vitest";

import { CliProblem, type Cli, type MeterLimit } from "./claude-cli.js";
import type { Db } from "./db.js";
import { fullUntil, METER_EVERY_MS, METER_LOGIN, readMeters, SESSION_FULL, WEEKLY_FULL } from "./meter.js";
import { testDatabase } from "./testing/harness.js";
import { markLimit } from "./usage.js";

const NOW = new Date("2026-12-09T02:40:00Z");
const ADMIN = { githubId: 1, label: "Frapp Devs Admin" };
const BURNER = { githubId: 1, label: "Burner Account" };
const SHAWN = { githubId: 2, label: "Shawn" };
const WEEK_RESET = "2026-12-11T22:59:59.974913+00:00";
const SESSION_RESET = "2026-12-09T07:09:59.974896+00:00";

const limit = (kind: string, percent: number, resetsAt: string | null = null, model: string | null = null): MeterLimit => ({ kind, percent, resetsAt, model });

/** A CLI whose meter answers what each account is given; an account given nothing has no sign-in. */
const fakeCli = (meters: Map<string, MeterLimit[] | Error>, installed = true) =>
  ({
    installed: () => installed,
    async meter(account: { label: string }) {
      const said = meters.get(account.label);
      if (said instanceof Error) throw said;
      return said ?? null;
    },
  }) as unknown as Cli;

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const marks = async (db: Db) =>
  (await db.query<{ label: string; until: Date | null; set_by_login: string; by_agent: boolean }>("select label, until, set_by_login, by_agent from console.account_limits order by label")).rows.map((row) => ({
    label: row.label,
    until: row.until ? new Date(row.until).toISOString() : null,
    by: row.set_by_login,
    agent: row.by_agent,
  }));

describe("when an account is full, by its own meter (#7467)", () => {
  it("is full from SESSION_FULL of the 5-hour window or WEEKLY_FULL of the week, until the latest of those resets", () => {
    expect(fullUntil([limit("session", 8, SESSION_RESET), limit("weekly_all", 93, WEEK_RESET), limit("weekly_scoped", 49, WEEK_RESET, "fable")], NOW)?.toISOString()).toBe(new Date(WEEK_RESET).toISOString());
    expect(fullUntil([limit("session", SESSION_FULL, SESSION_RESET), limit("weekly_all", WEEKLY_FULL - 1, WEEK_RESET)], NOW)?.toISOString()).toBe(new Date(SESSION_RESET).toISOString());
    expect(fullUntil([limit("session", SESSION_FULL - 1, SESSION_RESET), limit("weekly_all", WEEKLY_FULL - 1, WEEK_RESET)], NOW)).toBeNull();
    // A model's own weekly limit never blocks: starts run on the default model.
    expect(fullUntil([limit("weekly_scoped", 100, WEEK_RESET, "fable")], NOW)).toBeNull();
    // A full window with no reset, or one already past, holds until the next read.
    expect(fullUntil([limit("session", 100, null)], NOW)?.getTime()).toBe(NOW.getTime() + METER_EVERY_MS);
    expect(fullUntil([limit("session", 100, "2026-12-09T01:00:00Z")], NOW)?.getTime()).toBe(NOW.getTime() + METER_EVERY_MS);
  });

  it("marks a full account until its reset, lifts an agent's mark once there is room, keeps a person's, and leaves an account with no sign-in alone", async () => {
    const db = await testDatabase();
    open.push(db);
    // Burner was marked by one of its agents, Shawn by Shawn himself; both until tomorrow.
    const tomorrow = new Date("2026-12-10T00:00:00Z");
    await markLimit(db, BURNER, { until: tomorrow, by: "burner-agent", byAgent: true }, NOW);
    await markLimit(db, SHAWN, { until: tomorrow, by: "shawn", byAgent: false }, NOW);
    const meters = new Map<string, MeterLimit[] | Error>([
      [ADMIN.label, [limit("session", 8, SESSION_RESET), limit("weekly_all", 93, WEEK_RESET)]],
      [BURNER.label, [limit("session", 10, SESSION_RESET), limit("weekly_all", 20, WEEK_RESET)]],
      [SHAWN.label, [limit("session", 1, SESSION_RESET), limit("weekly_all", 2, WEEK_RESET)]],
    ]);
    const read = await readMeters(db, fakeCli(meters), [ADMIN, BURNER, SHAWN, { githubId: 3, label: "Not signed in" }], NOW);
    expect(read).toEqual([
      { account: ADMIN.label, state: "full", until: new Date(WEEK_RESET).toISOString() },
      { account: BURNER.label, state: "room" },
      { account: SHAWN.label, state: "room" },
    ]);
    expect(await marks(db)).toEqual([
      { label: BURNER.label, until: NOW.toISOString(), by: METER_LOGIN, agent: true },
      { label: ADMIN.label, until: new Date(WEEK_RESET).toISOString(), by: METER_LOGIN, agent: true },
      { label: SHAWN.label, until: tomorrow.toISOString(), by: "shawn", agent: false },
    ]);
  });

  it("says an account it could not read, changes nothing for it, and reads nothing where the machine has no CLI", async () => {
    const db = await testDatabase();
    open.push(db);
    const meters = new Map<string, MeterLimit[] | Error>([[ADMIN.label, new CliProblem("The usage meter answered HTTP 401.")]]);
    expect(await readMeters(db, fakeCli(meters), [ADMIN], NOW)).toEqual([{ account: ADMIN.label, state: "unread", why: "The usage meter answered HTTP 401." }]);
    expect(await marks(db)).toEqual([]);
    expect(await readMeters(db, fakeCli(meters, false), [ADMIN], NOW)).toEqual([]);
  });
});
