/**
 * The routes for starting agents (src/starts.ts): Starting agents' read and
 * its writes (web/pages/accounts.tsx, #7405: a start address stored,
 * replaced and removed, a test agent, an account's limit), the Start control
 * on an issue's page, and the Work page's read and its writes to the line
 * (web/pages/work.tsx, #7420). Every one needs a signed-in person, and every
 * change checks the form's token first. A React page asks in JSON and is
 * told in place; a form sent without it is redirected with its line.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { WorkingAgent } from "../agent-talk.js";
import { answeredStarts, liveOn, liveWords, liveWork, nowLine, sameKindOnItsWay, type NowLine } from "../issue-now.js";
import { outOfUsageNow, stallWaitsOn, stuckNow, type Stall } from "../stalls.js";
import type { Confirm } from "./work-pages.js";
import { again as doneAgain, done, noticeOf, type NoticeCode, type NoticeIds } from "./notice.js";
import { messagePage } from "./pages.js";

import { audit } from "../audit.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import { movableOf, type MoveTo, type NotReleased, type Queue, type QueueRow, type Released, type RunningStart, type StartedNow } from "../queue.js";
import { buildOption, isWorkPlan, mayAnswer, recommendedBuild, type Card, type Cards } from "../cards.js";
import { goStarts, holdGo, HOLD_REFUSED } from "../goes.js";
import { MOVE_REFUSED, movedNotice, moveStart } from "../moves.js";
import { NotAllowed, NotValid } from "../github-act.js";
import { atATime } from "../settings.js";
import { canBeStarted, queueTileOf, startNowConfirm } from "../facts.js";
import { clock } from "../day.js";
import { stallSettings } from "../settings.js";
import { taskModels } from "../health.js";
import { accountWhy, isDepth, NotStarted, type Depth, notStartable, START_KINDS, type Account, type StartKind, type Starts } from "../starts.js";
import { hrefOf, item as readItem, type Item } from "../work.js";
import {
  ACCOUNTS_ADDRESS_PATH,
  ACCOUNTS_PATH,
  ACCOUNTS_READ,
  ACCOUNTS_REMOVE_PATH,
  ACCOUNTS_TEST_PATH,
  LIMIT_CLEAR_PATH,
  LIMIT_PATH,
  setupHref,
  depthOf,
  setupStepOf,
  START_ALL_PATH,
  WORK_PATH,
  WORK_READ,
  agentHref,
  workIssueHref,
  workRowHref,
  type AccountsAnswer,
  type AccountsData,
  type FixAnswer,
  type Read,
  type WorkData,
} from "../../web/routes.js";
import { openGaps, reachOf, readKnown, startWarnings, startWords, warningLines } from "../gaps.js";
import { accountUsage, clearLimit, markLimit } from "../usage.js";
import { startFix } from "../fixes.js";
import { refusalWords, type Acts } from "../github-act.js";
import { startReview, stitchInput, turnIntoIssue } from "../stitch.js";
import { pressesOn } from "../presses.js";
import { chipOf, placedWords, WAITS_READ, workData, type MergedPull } from "./work-data.js";
import { CARDS_MOST } from "./card-http.js";
import { cardHref } from "./card-data.js";
import { waitingLater } from "../home.js";
import type { FixView } from "../fixes.js";
import { dayStart } from "../day.js";
import type { PullRow } from "../work.js";
import { incidentFacts, investigateView, startInvestigation } from "../investigations.js";
import { accountsData, LIMIT_HOURS } from "./accounts-data.js";
import { issueAgents } from "./start-pages.js";

/** Starting agents' setup at its address from before #7405 (`/settings/accounts/setup?label=&step=`), which agents and old pages still hand out. */
const OLD_SETUP_PATH = `${ACCOUNTS_PATH}/setup`;

