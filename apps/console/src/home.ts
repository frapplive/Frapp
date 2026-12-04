/**
 * What waits on one person: the console's first page, and the `waiting_on`
 * tool, both read it here.
 *
 * Who is waited on is decided by four plain rules, from what the console
 * already holds:
 *
 * - A pull request that is open and not a draft waits on a merge, and only
 *   the owner merges (the first account on the allowlist).
 * - An agent that checked in as blocked or waiting for review waits on the
 *   person whose connection it called through.
 * - An open incident, an issue done by hand, and an issue in triage with no
 *   priority each wait on whoever is assigned; with nobody assigned, on the
 *   owner.
 * - Nothing else waits on anyone.
 */
import { agentsSeen, type SeenAgent } from "./agent-door.js";
import type { ConsoleConfig } from "./config.js";
import type { Db } from "./db.js";
import { byPriorityThenChange, copyRead, openIssues, pullBoard, type IssueRow, type PullRow } from "./work.js";

export const WAITING_KINDS = ["merge", "agents", "incidents", "by_hand", "triage"] as const;
export type WaitingKind = (typeof WAITING_KINDS)[number];

/** What each kind is called, on the page and to an agent. */
export const WAITING_WORD: Record<WaitingKind, string> = {
  merge: "Pull requests to merge",
  agents: "Agents",
  incidents: "Incidents",
  by_hand: "By hand",
  triage: "Triage, no priority",
};

/** How many rows a kind shows among the others, and alone. */
export const WAITING_FIRST = 5;
export const WAITING_ALONE = 200;
/** An agent's check-in stops counting once its session has been silent this long. */
const AGENT_WAITS_DAYS = 7;

const AGENT_WAITS = new Set(["blocked", "waiting_for_review"]);

/** The person asked about. */
export interface Person {
  login: string;
  /** The owner merges, and takes what nobody is assigned to. */
  owner: boolean;
}

/** The owner is the first account on the allowlist (`allowlist.json` says so). */
export const personFor = (config: Pick<ConsoleConfig, "allowlist">, login: string): Person => ({
  login,
  owner: config.allowlist[0]?.login.toLowerCase() === login.toLowerCase(),
});

interface Group<Row> {
  total: number;
  rows: Row[];
}

export interface Waiting {
  /** False until the first issue has been copied from GitHub. */
  copied: boolean;
  readAt: Date | null;
  merge: Group<PullRow>;
  agents: Group<SeenAgent>;
  incidents: Group<IssueRow>;
  by_hand: Group<IssueRow>;
  triage: Group<IssueRow>;
  /** Everything that waits, across the kinds. */
  total: number;
}

const byChange = (a: { changedAt: Date }, b: { changedAt: Date }) => b.changedAt.getTime() - a.changedAt.getTime();

/**
 * What waits on `person` now. Each kind holds its first rows and its count;
 * `alone` names one kind to read at length.
 */
export async function waitingOn(db: Db, person: Person, now: Date, alone?: WaitingKind): Promise<Waiting> {
  const [issues, pulls, agents, read] = await Promise.all([
    openIssues(db),
    person.owner ? pullBoard(db, now).then((board) => board.open) : Promise.resolve([] as PullRow[]),
    agentsSeen(db, new Date(now.getTime() - AGENT_WAITS_DAYS * 86_400_000)),
    copyRead(db),
  ]);
  const login = person.login.toLowerCase();
  const theirs = (issue: IssueRow) => (issue.assignees.length > 0 ? issue.assignees.some((assignee) => assignee.toLowerCase() === login) : person.owner);
  const group = <Row>(kind: WaitingKind, rows: Row[]): Group<Row> => ({ total: rows.length, rows: rows.slice(0, alone === kind ? WAITING_ALONE : WAITING_FIRST) });

  const mine = issues.filter(theirs);
  const waiting = {
    merge: group("merge", pulls),
    agents: group(
      "agents",
      agents.filter((agent) => agent.login.toLowerCase() === login && AGENT_WAITS.has(agent.state ?? "")),
    ),
    incidents: group("incidents", mine.filter((issue) => issue.incident).sort(byChange)),
    // A parked issue is held on purpose: it waits on nobody until it is taken off hold.
    by_hand: group("by_hand", mine.filter((issue) => issue.byHand && !issue.incident && issue.state !== "parked").sort(byPriorityThenChange)),
    triage: group("triage", mine.filter((issue) => issue.state === "triage" && !issue.priority && !issue.byHand && !issue.incident).sort(byChange)),
  };
  return {
    copied: read.copied,
    readAt: read.readAt,
    ...waiting,
    total: WAITING_KINDS.reduce((sum, kind) => sum + waiting[kind].total, 0),
  };
}
