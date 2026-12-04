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
 */

import { audit, type Actor } from "./audit.js";
import { dayIn } from "./day.js";
import type { Db } from "./db.js";
import { GithubRefused, type GithubApp } from "./github-app.js";
import { storeItems, type GithubIssue } from "./github-copy.js";

/** The tracker's priority labels, most urgent first. */
export const PRIORITIES = ["P1", "P2", "P3", "P4"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const isPriority = (value: string): value is Priority => (PRIORITIES as readonly string[]).includes(value);

/** What an issue is, where the tracker has a label for it. */
export const KINDS = ["bug", "enhancement"] as const;

/** GitHub's own limits are 256 characters for a title and 65,536 for a body; the body leaves room for the lines added here. */
export const TITLE_MAX = 256;
export const TEXT_MAX = 60_000;

type CloseReason = "completed" | "not_planned";

/** Who is acting: the signed-in account, and the name the tracker knows it by. */
export interface Asker extends Actor {
  name: string;
}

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
  close(asker: Asker, number: number, reason: CloseReason): Promise<void>;
  reopen(asker: Asker, number: number): Promise<void>;
}

/** How long the same title from the same person is taken for a second press, not a second issue. */
const SAME_ISSUE_MS = 60_000;

/** A line break is the only control character a person means; the rest are dropped, and line ends are made one kind. */
// eslint-disable-next-line no-control-regex
const clean = (text: string) => text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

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
    await audit(db, action, asker, detail).catch((error: unknown) => log(JSON.stringify({ event: "audit_failed", action, reason: (error as Error).message })));
  };

  /** An issue as GitHub holds it now, not as the copy last saw it, with its labels. */
  const issueNow = async (number: number) => {
    const issue = await read(number);
    if (issue.pull_request != null) throw new NotValid("That is a pull request, not an issue.");
    return { issue, labels: labelNames(issue) };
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
    const labels = [...(issue.triage ? ["triage"] : []), ...(issue.priority ? [issue.priority] : []), ...(issue.area ? [issue.area] : []), ...(issue.kind ? [issue.kind] : [])];
    const body =
      `Asked by: ${asker.name} (from the Frapp console), ${dayIn(now())}\n` + (issue.epic !== null ? `Epic: #${issue.epic}\n` : "") + (text ? `\n${text}\n` : "");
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
      await app.send("POST", `/issues/${number}/comments`, { body: `${words}\n\n_${asker.name}, from the Frapp console_` });
      await noted("comment_added", asker, { number });
      // The copy holds how many comments an item has.
      await keepAgain(number);
    },

    async setPriority(asker, number, priority) {
      const { issue, labels } = await issueNow(number);
      if (priority === null && issue.state === "open" && !labels.includes("triage")) throw new NotValid("Only an issue in triage can go without a priority.");
      for (const label of labels) if (isPriority(label) && label !== priority) await removeLabel(number, label);
      if (priority && !labels.includes(priority)) await addLabel(number, priority);
      await noted("priority_set", asker, { number, priority });
      await keepAgain(number);
    },

    async toBacklog(asker, number) {
      const { labels } = await issueNow(number);
      if (!labels.some(isPriority)) throw new NotValid("The backlog expects a priority. Give it one first.");
      await removeLabel(number, "triage");
      await noted("moved_to_backlog", asker, { number });
      await keepAgain(number);
    },

    async close(asker, number, reason) {
      await edit(number, { state: "closed", state_reason: reason });
      await noted("issue_closed", asker, { number, reason });
    },

    async reopen(asker, number) {
      await edit(number, { state: "open" });
      await noted("issue_reopened", asker, { number });
    },
  };
}