export interface StartHost {
  db: Db;
  /** Writes one line of the server's log; left out, nothing is logged. */
  log?(line: string): void;
  starts: Starts;
  /** The start queue every start but a test goes through (queue.ts, #7018). */
  queue: Queue;
  /** The plans' cards: the Work page's Build answers one exactly as Review does (#7353, #7420). */
  cards: Pick<Cards, "get" | "open" | "answer" | "answered">;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  /** Answers a React page's read or write as JSON. */
  json(response: ServerResponse, status: number, body: unknown, headers?: Record<string, string>): void;
  /** A read of one issue's page kept until the issue or what its page shows changes (server.ts `ITEM_DROPS`). Left out, every read is fresh. */
  keptForIssue?<T>(key: string, issue: number, read: () => Promise<T>): Promise<T>;
  /** A JSON read kept until what it shows changes, answered 304 when the browser already holds it (server.ts `keptJson`). Left out, `json`. */
  keptJson?(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
  /** True for a React page's write, which asks for JSON (web/api.ts `postForm`); a server page's form does not. */
  wantsJson(request: IncomingMessage): boolean;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** Shows an issue's page with a sentence saying what was not done, or with a start it asks about first. */
  showIssue(response: ServerResponse, session: Session, status: number, found: Item, said: { problem?: string; confirm?: Confirm }): Promise<void>;
  /** The open pull requests with what each one's Fix draws (server.ts `fixesWithPresses`), and when GitHub was last copied. */
  openPulls(at: Date): Promise<{ pulls: readonly PullRow[]; fixes: ReadonlyMap<number, NonNullable<FixView>>; readAt: Date | null }>;
  /** Whether this GitHub account is the owner (home.ts `personFor`): a gap's row links to Work or Health › Access only for whoever it waits on. */
  isOwner(githubId: number): boolean;
  /**
   * What the Stitch track's presses need (#7758): the acts Turn into issue files and comments with (null while the console
   * is not connected to GitHub), the presser's name as the tracker knows it, and a read of whether each account's login may
   * write (stitch-record.ts `refreshWriters`). Left out, both presses are refused.
   */
  stitch?: { acts(): Pick<Acts, "createIssue" | "comment"> | null; askerName(session: Session): Promise<string>; refreshWriters(): Promise<unknown> };
}

/** A running start's tile (facts.ts `queueTileOf`), from the start's own tie to its session (#7196), never from whether the Agents page lists that session (#7353). */
export function tileOf(start: RunningStart, accounts: readonly Account[], flagHours: number, at: Date) {
  const account = accounts.find((one) => one.githubId === start.accountGithubId && one.label === start.account);
  return queueTileOf({ sentAt: start.startedAt, session: start.session, limitUntil: start.limitUntil, accountWhy: account ? accountWhy(account, at) : null, flagHours }, at, clock);
}

/** Why a release freed nothing, as the Work page says it. */
const RELEASE_REFUSED: Record<NotReleased["refused"], string> = {
  not_holding: "That start no longer holds a slot.",
  not_allowed: "Only the person who asked for a start, or the owner, releases it.",
  not_stuck: "Only a stuck start is released: this one is not stuck.",
};

/** What a release says it kept (#7353): "Released start 370. Kept branch claude/x and PR #7319. …". */
export function releasedWords(released: Released): string {
  const kept =
    released.branch && released.pull !== null
      ? `Kept branch ${released.branch} and PR #${released.pull}.`
      : released.branch
        ? `Kept branch ${released.branch}; it has no pull request.`
        : released.pull !== null
          ? `Kept PR #${released.pull}.`
          : "It had no branch or pull request yet.";
  return `Released start ${released.start}. ${kept} Its slot is free; if its session calls again, it carries on.`;
}

/** Why "Start now" did nothing, as the Work page says it. */
const START_NOW_REFUSED = {
  not_allowed: "Only the owner starts a row now.",
  not_waiting: "That start is no longer waiting in line.",
} as const;

/** What "Start now" did (#7353): "Started #7177.", or that it is first in line and why it still waits. */
export function startedNowWords(said: Extract<StartedNow, { started: number } | { top: true }>): string {
  const name = said.issue === null ? "the row" : `#${said.issue}`;
  if ("started" in said) return `Started ${name}.`;
  return said.reason ? `${name.charAt(0).toUpperCase()}${name.slice(1)} is now first in line. ${said.reason}` : `No free slot, so ${name} is now first in line and starts when one frees.`;
}

/** The card a build row's "Build it" answers, and the option it picks: only while the row waits for that yes and this reader may give it. */
export function buildPress(row: Pick<QueueRow, "state">, card: Card | null, reader: { githubId: number; owner: boolean }): { card: Card; option: number } | null {
  if (row.state !== "needs_yes" || !card || card.state !== "open" || !mayAnswer(card, reader)) return null;
  const option = buildOption(card);
  return option === null ? null : { card, option };
}

/** What came of one card in a Start all; `why` is a sentence naming its issue, with no full stop. */
export type StartAllEnd = { issue: number | null; state: "started" | "waiting" } | { issue: number | null; state: "not_started"; why: string };

/** Start all's one notice: "Started 3, 2 wait in line, 1 not started: #7001 is on hold: held on GitHub." */
export function startAllWords(ended: readonly StartAllEnd[], also: { goes?: readonly number[]; notTried?: number } = {}): string {
  const started = ended.filter((one) => one.state === "started").length;
  const waiting = ended.filter((one) => one.state === "waiting").length;
  const not = ended.flatMap((one) => (one.state === "not_started" ? [one] : []));
  const parts = [...(started ? [`Started ${started}`] : []), ...(waiting ? [`${waiting} ${waiting === 1 ? "waits" : "wait"} in line`] : [])];
  const head = parts.length ? parts.join(", ") : "Nothing started";
  // A yes that gave an epic's go says so (#7017): its steps' plans now build on it.
  const gave = also.goes?.length ? ` ${also.goes.map((one) => `#${one}`).join(", ")} ${also.goes.length === 1 ? "now has a go" : "now have goes"} for ${also.goes.length === 1 ? "its" : "their"} steps' plans.` : "";
  const rest = also.notTried ? ` ${also.notTried} more ${also.notTried === 1 ? "was" : "were"} not tried: press Start all again.` : "";
  // Each reason is a sentence that names its issue (a refusal's own words, starts.ts `notStartable`).
  if (!not.length) return `${head}.${gave}${rest}`;
  return `${head}, ${not.length} not started: ${not.map((one) => one.why).join("; ")}.${gave}${rest}`;
}

/** More cards than are answered in one day: Done today lists the ones answered since the day began. */
const ANSWERED_TODAY_MOST = 100;

const isKind = (value: string): value is StartKind => (START_KINDS as readonly string[]).includes(value);

export function createStartRoutes(host: StartHost) {
  const { db, starts, queue, now, send, redirect } = host;

  /** `GET /settings/accounts.json` (#7405): every account's row, the starts made, and the task's prompt, for this reader. */
  async function accountsRead(session: Session): Promise<AccountsData> {
    const [accounts, made, gaps, reach, usage, models] = await Promise.all([starts.accounts(), starts.recent(), openGaps(db), reachOf(db), accountUsage(db, now()), taskModels(db, now())]);
    // The setup's last step shows this reader's newest test in each of their own accounts, of each of its tasks (#7010).
    const own = accounts.filter((account) => account.githubId === session.githubId);
    // A deep test is read only where the account has a deep task: elsewhere there is none to show.
    const testsOf = async (depth: Depth) => {
      const tests = await Promise.all(own.filter((account) => depth === "standard" || account.deep).map(async (account) => [account.label, await starts.lastTest(session, account.label, depth)] as const));
      return new Map(tests.flatMap(([label, test]) => (test ? [[label, test] as const] : [])));
    };
    const [lastTests, deepTests] = await Promise.all([testsOf("standard"), testsOf("deep")]);
    return accountsData({ accounts, starts: made, lastTests, deepTests, models, canStore: starts.canStore(), gaps, reach, usage, reader: { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) }, now: now() });
  }

