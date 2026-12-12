/**
 * What a person does to GitHub from the console: file an issue, comment,
 * set a priority, move an issue out of triage, close one, open it again.
 *
 * Every act is the same four steps. What was asked is checked here, all of
 * it, so nothing is sent that GitHub would refuse for its shape or that the
 * tracker's own rules forbid. The App makes the change. GitHub's answer goes
 * into the console's copy at once, so the page the person lands on shows it
 * without waiting for the delivery. And a row in the audit log says who did
 * what to which number, never what they wrote.
 *
 * Once GitHub has made a change, the act has happened: a failure in the
 * steps after it (the copy, the audit row) is logged and never reported as
 * GitHub refusing, because that would invite the person to do it twice.
 *
 * GitHub shows these writes as made by the App, not by the person, so each
 * carries the person's name in the words the tracker already uses: an
 * issue's "Asked by:" line, and a signature under a comment.
 *
 * The same six acts, and `setState`, are what an agent reaches through the
 * console's tools (tools.ts). An agent acts for the person who connected it,
 * under the name that person gave the connection, and both are written. Two
 * things on the tracker stay a person's and are refused to an agent: an
 * `incident` issue is never closed or moved by one, and an issue its owner
 * has parked stays where it is. Holding (`park`) is the owner's: an agent
 * holds only when its connection acts for the owner. Releasing (`unpark`) is
 * the owner's own, never an agent's.
 */

import { audit, type Actor } from "./audit.js";
import { dayIn } from "./day.js";
import type { Db } from "./db.js";
import { GithubRefused, type GithubApp } from "./github-app.js";
import { storeItems, type GithubIssue } from "./github-copy.js";
import { holdReason } from "./hold-words.js";
import { recordHold, recordRelease } from "./hold-record.js";
import { isByHand, isPriority, STATE_LABEL, STATE_LABELS, type BoardState, type Priority } from "./work.js";

/** The priority labels and the board's state labels are defined in work.ts, which reads them too. */
export { BOARD_STATES, isPriority, PRIORITIES } from "./work.js";

/** What an issue is, where the tracker has a label for it. */
export const KINDS = ["bug", "enhancement"] as const;

/** GitHub's own limits are 256 characters for a title and 65,536 for a body; the body leaves room for the lines added here. */
export const TITLE_MAX = 256;
export const TEXT_MAX = 60_000;

type CloseReason = "completed" | "not_planned";

/** The owner's hold, and the watchdogs' live alerts. */
const PARKED = "parked";
const INCIDENT = "incident";

/** Who is acting: the signed-in account, and the name the tracker knows it by. */
export interface Asker extends Actor {
  name: string;
  /** Set when an agent acts for the person: the name they gave its connection ("Account A"). */
  agent?: string;
}

/** How a comment is signed: the person, or the agent and who it acts for. */
const signedAs = (asker: Asker) => (asker.agent ? `Claude ("${asker.agent}", for ${asker.name})` : asker.name);

/** A new issue as it was asked for. Everything here is checked by `createIssue`, so a caller hands over what it was given. */
interface NewIssue {
  title: string;
  text: string;
  /** One of the tracker's priorities, or null. The backlog expects one. */
  priority: string | null;
  /** True to leave it for triage; false files it straight into the backlog. */
  triage: boolean;
  /** An `area:` label, whole, or null. */
  area: string | null;
  /** One of `KINDS`, or null. */
  kind: string | null;
  /** The epic it goes under, or null. */
  epic: number | null;
}

/** What was typed cannot be sent. The message is written for the page. */
export class NotValid extends Error {}

/** What was asked is well formed, and is not this caller's to do. The message is written for an agent. */
export class NotAllowed extends Error {}

/** Why GitHub did not make a change, in words for a page or for an agent. */
export function refusalWords(error: unknown): string {
  if (error instanceof GithubRefused) {
    if (error.retryAt) return "GitHub's hourly allowance is used up. Nothing was changed.";
    if (error.status === 403) return "GitHub refused: the console's App is not allowed to do that. Nothing was changed.";
    if (error.status === 404) return "GitHub found nothing there to change: it is gone, or the console's App may not touch it. Nothing was changed.";
    if (error.status === 410) return "GitHub says issues are turned off for this repository. Nothing was changed.";
    if (error.status === 422) return "GitHub would not take that as written. Nothing was changed.";
    return `GitHub answered HTTP ${error.status}. It may not have made the change.`;
  }
  return "GitHub did not answer. It may not have made the change.";
}

