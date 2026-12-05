/**
 * Everything the console can do, as one list of tools.
 *
 * Agents do most of the tracker's work, so each thing the console can do is
 * a tool first: a name, what it takes, and one function. The console's MCP
 * endpoint (agent-mcp.ts) serves this list to Claude sessions, and a write
 * here is the same `Acts` call a button on a page makes. A new family of
 * tools (the team's own documentation is the next one) is another array
 * added to `TOOLS`; nothing else changes.
 *
 * Three things are never a tool: merging, production, and secrets.
 */

import { checkIn, CHECK_IN_STATES, type AgentSession, type Caller } from "./agent-door.js";
import type { ConsoleConfig } from "./config.js";
import type { Db } from "./db.js";
import { BOARD_STATES, isPriority, KINDS, NotValid, PRIORITIES, type Acts, type Asker } from "./github-act.js";
import { githubUrl, REPOSITORY } from "./github.js";
import { waitingOnTool } from "./tools-home.js";
import {
  conflictsOf,
  find,
  hrefOf,
  issueBoard,
  item as readItem,
  MERGED_DAYS,
  pullBoard,
  SECTIONS,
  STATE_WORD,
  type IssueRow,
  type Item,
  type Linked,
  type PullFacts,
  type PullRow,
  type Readiness,
} from "./work.js";

// ── What a tool takes ────────────────────────────────────────────────────────

type Field =
  | { type: "string"; description: string; max?: number; enum?: readonly string[]; optional?: true }
  | { type: "integer"; description: string; min?: number; max?: number; optional?: true }
  | { type: "boolean"; description: string; optional?: true };
type Shape = Record<string, Field>;

type ValueOf<F> = F extends { type: "string"; enum: readonly (infer E)[] } ? E : F extends { type: "string" } ? string : F extends { type: "integer" } ? number : boolean;
type Parsed<S extends Shape> = { [K in keyof S]: S[K] extends { optional: true } ? ValueOf<S[K]> | undefined : ValueOf<S[K]> };

/** The shape as the JSON Schema a client is shown. */
function schemaOf(shape: Shape) {
  const properties: Record<string, Record<string, unknown>> = {};
  for (const [name, field] of Object.entries(shape)) {
    properties[name] = {
      type: field.type,
      description: field.description,
      ...(field.type === "string" && field.enum ? { enum: field.enum } : {}),
      ...(field.type === "string" && field.max ? { maxLength: field.max } : {}),
      ...(field.type === "integer" && field.min !== undefined ? { minimum: field.min } : {}),
      ...(field.type === "integer" && field.max !== undefined ? { maximum: field.max } : {}),
    };
  }
  return {
    type: "object",
    properties,
    required: Object.entries(shape).flatMap(([name, field]) => (field.optional ? [] : [name])),
    additionalProperties: false,
  };
}

/** Reads what a client sent against a shape, or says what is wrong with it. Nothing the shape does not name is let through. */
export function parseArguments<S extends Shape>(shape: S, sent: unknown): Parsed<S> {
  if (sent !== undefined && (typeof sent !== "object" || sent === null || Array.isArray(sent))) throw new NotValid("The arguments are not an object.");
  const given = (sent ?? {}) as Record<string, unknown>;
  for (const name of Object.keys(given)) if (!Object.hasOwn(shape, name)) throw new NotValid(`There is no argument named "${name.slice(0, 40)}".`);
  const parsed: Record<string, string | number | boolean | undefined> = {};
  for (const [name, field] of Object.entries(shape)) {
    const value = given[name];
    if (value === undefined || value === null) {
      if (!field.optional) throw new NotValid(`"${name}" is missing.`);
      continue;
    }
    if (field.type === "string") {
      if (typeof value !== "string") throw new NotValid(`"${name}" is not text.`);
      if (field.enum && !field.enum.includes(value)) throw new NotValid(`"${name}" is not one of: ${field.enum.join(", ")}.`);
      if (field.max && value.length > field.max) throw new NotValid(`"${name}" is too long: the most is ${field.max.toLocaleString("en-US")} characters.`);
    } else if (field.type === "integer") {
      if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new NotValid(`"${name}" is not a whole number.`);
      if (value < (field.min ?? 1) || value > (field.max ?? 999_999_999)) throw new NotValid(`"${name}" is out of range.`);
    } else if (typeof value !== "boolean") throw new NotValid(`"${name}" is not true or false.`);
    parsed[name] = value;
  }
  return parsed as Parsed<S>;
}

