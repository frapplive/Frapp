/**
 * The Hub over HTTP (#6866, #6948): reading a channel, writing in it, and
 * asking Claude again. A message with `@Claude` in it starts an answer in
 * the writer's own Claude account (starts.ts, kind `answer`); the agent
 * replies under it with post_reply.
 *
 * A message is answered as soon as it is kept. The start, which waits on
 * Anthropic's fire endpoint, runs after that answer has gone (drain.ts
 * `afterAnswer`), so a send no longer waits seconds on it, and what came of
 * it is recorded on the message and announced to the open pages.
 *
 * The page's script posts with `Accept: application/json` and is answered
 * in JSON, so it draws the message at once and never reloads. Without the
 * script, the same form posts and is sent back to the message.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { TEXT_MOST } from "../agent-talk.js";
import { dayIn, ZONE } from "../day.js";
import type { Db } from "../db.js";
import { afterAnswer } from "../drain.js";
import { NotValid } from "../github-act.js";
import { asksClaude, channelExists, followsAnswer, markAnswer, markRead, message, postMessage, readChannel, readThread, unreadForYou } from "../hub.js";
import type { Session } from "../sessions.js";
import type { Queue } from "../queue.js";
import { notPickingUp, outOfUsage } from "../facts.js";
import { NotStarted, notStartable, promptCurrent, promptWords, silentWords, type Account, type StartRow, type Starts } from "../starts.js";
import { linkedMany, startFacts } from "../work.js";
import { accountAnchor } from "./prompt-pages.js";
import { channelPage, hubChannelPath, numbersIn, stillCounts, type CannotAnswer, type NextIssue } from "./hub-pages.js";
import type { Viewer } from "./pages.js";
import { done, refusedFor } from "./notice.js";

export interface HubHost {
  db: Db;
  starts: Starts;
  /** The start queue an answer waits in when no slot is free (queue.ts, #7018). */
  queue: Queue;
  /** The logins that may sign in: an `@` before one is drawn as a mention. */
  people(): readonly string[];
  now(): Date;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string>, type?: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
  /** Tells the open pages a message's answer changed, once its start has been made or refused after the post was answered. */
  changed(): void;
  /** A person's read mark moved (hub.ts `markRead`): their sidebar kept between pages is read again. */
  readMoved(githubId: number): void;
  log(line: string): void;
}

/** A message is at most 4,000 characters, which form-encoded can be 9 bytes each (a 3-byte character, percent-encoded); this bounds what is read to find out. */
const MAX_MESSAGE_BYTES = 65_536;
/** The words on a message whose writer has no account the console can start. */
export const NO_ACCOUNT = "You have no Claude account the console can start yet. Settings → Starting agents.";

const CHANNEL_PATH = /^\/hub\/([a-z0-9][a-z0-9-]{0,39})$/;
const ASK_PATH = /^\/hub\/([a-z0-9][a-z0-9-]{0,39})\/(\d{1,12})\/ask$/;
const ACCOUNTS_PATH = "/settings/accounts";

/**
 * The account an `@Claude` runs in: the writer's own, the first that can be
 * started, is not at its usage limit (usage.ts) and whose task calls get_start
 * (`promptSeenAt`: a test or a versioned start proved it, whatever its version),
 * else the first that does and is not at its limit, else the first that can be
 * started (which is then refused with what to do). Null when they have none.
 */
export function answeringAccount(accounts: readonly Account[], who: { githubId: number }, now: Date): Account | null {
  const own = accounts.filter((account) => account.githubId === who.githubId && account.ready);
  // Not picking up starts (#7087) is passed over too: `choose` refuses it when named.
  const free = (account: Account) => account.promptSeenAt !== null && !outOfUsage(account, now) && !notPickingUp(account);
  return own.find((account) => free(account) && account.room > 0) ?? own.find(free) ?? own[0] ?? null;
}

