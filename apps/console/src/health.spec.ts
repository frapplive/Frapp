import { describe, expect, it } from "vitest";

import { agentsData } from "./health.js";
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
