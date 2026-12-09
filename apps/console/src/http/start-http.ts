/**
 * The routes for starting agents (src/starts.ts): Settings, Starting agents,
 * the setup that opens over it for one account, replacing and removing a
 * stored start address, the Start control on an
 * issue's page, and the Queue page's read and its writes (web/pages/queue.tsx). Every one needs a signed-in person, and every change checks
 * the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { WorkingAgent } from "../agent-talk.js";
import { answeredStarts, liveOn, liveWords, liveWork, nowLine, sameKindOnItsWay, type NowLine } from "../issue-now.js";
import type { Stall } from "../stalls.js";
import type { Confirm } from "./work-pages.js";
import { again as doneAgain, done, refusedFor } from "./notice.js";
import type { Viewer } from "./pages.js";

import { audit } from "../audit.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import { kindTitle, rowAsker, type MoveTo, type NotReleased, type Queue, type QueueRow, type Released, type RunningStart, type StartedNow } from "../queue.js";
import { buildOption, mayAnswer, type Card, type Cards } from "../cards.js";
import { NotAllowed, NotValid } from "../github-act.js";
import { atATime } from "../settings.js";
import { canBeStarted, queueRowLine, queueTileOf, standingWords, startNowConfirm } from "../facts.js";
import { clock } from "../day.js";
import { stallSettings } from "../settings.js";
import { accountWhy, NotStarted, notStartable, START_KINDS, type Account, type AnyKind, type StartKind, type Starts } from "../starts.js";
import { hrefOf, item as readItem, type Item } from "../work.js";
import { QUEUE_PATH, QUEUE_READ, type FixAnswer, type QueueData, type Read } from "../../web/routes.js";
import { openGaps, reachOf, readKnown, startWarnings, startWords, warningLines } from "../gaps.js";
import { accountUsage, clearLimit, markLimit } from "../usage.js";
import { startFix } from "../fixes.js";
import { pressesOn } from "../presses.js";
import { chipOf } from "./pulls-data.js";
import { incidentFacts, investigateView, startInvestigation } from "../investigations.js";
import { LIMIT_CLEAR_PATH, LIMIT_HOURS, LIMIT_PATH } from "./usage-pages.js";
import { CARDS_PATH } from "./pages.js";
import { ACCOUNTS_PATH, ADDRESS_PATH, REMOVE_PATH, REPLACE_PATH, SETUP_PATH, accountsPage, isSetupStep, issueAgents, removeDialog, replaceDialog, setupDialog, setupHref, type SetupStep } from "./start-pages.js";

export interface StartHost {
  db: Db;
  starts: Starts;
  /** The start queue every start but a test goes through (queue.ts, #7018). */
  queue: Queue;
  /** The plans' cards: the Queue's "Build it" answers one exactly as the Inbox does (#7353). */
  cards: Pick<Cards, "get" | "open" | "answer">;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  /** Answers a React page's read or write as JSON. */
  json(response: ServerResponse, status: number, body: unknown): void;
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
  /** Whether this GitHub account is the owner (home.ts `personFor`): a gap's row links to the Inbox only for whoever it waits on. */
  isOwner(githubId: number): boolean;
}

/** A running start's tile (facts.ts `queueTileOf`), from the start's own tie to its session (#7196), never from whether the Agents page lists that session (#7353). */
export function tileOf(start: RunningStart, accounts: readonly Account[], flagHours: number, at: Date) {
  const account = accounts.find((one) => one.githubId === start.accountGithubId && one.label === start.account);
  return queueTileOf({ sentAt: start.startedAt, session: start.session, limitUntil: start.limitUntil, accountWhy: account ? accountWhy(account, at) : null, flagHours }, at, clock);
}

/** Why a release freed nothing, as the Queue page says it. */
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

/** Why "Start now" did nothing, as the Queue page says it. */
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

const isKind = (value: string): value is StartKind => (START_KINDS as readonly string[]).includes(value);

