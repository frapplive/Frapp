import { describe, expect, it } from "vitest";

import { agentsData, meterOf, modelWords } from "./health.js";
import { PROMPT_VERSION, type Account } from "./starts.js";

const NOON = new Date("2026-12-08T17:00:00Z");
const PAUL = 1;
const SHAWN = 2;
const NONE = { limits: new Map(), lost: new Map() };

const account = (githubId: number, label: string, over: Partial<Account> = {}): Account => ({
  githubId,
  login: githubId === PAUL ? "paul" : "shawn",
  label,
  ready: true,
  setAt: NOON,
  startedLastHour: 4,
  room: 21,
  planRoom: 21,
  lastStartAt: null,
  working: [],
  limitUntil: null,
  promptSeenAt: NOON,
  promptVersion: PROMPT_VERSION,
  lastCheckInAt: null,
  silentSince: null,
  lastTestAt: null,
  testOut: false,
  buildUntakenAt: null,
  signedIn: true,
  refusedFor: null,
  ...over,
});

describe("Health › Agents", () => {
  it("offers an account's fix only to its own person, since the fix acts on the reader's account by its name", () => {
    const accounts = [account(PAUL, "Max", { ready: false }), account(SHAWN, "Max", { ready: false })];
    const forPaul = agentsData(accounts, [], NONE, NOON, PAUL).accounts;
    expect(forPaul.map((row) => [row.person, row.action])).toEqual([
      ["paul", { kind: "setup", label: "Set up", href: "/settings/accounts/setup?label=Max", outside: false }],
      ["shawn", null],
    ]);
    // Everyone still reads every account's state and why.
    expect(forPaul.every((row) => row.word === "Needs setup" && row.reason === "Set up starting")).toBe(true);
    expect(agentsData(accounts, [], NONE, NOON).accounts.every((row) => row.action === null && row.menu.test === false && row.menu.starting === null)).toBe(true);
  });

  it("sends an older saved prompt to Starting agents, and offers Test for starts not taken", () => {
    const rows = agentsData([account(PAUL, "A", { promptVersion: null }), account(PAUL, "B", { silentSince: NOON })], [], NONE, NOON, PAUL).accounts;
    expect(rows.map((row) => row.action)).toEqual([{ kind: "setup", label: "Set up", href: "/settings/accounts", outside: false }, { kind: "test" }]);
    // Starting agents is in ⋯, marked as another page, never the row's button.
    expect(rows.map((row) => row.menu.starting)).toEqual(["/settings/accounts", "/settings/accounts"]);
  });

  it("counts the starts waiting on an account by its person and its name, not its name alone", () => {
    const waiting = { state: "waiting", account: "Max", accountGithubId: SHAWN } as const;
    const rows = agentsData([account(PAUL, "Max"), account(SHAWN, "Max")], [waiting, waiting] as never, NONE, NOON, PAUL).accounts;
    expect(rows.map((row) => row.menu.waiting)).toEqual([null, { words: "2 starts waiting in Queue", href: "/queue" }]);
    expect(rows.map((row) => row.running)).toEqual(["0 agents", "0 agents"]);
  });

  it("says each state as drawn (#7467 step 3): Full until with the starts paused there, Sign-in ended, not connected, Starts not taken", () => {
    const reset = new Date("2026-12-10T14:00:00Z");
    const fresh = { readAt: NOON, limits: [{ kind: "session", percent: 0, resetsAt: null, model: null }, { kind: "weekly_all", percent: 98, resetsAt: reset.toISOString(), model: null }] };
    const old = { ...fresh, readAt: new Date(NOON.getTime() - 3 * 3_600_000) };
    const key = (label: string) => `${PAUL}\n${label}`;
    const facts = {
      ...NONE,
      meters: new Map([
        [key("Full"), fresh],
        [key("Ended"), old],
        [key("Untaken"), { ...fresh, limits: [{ kind: "session", percent: 10, resetsAt: null, model: null }, { kind: "weekly_all", percent: 20, resetsAt: reset.toISOString(), model: null }] }],
      ]),
      paused: new Map([[key("Full"), 2]]),
      models: new Map([[key("Full"), "Opus 5.5"]]),
    };
    const rows = agentsData(
      [
        account(PAUL, "Full", { meterRead: true, meterFullUntil: reset }),
        account(PAUL, "Ended"),
        account(PAUL, "None"),
        account(PAUL, "Untaken", { meterRead: true, silentSince: NOON }),
      ],
      [],
      facts,
      NOON,
      PAUL,
      true,
    ).accounts;
    expect(rows.map((row) => row.word)).toEqual([
      "Full until December 10 at 9:00 AM · 2 paused",
      "Sign-in ended · read 3 h ago",
      "Usage not connected",
      "Starts not taken",
    ]);
    expect(rows.map((row) => row.action)).toEqual([null, { kind: "reconnect" }, { kind: "connect" }, { kind: "test" }]);
    expect(rows[0]).toMatchObject({ model: "Opus 5.5", menu: { test: true, connect: false, reconnect: true, disconnect: true, history: true } });
    // Where Reconnect is the row's action, ⋯ does not offer it twice.
    expect(rows[1]?.menu).toMatchObject({ reconnect: false, disconnect: true });
    expect(rows[0]?.about).toContain("Its agents run on Opus 5.5");
    // A stale reading is still drawn, with its age.
    expect(rows[1]?.meter).toMatchObject({ state: "stale", readAt: old.readAt.toISOString() });
    expect(rows[1]?.meter.windows[1]?.percent).toBe(98);
    expect(rows[2]?.menu).toMatchObject({ connect: false, reconnect: false, disconnect: false, history: false });
  });

  it("names a model as people say it (#7129)", () => {
    expect(modelWords("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelWords("claude-fable-5-2")).toBe("Fable 5.2");
    expect(modelWords("something-else")).toBe("something-else");
    expect(modelWords("claude-sonnet-4-20250514")).toBe("Sonnet 4");
    expect(modelWords("claude-sonnet-4-5-20250929[1m]")).toBe("Sonnet 4.5");
  });
});

describe("an account's meter on its row (#7467)", () => {
  const NOW = new Date("2026-12-09T05:00:00Z");
  it("draws the stop lines given, says a 5-hour window not running, and leaves out a reset time the page could not read", () => {
    const said = { readAt: NOW, limits: [{ kind: "session", percent: 0, resetsAt: null, model: null }, { kind: "weekly_all", percent: 93.4, resetsAt: "2026-12-11T22:59:59Z", model: null }] };
    expect(meterOf(said, NOW, { session: 80, weekly: 90 })).toEqual({
      state: "on",
      readAt: NOW.toISOString(),
      windows: [
        { name: "5-hour", percent: 0, resetsAt: null, running: false, stop: 80, needed: 0, room: 0 },
        { name: "Week", percent: 93, resetsAt: "2026-12-11T22:59:59Z", running: true, stop: 90, needed: 0, room: 0 },
      ],
    });
    // 95% of each since pacing (the pacing page: "replaces today's 85% line").
    expect(meterOf(said, NOW).windows.map((one) => one.stop)).toEqual([95, 95]);
    // What running agents still need, and the room left to the stop line, are drawn on a paced 5-hour window only, never
    // past 100%, and not on a stale reading.
    expect(meterOf(said, NOW, undefined, 30, true).windows.map((one) => [one.needed, one.room])).toEqual([[30, 65], [0, 0]]);
    expect(meterOf(said, NOW, undefined, 30).windows.map((one) => [one.needed, one.room])).toEqual([[0, 0], [0, 0]]);
    expect(meterOf({ ...said, limits: [{ kind: "session", percent: 90, resetsAt: "2026-12-09T07:00:00Z", model: null }] }, NOW, undefined, 30, true).windows[0]).toMatchObject({ needed: 10, room: 0 });
    expect(meterOf({ ...said, readAt: new Date(NOW.getTime() - 3_600_000) }, NOW, undefined, 30, true).windows[0]?.needed).toBe(0);
    expect(meterOf({ ...said, limits: [{ kind: "session", percent: 1, resetsAt: "not a time", model: null }] }, NOW).windows[0]?.resetsAt).toBeNull();
    // A sign-in whose first reading never came is never read, not read 56 years ago.
    expect(meterOf({ readAt: new Date(0), limits: [] }, NOW)).toMatchObject({ state: "stale", readAt: null });
  });
});