const DAY_AT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: ZONE });
const TIME_AT = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: ZONE });
/** "6:00 PM" today, else "December 6, 6:00 PM": when a limit lifts. */
const lifts = (at: Date, now: Date) => (dayIn(at) === dayIn(now) ? TIME_AT : DAY_AT).format(at);

/**
 * Why an `@Claude` from this person would not be answered now, said once by
 * the composer rather than under every message: no account to start, a task
 * whose prompt does not call get_start, an account at its usage limit, one not
 * picking up starts (#7087), or one that has made its hour's starts. Null when it would be answered.
 */
export function cannotAnswer(accounts: readonly Account[], who: { githubId: number }, now: Date): CannotAnswer | null {
  const account = answeringAccount(accounts, who, now);
  if (!account) return { words: "@Claude can't answer you yet: you have no Claude account the console can start.", href: ACCOUNTS_PATH, link: "Set one up" };
  const fix = `${ACCOUNTS_PATH}#${accountAnchor(account)}`;
  // The gate is whether its task calls get_start (`answeringAccount`); the words say which version it has, by the one rule for it (#6986).
  if (account.promptSeenAt === null) return { words: `@Claude can't answer you: ${account.label}'s task runs an older prompt, which ${promptWords(promptCurrent(account))}.`, href: fix, link: "Update it" };
  if (outOfUsage(account, now) && account.limitUntil)
    return { words: `@Claude can't answer you until ${lifts(account.limitUntil, now)}: ${account.label} is at its usage limit.`, href: fix, link: "See the account" };
  if (notPickingUp(account)) return { words: `@Claude can't answer you: ${silentWords(account)}`, href: fix, link: "See the account" };
  if (account.room <= 0) return { words: `@Claude can't answer you this hour: ${account.label} has made its most starts for the hour.`, href: fix, link: "See the account" };
  return null;
}