export function createStartRoutes(host: StartHost) {
  const { db, starts, queue, now, send, redirect } = host;

  /** Starting agents, with one account's setup open over it when `setup` names one of this person's own. */
  const showAccounts = async (
    response: ServerResponse,
    session: Session,
    status: number,
    shown: {
      problem?: string;
      setup?: { label: string; step?: SetupStep; typedUrl?: string; problem?: string };
      /** Replacing or removing the stored address of one of this person's own accounts, as a dialog over the page. */
      address?: { label: string; doing: "replace" | "remove"; typedUrl?: string; problem?: string };
    } = {},
  ) => {
    const setup = shown.setup;
    const address = shown.address;
    // The setup's last step shows this person's newest test in that account; asked beside the page's own reads.
    const [accounts, made, lastTest, gaps, reach, usage] = await Promise.all([
      starts.accounts(),
      starts.recent(),
      setup ? starts.lastTest(session, setup.label) : null,
      openGaps(db),
      reachOf(db),
      accountUsage(db, now()),
    ]);
    const canStore = starts.canStore();
    const account = setup ? accounts.find((one) => one.githubId === session.githubId && one.label === setup.label) : undefined;
    // An account that is not this person's opens no setup. What was refused there is still said, on the page.
    if (setup && !account && !setup.problem) return redirect(response, ACCOUNTS_PATH);
    // Only an account of this person's own that has an address has one to replace or remove.
    const stored = address ? accounts.find((one) => one.githubId === session.githubId && one.label === address.label && one.ready) : undefined;
    const problem = shown.problem ?? (account ? undefined : setup?.problem) ?? (stored ? undefined : address?.problem);
    // What was refused there is still said, on the page, as it is for the setup.
    if (address && !stored && !address.problem) return redirect(response, ACCOUNTS_PATH);
    const dialog = address && stored ? { label: stored.label, setAt: stored.setAt, canStore, now: now(), ...(address.typedUrl ? { typedUrl: address.typedUrl } : {}), ...(address.problem ? { problem: address.problem } : {}) } : null;
    const over = dialog
      ? address?.doing === "remove"
        ? removeDialog(session, dialog)
        : replaceDialog(session, dialog)
      : setup && account
        ? setupDialog(session, {
            label: account.label,
            // Opened with no step named, it starts where this account is: at the test once an address is stored.
            step: setup.step ?? (account.ready ? 4 : 1),
            ready: account.ready,
            canStore,
            lastTest,
            now: now(),
            ...(setup.typedUrl ? { typedUrl: setup.typedUrl } : {}),
            ...(setup.problem ? { problem: setup.problem } : {}),
          })
        : "";
    // What was refused outside a dialog is said in the frame's notice line; a dialog says its own.
    const viewer: Viewer = refusedFor(session, problem);
    send(response, status, accountsPage(viewer, { accounts, starts: made, canStore, now: now(), gaps, reach, usage, reader: { githubId: session.githubId, owner: host.isOwner(session.githubId) } }, over));
  };

  /**
   * `GET /queue.json`: the starts that hold a slot and the line under them, with every word the page shows
   * (#7179). Nothing a row says is typed in the browser.
   */
  async function queueData(session: Session): Promise<QueueData> {
    const at = now();
    const owner = host.isOwner(session.githubId);
    const [running, line, cap, accounts, stall] = await Promise.all([queue.runningStarts(), queue.line(), atATime(db), starts.accounts(), stallSettings(db)]);
    const reader = { githubId: session.githubId, owner };
    // The open cards this reader may answer, read once, so a build that waits for a yes offers "Build it" to whoever may give it.
    const cardsOf = line.some((row) => row.state === "needs_yes" && row.card !== null) ? new Map((await host.cards.open(500, reader)).map((card) => [card.id, card])) : new Map<number, Card>();
    const issueHref = (kind: AnyKind, issue: number | null) => (issue === null ? null : hrefOf({ isPull: kind === "chore", number: issue }));
    return {
      atATime: cap,
      owner,
      running: running.map((start) => {
        const said = tileOf(start, accounts, stall.flagHours, at);
        return {
          start: start.start,
          row: start.row,
          kind: kindTitle(start.kind),
          issue: start.issue,
          title: start.title,
          issueHref: issueHref(start.kind, start.issue),
          account: start.account,
          words: said.words,
          symbol: said.symbol,
          reason: said.reason,
          // Release is the asker's or the owner's, as cancelling a row in line is.
          actions: owner || start.byGithubId === session.githubId ? said.actions : [],
          lastSeenAt: start.session ? start.session.lastSeenAt.toISOString() : null,
          agentHref: start.session ? `/agents/${start.session.id}` : null,
          holdsSlot: !start.limitUntil || start.limitUntil.getTime() <= at.getTime(),
        };
      }),
      line: line.map((row) => {
        const mayStartNow = owner && row.state === "waiting";
        return {
          id: row.id,
          kind: kindTitle(row.kind),
          issue: row.issue,
          title: row.title,
          account: row.account ?? "Console chooses",
          by: rowAsker(row),
          words: queueRowLine(row),
          symbol: row.state === "starting" ? ("run" as const) : ("wt" as const),
          // A row being started this second is the runner's: it can be neither moved nor removed.
          mayMove: owner && row.state !== "starting",
          mayRemove: (owner || row.byGithubId === session.githubId) && row.state !== "starting",
          // Start now is the owner's, on a row that waits: not on a hold, a yes still owed, or one already starting (#7353).
          mayStartNow,
          confirm: mayStartNow ? startNowConfirm(row) : null,
          mayBuild: buildPress(row, row.card !== null ? (cardsOf.get(row.card) ?? null) : null, reader) !== null,
          // A build still waiting for its yes is answered on its card, in the Inbox.
          href: row.state === "needs_yes" ? (row.card !== null ? `${CARDS_PATH}#card-${row.card}` : CARDS_PATH) : issueHref(row.kind, row.issue),
        };
      }),
    };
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
      const html = issueAgents(session, found.number, { refusal, blockedBy, accounts, starts: made, plan, agents, warnings, answered, queued, live: live.length ? liveWords(live, at) : null }, at);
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
        },
        at,
      );
      // The card is answered in Inbox; the page that draws the line does not import that page (no import cycle).
      const drawn = line.action?.kind === "card" ? { ...line, action: { ...line.action, href: line.action.card ? `${CARDS_PATH}#card-${line.action.card}` : CARDS_PATH } } : line;
      return { html, now: drawn };
    },

    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";

      if (path === ACCOUNTS_PATH && !posting) {
        await showAccounts(response, session, 200);
        return true;
      }
      if (path === `${QUEUE_PATH}.json` && !posting) {
        // The owner's answer differs from anyone else's (who may move and remove which rows), so it is kept per person.
        if (host.keptJson) await host.keptJson(request, response, QUEUE_READ, String(session.githubId), () => queueData(session));
        else host.json(response, 200, await queueData(session));
        return true;
      }
      if (path === SETUP_PATH && !posting) {
        const step = Number(url.searchParams.get("step") ?? "");
        await showAccounts(response, session, 200, { setup: { label: url.searchParams.get("label") ?? "", ...(isSetupStep(step) ? { step } : {}) } });
        return true;
      }
      if ((path === REPLACE_PATH || path === REMOVE_PATH) && !posting) {
        await showAccounts(response, session, 200, { address: { label: url.searchParams.get("label") ?? "", doing: path === REMOVE_PATH ? "remove" : "replace" } });
        return true;
      }
      if (path === ADDRESS_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        const typedUrl = (form.get("url") ?? "").trim();
        // Replacing is its own small dialog: it comes back there when refused, and to the page when saved.
        const replacing = form.get("from") === "replace";
        try {
          await starts.setAddress(session, label, typedUrl, (form.get("token") ?? "").trim());
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          // The address comes back for another try; the token never does.
          const again = { label, typedUrl: typedUrl.slice(0, 200), problem: error.message };
          await showAccounts(response, session, 400, replacing ? { address: { ...again, doing: "replace" } } : { setup: { ...again, step: 3 } });
          return true;
        }
        await audit(db, "agent_start_address_set", session, { account: label });
        // Saved from the setup, which goes on to its last step: the test. A replacement is done, and its row says when.
        redirect(response, done(replacing ? ACCOUNTS_PATH : setupHref(label, 4), "address_stored"));
        return true;
      }
      if (path === REMOVE_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // The guard (#6880): nothing is removed unless the account's name was typed out. The page's script only keeps
        // the button off until it matches; this is what holds with no script, or a form sent by hand.
        if ((form.get("typed") ?? "").trim() !== label) {
          await showAccounts(response, session, 400, { address: { label, doing: "remove", problem: `Type ${label} exactly to remove its start address.` } });
          return true;
        }
        // Already gone (removed in another tab) ends the same way: no address.
        if (await starts.removeAddress(session, label)) await audit(db, "agent_start_address_removed", session, { account: label });
        redirect(response, done(ACCOUNTS_PATH, "address_removed"));
        return true;
      }
      if ((path === LIMIT_PATH || path === LIMIT_CLEAR_PATH) && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // A person marks only their own account: one of their open connections, by name.
        const own = (await starts.accounts()).find((account) => account.githubId === session.githubId && account.label === label);
        if (!own) {
          await showAccounts(response, session, 403, { problem: "That is not one of your connected Claude accounts." });
          return true;
        }
        if (path === LIMIT_CLEAR_PATH) {
          if (await clearLimit(db, own, session.login, now())) await audit(db, "account_limit_cleared", session, { account: label });
        } else {
          const hours = Number(form.get("hours") ?? "");
          if (!(LIMIT_HOURS as readonly number[]).includes(hours)) {
            await showAccounts(response, session, 400, { problem: "Pick how long the account is at its limit." });
            return true;
          }
          await markLimit(db, own, { until: new Date(now().getTime() + hours * 3_600_000), by: session.login, byAgent: false }, now());
          await audit(db, "account_limit_marked", session, { account: label, hours });
        }
        redirect(response, done(ACCOUNTS_PATH, path === LIMIT_CLEAR_PATH ? "limit_cleared" : "limit_marked"));
        return true;
      }
      if (path === `${ACCOUNTS_PATH}/test` && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // Asked from the setup's last step, the answer is shown there.
        const fromSetup = form.get("from") === "setup";
        const back = fromSetup ? setupHref(label, 4) : ACCOUNTS_PATH;
        try {
          const started = await starts.start({ kind: "test", issue: null, account: { githubId: session.githubId, label }, by: session });
          await audit(db, "agent_started", session, { start: started.id, kind: "test", account: started.account });
          redirect(response, done(back, "test_started", { start: started.id }));
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          // A start that Anthropic refused is on the page as a row. One the console refused has no row, so the page says why.
          if (!error.failed) {
            await showAccounts(response, session, 409, fromSetup ? { setup: { label, step: 4, problem: error.message } } : { problem: error.message });
            return true;
          }
          // Its row is this person's newest test in that account.
          const row = await starts.lastTest(session, label);
          redirect(response, done(back, "test_failed", row ? { start: row.id } : {}));
        }
        return true;
      }

      // "Fix conflicts" / "Fix checks" on a pull request (#7052): the press is the yes, so there is no plan and no confirm.
      const fixing = posting ? /^\/pulls\/(\d{1,9})\/fix$/.exec(path) : null;
      if (fixing) {
        const form = await host.requireCsrf(request, session);
        const number = Number(fixing[1]);
        // Back to the page the press was made on: the Pull requests page, the pull request's own, or an issue's strip.
        const asked = form.get("back") ?? "";
        const back = /^\/(?:pulls|issues)(?:\/\d{1,9})?$/.test(asked) ? asked : `/pulls/${number}`;
        try {
          const { placed } = await startFix(db, queue, number, session, now());
          // The React Pull requests page asks for JSON (#7182): it draws the chip that takes the button's place from this
          // answer, the same status its next read gives. A second press is handed the same chip (`already`), never a second agent.
          if (host.wantsJson(request)) {
            // The fix is placed: a failed read of its status leaves the chip to the page's next read, never a "not started".
            const said = await pressesOn(db, [{ kind: "chore", issue: number }], now(), () => starts.accounts())
              .then((presses) => presses.get(number))
              .catch(() => undefined);
            // `href` is its Queue row, where the Roadmap's Stuck list (#7181) lands a press, as a start does.
            const answer: FixAnswer = { press: said ? chipOf(said) : null, already: placed.already === true, href: `${QUEUE_PATH}?row=${placed.row}` };
            host.json(response, 200, answer);
            return true;
          }
          // Back to the page it was pressed on, where the button is now its status (#7182). A press handed the fix already under way
          // says "Already". The Pull requests page is React's and draws no notice line, so a form from a page drawn before it moved
          // lands on the pull request's own page, which does.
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

      // Cancel on a start waiting in line (#7018): its asker's, or the owner's. The Queue page asks for JSON; an issue's page sends a form.
      const cancelling = posting ? /^\/queue\/(\d{1,12})\/cancel$/.exec(path) : null;
      if (cancelling) {
        const form = await host.requireCsrf(request, session);
        const asked = form.get("back") ?? "";
        const back = /^\/issues\/\d{1,9}$/.test(asked) ? asked : QUEUE_PATH;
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

      // The owner's "Start now" on a waiting row (#7353): it drops its `after`, goes first, and the line runs.
      const startingNow = posting ? /^\/queue\/(\d{1,12})\/start-now$/.exec(path) : null;
      if (startingNow) {
        const form = await host.requireCsrf(request, session);
        const said = await queue.startNow(Number(startingNow[1]), { githubId: session.githubId, login: session.login, owner: host.isOwner(session.githubId) }, form.get("again") === "1");
        if (!("refused" in said)) host.json(response, 200, { ok: true, notice: startedNowWords(said) });
        else if (said.refused === "after_unmet") host.json(response, 409, { problem: startNowConfirm(said.row) ?? START_NOW_REFUSED.not_waiting, confirm: true });
        else if (said.refused === "not_started") host.json(response, 409, { problem: said.reason });
        else host.json(response, said.refused === "not_allowed" ? 403 : 409, { problem: START_NOW_REFUSED[said.refused] });
        return true;
      }

      // "Build it" on a build that waits for a yes (#7353): the same answer on its plan's card the Inbox gives, so the yes,
      // its audit and every refusal are the Inbox's own.
      const building = posting ? /^\/queue\/(\d{1,12})\/build$/.exec(path) : null;
      if (building) {
        await host.requireCsrf(request, session);
        const owner = host.isOwner(session.githubId);
        const row = (await queue.line()).find((one) => one.id === Number(building[1]));
        const press = row && row.card !== null ? buildPress(row, await host.cards.get(row.card), { githubId: session.githubId, owner }) : null;
        if (!row || !press) {
          host.json(response, 409, { problem: "That build no longer waits for a yes you can give here. Its card in the Inbox says where it stands." });
          return true;
        }
        let answered: Awaited<ReturnType<Cards["answer"]>>;
        try {
          answered = await host.cards.answer(press.card.id, { option: press.option }, { githubId: session.githubId, login: session.login, owner });
        } catch (error) {
          if (!(error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid)) throw error;
          host.json(response, error instanceof NotStarted && error.failed ? 502 : error instanceof NotAllowed ? 403 : 409, { problem: error.message });
          return true;
        }
        const number = press.card.issue;
        if (!answered.done && answered.card.state === "withdrawn") host.json(response, 409, { problem: `A newer plan was posted on #${number}, so nothing was started. Its card is the one to answer.` });
        else if (answered.started) host.json(response, 200, { ok: true, notice: answered.started.already ? `The build on #${number} was already running.` : `Build started on #${number}.` });
        else if (answered.queued?.already) host.json(response, 200, { ok: true, notice: `The build on #${number} was already in line.` });
        else if (answered.queued) host.json(response, 200, { ok: true, notice: `${standingWords(press.card.planId ?? 0, { kind: "queued", row: answered.queued.row, place: answered.queued.place }).words}.` });
        else host.json(response, 200, { ok: true, notice: `The plan on #${number} was already answered.` });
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
            const fields: Record<string, string> = { kind, account: form.get("account") ?? "", ...(plan !== null ? { plan: String(plan) } : {}) };
            await host.showIssue(response, session, 409, found, { confirm: { words: liveWords(live, at), fields } });
            return true;
          }
        }
        // Through the start queue (#7018): it starts now when a slot is free, else waits in line, and the line says so.
        const placed = await queue.add({ kind, issue: found.number, account: named ? { githubId: Number(named[1]), label: named[2] ?? "" } : null, by: session, plan: kind === "build" ? plan : null });
        // It lands on its own row of the Queue, running or waiting (#7179), from an issue's page and from the Roadmap alike.
        // A build asked for again on the plan whose build is already in line is not refused (#7187): it lands on that row.
        if (asJson) host.json(response, 200, { href: `${QUEUE_PATH}?row=${placed.row}` });
        else redirect(response, `${QUEUE_PATH}?row=${placed.row}`);
      } catch (error) {
        if (!(error instanceof NotStarted)) throw error;
        if (asJson) host.json(response, error.failed ? 502 : 409, { problem: error.message });
        else await host.showIssue(response, session, error.failed ? 502 : 409, found, { problem: error.message });
      }
      return true;
    },
  };
}