// ── What a tool is ───────────────────────────────────────────────────────────

/** A comment as a tool hands it over. */
interface ToolComment {
  author: string;
  body: string;
  at: Date;
}

/** What a call runs with: who is calling, and the console's means. */
export interface ToolContext {
  db: Db;
  caller: Caller;
  /** The caller as the tracker names them, with the connection's name as the agent. */
  asker: Asker;
  session: AgentSession | null;
  now: Date;
  publicUrl: string;
  /** Who can sign in to the console, the owner first. */
  people: ConsoleConfig["allowlist"];
  /** The same acts the console's buttons call; null while the console is not connected to GitHub. */
  acts: Acts | null;
  /** Whether a change can be made now, and if not, why. */
  writing(): Promise<{ can: boolean; why: string }>;
  /** An item's comments, read through the console's GitHub App; null when they cannot be read. */
  comments(number: number, total: number): Promise<{ comments: ToolComment[]; more: boolean } | null>;
  /** Called after a comment is added, so the next read shows it. */
  commented(number: number): void;
}

/** A change cannot be made: the console may not write. The message is the reason, for the agent. */
export class ReadOnly extends Error {}

interface ToolAnswer {
  result: unknown;
  /** The issue or pull request the call was about, for the log. */
  target?: number | null;
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  /** False for a tool that only reads. */
  writes: boolean;
  inputSchema: ReturnType<typeof schemaOf>;
  /** The number a call is about, read from its arguments without running it. */
  targetOf(sent: unknown): number | null;
  run(context: ToolContext, sent: unknown): Promise<ToolAnswer>;
}

function tool<const S extends Shape>(definition: {
  name: string;
  title: string;
  description: string;
  writes: boolean;
  input: S;
  /** The argument that names the issue the call is about. */
  about?: keyof S & string;
  run(context: ToolContext, args: Parsed<S>): Promise<unknown>;
}): Tool {
  const { input, about, run, ...rest } = definition;
  const targetOf = (sent: unknown): number | null => {
    const value = about && typeof sent === "object" && sent !== null ? (sent as Record<string, unknown>)[about] : null;
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value < 1_000_000_000 ? value : null;
  };
  return {
    ...rest,
    inputSchema: schemaOf(input),
    targetOf,
    async run(context, sent) {
      const result = await run(context, parseArguments(input, sent));
      // A tool that makes an issue says its number in what it answers.
      const made = typeof result === "object" && result !== null ? (result as { number?: unknown }).number : null;
      return { result, target: targetOf(sent) ?? (typeof made === "number" ? made : null) };
    },
  };
}

// ── The tracker ──────────────────────────────────────────────────────────────

const NUMBER = { type: "integer", description: "The issue's number.", min: 1 } as const;
const BODY_MOST = 40_000;
const COMMENT_MOST = 4_000;
const COMMENTS_MOST = 30;

const consoleUrl = (publicUrl: string, linked: Pick<Linked, "number" | "isPull">) => `${publicUrl}${hrefOf(linked)}`;
const cut = (text: string, most: number) => (text.length > most ? { text: text.slice(0, most), cut: true } : { text, cut: false });

const rowOf = (issue: IssueRow) => ({
  number: issue.number,
  title: issue.title,
  state: issue.state,
  priority: issue.priority,
  areas: issue.areas,
  epic: issue.epic?.number ?? null,
  asked_by: issue.askedBy,
  on_it: issue.claimedBy ? [...issue.assignees, issue.claimedBy] : issue.assignees,
  pull_request: issue.pull,
  is_epic: issue.isEpic,
  done_by_hand: issue.byHand,
  incident: issue.incident,
  changed: issue.changedAt.toISOString(),
});

const linkedOf = (linked: Linked) => ({ number: linked.number, title: linked.title, kind: linked.isPull ? "pull_request" : "issue", state: linked.state });