export interface Acts {
  /**
   * Files the issue and returns its number. The same person asking for the
   * same title again inside a minute, or while the first is still on its way
   * to GitHub, gets the first one's number and `already: true`.
   */
  createIssue(asker: Asker, issue: NewIssue): Promise<{ number: number; already: boolean }>;
  comment(asker: Asker, number: number, text: string): Promise<void>;
  /** Sets the one priority an issue has. Only an issue in triage can have it taken away. */
  setPriority(asker: Asker, number: number, priority: Priority | null): Promise<void>;
  /** Takes an issue out of triage, which puts it in the backlog. It needs a priority first. */
  toBacklog(asker: Asker, number: number): Promise<void>;
  /** Puts an open issue where it now stands on the board. Leaving triage needs a priority first. */
  setState(asker: Asker, number: number, state: BoardState): Promise<void>;
  close(asker: Asker, number: number, reason: CloseReason): Promise<void>;
  reopen(asker: Asker, number: number): Promise<void>;
  /**
   * Closes an issue as done because pull request `pull` merged (close-on-merge.ts), with a comment
   * naming it. Reads the issue from GitHub first and closes only one still open and in review that
   * is neither an incident nor parked, so it closes nothing twice. True when it closed it.
   */
  closeForMerge(number: number, pull: number): Promise<boolean>;
  /**
   * Closes open pull request `open` because pull request `merged` merged and its head holds every
   * commit of `open`'s (close-included.ts), with one comment naming it (a comment GitHub refuses is
   * logged and audited; the close stands). Reads `open` from GitHub
   * first and closes it only while it is still open with its head at `expectedHead`, so it closes
   * nothing twice and nothing pushed to since the compare. Never deletes a branch or touches an
   * issue. True when it closed it.
   */
  closeIncluded(open: number, merged: number, expectedHead: string, base: string): Promise<boolean>;
  /**
   * Releases a stalled claim (stalls.ts): takes `in-progress`, `in-review`
   * and every `claimed:` label off, sends an issue with no priority to
   * triage, and says in one comment what was quiet and what branch or pull
   * request the next agent picks up from. Reads the issue from GitHub first
   * and releases only one still open, still in progress or in review, and
   * neither an incident, parked nor done by hand. Never closes a pull
   * request, deletes a branch or changes a priority. True when it released it.
   */
  release(asker: Asker, number: number, facts: ReleaseFacts): Promise<boolean>;
  /**
   * Holds an open issue (#7035; the Roadmap's Park, #7068, and `set_hold`): records who held it and why (holds.ts),
   * adds the owner's hold, `parked`, and says so in one comment on the issue. Only the owner holds (`owner` is whether
   * the person asking, or the person an agent's connection acts for, is the owner, which the caller reads from the
   * allowlist). Already held is not an error: the holder and the reason are written again. The agents on it are told by
   * the hold sweep (holds.ts `sweepHolds`), which the copy's change starts. On an issue already held, a press with no
   * reason (the Roadmap's Park) changes nothing, so the recorded reason stands. False when nothing was changed.
   */
  park(asker: Asker, number: number, owner: boolean, reason?: string | null): Promise<boolean>;
  /**
   * Releases a hold (#7035): takes `parked` off, records who released it, and says so in one comment; the sweep tells
   * the agents that were told of the hold. Only the owner releases, and never through an agent: a hold exists to stop
   * agents, so one of them never lifts it, even one acting for the owner. Releasing starts nothing. Not held is not an
   * error: false when it was not held.
   */
  unpark(asker: Asker, number: number, owner: boolean): Promise<boolean>;
}

/** What a release says on the issue. */
export interface ReleaseFacts {
  lastActivityAt: Date;
  /** The Claude account behind the newest activity, when one is known. */
  lastBy: string | null;
  branch: string | null;
  pull: number | null;
}

