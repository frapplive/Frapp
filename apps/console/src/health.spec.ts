import { describe, expect, it } from "vitest";

import { agentsData, meterOf } from "./health.js";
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
    expect(forPaul.map((row) => [row.person, row.setup?.href ?? null])).toEqual([
      ["paul", "/settings/accounts/setup?label=Max"],
      ["shawn", null],
    ]);
    // Everyone still reads every account's state and why.
    expect(forPaul.every((row) => row.word === "Needs setup" && row.reason === "Set up starting")).toBe(true);
    expect(agentsData(accounts, [], NONE, NOON).accounts.every((row) => row.setup === null)).toBe(true);
  });

  it("sends an older saved prompt, and an account not picking up, to Starting agents, where the prompt and the test start are", () => {
    const rows = agentsData([account(PAUL, "A", { promptVersion: null }), account(PAUL, "B", { silentSince: NOON })], [], NONE, NOON, PAUL).accounts;
    expect(rows.map((row) => row.setup)).toEqual([
      { label: "Set up", href: "/settings/accounts", outside: false },
      { label: "Starting agents", href: "/settings/accounts", outside: false },
    ]);
  });

  it("counts the starts waiting on an account by its person and its name, not its name alone", () => {
    const waiting = { state: "waiting", account: "Max", accountGithubId: SHAWN } as const;
    const rows = agentsData([account(PAUL, "Max"), account(SHAWN, "Max")], [waiting, waiting] as never, NONE, NOON, PAUL).accounts;
    expect(rows.map((row) => row.waiting)).toEqual([null, "2 starts wait on it in the queue"]);
    expect(rows.map((row) => row.hour)).toEqual(["4 of 25", "4 of 25"]);
  });
});

describe("an account's meter on its row (#7467)", () => {
  const NOW = new Date("2026-12-09T05:00:00Z");
  it("draws the stop lines given, and leaves out a reset time the page could not read", () => {
    const said = { readAt: NOW, limits: [{ kind: "session", percent: 40, resetsAt: "", model: null }, { kind: "weekly_all", percent: 93.4, resetsAt: "2026-12-11T22:59:59Z", model: null }] };
    expect(meterOf(said, NOW, { session: 80, weekly: 90 })).toEqual({
      state: "on",
      windows: [
        { name: "5 h", percent: 40, resetsAt: null, stop: 80 },
        { name: "Week", percent: 93, resetsAt: "2026-12-11T22:59:59Z", stop: 90 },
      ],
    });
    expect(meterOf(said, NOW).windows.map((one) => one.stop)).toEqual([85, 95]);
    expect(meterOf({ ...said, limits: [{ kind: "session", percent: 1, resetsAt: "not a time", model: null }] }, NOW).windows[0]?.resetsAt).toBeNull();
  });
});