  /**
   * How a write on Starting agents ended. Asked in JSON (the React page), the page is told where to go next and the line
   * to say, and the same press received again is told it was done (once.ts keeps a 201 or 202 with a Location). A form
   * sent without it is redirected there with its code, as before.
   */
  async function ended(request: IncomingMessage, response: ServerResponse, location: string, code: NoticeCode, ids: NoticeIds = {}, status: 201 | 202 = 202) {
    const to = done(location, code, ids);
    if (!host.wantsJson(request)) return redirect(response, to);
    const said = await noticeOf(db, new URL(to, "http://console").searchParams);
    host.json(response, status, { href: location, notice: said?.words ?? "", ...(said?.kind === "bad" ? { bad: true } : {}) } satisfies AccountsAnswer, { Location: location });
  }

  /** Why a write on Starting agents was not done: said in place to the React page, or on a page of its own. The token typed is never sent back. */
  function refused(request: IncomingMessage, response: ServerResponse, status: number, problem: string) {
    if (host.wantsJson(request)) host.json(response, status, { problem } satisfies AccountsAnswer);
    else send(response, status, messagePage("Not done", problem));
  }

  /** The pull requests merged since the day began (day.ts `dayStart`), newest first: Done today's rows. */
  async function mergedToday(at: Date): Promise<MergedPull[]> {
    const { rows } = await db.query<{ number: number; title: string; closes: number[] | null; merged_at: Date | string; author_login: string | null }>(
      "select number, title, closes, merged_at, author_login from console.github_items where is_pull and merged_at >= $1 order by merged_at desc limit 100",
      [dayStart(at)],
    );
    return rows.map((row) => ({ number: row.number, title: row.title, closes: row.closes ?? [], mergedAt: new Date(row.merged_at), askedBy: row.author_login ?? "Unknown" }));
  }

  /** The titles of these issues, as the copy holds them: the chips of what a row waits on. */
  async function titlesOf(numbers: readonly number[]): Promise<Map<number, string>> {
    if (!numbers.length) return new Map();
    const { rows } = await db.query<{ number: number; title: string }>("select number, title from console.github_items where number = any($1::int[])", [[...new Set(numbers)]]);
    return new Map(rows.map((row) => [row.number, row.title]));
  }

  /**
   * `GET /work.json` (#7420): the starts that hold a slot, the line, the plans waiting for this reader's yes and the pull
   * requests, as one row per piece of work, with every word the page shows. Nothing a row says is typed in the browser.
   */
  async function workRead(session: Session): Promise<WorkData> {
    const at = now();
    const owner = host.isOwner(session.githubId);
    const reader = { githubId: session.githubId, owner };
    const [running, line, cap, accounts, stall, open, merged, cards, answered, goes, waitingCut, stuck, paused, movable] = await Promise.all([
      queue.runningStarts(),
      queue.line(),
      atATime(db),
      starts.accounts(),
      stallSettings(db),
      host.openPulls(at),
      mergedToday(at),
      // What an answer to an agent's question does now is said on its options (#6887), so it is read with them.
      host.cards.open(CARDS_MOST, reader, { answers: true }),
      host.cards.answered(ANSWERED_TODAY_MOST),
      goStarts(db),
      // What else waits on this reader (#7600, once the Inbox's), read beside the rest (#7665) and cut once the cards are
      // known: read as the sidebar reads it, with the cards' issues left out so a thing waits once.
      waitingLater(db, { githubId: session.githubId, login: session.login, owner }, at, WAITS_READ),
      // Everything stuck lives in Needs you (#7646): every stuck pull request, and the stuck claims, all of them for the owner
      // and anyone else's own (`stallWaitsOn`, as the sidebar counts them). A claim waiting on its account's usage is no fix's:
      // it waits under Running. Both read beside the rest (#7665).
      stuckNow(db, at),
      outOfUsageNow(db, at),
      queue.stoppedAtLimit(),
    ]);
    const waiting = waitingCut(new Set(cards.map((card) => card.issue)));
    const waitedOn = line.flatMap((row) => [...(row.after !== null ? [row.after] : []), ...row.blockedBy]);
    const [titles, stitch] = await Promise.all([titlesOf(waitedOn), stitchInput(db, open.pulls)]);
    return workData({
      now: at,
      owner,
      reader: session.githubId,
      atATime: cap,
      running: running.map((start) => ({ start, said: tileOf(start, accounts, stall.flagHours, at) })),
      line,
      cards,
      waiting,
      stuck: stuck.filter((item) => item.kind === "pull" || owner || stallWaitsOn(item, reader)),
      paused,
      movable: movableOf(running, movable, at),
      answered: answered.cards.filter((card) => card.answeredAt !== null && card.answeredAt >= dayStart(at)),
      pulls: open.pulls,
      fixes: open.fixes,
      merged,
      titles,
      readAt: open.readAt,
      goes,
      stitch,
    });
  }

