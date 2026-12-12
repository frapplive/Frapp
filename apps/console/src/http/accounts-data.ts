/**
 * Starting agents' read (#7405): what web/pages/accounts.tsx draws, worked out here so every word is the server's. One
 * row per connected Claude account, with its one state by the rule Health › Agents draws with (facts.ts
 * `accountState`), what it needs of its person (starts.ts `accountNeeds`), what it can reach, its usage, and what this
 * reader may press on it; the starts made; and the scheduled task's prompt. The setup's steps, Replace and Remove are
 * dialogs over the page, drawn in the browser from this one read.
 */

import { clock } from "../day.js";
import { accountState, notPickingUp } from "../facts.js";
import { gapGroupKey, stoppedKeys, waitsOnPerson, type Gap, type Reach } from "../gaps.js";
import { ACCOUNT_SYMBOL, stateWords, taskKey } from "../health.js";
import { REPOSITORY } from "../github.js";
import {
  accountNeeds,
  failureWords,
  nextTest,
  nextTestWords,
  PROMPT_VERSION,
  promptCurrent,
  promptWords,
  silentWords,
  TASK_PROMPT,
  TASKS_URL,
  type Account,
  type Depth,
  type StartRow,
} from "../starts.js";
import { STARTS_AN_HOUR } from "../settings.js";
import { atLimit, recentNoReset, usageOf, type AccountUsage, type UsageWindow } from "../usage.js";
import { hrefOf } from "../work.js";
import { ACCESS_PATH, WORK_PATH, accountAnchor, type AccountPress, type AccountRow, type AccountsData, type StartLine } from "../../web/routes.js";
import { dayWord, daysFact } from "./charts.js";
import { agoInline, startLead } from "./pages.js";
import { depthLead, START_KIND_WORD, startState } from "./start-pages.js";
import { count, plural } from "./text.js";

/** The deep task's model and effort (#7010; Paul's 11-24 rule), picked in the task's own selector: the console cannot set or read it. */
export const DEEP_MODEL = { value: "Fable 5.2 medium, or Opus 5.5 high", more: "in the prompt box's model selector, with its Effort" };

/** What a person can mark their account at its limit for: an hour up to the week a weekly limit lasts. */
export const LIMIT_HOURS = [1, 2, 3, 5, 12, 24, 48, 72, 168] as const;

/** Said wherever a token would be stored, while the console holds no key to seal one with. */
export const NO_KEY = "A token can't be kept until the console is connected to GitHub.";

/**
 * Where a gap that waits on the reader is drawn (#7600): its missing thing's row on Work's Needs you when any account's
 * report of it stopped an agent (gaps.ts `stoppedKeys`, the rule Work and Access both follow), else its row on Health › Access.
 */
function gapHref(gap: Gap, stopped: ReadonlySet<string>): string {
  const key = gapGroupKey(gap);
  return `${stopped.has(key) ? WORK_PATH : ACCESS_PATH}#${key}`;
}

/** One start, as a row: its number (the one a person says, and `list_starts` answers), what it was for, who asked, and how far it got. */
export function startLine(start: StartRow, now: Date, reader: { login: string }, { withIssue = true }: { withIssue?: boolean } = {}): StartLine {
  const state = startState(start, now);
  const issued = withIssue && start.issue !== null;
  const by = start.byAgent ? `${start.by} (${start.byAgent})` : start.by;
  const failed = start.outcome === "failed" ? ` · ${failureWords(start.reason ?? "")}` : state.said ? ` · ${state.word}` : "";
  return {
    id: start.id,
    symbol: state.symbol,
    word: state.word,
    title: issued ? (start.title ?? `Issue ${start.issue}`) : START_KIND_WORD[start.kind],
    issue: issued && start.issue !== null ? { number: start.issue, href: hrefOf({ isPull: false, number: start.issue }) } : null,
    detail: `${startLead({ start: start.id })}${issued ? `${START_KIND_WORD[start.kind]} · ` : ""}${depthLead(start)}${start.account} · by ${by} · ${agoInline(start.at, now)}${failed}`,
    // A session's page opens only for the Claude account it runs in, so only that account's person is given the link.
    sessionHref: start.sessionUrl && start.accountLogin === reader.login ? start.sessionUrl : null,
  };
}