/** The comment a release leaves, so the next agent takes up the work instead of starting over. */
export function releaseWords(facts: ReleaseFacts, now: Date): string {
  const hours = Math.max(0, Math.floor((now.getTime() - facts.lastActivityAt.getTime()) / 3_600_000));
  const where = [facts.branch ? `Branch: \`${facts.branch}\`.` : null, facts.pull !== null ? `Pull request: #${facts.pull} (left open).` : null].filter(Boolean).join(" ");
  return (
    `Released: no activity on this issue for ${hours} hours (the last at ${facts.lastActivityAt.toISOString().slice(0, 16).replace("T", " ")} UTC${facts.lastBy ? `, by ${facts.lastBy}` : ""}), ` +
    "so it is back on the board and no agent holds it. " +
    (where ? `${where} ` : "No branch or pull request was found. ") +
    "Pick up from that branch or PR rather than starting over."
  );
}

/** Who the audit log names for what the console does by itself. Id 0 is no GitHub account. */
export const CONSOLE_ACTOR: Asker = { githubId: 0, login: "frapp-console", name: "Frapp console" };

/** How long the same title from the same person is taken for a second press, not a second issue. */
const SAME_ISSUE_MS = 60_000;

/** A line break is the only control character a person means; the rest are dropped, and line ends are made one kind. */
// eslint-disable-next-line no-control-regex
export const clean = (text: string) => text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

function checked(text: string, what: string, most: number, { empty = false }: { empty?: boolean } = {}): string {
  const value = clean(text).trim();
  if (!value && !empty) throw new NotValid(`${what} is empty.`);
  if (value.length > most) throw new NotValid(`${what} is too long: ${value.length.toLocaleString("en-US")} characters, and the most is ${most.toLocaleString("en-US")}.`);
  return value;
}

const labelNames = (issue: GithubIssue) => (issue.labels ?? []).flatMap((label) => (typeof label === "string" ? [label] : label.name ? [label.name] : []));

