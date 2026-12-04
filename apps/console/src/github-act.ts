/**
 * What a person does to GitHub from the console: file an issue, comment,
 * set a priority, move an issue out of triage, close one, open it again.
 *
 * Every act is the same four steps. What was typed is checked here, so
 * nothing is sent that GitHub would refuse for its shape. The App makes the
 * change. GitHub's answer goes into the console's copy at once, so the page
 * the person lands on shows it without waiting for the delivery. And a row
 * in the audit log says who did what to which number, never what they wrote.
 *
 * GitHub shows these writes as made by the App, not by the person, so each
 * carries the person's name in the words the tracker already uses: an
 * issue's "Asked by:" line, and a signature under a comment.
 */

import { audit, type Actor } from "./audit.js";
import type { Db } from "./db.js";
import type { GithubApp } from "./github-app.js";
import { storeItems, type GithubIssue } from "./github-copy.js";

/** The tracker's priority labels, most urgent first. */
export const PRIORITIES = ["P1", "P2", "P3", "P4"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const isPriority = (value: string): value is Priority => (PRIORITIES as readonly string[]).includes(value);

/** What an issue is, where the tracker has a label for it. */
export const KINDS = ["bug", "enhancement"] as const;
export type Kind = (typeof KINDS)[number];

/** GitHub's own limits are 256 characters for a title and 65,536 for a body; the body leaves room for the lines added here. */
export const TITLE_MAX = 256;
export const TEXT_MAX = 60_000;

type CloseReason = "completed" | "not_planned";

/** Who is acting: the signed-in account, and the name the tracker knows it by. */
export interface Asker extends Actor {
  name: string;
}

interface NewIssue {
  title: string;
  text: string;
  priority: Priority | null;
  /** True to leave it for triage; false files it straight into the backlog. */
  triage: boolean;
  /** An `area:` label, whole, or null. */
  area: string | null;
  kind: Kind | null;
  /** The epic it goes under, or null. */
  epic: number | null;
}

/** What was typed cannot be sent. The message is written for the page. */
export class NotValid extends Error {}

export interface Acts {
  /** Files the issue and returns its number. */
  createIssue(asker: Asker, issue: NewIssue): Promise<number>;
  comment(asker: Asker, number: number, text: string): Promise<void>;
  /** Sets the one priority an issue has, or takes it away. */
  setPriority(asker: Asker, number: number, priority: Priority | null): Promise<void>;
  /** Takes an issue out of triage, which puts it in the backlog. */
  toBacklog(asker: Asker, number: number): Promise<void>;
  close(asker: Asker, number: number, reason: CloseReason): Promise<void>;
  reopen(asker: Asker, number: number): Promise<void>;
}

const ZONE = "America/New_York";
/** The day as the tracker writes it on an "Asked by" line: 2026-12-04, in the owner's time zone. */
const dayOf = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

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

export function createActs({ db, app, now = () => new Date() }: { db: Db; app: GithubApp; now?: () => Date }): Acts {
  /** GitHub's answer for an issue goes into the copy. A failure here is not the act's: the delivery or the next read brings it. */
  const keep = async (issue: GithubIssue | null) => {
    if (issue && typeof issue.number === "number") await storeItems(db, [issue], now()).catch(() => {});
  };
  const read = async (number: number) => (await app.get<GithubIssue>(`/issues/${number}`)).body;
  const edit = async (number: number, change: Record<string, unknown>) => keep(await app.send<GithubIssue>("PATCH", `/issues/${number}`, change));
  /** Sets an issue's labels to what `next` makes of the ones it has now, as GitHub holds them, not as the copy last saw them. */
  const relabel = async (number: number, next: (labels: string[]) => string[]) => {
    const issue = await read(number);
    if (issue.pull_request != null) throw new NotValid("That is a pull request, not an issue.");
    await edit(number, { labels: next(labelNames(issue)) });
  };

  return {
    async createIssue(asker, issue) {
      const title = checked(issue.title, "The title", TITLE_MAX).replace(/\s*\n\s*/g, " ");
      const text = checked(issue.text, "The description", TEXT_MAX, { empty: true });
      if (issue.area !== null && !/^area:[a-z0-9-]{1,40}$/.test(issue.area)) throw new NotValid("That area is not one the tracker has.");
      if (issue.epic !== null) {
        const { rows } = await db.query<{ number: number }>("select number from console.github_items where number = $1 and not is_pull and state = 'open'", [
          issue.epic,
        ]);
        if (rows.length === 0) throw new NotValid("That epic is not an open issue.");
      }
      const labels = [...(issue.triage ? ["triage"] : []), ...(issue.priority ? [issue.priority] : []), ...(issue.area ? [issue.area] : []), ...(issue.kind ? [issue.kind] : [])];
      const body =
        `Asked by: ${asker.name} (from the Frapp console), ${dayOf(now())}\n` + (issue.epic !== null ? `Epic: #${issue.epic}\n` : "") + (text ? `\n${text}\n` : "");
      const made = await app.send<GithubIssue & { id?: number }>("POST", "/issues", { title, body, labels });
      if (typeof made?.number !== "number") throw new Error("GitHub filed the issue without saying its number.");
      await keep(made);
      await audit(db, "issue_created", asker, { number: made.number, epic: issue.epic });
      if (issue.epic !== null) {
        // The issue exists whether or not this works, and its "Epic:" line says where it belongs.
        try {
          await app.send("POST", `/issues/${issue.epic}/sub_issues`, { sub_issue_id: made.id });
          // Read again: the answer now names its parent.
          await keep(await read(made.number));
        } catch (error) {
          await audit(db, "issue_not_put_under_epic", asker, { number: made.number, epic: issue.epic, reason: (error as Error).message.slice(0, 200) });
        }
      }
      return made.number;
    },

    async comment(asker, number, text) {
      const words = checked(text, "The comment", TEXT_MAX);
      await app.send("POST", `/issues/${number}/comments`, { body: `${words}\n\n_${asker.name}, from the Frapp console_` });
      await audit(db, "comment_added", asker, { number });
      // The copy holds how many comments an item has.
      await keep(await read(number).catch(() => null));
    },

    async setPriority(asker, number, priority) {
      await relabel(number, (labels) => [...labels.filter((label) => !isPriority(label)), ...(priority ? [priority] : [])]);
      await audit(db, "priority_set", asker, { number, priority });
    },

    async toBacklog(asker, number) {
      await relabel(number, (labels) => labels.filter((label) => label !== "triage"));
      await audit(db, "moved_to_backlog", asker, { number });
    },

    async close(asker, number, reason) {
      await edit(number, { state: "closed", state_reason: reason });
      await audit(db, "issue_closed", asker, { number, reason });
    },

    async reopen(asker, number) {
      await edit(number, { state: "open" });
      await audit(db, "issue_reopened", asker, { number });
    },
  };
}