/**
 * A pull request's way to a merge, as the copy last read it: the same facts
 * and the same verdict the Pull requests tab shows. Null for one never read.
 */
const mergingOf = (facts: PullFacts | null, ready: Readiness | null) =>
  facts === null
    ? null
    : {
        ...(ready ? { state: ready.state, why_not: ready.reasons } : {}),
        checks: facts.checks ? { passed: facts.checks.passed, failed: facts.checks.failed, running: facts.checks.running, of: facts.checks.total, failed_names: facts.checks.failedNames } : null,
        review: facts.review,
        conflicts: conflictsOf(facts) ? true : facts.mergeable === null ? null : false,
        in_merge_queue: facts.inQueue,
        github_merges_it_when_ready: facts.autoMerge,
        branch: facts.headRef,
        into: facts.baseRef,
        additions: facts.additions,
        deletions: facts.deletions,
        files: facts.files,
        read_from_github: facts.readAt.toISOString(),
      };

/** The issue a write is for: one the copy holds, and not a pull request unless the act allows it. */
async function target(context: ToolContext, number: number, { pulls = false }: { pulls?: boolean } = {}): Promise<Item> {
  const found = await readItem(context.db, number);
  if (!found) throw new NotValid(`The console's copy of GitHub has no #${number}.`);
  if (found.isPull && !pulls) throw new NotValid(`#${number} is a pull request. Only a comment can be made on one from here.`);
  return found;
}

/** The acts, once it is known a change can be made. */
async function writer(context: ToolContext): Promise<Acts> {
  const write = await context.writing();
  if (!write.can || !context.acts) throw new ReadOnly(`${write.why || "The console is not connected to GitHub"}. Nothing was changed.`);
  return context.acts;
}

const after = async (context: ToolContext, number: number) => {
  const now = await readItem(context.db, number);
  return { number, state: now?.state ?? null, priority: now?.priority ?? null, url: githubUrl(number, now?.isPull), console_url: consoleUrl(context.publicUrl, { number, isPull: now?.isPull ?? false }) };
};