/** Hours as a page writes them: "1.5 h". */
const hours = (value: number) => `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} h`;
/** The starts a window made, every kind but the failed. */
const startsIn = (window: UsageWindow) => window.starts.plan + window.starts.build + window.starts.test + window.starts.answer + window.starts.chore + window.starts.investigate + window.starts.resume + window.starts.job + window.starts.review;
/** "2 starts · 3 sessions · 140 calls · 1.5 h", with the failed starts named when there are any. */
function windowLine(window: UsageWindow): string {
  const failed = window.starts.failed ? ` (${count(window.starts.failed)} not started)` : "";
  // Deep starts (#7010) spend the account's usage faster, so they are said apart.
  const deep = window.starts.deep ? ` (${count(window.starts.deep)} deep)` : "";
  return `${plural(startsIn(window), "start")}${deep}${failed} · ${plural(window.sessions, "session")} · ${plural(window.calls, "call")} · ${hours(window.hours)}`;
}

/** What is known of the account's usage limit, in a sentence; empty when nothing was ever said. */
export function limitLine(usage: AccountUsage, now: Date): string {
  const limit = usage.limit;
  if (!limit) return "";
  const who = limit.byAgent ? `reported by ${limit.by}` : `marked by ${limit.by}`;
  if (atLimit(limit, now) && limit.until) return `At its usage limit until ${clock(limit.until)} · ${who} ${agoInline(limit.hitAt, now)}`;
  // Nobody said when it lifts, and it was said lately: shown as hit, with no time.
  if (recentNoReset(limit, now)) return `Hit its usage limit ${agoInline(limit.hitAt, now)}, reset time not known · ${who}`;
  return `Last hit its usage limit ${agoInline(limit.hitAt, now)}`;
}

export interface AccountsInput {
  accounts: readonly Account[];
  starts: readonly StartRow[];
  /** This reader's newest test start in each of their own accounts, by label. */
  lastTests: ReadonlyMap<string, StartRow>;
  /** The same, of each account's deep task (#7010). */
  deepTests?: ReadonlyMap<string, StartRow>;
  /** What each task runs on, as its agents said it (health.ts `taskModels`). */
  models?: ReadonlyMap<string, string>;
  canStore: boolean;
  gaps: readonly Gap[];
  reach: readonly Reach[];
  usage: ReadonlyMap<string, AccountUsage>;
  reader: { githubId: number; login: string; owner: boolean };
  now: Date;
}

type Line = AccountRow["lines"][number];
const line = (text: string, more: Partial<Omit<Line, "text">> = {}): Line => ({ text, warn: false, href: null, ...more });