  return {
    /**
     * The part of an issue's page about agents, and the line at its top that
     * says what is happening now (issue-now.ts), read together so the starts
     * and the plan are read once.
     */
    async forIssue(session: Session, found: Item, agents: readonly WorkingAgent[] = [], stall: Stall | null = null, keep = false): Promise<{ html: string; now: NowLine }> {
      const read = () => Promise.all([starts.accounts(), starts.forIssue(found.number), starts.planFor(found.number), queue.forIssue(found.number)]);
      // Kept with the rest of the issue's page when it is a load (server.ts `showItem`): a start, a plan or a queue row on it announces it.
      const [accounts, made, plan, inLine] = keep && host.keptForIssue ? await host.keptForIssue(`issue-starts:${found.number}`, found.number, read) : await read();
      const owner = host.isOwner(session.githubId);
      const queued = inLine.map((row) => ({ row, cancel: owner || row.byGithubId === session.githubId }));
      // Blocked (#7181) stops a new plan, not the build of one already posted, which waits in line.
      const refusal = notStartable(found, plan ? "build" : "plan");
      // Said as "Blocked by" only when that is all that stops it: a closed or parked issue says nothing of its blockers.
      const blockedBy = refusal !== null && notStartable({ ...found, blockedBy: [] }) === null ? found.blockedBy : [];
      const at = now();
      // Starts that reached a session since gone from the issue are neither on their way nor "did not check in".
      const { answered, planAt } = await answeredStarts(db, starts, found.number, agents, made, at);
      const live = liveWork(found.number, agents, made, at, planAt, answered);
      // An open incident (#7059): "Investigate", its investigation under way, or its finding, by the one rule Health draws with too (investigations.ts).
      const incident = found.labels.includes("incident") && !found.isPull && !["done", "dropped"].includes(found.state);
      const investigate = incident ? investigateView({ number: found.number, incident, open: true }, (await incidentFacts(db, [found.number], at)).get(found.number)) : null;
      // Before a press, what each account that could be started is said to lack for this issue (gaps.ts), once per connector. A warning,
      // never a refusal: read once for every account, and a failure to read it shows the page without it.
      const ready = accounts.filter((account) => canBeStarted(account, at));
      const warnings =
        refusal || !ready.length
          ? []
          : await Promise.all([readKnown(db), plan ? starts.plan(plan.id) : null])
              .then(([known, text]) => warningLines(ready.flatMap((account) => startWarnings(known, account, startWords(found, text?.body ?? null)))))
              .catch(() => []);
      const html = issueAgents(session, found.number, { owner, refusal, blockedBy, accounts, starts: made, plan, agents, warnings, answered, queued, live: live.length ? liveWords(live, at) : null }, at);
      const line = nowLine(
        {
          number: found.number,
          state: found.state,
          pulls: found.pulls,
          live,
          // On an incident the finding is the plan that matters, and only while its card is open (`investigate` below).
          plan: plan && !incident ? { id: plan.id, card: plan.card, standing: plan.standing } : null,
          stall,
          claimedBy: found.claimedBy,
          canStart: refusal === null && ready.length > 0,
          ...(investigate ? { investigate } : {}),
          hold: found.hold,
        },
        at,
      );
      // Where the card is for this reader (#7385): a plan on its issue's row of Work, a finding on a row of its own there (#7600),
      // for a reader who may answer it; for anyone else the planning agent's page, which draws it read-only, else this page's agents.
      if (line.action?.kind !== "card") return { html, now: line };
      const cardId = line.action.card;
      const card = cardId !== null ? await host.cards.get(cardId) : null;
      const planner = agents.find((agent) => agent.planWaiting?.card === cardId);
      // With no card to read, who asked is not known: the owner, who answers any, finds it on Work; anyone else where the plan is drawn.
      const elsewhere = planner ? agentHref(planner.id) : `${hrefOf(found)}#agents`;
      const href = card
        ? cardHref({ id: card.id, issue: found.number, onIssueRow: isWorkPlan(card), byGithubId: card.byGithubId }, { githubId: session.githubId, owner }, elsewhere)
        : owner
          ? workIssueHref(found.number)
          : elsewhere;
      return { html, now: { ...line, action: { ...line.action, href } } };
    },

    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";

      if (path === ACCOUNTS_READ.url && !posting) {
        // What each reader may press is on their own accounts only, so the answer is kept per person.
        if (host.keptJson) await host.keptJson(request, response, ACCOUNTS_READ, String(session.githubId), () => accountsRead(session));
        else host.json(response, 200, await accountsRead(session));
        return true;
      }
      if (path === WORK_READ.url && !posting) {
        // Each reader's answer differs (whose yes a plan waits for, who may move and remove which rows), so it is kept per person.
        if (host.keptJson) await host.keptJson(request, response, WORK_READ, String(session.githubId), () => workRead(session));
        else host.json(response, 200, await workRead(session));
        return true;
      }
      if (path === OLD_SETUP_PATH && !posting) {
        redirect(response, setupHref(url.searchParams.get("label") ?? "", setupStepOf(url.searchParams.get("step")) ?? undefined, depthOf(url.searchParams.get("depth"))));
        return true;
      }
      if (path === ACCOUNTS_ADDRESS_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // Replacing is its own small dialog, which closes when saved; the setup goes on to its last step, the test.
        const replacing = form.get("from") === "replace";
        // Which of the account's two tasks (#7010): the deep one has its own setup, over the same page.
        const depth = depthOf(form.get("depth"));
        try {
          await starts.setAddress(session, label, (form.get("url") ?? "").trim(), (form.get("token") ?? "").trim(), depth);
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          // The page keeps the address typed for another try; the token is never sent back.
          refused(request, response, 422, error.message);
          return true;
        }
        await audit(db, "agent_start_address_set", session, { account: label, depth });
        await ended(request, response, replacing ? ACCOUNTS_PATH : setupHref(label, 4, depth), "address_stored");
        return true;
      }
      if (path === ACCOUNTS_REMOVE_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // The guard (#6880): nothing is removed unless the account's name was typed out. The page keeps the button off until
        // it matches; this is what holds for a form sent by hand.
        if ((form.get("typed") ?? "").trim() !== label) {
          refused(request, response, 422, `Type ${label} exactly to remove its start address.`);
          return true;
        }
        // Already gone (removed in another tab) ends the same way: no address. The standard one takes the deep one with it (#7010).
        const depth = depthOf(form.get("depth"));
        if (await starts.removeAddress(session, label, depth)) await audit(db, "agent_start_address_removed", session, { account: label, depth });
        await ended(request, response, ACCOUNTS_PATH, "address_removed");
        return true;
      }
      if ((path === LIMIT_PATH || path === LIMIT_CLEAR_PATH) && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // A person marks only their own account: one of their open connections, by name.
        const own = (await starts.accounts()).find((account) => account.githubId === session.githubId && account.label === label);
        if (!own) {
          refused(request, response, 403, "That is not one of your connected Claude accounts.");
          return true;
        }
        if (path === LIMIT_CLEAR_PATH) {
          if (await clearLimit(db, own, session.login, now())) await audit(db, "account_limit_cleared", session, { account: label });
        } else {
          const hours = Number(form.get("hours") ?? "");
          if (!(LIMIT_HOURS as readonly number[]).includes(hours)) {
            refused(request, response, 422, "Pick how long the account is at its limit.");
            return true;
          }
          await markLimit(db, own, { until: new Date(now().getTime() + hours * 3_600_000), by: session.login, byAgent: false }, now());
          await audit(db, "account_limit_marked", session, { account: label, hours });
        }
        await ended(request, response, ACCOUNTS_PATH, path === LIMIT_CLEAR_PATH ? "limit_cleared" : "limit_marked");
        return true;
      }
      if (path === ACCOUNTS_TEST_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // Asked from the setup's last step, the answer is shown there.
        // A test of the account's deep task tests that task (#7010).
        const depth = depthOf(form.get("depth"));
        const back = form.get("from") === "setup" ? setupHref(label, 4, depth) : ACCOUNTS_PATH;
        try {
          const started = await starts.start({ kind: "test", issue: null, account: { githubId: session.githubId, label }, by: session, depth });
          await audit(db, "agent_started", session, { start: started.id, kind: "test", account: started.account, depth });
          await ended(request, response, back, "test_started", { start: started.id }, 201);
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          // A start the console refused has no row, so the page says why.
          if (!error.failed) {
            refused(request, response, 409, error.message);
            return true;
          }
          // One Anthropic refused is on the page as a row: this person's newest test in that account.
          const row = await starts.lastTest(session, label, depth);
          await ended(request, response, back, "test_failed", row ? { start: row.id } : {}, 201);
        }
        return true;
      }

      // Review and Turn into issue on a Stitch pull request's row of Work (#7758): the press is the yes. JSON only, from the React page.
      const stitching = posting ? /^\/pulls\/(\d{1,9})\/stitch-(review|issue)$/.exec(path) : null;
      if (stitching) {
        await host.requireCsrf(request, session);
        const number = Number(stitching[1]);
        const stitch = host.stitch;
        if (!stitch) {
          host.json(response, 503, { problem: "The console cannot start Stitch reviews here." });
          return true;
        }
        try {
          if (stitching[2] === "review") {
            const placed = await startReview(db, queue, number, session, () => stitch.refreshWriters(), (line) => host.log?.(line));
            const notice = placed.already
              ? `A review of #${number} was already ${placed.state === "started" ? "running" : "in line"}, so no second one was started.`
              : placed.state === "started"
                ? `Review of #${number} started in ${placed.started.account}.`
                : `Review of #${number} waits in line${placed.reason ? `: ${placed.reason}` : "."}`;
            host.json(response, 200, { notice });
          } else {
            const acts = stitch.acts();
            if (!acts) {
              host.json(response, 403, { problem: "The console is not connected to GitHub, so nothing can be filed from here." });
              return true;
            }
            const filed = await turnIntoIssue(db, acts, number, { githubId: session.githubId, login: session.login, name: await stitch.askerName(session) }, now());
            host.json(response, 200, { notice: filed.already ? `#${number} was already turned into #${filed.issue}.` : `Filed #${filed.issue} from #${number}, in triage.` });
          }
        } catch (error) {
          if (error instanceof NotStarted) host.json(response, error.failed ? 502 : 409, { problem: error.message });
          else if (error instanceof NotValid || error instanceof NotAllowed) host.json(response, 422, { problem: error.message });
          else if (stitching[2] === "issue") {
            host.log?.(JSON.stringify({ event: "write_failed", what: "stitch_issue", number, reason: (error as Error).message }));
            host.json(response, 502, { problem: refusalWords(error) });
          } else throw error;
        }
        return true;
      }

      // "Fix conflicts" / "Fix checks" on a pull request (#7052): the press is the yes, so there is no plan and no confirm.
      const fixing = posting ? /^\/pulls\/(\d{1,9})\/fix$/.exec(path) : null;
      if (fixing) {
        const form = await host.requireCsrf(request, session);
        const number = Number(fixing[1]);
        // Back to the page the press was made on: the pull request's own, or an issue's strip. The Work page asks for JSON.
        const asked = form.get("back") ?? "";
        const back = /^\/(?:pulls|issues)(?:\/\d{1,9})?$/.test(asked) ? asked : `/pulls/${number}`;
        try {
          const { placed } = await startFix(db, queue, number, session, now());
          // The Work page asks for JSON (#7182, #7420): it draws the chip that takes the button's place from this
          // answer, the same status its next read gives. A second press is handed the same chip (`already`), never a second agent.
          if (host.wantsJson(request)) {
            // The fix is placed: a failed read of its status leaves the chip to the page's next read, never a "not started".
            const said = await pressesOn(db, [{ kind: "chore", issue: number }], now(), () => starts.accounts())
              .then((presses) => presses.get(number))
              .catch(() => undefined);
            // `href` is its row on the Work page, where a press made elsewhere can point.
            const answer: FixAnswer = { press: said ? chipOf(said) : null, already: placed.already === true, href: workRowHref(placed.row) };
            host.json(response, 200, answer);
            return true;
          }
          // Back to the page it was pressed on, where the button is now its status (#7182). A press handed the fix already under way
          // says "Already". A form from a Pull requests page drawn before it became Work (#7420) lands on the pull request's own
          // page, which draws a notice line.
          const landing = back === "/pulls" ? `/pulls/${number}` : back;
          const location = placed.state === "started" ? done(landing, "fix_started", { start: placed.started.id }) : done(landing, "queued", { n: number });
          redirect(response, placed.already ? doneAgain(location) : location);
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          if (host.wantsJson(request)) {
            host.json(response, error.failed ? 502 : 409, { problem: error.message } satisfies FixAnswer);
            return true;
          }
          const found = await readItem(db, number);
          if (!found) return false;
          await host.showIssue(response, session, error.failed ? 502 : 409, found, { problem: error.message });
        }
        return true;
      }

      // "Investigate" on an incident (#7059): the press is the yes to look, so there is no plan and no confirm.
      const investigating = posting ? /^\/issues\/(\d{1,9})\/investigate$/.exec(path) : null;
      if (investigating) {
        const form = await host.requireCsrf(request, session);
        const number = Number(investigating[1]);
        // Back to the page the press was made on: Health, or the incident's own page (and the Inbox, from a page drawn before #7076 moved incidents out).
        const asked = form.get("back") ?? "";
        // The React Inbox draws no notice line (#7180), so a press from a stale Inbox page lands on the incident's page instead.
        const back = asked === "/health" || /^\/issues\/\d{1,9}$/.test(asked) ? asked : `/issues/${number}`;
        try {
          const placed = await startInvestigation(db, queue, number, session, now());
          const location = placed.state === "started" ? done(back, "investigate_started", { start: placed.started.id }) : done(back, "queued", { n: number });
          // Health's Overview is a React page and asks for JSON (#7183): it says the outcome itself and reads its rows again.
          // A press handed the investigation already under way (#7182) says so, and started nothing.
          if (host.wantsJson(request)) {
            const words = placed.already ? `An investigation of #${number} is already under way.` : placed.state === "started" ? `Investigation of #${number} started.` : `Investigation of #${number} is waiting in the queue.`;
            host.json(response, 200, { notice: words });
          } else redirect(response, placed.already ? doneAgain(location) : location);
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          if (host.wantsJson(request)) {
            host.json(response, error.failed ? 502 : 409, { problem: error.message });
            return true;
          }
          const found = await readItem(db, number);
          if (!found) return false;
          await host.showIssue(response, session, error.failed ? 502 : 409, found, { problem: error.message });
        }
        return true;
      }

      // Cancel on a start waiting in line (#7018): its asker's, or the owner's. The Work page asks for JSON; an issue's page sends a form.
      const cancelling = posting ? /^\/queue\/(\d{1,12})\/cancel$/.exec(path) : null;
      if (cancelling) {
        const form = await host.requireCsrf(request, session);
        const asked = form.get("back") ?? "";
        const back = /^\/issues\/\d{1,9}$/.test(asked) ? asked : WORK_PATH;
        const removed = await queue.cancel(Number(cancelling[1]), { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) });
        if (host.wantsJson(request)) host.json(response, removed ? 200 : 409, removed ? { ok: true } : { problem: "That start is no longer waiting in line." });
        else redirect(response, removed ? done(back, "queue_cancelled") : doneAgain(done(back, "queue_cancelled")));
        return true;
      }