const TRACKER: Tool[] = [
  tool({
    name: "whoami",
    title: "Who this connection is",
    description: "Who you are acting for, the name of this connection, what this session last checked in, and whether the console can write to GitHub right now.",
    writes: false,
    input: {},
    async run(context) {
      const write = await context.writing();
      return {
        acting_for: context.asker.name,
        github_login: context.caller.login,
        connection: context.caller.label,
        checked_in: context.session ? { issue: context.session.workingOn, branch: context.session.branch, state: context.session.state } : null,
        can_write: write.can,
        ...(write.can ? {} : { why_not: write.why }),
        repository: REPOSITORY,
      };
    },
  }),
  tool({
    name: "check_in",
    title: "Say what you are working on",
    description:
      "Tell the console which issue or pull request this session is working on, and how far along it is. Call it when you start, when you move to another issue, and when you stop. Every later call in this session is logged under that number, and the Agents page shows it.",
    writes: true,
    input: {
      issue: { ...NUMBER, description: "The issue or pull request you are working on. Leave out when the work has none yet.", optional: true },
      state: { type: "string", description: "How far along the work is.", enum: CHECK_IN_STATES },
      branch: { type: "string", description: "The git branch the work is on.", max: 200, optional: true },
      session_link: { type: "string", description: "A link to this Claude session, starting https://claude.ai/, so a person can open it.", max: 300, optional: true },
    },
    about: "issue",
    async run(context, args) {
      if (!context.session) throw new NotValid("This call carries no session. Start the connection again, then check in.");
      if (args.issue !== undefined && !(await readItem(context.db, args.issue))) throw new NotValid(`The console's copy of GitHub has no #${args.issue}.`);
      if (args.session_link !== undefined && !/^https:\/\/claude\.ai\/[\w\-./?=&%#:]*$/.test(args.session_link)) throw new NotValid('"session_link" is not a link to claude.ai.');
      if (args.branch !== undefined && !/^[\w\-./]+$/.test(args.branch)) throw new NotValid('"branch" is not a branch name.');
      await checkIn(context.db, context.session.id, { issue: args.issue ?? null, branch: args.branch ?? null, sessionLink: args.session_link ?? null, state: args.state }, context.now);
      return { checked_in: true, issue: args.issue ?? null, state: args.state };
    },
  }),
  tool({
    name: "list_board",
    title: "Read the board",
    description:
      "The open issues by where they stand: in review, in progress, the backlog (most urgent first), triage, parked. Each section says how many it holds in all and lists its first rows. Name one state to read it at length. Narrow by priority, area, epic, who asked, or who is on it.",
    writes: false,
    input: {
      state: { type: "string", description: "Show this one section alone, up to 200 rows.", enum: SECTIONS, optional: true },
      priority: { type: "string", description: "Only issues with this priority.", enum: PRIORITIES, optional: true },
      area: { type: "string", description: 'Only issues in this area, without the "area:" prefix: "chat", "dx".', max: 40, optional: true },
      epic: { ...NUMBER, description: "Only issues under this epic, at any depth.", optional: true },
      asked_by: { type: "string", description: "Only issues this person asked for, by the name on the issue's Asked by line.", max: 80, optional: true },
      on_it: { type: "string", description: 'Only issues this account is on, or "none" for issues nobody is on.', max: 80, optional: true },
    },
    async run(context, args) {
      const board = await issueBoard(context.db, {
        ...(args.state ? { show: args.state } : {}),
        ...(args.priority ? { priority: args.priority } : {}),
        ...(args.area ? { area: args.area.replace(/^area:/, "") } : {}),
        ...(args.epic !== undefined ? { epic: args.epic } : {}),
        ...(args.asked_by ? { askedBy: args.asked_by } : {}),
        ...(args.on_it ? { onIt: args.on_it } : {}),
      });
      return {
        copied_from_github: board.readAt?.toISOString() ?? null,
        sections: board.sections.map((section) => ({ state: section.state, name: STATE_WORD[section.state], total: section.total, issues: section.rows.map(rowOf) })),
      };
    },
  }),
  tool({
    name: "list_pulls",
    title: "Read the pull requests",
    description:
      "The open pull requests by whether they can merge: ready, in the merge queue, not ready (with why: failed checks by name, a conflict, changes asked for, checks still running or not started) and drafts. Each has its checks, its review, its size, the issues it closes and who asked for it. A pull request whose details have not been read yet has `merging: null`. Merging is not a tool: a person merges, on GitHub.",
    writes: false,
    input: {},
    async run(context) {
      const board = await pullBoard(context.db, context.now);
      const row = (pull: PullRow) => ({
        number: pull.number,
        title: pull.title,
        opened_by: pull.author,
        asked_by: pull.askedBy,
        closes: pull.closes,
        changed: pull.changedAt.toISOString(),
        merging: mergingOf(pull.facts, pull.ready),
        url: githubUrl(pull.number, true),
        console_url: consoleUrl(context.publicUrl, { number: pull.number, isPull: true }),
      });
      const of = (state: Readiness["state"]) => board.open.filter((pull) => pull.ready?.state === state).map(row);
      return {
        copied_from_github: board.readAt?.toISOString() ?? null,
        ready: of("ready"),
        in_merge_queue: of("queued"),
        not_ready: of("not_ready"),
        drafts: board.drafts.map(row),
        [`merged_in_the_last_${MERGED_DAYS}_days`]: board.mergedTotal,
      };
    },
  }),
  tool({
    name: "find_issues",
    title: "Find issues and pull requests",
    description: "Issues and pull requests whose title holds every word given, or whose number is the one given. Open ones first, then the most recently changed. Use it before filing an issue, so the same thing is not filed twice.",
    writes: false,
    input: {
      text: { type: "string", description: "Words from the title, or a number.", max: 120 },
      kind: { type: "string", description: "What to look among. All when left out.", enum: ["all", "issues", "pulls"], optional: true },
      limit: { type: "integer", description: "How many to return at most. 12 when left out.", min: 1, max: 50, optional: true },
    },
    async run(context, args) {
      const found = await find(context.db, args.text, args.kind ?? "all", args.limit ?? 12);
      return { found: found.map((one) => ({ ...linkedOf(one), changed: one.changedAt.toISOString() })) };
    },
  }),
  tool({
    name: "get_issue",
    title: "Read an issue or pull request",
    description:
      "One issue or pull request: its title, state, priority, labels, who asked for it, its description, its epic, what sits under it, the pull requests or issues linked to it, and its newest comments. A pull request also has `merging`: whether it can merge and why not, its checks with the failed ones by name, its review, whether it conflicts, and whether it is in the merge queue.",
    writes: false,
    input: {
      number: { ...NUMBER, description: "The issue's or pull request's number." },
      comments: { type: "boolean", description: "False to leave the comments out. They are included when left out.", optional: true },
    },
    about: "number",
    async run(context, args) {
      const found = await readItem(context.db, args.number);
      if (!found) throw new NotValid(`The console's copy of GitHub has no #${args.number}.`);
      const body = cut(found.body ?? "", BODY_MOST);
      const read = args.comments !== false && found.comments > 0 ? await context.comments(found.number, found.comments) : null;
      const newest = read ? read.comments.slice(-COMMENTS_MOST) : [];
      return {
        number: found.number,
        kind: found.isPull ? "pull_request" : "issue",
        title: found.title,
        state: found.state,
        priority: found.priority,
        labels: found.labels,
        asked_by: found.askedBy,
        opened_by: found.author,
        on_it: found.claimedBy ? [...found.assignees, found.claimedBy] : found.assignees,
        done_by_hand: found.byHand,
        opened: found.createdAt.toISOString(),
        changed: found.changedAt.toISOString(),
        closed: found.closedAt?.toISOString() ?? null,
        epic: found.epic ? linkedOf(found.epic) : null,
        under_it: found.children.map(linkedOf),
        linked: found.linked.map(linkedOf),
        ...(found.isPull ? { merging: mergingOf(found.facts, found.ready) } : {}),
        description: body.text,
        ...(body.cut ? { description_cut_at: BODY_MOST } : {}),
        comment_count: found.comments,
        ...(args.comments === false
          ? {}
          : read || found.comments === 0
            ? {
                comments: newest.map((comment) => {
                  const text = cut(comment.body, COMMENT_MOST);
                  return { by: comment.author, at: comment.at.toISOString(), text: text.text, ...(text.cut ? { cut_at: COMMENT_MOST } : {}) };
                }),
                ...(read && (read.more || read.comments.length > newest.length) ? { older_comments_left_out: true } : {}),
              }
            : { comments_not_read: "GitHub did not answer, or the console is not connected to it." }),
        url: githubUrl(found.number, found.isPull),
        console_url: consoleUrl(context.publicUrl, found),
      };
    },
  }),
  tool({
    name: "create_issue",
    title: "File an issue",
    description:
      "File an issue on the tracker. Its Asked by line names the person this connection acts for, and says it was filed by Claude through this connection; say in the description what it follows from when you found it yourself. Work a person asked for goes to the backlog with a priority; anything you found yourself goes to triage. Look with find_issues first.",
    writes: true,
    input: {
      title: { type: "string", description: "The title: what is wrong or wanted, in plain words.", max: 256 },
      description: { type: "string", description: "The issue's body, in Markdown: what, why, and how to tell it is done.", max: 60_000 },
      state: { type: "string", description: "Where it starts. Triage when left out; the backlog needs a priority.", enum: ["triage", "backlog"], optional: true },
      priority: { type: "string", description: "P1 is the most urgent.", enum: PRIORITIES, optional: true },
      area: { type: "string", description: 'An area the tracker already has, without the "area:" prefix: "chat", "dx".', max: 40, optional: true },
      kind: { type: "string", description: "What it is, where the tracker has a label for it.", enum: KINDS, optional: true },
      epic: { ...NUMBER, description: "The open epic it goes under.", optional: true },
    },
    async run(context, args) {
      const acts = await writer(context);
      const area = args.area ? `area:${args.area.replace(/^area:/, "")}` : null;
      // Every rule about a new issue is checked where it is made (github-act.ts), the same for a button and for an agent.
      const { number, already } = await acts.createIssue(context.asker, {
        title: args.title,
        text: args.description,
        priority: args.priority ?? null,
        triage: (args.state ?? "triage") === "triage",
        area,
        kind: args.kind ?? null,
        epic: args.epic ?? null,
      });
      // The same title from the same person inside a minute is the first one again, not a second issue.
      if (already) return { ...(await after(context, number)), already_filed: true };
      return after(context, number);
    },
  }),
  tool({
    name: "add_comment",
    title: "Comment on an issue or pull request",
    description: "Add a comment to an issue or a pull request. It is signed with this connection's name and the person it acts for.",
    writes: true,
    input: {
      number: { ...NUMBER, description: "The issue's or pull request's number." },
      text: { type: "string", description: "The comment, in Markdown.", max: 60_000 },
    },
    about: "number",
    async run(context, args) {
      const acts = await writer(context);
      const found = await target(context, args.number, { pulls: true });
      await acts.comment(context.asker, found.number, args.text);
      context.commented(found.number);
      return { commented: true, ...(await after(context, found.number)) };
    },
  }),
  tool({
    name: "set_priority",
    title: "Set an issue's priority",
    description: "Give an issue its one priority. Its other labels are kept. Only an issue still in triage can have its priority taken away.",
    writes: true,
    input: {
      number: NUMBER,
      priority: { type: "string", description: 'P1 is the most urgent. "none" takes the priority away, for an issue in triage.', enum: [...PRIORITIES, "none"] },
    },
    about: "number",
    async run(context, args) {
      const acts = await writer(context);
      const found = await target(context, args.number);
      await acts.setPriority(context.asker, found.number, isPriority(args.priority) ? args.priority : null);
      return after(context, found.number);
    },
  }),
  tool({
    name: "set_state",
    title: "Move an issue on the board",
    description:
      "Put an open issue where it now stands: triage, backlog, in_progress (you are starting it), or in_review (its pull request is open). Leaving triage needs a priority first. A parked issue is held by its owner and an incident is a live alert: neither can be moved from here. Closing is close_issue.",
    writes: true,
    input: {
      number: NUMBER,
      state: { type: "string", description: "Where the issue now stands.", enum: BOARD_STATES },
    },
    about: "number",
    async run(context, args) {
      const acts = await writer(context);
      const found = await target(context, args.number);
      await acts.setState(context.asker, found.number, args.state);
      return after(context, found.number);
    },
  }),
  tool({
    name: "close_issue",
    title: "Close an issue",
    description:
      'Close an issue: "completed" when the work is done and proven, "not_planned" when it is obsolete or a duplicate. An issue a pull request fixes closes itself when that merges, so this is for the rest. An incident (a live alert) is never closed from here.',
    writes: true,
    input: {
      number: NUMBER,
      reason: { type: "string", description: "Why it is closed.", enum: ["completed", "not_planned"] },
    },
    about: "number",
    async run(context, args) {
      const acts = await writer(context);
      const found = await target(context, args.number);
      await acts.close(context.asker, found.number, args.reason);
      return after(context, found.number);
    },
  }),
  tool({
    name: "reopen_issue",
    title: "Open a closed issue again",
    description: "Open a closed issue again. It comes back with the labels it had.",
    writes: true,
    input: { number: NUMBER },
    about: "number",
    async run(context, args) {
      const acts = await writer(context);
      const found = await target(context, args.number);
      await acts.reopen(context.asker, found.number);
      return after(context, found.number);
    },
  }),
];

/** Every tool the console serves, in the order a client is shown them. */
export const TOOLS: readonly Tool[] = [...TRACKER, tool(waitingOnTool(rowOf))];

const BY_NAME = new Map(TOOLS.map((one) => [one.name, one]));
export const toolNamed = (name: string) => BY_NAME.get(name) ?? null;

/** What a client is told once, when it connects. */
export const INSTRUCTIONS =
  "The Frapp console is the team's own view of its tracker (GitHub issues and pull requests on frapplive/Frapp). " +
  "Read the board and issues here, and make every tracker change here: file, comment, set a priority, move an issue between states, close and reopen. " +
  "Call check_in when you start on an issue, when you move to another, and when you stop, so the console can show what each agent is doing. " +
  "Every call is logged with who made it and which issue it was about, never with what was written. " +
  "Merging, production and secrets are not tools here: those stay with a person.";