function accountRow(account: Account, input: AccountsInput): AccountRow {
  const { now, reader } = input;
  const own = account.githubId === reader.githubId;
  const usage = usageOf(input.usage, account, now);
  const state = accountState(account, now);
  // What the account needs of its person: the same rule as Health › Agents, so the two cannot disagree.
  const flag = accountNeeds(account, { at: now, facts: account });
  const same = (one: { githubId: number; label: string }) => one.githubId === account.githubId && one.label === account.label;
  const reach = input.reach.find(same);
  const hour = account.ready
    ? `${account.startedLastHour} of ${STARTS_AN_HOUR} started this hour${account.working.length ? ` · on ${account.working.map((number) => `#${number}`).join(", ")}` : ""}`
    : "No start address";
  // Every save rewrites when it was stored, a first one and a replacement alike, so the row says "stored".
  const stored = account.setAt ? ` · Address stored ${agoInline(account.setAt, now)}` : "";
  const prompt = promptCurrent(account);
  const deepPrompt = account.deep ? promptCurrent(account.deep) : null;
  const limit = limitLine(usage, now);
  // One line per task (#7010): its depth, what its agents said it runs on, and its prompt. The deep one only once the standard is stored.
  const runsOn = (depth: Depth) => input.models?.get(taskKey(account.githubId, account.label, depth)) ?? "model not reported yet";
  const promptSaid = (state: ReturnType<typeof promptCurrent>) => (state.current ? "current prompt" : `prompt ${promptWords(state)}`);
  const taskLines: Line[] = account.ready
    ? [
        line(`Standard task · ${runsOn("standard")} · ${promptSaid(prompt)}`, { warn: !prompt.current }),
        account.deep && deepPrompt
          ? line(`Deep task · ${runsOn("deep")} · ${promptSaid(deepPrompt)}${account.deep.refusedFor ? ` · ${failureWords(account.deep.refusedFor)}` : ""}`, { warn: !deepPrompt.current || account.deep.refusedFor !== null })
          : line("No deep task"),
      ]
    : [];
  const lines: Line[] = [
    line(`${account.login} · ${hour}${stored}`),
    // Not picking up starts (#7087): the console chooses it for nothing until something from it checks in; a test still goes.
    ...(account.ready && notPickingUp(account) ? [line(`${silentWords(account)} Nothing is started in it until a session of it checks in; a test still goes. ${nextTestWords(nextTest(account), now)}`.trim(), { warn: true })] : []),
    // Signed out and a refused start have no words elsewhere on the row. Only the account's own person can put either right, so only they are told what to do.
    ...(flag?.kind === "signed_out" ? [line(own ? `${flag.words}.` : "Signed out of the console.", { warn: true })] : []),
    ...(flag?.kind === "start_refused" ? [line(`${flag.words}.`, { warn: true })] : []),
    ...taskLines,
    line(reach ? `Can reach: ${reach.connectors.length ? reach.connectors.join(", ") : "no connectors"} · ${agoInline(reach.sentAt, now)}` : "Can reach: not reported yet"),
    ...input.gaps.filter(same).map((gap) =>
      line(`Cannot reach ${gap.what} · ${gap.kind}${gap.reports > 1 ? ` · ${gap.reports} reports` : ""}`, { warn: true, href: waitsOnPerson(gap, reader) ? gapHref(gap, stoppedKeys(input.gaps)) : null }),
    ),
    line(`Today ${windowLine(usage.today)}`),
    line(`7 days ${windowLine(usage.lastSevenDays)}`),
    ...(limit ? [line(limit, { warn: atLimit(usage.limit, now) })] : []),
  ];
  // The one thing an account is likely to need is on its row: setting it up, or replacing its address (#6880). What is rare, and what
  // is hard to take back, is in its menu; removing asks for the name first. A person presses only on their own account.
  const deepPresses: AccountPress[] = account.ready ? (account.deep ? ["replace_deep", "test_deep", "remove_deep"] : ["add_deep"]) : [];
  const presses: AccountPress[] = own
    ? [...(account.ready ? (["replace", "test", "remove"] as const) : (["set_up"] as const)), ...deepPresses, atLimit(usage.limit, now) || recentNoReset(usage.limit, now) ? "clear_limit" : "mark_limit"]
    : [];
  const days = usage.days.map((day) => ({ day: day.day, calls: day.calls, said: `${dayWord(day.day)}: ${count(day.calls)}` }));
  const test = own ? input.lastTests.get(account.label) : undefined;
  const deepTest = own ? input.deepTests?.get(account.label) : undefined;
  return {
    anchor: accountAnchor(account),
    label: account.label,
    person: account.login,
    symbol: ACCOUNT_SYMBOL[state.state],
    word: stateWords(state),
    lines,
    days,
    daysWords: daysFact(days.map((day) => ({ day: day.day, value: day.calls })), "tool calls"),
    own,
    ready: account.ready,
    stale: (account.ready && !prompt.current) || (deepPrompt !== null && !deepPrompt.current),
    overwrites: account.setAt ? `The one stored ${agoInline(account.setAt, now)} is overwritten.` : null,
    presses,
    lastTest: test ? startLine(test, now, reader, { withIssue: false }) : null,
    deep: { ready: account.deep != null, stale: deepPrompt !== null && !deepPrompt.current, lastTest: deepTest ? startLine(deepTest, now, reader, { withIssue: false }) : null },
  };
}

/** `GET /settings/accounts.json`. */
export function accountsData(input: AccountsInput): AccountsData {
  return {
    accounts: input.accounts.map((account) => accountRow(account, input)),
    started: input.starts.map((start) => startLine(start, input.now, input.reader)),
    canStore: input.canStore,
    noKey: NO_KEY,
    prompt: { text: TASK_PROMPT, version: `Version ${PROMPT_VERSION}` },
    tasks: { href: TASKS_URL, label: "claude.ai/code/routines", repository: REPOSITORY },
    deepModel: DEEP_MODEL,
    limitHours: LIMIT_HOURS.map((value) => ({ value, words: value < 24 ? plural(value, "hour") : plural(value / 24, "day") })),
    limitDefault: 5,
  };
}