      // Release on a stuck tile (#7353): frees the slot its start holds, keeping its branch and pull request. The asker's or the owner's.
      const releasing = posting ? /^\/queue\/start\/(\d{1,12})\/release$/.exec(path) : null;
      if (releasing) {
        await host.requireCsrf(request, session);
        const [accounts, stall] = await Promise.all([starts.accounts(), stallSettings(db)]);
        // The tile's own rule decides whether it is stuck, on the start as `release` reads it, so the page and this answer cannot disagree.
        const released = await queue.release(Number(releasing[1]), { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) }, (holding) =>
          tileOf(holding, accounts, stall.flagHours, now()).actions.includes("release"),
        );
        if ("refused" in released) host.json(response, released.refused === "not_allowed" ? 403 : 409, { problem: RELEASE_REFUSED[released.refused] });
        else host.json(response, 200, { ok: true, notice: releasedWords(released) });
        return true;
      }

      // "Move to another account" on a build paused at its account's limit (#7732): its asker's or the owner's. Any account
      // with room but the one it left, or the one named by its name and person.
      const movingStart = posting ? /^\/queue\/start\/(\d{1,12})\/move$/.exec(path) : null;
      if (movingStart) {
        const form = await host.requireCsrf(request, session);
        const label = (form.get("account") ?? "").trim();
        const person = (form.get("person") ?? "").trim();
        let to: { githubId: number; label: string } | null = null;
        if (label) {
          const named = (await starts.accounts()).filter((one) => one.label === label && (!person || one.login === person));
          if (named.length !== 1 || !named[0]) {
            host.json(response, 409, { problem: named.length ? `More than one person has an account named ${label}: pick it again.` : `No connected Claude account is named ${label}.` });
            return true;
          }
          to = { githubId: named[0].githubId, label: named[0].label };
        }
        const moved = await moveStart(db, queue, Number(movingStart[1]), { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) }, to, now());
        if ("refused" in moved) host.json(response, moved.refused === "not_allowed" ? 403 : 409, { problem: MOVE_REFUSED[moved.refused] });
        else host.json(response, 200, { ok: true, notice: movedNotice(moved) });
        return true;
      }

      // The owner's "Start now" on a waiting row (#7353): it drops its `after`, goes first, and the line runs.
      const startingNow = posting ? /^\/queue\/(\d{1,12})\/start-now$/.exec(path) : null;
      if (startingNow) {
        const form = await host.requireCsrf(request, session);
        const said = await queue.startNow(Number(startingNow[1]), { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) }, form.get("again") === "1");
        if (!("refused" in said)) host.json(response, 200, { ok: true, notice: startedNowWords(said) });
        else if (said.refused === "asks_first") host.json(response, 409, { problem: startNowConfirm(said.row) ?? START_NOW_REFUSED.not_waiting, confirm: true });
        else if (said.refused === "not_started") host.json(response, 409, { problem: said.reason });
        else host.json(response, said.refused === "not_allowed" ? 403 : 409, { problem: START_NOW_REFUSED[said.refused] });
        return true;
      }

      // Build on a build that waits for a yes (#7353, #7420): the same answer on its plan's card that Review gives, so the yes,
      // its audit and every refusal are the card's own.
      const building = posting ? /^\/queue\/(\d{1,12})\/build$/.exec(path) : null;
      if (building) {
        const form = await host.requireCsrf(request, session);
        // The depth a person switched the build to on its row (#7010); left out, its plan's.
        const depth = form.get("depth");
        const owner = host.isOwner(session.githubId);
        const row = (await queue.line()).find((one) => one.id === Number(building[1]));
        const press = row && row.card !== null ? buildPress(row, await host.cards.get(row.card), { githubId: session.githubId, owner }) : null;
        if (!row || !press) {
          host.json(response, 409, { problem: "That build no longer waits for a yes you can give here. Its row on Work says where it stands." });
          return true;
        }
        let answered: Awaited<ReturnType<Cards["answer"]>>;
        try {
          answered = await host.cards.answer(press.card.id, { option: press.option, ...(isDepth(depth) ? { depth } : {}) }, { githubId: session.githubId, login: session.login, owner });
        } catch (error) {
          if (!(error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid)) throw error;
          host.json(response, error instanceof NotStarted && error.failed ? 502 : error instanceof NotAllowed ? 403 : 409, { problem: error.message });
          return true;
        }
        const number = press.card.issue;
        if (!answered.done && answered.card.state === "withdrawn") host.json(response, 409, { problem: `A newer plan was posted on #${number}, so nothing was started. Its card is the one to answer.` });
        // The same words as a start pressed anywhere else (work-data.ts `placedWords`).
        else if (answered.notStarted) host.json(response, 200, { ok: true, notice: `Answered. Nothing was started: ${answered.notStarted}` });
        else if (answered.started) host.json(response, 200, { ok: true, notice: placedWords(number, { state: "started", ...(answered.started.already ? { already: true as const } : {}) }) });
        else if (answered.queued) host.json(response, 200, { ok: true, notice: placedWords(number, { state: "waiting", place: answered.queued.place, ...(answered.queued.already ? { already: true as const } : {}) }) });
        else host.json(response, 200, { ok: true, notice: `The plan on #${number} was already answered.` });
        return true;
      }

      // Start all over Needs you (#7017): each card the page counted is answered with its recommended building option, as
      // this reader's own pick, through the same answer as a press on it; a refusal on one is said, and the rest still start.
      if (path === START_ALL_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const owner = host.isOwner(session.githubId);
        const named = [...new Set((form.get("cards") ?? "").split(",").filter((one) => /^\d{1,12}$/.test(one)).map(Number))];
        // As many as Work reads open cards (`workRead`), so the count on the button is what is answered.
        const asked = named.slice(0, CARDS_MOST);
        if (!asked.length) {
          host.json(response, 400, { problem: "No plan was named to start." });
          return true;
        }
        const ended: StartAllEnd[] = [];
        const goes: number[] = [];
        for (const id of asked) {
          const card = await host.cards.get(id);
          const option = card && card.state === "open" && isWorkPlan(card) && mayAnswer(card, { githubId: session.githubId, owner }) ? recommendedBuild(card) : null;
          if (!card || option === null) {
            ended.push({ issue: card?.issue ?? null, state: "not_started", why: `${card ? `#${card.issue}` : `Card ${id}`} no longer waits for a yes you can give here` });
            continue;
          }
          try {
            const answered = await host.cards.answer(card.id, { option, heldStaysOpen: true }, { githubId: session.githubId, login: session.login, owner });
            if (answered.done && card.givesGo) goes.push(card.issue);
            if (answered.started) ended.push({ issue: card.issue, state: "started" });
            else if (answered.queued) ended.push({ issue: card.issue, state: "waiting" });
            else ended.push({ issue: card.issue, state: "not_started", why: answered.card.state === "withdrawn" ? `A newer plan replaced the one on #${card.issue}` : `#${card.issue} was already answered` });
          } catch (error) {
            // One card's failure is said with the rest, never thrown: the cards before it were answered, and the ones after it are still tried.
            const known = error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid;
            if (!known) host.log?.(JSON.stringify({ event: "start_all_failed", card: card.id, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
            ended.push({ issue: card.issue, state: "not_started", why: known ? error.message.replace(/\.$/, "") : `#${card.issue} could not be started: the console failed, so press its Review` });
          }
        }
        const words = startAllWords(ended, { goes, notTried: named.length - asked.length });
        host.json(response, 200, ended.some((one) => one.state !== "not_started") ? { ok: true, notice: words } : { ok: true, notice: words, bad: true });
        return true;
      }

      // Hold on a step started on an epic's go (#7017): its giver's or the owner's, while it has no pull request.
      const holding = posting ? /^\/goes\/card\/(\d{1,12})\/hold$/.exec(path) : null;
      if (holding) {
        await host.requireCsrf(request, session);
        const held = await holdGo(db, queue, Number(holding[1]), { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) }, now());
        if ("refused" in held) host.json(response, held.refused === "not_allowed" ? 403 : 409, { problem: HOLD_REFUSED[held.refused] });
        else if (held.held === "line") host.json(response, 200, { ok: true, notice: `Held #${held.issue}: its plan waits for a yes again.` });
        else
          host.json(response, 200, {
            ok: true,
            notice: held.told
              ? `Held #${held.issue}: its slot is free, its plan waits for a yes again, and its agent is told to stop on its next call.`
              : `Held #${held.issue}: its slot is free and its plan waits for a yes again, but its agent could not be told to stop. Message it from its page.`,
          });
        return true;
      }

      // The owner moves a row of the line (#7179): to the top, to the end, or right above another row.
      const moving = posting ? /^\/queue\/(\d{1,12})\/move$/.exec(path) : null;
      if (moving) {
        const form = await host.requireCsrf(request, session);
        const before = /^\d{1,12}$/.test(form.get("before") ?? "") ? Number(form.get("before")) : null;
        const to: MoveTo | null = form.get("to") === "top" ? { top: true } : form.get("to") === "end" ? { end: true } : form.get("to") === "before" && before !== null ? { before } : null;
        if (!to) host.json(response, 400, { problem: "That is not a place in the line." });
        else if (!host.isOwner(session.githubId)) host.json(response, 403, { problem: "Only the owner reorders the line." });
        else if (await queue.move(Number(moving[1]), to, { githubId: session.githubId, login: session.login, owner: true })) host.json(response, 200, { ok: true });
        else host.json(response, 409, { problem: "That start is no longer waiting in line where it was." });
        return true;
      }

      // A page opened before the addresses moved (#6861) still sends to the old one.
      const starting = /^(?:\/work)?\/issues\/(\d{1,9})\/start$/.exec(path);
      if (!starting || !posting) return false;
      const form = await host.requireCsrf(request, session);
      const found = await readItem(db, Number(starting[1]));
      if (!found || found.isPull) return false;
      const kind = form.get("kind") ?? "";
      const named = /^(\d{1,12}):(.{1,40})$/.exec(form.get("account") ?? "");
      const plan = /^\d{1,12}$/.test(form.get("plan") ?? "") ? Number(form.get("plan")) : null;
      // Pressed on the Roadmap (#7181), which asks for JSON: told where its start landed, or why it was refused, in place.
      const asJson = host.wantsJson(request);
      try {
        if (!isKind(kind)) throw new NotStarted("That is not a kind of start.");
        const refusal = notStartable(found, kind);
        if (refusal) throw new NotStarted(refusal);
        // An agent live on it (issue-now.ts) makes a second start a deliberate second press (#6950): the page asks, naming it,
        // and sends the same start again with `again`. The server holds this, so it holds with no script too. A stalled claim is not live.
        if (form.get("again") !== "1") {
          const at = now();
          const live = await liveOn(db, starts, found.number, at);
          // A start of the same kind still on its way would be refused as a second press anyway: that refusal says why, not a confirm it would follow.
          if (live.length && !sameKindOnItsWay(live, kind)) {
            // The Roadmap offers no start on an issue an agent is on; one that arrived meanwhile is said, and its page asks.
            if (asJson) throw new NotStarted(`${liveWords(live, at)} Open #${found.number} to start another.`);
            const fields: Record<string, string> = { kind, account: form.get("account") ?? "", ...(plan !== null ? { plan: String(plan) } : {}), ...(isDepth(form.get("depth")) ? { depth: form.get("depth") ?? "" } : {}) };
            await host.showIssue(response, session, 409, found, { confirm: { words: liveWords(live, at), fields } });
            return true;
          }
        }
        // Through the start queue (#7018): it starts now when a slot is free, else waits in line, and the line says so.
        // The depth picked in the menu (#7010); left out, a build's plan's and a plan's standard.
        const depth = form.get("depth");
        const placed = await queue.add({ kind, issue: found.number, account: named ? { githubId: Number(named[1]), label: named[2] ?? "" } : null, by: session, plan: kind === "build" ? plan : null, ...(isDepth(depth) ? { depth } : {}) });
        // It lands on its own row on Work, running or waiting (#7179), from an issue's page and from the Roadmap alike.
        // A build asked for again on the plan whose build is already in line is not refused (#7187): it lands on that row.
        // The Roadmap stays where it is and says where the start went (#7420); an issue's page lands on its row of Work.
        if (asJson) host.json(response, 200, { notice: placedWords(found.number, placed), href: workRowHref(placed.row) });
        else redirect(response, workRowHref(placed.row));
      } catch (error) {
        if (!(error instanceof NotStarted)) throw error;
        if (asJson) host.json(response, error.failed ? 502 : 409, { problem: error.message });
        else await host.showIssue(response, session, error.failed ? 502 : 409, found, { problem: error.message });
      }
      return true;
    },
  };
}