export function createActs({ db, app, now = () => new Date(), log = () => {} }: { db: Db; app: GithubApp; now?: () => Date; log?: (line: string) => void }): Acts {
  /** GitHub's answer for an issue goes into the copy. A failure here is not the act's: the delivery or the next read brings it. */
  const keep = async (issue: GithubIssue | null) => {
    if (issue && typeof issue.number === "number") await storeItems(db, [issue], now()).catch(() => {});
  };
  const read = async (number: number) => (await app.get<GithubIssue>(`/issues/${number}`)).body;
  /** The copy after a change GitHub's answer did not describe. */
  const keepAgain = async (number: number) => keep(await read(number).catch(() => null));
  const edit = async (number: number, change: Record<string, unknown>) => keep(await app.send<GithubIssue>("PATCH", `/issues/${number}`, change));
  /** The audit row for a change GitHub has already made. The change stands whether or not the row could be written, so a failure is logged, not thrown. */
  const noted = async (action: string, asker: Asker, detail: Record<string, string | number | boolean | null>) => {
    // The agent that acted for the person, where one did.
    await audit(db, action, asker, { ...detail, ...(asker.agent ? { agent: asker.agent } : {}) }).catch((error: unknown) => log(JSON.stringify({ event: "audit_failed", action, reason: (error as Error).message })));
  };

  /** An issue as GitHub holds it now, not as the copy last saw it, with its labels. */
  const issueNow = async (number: number) => {
    const issue = await read(number);
    if (issue.pull_request != null) throw new NotValid("That is a pull request, not an issue.");
    return { issue, labels: labelNames(issue) };
  };
  /** A live alert is its owner's: an agent reads it, comments on it and reports, and leaves it open where it is. */
  const notAnIncident = (asker: Asker, labels: string[]) => {
    if (asker.agent && labels.includes(INCIDENT)) throw new NotAllowed("That issue is a live alert (incident). An agent may comment on it, and never closes or moves it. Nothing was changed.");
  };
  /**
   * One label on, or one label off. Each is its own request, so a label
   * someone else adds or removes at the same moment is left as they made it:
   * the whole set is never written back.
   */
  const addLabel = (number: number, name: string) => app.send("POST", `/issues/${number}/labels`, { labels: [name] });
  const removeLabel = (number: number, name: string) =>
    app.send("DELETE", `/issues/${number}/labels/${encodeURIComponent(name)}`).catch((error: unknown) => {
      // Already off, which is what was wanted.
      if (!(error instanceof GithubRefused && error.status === 404)) throw error;
    });

  const lastFiled = new Map<number, { title: string; number: number; at: number }>();
  const beingFiled = new Map<string, Promise<number>>();

  async function file(asker: Asker, issue: NewIssue, title: string): Promise<number> {
    const text = checked(issue.text, "The description", TEXT_MAX, { empty: true });
    if (issue.priority !== null && !isPriority(issue.priority)) throw new NotValid("That priority is not one the tracker has.");
    if (!issue.triage && issue.priority === null) throw new NotValid("The backlog expects a priority. Give it one, or send it to triage.");
    if (issue.kind !== null && !(KINDS as readonly string[]).includes(issue.kind)) throw new NotValid("That kind is not one the tracker has.");
    if (issue.area !== null) {
      // GitHub makes a label it is handed and does not have, so only one an issue already carries is sent.
      const { rows } = /^area:[a-z0-9-]{1,40}$/.test(issue.area)
        ? await db.query("select 1 from console.github_items i where not i.is_pull and i.labels @> $1::jsonb limit 1", [JSON.stringify([{ name: issue.area }])])
        : { rows: [] };
      if (rows.length === 0) throw new NotValid("That area is not one the tracker has.");
    }
    if (issue.epic !== null) {
      const { rows } = Number.isSafeInteger(issue.epic)
        ? await db.query("select 1 from console.github_items where number = $1 and not is_pull and state = 'open'", [issue.epic])
        : { rows: [] };
      if (rows.length === 0) throw new NotValid("That epic is not an open issue.");
    }
    const labels = [...(issue.triage ? [STATE_LABEL.triage] : []), ...(issue.priority ? [issue.priority] : []), ...(issue.area ? [issue.area] : []), ...(issue.kind ? [issue.kind] : [])];
    // The asker is always the signed-in person, or the person an agent's connection acts for: nobody files in another's name.
    const through = asker.agent ? `filed by Claude, "${asker.agent}", through the Frapp console` : "from the Frapp console";
    const body = `Asked by: ${asker.name} (${through}), ${dayIn(now())}\n` + (issue.epic !== null ? `Epic: #${issue.epic}\n` : "") + (text ? `\n${text}\n` : "");
    const made = await app.send<GithubIssue & { id?: number }>("POST", "/issues", { title, body, labels });
    if (typeof made?.number !== "number") throw new Error("GitHub filed the issue without saying its number.");
    // From here the issue exists. It is remembered before anything else can fail, so a second press finds it.
    lastFiled.set(asker.githubId, { title, number: made.number, at: now().getTime() });
    await keep(made);
    await noted("issue_created", asker, { number: made.number, epic: issue.epic });
    if (issue.epic !== null) {
      // Its "Epic:" line says where it belongs whether or not this works.
      try {
        await app.send("POST", `/issues/${issue.epic}/sub_issues`, { sub_issue_id: made.id });
        // Read again: the answer now names its parent.
        await keepAgain(made.number);
      } catch (error) {
        await noted("issue_not_put_under_epic", asker, { number: made.number, epic: issue.epic, reason: (error as Error).message.slice(0, 200) });
      }
    }
    return made.number;
  }

  return {
    async createIssue(asker, issue) {
      const title = checked(issue.title, "The title", TITLE_MAX).replace(/\s*\n\s*/g, " ");
      const last = lastFiled.get(asker.githubId);
      if (last && last.title === title && now().getTime() - last.at < SAME_ISSUE_MS) return { number: last.number, already: true };
      // A second press that arrives while the first is still with GitHub waits for the first and takes its answer.
      const key = `${asker.githubId}\n${title}`;
      const first = beingFiled.get(key);
      if (first) return { number: await first, already: true };
      const filing = file(asker, issue, title).finally(() => beingFiled.delete(key));
      beingFiled.set(key, filing);
      return { number: await filing, already: false };
    },

    async comment(asker, number, text) {
      const words = checked(text, "The comment", TEXT_MAX);
      await app.send("POST", `/issues/${number}/comments`, { body: `${words}\n\n_${signedAs(asker)}, from the Frapp console_` });
      await noted("comment_added", asker, { number });
      // The copy holds how many comments an item has.
      await keepAgain(number);
    },

    async setPriority(asker, number, priority) {
      const { issue, labels } = await issueNow(number);
      if (priority === null && issue.state === "open" && !labels.includes(STATE_LABEL.triage)) throw new NotValid("Only an issue in triage can go without a priority.");
      for (const label of labels) if (isPriority(label) && label !== priority) await removeLabel(number, label);
      if (priority && !labels.includes(priority)) await addLabel(number, priority);
      await noted("priority_set", asker, { number, priority });
      await keepAgain(number);
    },

    async toBacklog(asker, number) {
      const { labels } = await issueNow(number);
      if (!labels.some(isPriority)) throw new NotValid("The backlog expects a priority. Give it one first.");
      await removeLabel(number, STATE_LABEL.triage);
      await noted("moved_to_backlog", asker, { number });
      await keepAgain(number);
    },

    async setState(asker, number, state) {
      const { issue, labels } = await issueNow(number);
      if (issue.state !== "open") throw new NotValid("That issue is closed. Open it again first.");
      notAnIncident(asker, labels);
      if (asker.agent && labels.includes(PARKED)) throw new NotAllowed("That issue is parked: its owner is holding it where it is. Nothing was changed.");
      // The same rule as `toBacklog`: only an issue in triage goes without a priority.
      if (state !== "triage" && !labels.some(isPriority)) throw new NotValid("An issue needs a priority before it leaves triage. Give it one first.");
      const label = STATE_LABEL[state];
      for (const name of labels) if (STATE_LABELS.has(name) && name !== label) await removeLabel(number, name);
      if (label && !labels.includes(label)) await addLabel(number, label);
      await noted("state_set", asker, { number, state });
      await keepAgain(number);
    },

    async park(asker, number, owner, reason = null) {
      if (!owner) throw new NotAllowed("A hold is the owner's: only the owner holds an issue. Nothing was changed.");
      const why = holdReason(reason);
      const { issue, labels } = await issueNow(number);
      if (issue.state !== "open") throw new NotValid("That issue is closed. Only an open one is held.");
      const already = labels.includes(PARKED);
      if (already && why === null) {
        await keep(issue);
        return false;
      }
      // The record first, so the sweep never takes the label for one set by hand on GitHub; taken back if the label fails.
      const undo = await recordHold(db, number, { login: asker.login, name: asker.name }, why, now(), already);
      if (!already) {
        try {
          await addLabel(number, PARKED);
        } catch (error) {
          await undo().catch(() => {});
          throw error;
        }
      }
      await noted("issue_parked", asker, { number, reason: why !== null });
      // Held, whatever follows: a comment GitHub refuses is logged, never thrown, or the hold would look undone.
      await app
        .send("POST", `/issues/${number}/comments`, { body: `Held by ${asker.name}${why ? `: ${why}${/[.!?]$/.test(why) ? "" : "."}` : "."} No agent is started on it, and no pull request that closes it is queued, until the hold is released.\n\n_${signedAs(asker)}, from the Frapp console_` })
        .catch((error: unknown) => log(JSON.stringify({ event: "hold_comment_failed", number, reason: (error as Error).message.slice(0, 200) })));
      await keepAgain(number);
      return true;
    },

    async unpark(asker, number, owner) {
      if (!owner) throw new NotAllowed("A hold is the owner's: only the owner releases one. Nothing was changed.");
      if (asker.agent) throw new NotAllowed("A hold stops agents, so no agent releases one, even for the owner: the owner releases it in the console. Nothing was changed.");
      const { issue, labels } = await issueNow(number);
      const held = labels.includes(PARKED);
      if (!held) {
        // A record still open is closed too, so nothing reads it as held afterwards.
        await recordRelease(db, number, { login: asker.login, name: asker.name }, now(), { open: true });
        await keep(issue);
        return false;
      }
      // The label first: while it is on, the issue is held, and a release that fails is pressed again.
      await removeLabel(number, PARKED);
      await recordRelease(db, number, { login: asker.login, name: asker.name }, now());
      await noted("issue_unparked", asker, { number });
      await app
        .send("POST", `/issues/${number}/comments`, { body: `Hold released by ${asker.name}. Nothing was started by the release.\n\n_${signedAs(asker)}, from the Frapp console_` })
        .catch((error: unknown) => log(JSON.stringify({ event: "release_comment_failed", number, reason: (error as Error).message.slice(0, 200) })));
      await keepAgain(number);
      return true;
    },

    async close(asker, number, reason) {
      if (asker.agent) notAnIncident(asker, (await issueNow(number)).labels);
      await edit(number, { state: "closed", state_reason: reason });
      await noted("issue_closed", asker, { number, reason });
    },

    async reopen(asker, number) {
      await edit(number, { state: "open" });
      await noted("issue_reopened", asker, { number });
    },

    async closeForMerge(number, pull) {
      const { issue, labels } = await issueNow(number);
      // An issue a Stitch review filed for this pull request (#7758) was filed to triage: it closes on the merge without being in review.
      const stitched =
        !labels.includes(STATE_LABEL.in_review) &&
        (await db.query("select 1 from console.stitch_reviews where pull = $1 and issue = $2 and verdict is distinct from 'issue' limit 1", [pull, number])).rows.length > 0;
      if (issue.state !== "open" || !(labels.includes(STATE_LABEL.in_review) || stitched) || labels.includes(INCIDENT) || labels.includes(PARKED)) {
        // The copy was behind: what GitHub says now goes into it, so the next pass does not ask again.
        await keep(issue);
        return false;
      }
      // Closed first: a close that fails leaves no comment behind, so the next pass cannot say it twice.
      await edit(number, { state: "closed", state_reason: "completed" });
      await app.send("POST", `/issues/${number}/comments`, { body: `Pull request #${pull} merged, so this issue is closed as done.\n\n_The Frapp console, by itself_` });
      await noted("issue_closed_on_merge", CONSOLE_ACTOR, { number, pull });
      return true;
    },

    async closeIncluded(open, merged, expectedHead, base) {
      const { body: pull } = await app.get<{ state?: string | null; head?: { sha?: string | null } | null }>(`/pulls/${open}`);
      if (pull.state !== "open" || pull.head?.sha !== expectedHead) {
        // The copy was behind, or a push came after the compare: what GitHub says now goes into it.
        await keepAgain(open);
        return false;
      }
      // Through the issues address, which the App may write (it may only read pull requests); whether GitHub
      // takes a pull request's state from there without Pull requests write is not yet proved with the App.
      // Closed first: a close that fails leaves no comment behind, so the next pass cannot say it twice.
      await edit(open, { state: "closed" });
      // Closed, whatever follows: a comment GitHub refuses is logged and audited, never thrown, or the close would look undone.
      let commented = true;
      try {
        await app.send("POST", `/issues/${open}/comments`, {
          body: `Included in #${merged}, which merged into \`${base}\`: its head held every commit here, so this pull request is closed.\n\n_The Frapp console, by itself_`,
        });
      } catch (error) {
        commented = false;
        log(JSON.stringify({ event: "close_included_comment_failed", number: open, merged, reason: (error as Error).message.slice(0, 200) }));
      }
      await noted("pull_closed_included", CONSOLE_ACTOR, { number: open, merged, commented });
      await keepAgain(open);
      return true;
    },

    async release(asker, number, facts) {
      const { issue, labels } = await issueNow(number);
      const held = labels.includes(STATE_LABEL.in_progress) || labels.includes(STATE_LABEL.in_review);
      if (issue.state !== "open" || !held || labels.includes(INCIDENT) || labels.includes(PARKED) || isByHand(issue.title, labels)) {
        // The copy was behind: what GitHub says now goes into it, so the next pass does not ask again.
        await keep(issue);
        return false;
      }
      // The backlog expects a priority; one without goes to triage, where somebody gives it one. Added first, so a failure
      // after it leaves the state label on and the next pass tries again.
      if (!labels.some(isPriority) && !labels.includes(STATE_LABEL.triage)) await addLabel(number, STATE_LABEL.triage);
      // The state label goes last: while it is on, the issue is still held and a failed release is tried again.
      const state = labels.filter((name) => name === STATE_LABEL.in_progress || name === STATE_LABEL.in_review);
      for (const name of labels) if (name.startsWith("claimed:")) await removeLabel(number, name);
      for (const name of state) await removeLabel(number, name);
      const signed = asker.githubId === CONSOLE_ACTOR.githubId ? "The Frapp console, by itself" : `${signedAs(asker)}, from the Frapp console`;
      // The labels are off, so it is released whatever follows: a comment GitHub refuses is logged and audited, never thrown,
      // or the release would look undone and the claim would go quietly.
      let commented = true;
      try {
        await app.send("POST", `/issues/${number}/comments`, { body: `${releaseWords(facts, now())}\n\n_${signed}_` });
      } catch (error) {
        commented = false;
        log(JSON.stringify({ event: "release_comment_failed", number, reason: (error as Error).message.slice(0, 200) }));
      }
      await noted("issue_released", asker, { number, pull: facts.pull, branch: facts.branch, commented });
      await keepAgain(number);
      return true;
    },
  };
}