export function createHubRoutes(host: HubHost) {
  const { db, starts, queue, now, send, redirect } = host;

  /** A channel's page. A `problem` is what was not done, said in the frame's notice line (notice.ts). */
  async function show(response: ServerResponse, viewer: Viewer, channel: string, status = 200, { problem, ...said }: { problem?: string; draft?: string } = {}, marks = true) {
    const session: Viewer = refusedFor(viewer, problem);
    const threads = await readChannel(db, channel);
    // Every part a reference can be written in: the text, and an answer's For you and Details (#7024).
    const all = threads.flatMap((thread) => [thread, ...thread.replies]);
    // The issues an answer offers as next steps (part 2 of #7024): their titles and states, and what their cards may offer.
    const offered = [...new Set(all.flatMap((one) => (one.next ?? []).flatMap((step) => ("issue" in step ? [step.issue] : []))))];
    const numbers = [...all.flatMap((one) => [one.text, ...(one.needsYou ?? []), one.details ?? ""].flatMap(numbersIn)), ...offered];
    const [answers, linked, accounts, follow, nextFor, line] = await Promise.all([
      starts.forMessages(threads.filter((thread) => thread.answer?.startId != null).map((thread) => thread.id)),
      linkedMany(db, numbers),
      starts.accounts(),
      followsAnswer(db, session.githubId, channel, now()),
      nextIssues(offered),
      queue.line(),
    ]);
    // An answer waiting in the start queue (#7018), by its message: its place in line.
    const waiting = new Map(line.flatMap((row) => (row.kind === "answer" && row.message !== null && row.place !== null ? [[row.message, row.place] as const] : [])));
    // The person has opened the channel (#7076): the Hub's number drops at once on this page, and their other pages
    // draw it again from the database. A live refetch while the tab is out of view moves nothing (script.ts).
    if (marks && (await markRead(db, session.githubId, channel, now()))) {
      host.readMoved(session.githubId);
      if (session.sidebar) session.sidebar = { ...session.sidebar, hub: await unreadForYou(db, session, now()) };
    }
    const people = new Set(host.people().map((login) => login.toLowerCase()));
    const cannot = cannotAnswer(accounts, session, now());
    // The composer marks a follow-up only while one would be answered, as it marks an @Claude.
    const followLeft = follow && !cannot ? Math.max(0, Math.ceil((follow.until.getTime() - now().getTime()) / 1000)) : null;
    send(response, status, channelPage(session, { channel, threads, answers, linked, people, cannot, followLeft, nextFor, waiting, now: now(), ...said }));
  }

  /**
   * What each issue offered as a next step may offer on its card: why no
   * agent can be started on it (starts.ts `notStartable`, the issue page's
   * own rule), and the plan waiting on it, if any. An issue the console's
   * copy of GitHub does not have is left out, and its card offers only Open.
   */
  async function nextIssues(numbers: readonly number[]): Promise<Map<number, NextIssue>> {
    // Two reads for every card on the page, whatever their number: a channel can hold 150 of them.
    const [facts, plans] = await Promise.all([startFacts(db, numbers), starts.plansWaitingOn(numbers)]);
    return new Map([...facts].map(([number, one]) => [number, { refusal: notStartable(one), plan: plans.get(number) ?? null }]));
  }

  /** Starts the answer to a message that asked `@Claude`, and records on the message what came of it. */
  async function ask(session: Session, id: number) {
    try {
      const account = answeringAccount(await starts.accounts(), session, now());
      if (!account) return await markAnswer(db, id, { problem: NO_ACCOUNT });
      // Through the start queue, at the top of its line (#7018): started now when a slot is free, else waiting. The queue records
      // on the message what came of it (hub.ts `markAnswer`) and audits the start, whenever it is made.
      await queue.add({ kind: "answer", issue: null, message: id, account: { githubId: account.githubId, label: account.label }, by: session });
    } catch (error) {
      // The message is already kept, so it says what came of its @Claude whatever went wrong. A start that was made and
      // failed (the fire endpoint refused, or did not answer), or one made before that still counts, stays linked, so the
      // page says why from it and holds Ask again back for as long as starts.ts would refuse one.
      const [newest] = (await starts.forMessages([id]).catch(() => new Map<number, StartRow>())).values();
      if (error instanceof NotStarted && newest) await markAnswer(db, id, { startId: newest.id });
      else await markAnswer(db, id, { problem: error instanceof NotStarted ? error.message : "The console could not start an answer." });
      if (!(error instanceof NotStarted)) throw error;
    }
  }

  /** The messages whose start is being made in this process, so a second Ask again meanwhile is refused. */
  const asking = new Set<number>();

  /** Asks after the post has been answered, and tells the open pages once it is known what came of it. */
  const askAfter = (session: Session, id: number) => {
    asking.add(id);
    return afterAnswer(() =>
      ask(session, id)
        .catch((error: unknown) => {
          // Recorded on the message already; logged so an unexpected failure is seen.
          host.log(JSON.stringify({ event: "hub_answer_failed", message: id, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
        })
        .finally(() => {
          asking.delete(id);
          host.changed();
        }),
    );
  };

  /** Each person's writes, chained, so the next waits for the one before it is kept. */
  const writing = new Map<number, Promise<unknown>>();
  function oneAtATime<T>(githubId: number, work: () => Promise<T>): Promise<T> {
    const before = writing.get(githubId) ?? Promise.resolve();
    const mine = before.catch(() => undefined).then(work);
    const settled = mine.catch(() => undefined);
    writing.set(githubId, settled);
    void settled.then(() => {
      if (writing.get(githubId) === settled) writing.delete(githubId);
    });
    return mine;
  }

  const wantsJson = (request: IncomingMessage) => (request.headers.accept ?? "").includes("application/json");
  /** `location` is where the message is: said on a created answer, and kept with the form's one-time value (once.ts). */
  const json = (response: ServerResponse, status: number, body: unknown, location?: string) =>
    send(response, status, JSON.stringify(body), location ? { Location: location } : {}, "application/json");

  async function write(request: IncomingMessage, response: ServerResponse, session: Viewer, channel: string) {
    const form = await host.requireCsrf(request, session, MAX_MESSAGE_BYTES);
    const typed = form.get("text") ?? "";
    let id: number;
    let follow: Awaited<ReturnType<typeof followsAnswer>> = null;
    try {
      // One person's messages are kept one at a time, so two sent together cannot both follow the same answer.
      id = await oneAtATime(session.githubId, async () => {
        // A message right after Claude answered this person is answered too, with no @Claude (part 2 of #7024), but only
        // while their account can answer: the page then marks it, and a plain note is never stamped Not answered.
        follow = asksClaude(typed) || !channelExists(channel) ? null : await followsAnswer(db, session.githubId, channel, now());
        if (follow && cannotAnswer(await starts.accounts(), session, now())) follow = null;
        return (await postMessage(db, { githubId: session.githubId, login: session.login }, { channel, text: typed, follows: follow?.follows ?? null }, now())).id;
      });
    } catch (error) {
      if (!(error instanceof NotValid)) throw error;
      if (wantsJson(request)) return json(response, 422, { problem: error.message });
      return show(response, session, channel, 422, { problem: error.message, draft: typed.slice(0, TEXT_MOST) });
    }
    // Answered first; the start, which can take seconds, is made after (afterAnswer runs it on a later tick), and whether or not the browser is still there.
    const href = `${hubChannelPath(channel)}#m${id}`;
    if (wantsJson(request)) json(response, 201, { id, href }, href);
    else redirect(response, done(href, "message_sent"));
    if (asksClaude(typed) || follow) void askAfter(session, id);
  }

  /** "Ask again" on a message whose `@Claude`, or follow-up, was not answered: its writer, once their account can answer, and not while an answer is on its way. */
  async function askAgain(request: IncomingMessage, response: ServerResponse, session: Viewer, channel: string, id: number) {
    await host.requireCsrf(request, session);
    const found = await message(db, id);
    const back = `${hubChannelPath(channel)}#m${id}`;
    const refuse = (problem: string) => (wantsJson(request) ? json(response, 409, { problem }) : show(response, session, channel, 409, { problem }));
    if (!found || found.channel !== channel || found.replyTo !== null || !(asksClaude(found.text) || found.follows !== null)) return refuse("That message did not ask @Claude.");
    if (found.githubId !== session.githubId) return refuse("Only the person who wrote it asks again.");
    const thread = await readThread(db, id);
    if (thread?.replies.some((reply) => reply.label !== null)) return refuse("Claude has already answered it.");
    const why = cannotAnswer(await starts.accounts(), session, now());
    if (why) return refuse(why.words);
    const [start] = found.answer?.startId != null ? (await starts.forMessages([id])).values() : [undefined];
    if (asking.has(id) || stillCounts(start, now())) return refuse("It is already asked, and its answer is on its way.");
    if (wantsJson(request)) json(response, 202, { id }, back);
    else redirect(response, done(back, "asked_again"));
    void askAfter(session, id);
  }

  return {
    /** The Hub's channel pages and their forms. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Viewer): Promise<boolean> {
      const again = request.method === "POST" ? ASK_PATH.exec(url.pathname) : null;
      if (again && channelExists(again[1] as string)) {
        await askAgain(request, response, session, again[1] as string, Number(again[2]));
        return true;
      }
      const named = CHANNEL_PATH.exec(url.pathname);
      if (!named) return false;
      const channel = named[1] as string;
      if (!channelExists(channel)) return false;
      // The page's script says when it fetched itself again while its tab was out of view: that read is not a reading.
      if (request.method !== "POST") await show(response, session, channel, 200, {}, request.headers["x-console-hidden"] !== "1");
      else await write(request, response, session, channel);
      return true;
    },
  };
}

