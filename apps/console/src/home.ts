/**
 * What waits on one person: Work's Needs you rows and the sidebar's count of
 * them (#7600: agents and gaps, beside the cards and pull requests; and the
 * stuck claims, #7646), and the `waiting_on` tool, which keeps every kind, all
 * read it here. Issues done by hand and in triage are the Roadmap's To triage
 * on the page (#7646); `waiting_on` still answers with them.
 *
 * Who is waited on is decided by four plain rules, from what the console
 * already holds:
 *
 * - A pull request that is ready to merge (facts.ts `pullNow`: checks
 *   passed, no conflict, nothing asked for, not already in the merge
 *   queue) waits on a merge, and only the owner merges (the first account
 *   on the allowlist, known by its GitHub id like every account there).
 * - An agent that checked in as blocked or waiting for review waits on the
 *   person whose connection it called through.
 * - An open incident, an issue done by hand, and an issue in triage with no
 *   priority each wait on whoever is assigned; with nobody assigned and no
 *   agent account holding it (a `claimed:` label), on the owner.
 * - A gap an agent reported (gaps.ts: a connector, a permission, a host it
 *   could not reach) waits on whoever can grant it (`waitsOn`): the
 *   account's person for what is in the account's own settings, the owner
 *   for a secret, a repository or a permission. One row per account and
 *   thing, with how many reports.
 * - A stuck claim (facts.ts `stuckOf`, stalls.ts: an issue held in progress
 *   or in review whose agent has had no activity for the flag time) waits on the person whose account last
 *   held it, who releases it or starts another agent on it; on the owner
 *   when no account is known.
 * - An error Sentry opened today, or that came back today (sentry.ts), with
 *   no GitHub issue holding it yet, waits on the owner, to whom Sentry's
 *   own emails go, until someone files or links it.
 * - An account of the person's that needs them (starts.ts `accountNeeds`,
 *   #6879: no start address, its connection signed out, a start refused
 *   until its address or token is stored again,
 *   not picking up starts, or an older saved prompt) waits on that person:
 *   only they can fix it, in their own Claude account. It is gone once what
 *   the flag says is put right.
 * - A decision card (cards.ts) waits on whoever may answer it; the caller
 *   names their issues here so an agent waiting on the same answer is not
 *   counted a second time.
 * - Nothing else waits on anyone.
 */
import { agentsSeen } from "./agent-door.js";
import { rowsOf, withWork, type WorkingAgent } from "./agent-talk.js";
import type { ConsoleConfig } from "./config.js";
import type { Db } from "./db.js";
import { isReadyToMerge, START_WORD, STATE_LABEL } from "./facts.js";
import { once } from "./timing.js";
import { openGaps, stoppedKeys, waitsOnPerson, type Gap } from "./gaps.js";
import { newTodayUnfiled, type SentryError } from "./sentry.js";
import { stalledNow, stallWaitsOn, type Stall } from "./stalls.js";
import { flaggedAccounts, type AccountFlag, type FlagFacts } from "./starts.js";
import { byChange, byPriorityThenChange, copyRead, openIssues, pullBoard, ROWS_ALONE, type IssueRow, type PullRow } from "./work.js";

export const WAITING_KINDS = ["merge", "agents", "gaps", "stuck", "accounts", "errors", "incidents", "by_hand", "triage"] as const;
export type WaitingKind = (typeof WAITING_KINDS)[number];

/** What each kind is called, on the page and to an agent. */
export const WAITING_WORD: Record<WaitingKind, string> = {
  merge: "Pull requests to merge",
  agents: "Agents",
  gaps: "Can't reach",
  stuck: START_WORD.stuck,
  accounts: "Accounts",
  errors: "New errors",
  incidents: "Incidents",
  by_hand: "By hand",
  triage: "Triage, no priority",
};

/** How many rows a kind shows among the others, and alone. */
export const WAITING_FIRST = 5;
export const WAITING_ALONE = ROWS_ALONE;
/** An agent's check-in stops counting once its session has been silent this long. */
const AGENT_WAITS_DAYS = 7;

const AGENT_WAITS = ["blocked", "waiting_for_review", "limit_hit"] as const;
/** More sessions of one person's than could wait at once; the count is of these. */
const AGENTS_MOST = 500;

/** The person asked about. */
export interface Person {
  githubId: number;
  login: string;
  /** The owner merges, and takes what nobody is assigned to. */
  owner: boolean;
}

/**
 * The owner is the first account on the allowlist (`allowlist.json` says so),
 * matched by its numeric id: a login can be renamed and taken by someone else.
 */
export const personFor = (config: Pick<ConsoleConfig, "allowlist">, account: { githubId: number; login: string }): Person => ({
  githubId: account.githubId,
  login: account.login,
  owner: config.allowlist[0]?.id === account.githubId,
});

/** An account that needs its person, and what. */
export type FlaggedAccount = FlagFacts & { flag: AccountFlag };

interface Group<Row> {
  total: number;
  rows: Row[];
}

export interface Waiting {
  /** False until the first issue has been copied from GitHub. */
  copied: boolean;
  readAt: Date | null;
  /** True while the copy holds any open incident, whoever it is assigned to: Health's red dot in the sidebar (#7076). */
  anyIncident: boolean;
  merge: Group<PullRow>;
  agents: Group<WorkingAgent>;
  gaps: Group<Gap>;
  /** The missing things any account's agent was stopped by (gaps.ts `stoppedKeys`): where this person's own are drawn follows it. */
  stoppedGaps: ReadonlySet<string>;
  /** The stuck claims that wait on this person (stalls.ts `stallWaitsOn`). Everything stuck, pull requests included, is `stuckNow`, which Work's Needs you draws (#7646). */
  stuck: Group<Stall>;
  /** The person's own accounts that need them, each with what (starts.ts `accountNeeds`). */
  accounts: Group<FlaggedAccount>;
  errors: Group<SentryError>;
  incidents: Group<IssueRow>;
  by_hand: Group<IssueRow>;
  triage: Group<IssueRow>;
  /** Everything that waits, across the kinds. */
  total: number;
}

/**
 * What waits on `person` now. Each kind holds its first rows and its count;
 * `alone` names the kinds to read at length.
 */
export function waitingOn(db: Db, person: Person, now: Date, alone?: WaitingKind | readonly WaitingKind[], carded: ReadonlySet<number> = new Set()): Promise<Waiting> {
  return waitingLater(db, person, now, alone).then((cut) => cut(carded));
}

/**
 * `waitingOn`, read now and cut once the caller knows which issues its cards hold: the sidebar reads it beside the cards
 * instead of after them (#7665), one round trip fewer on every page.
 */
export function waitingLater(db: Db, person: Person, now: Date, alone?: WaitingKind | readonly WaitingKind[]): Promise<(carded: ReadonlySet<number>) => Waiting> {
  // The sidebar and the page under it ask the same question; one page reads it once (timing.ts), whatever each reads at length.
  const read = once(`waitingOn:${person.githubId}:${person.owner}`, () => readWaitingOn(db, person, now));
  const atLength = new Set<WaitingKind>([alone ?? []].flat());
  return read.then((all) => (carded: ReadonlySet<number>): Waiting => {
    const group = <Row>(kind: WaitingKind, rows: Row[]): Group<Row> => ({ total: rows.length, rows: rows.slice(0, atLength.has(kind) ? WAITING_ALONE : WAITING_FIRST) });
    const waiting = {
      merge: group("merge", all.merge),
      // An agent waiting for a yes to its plan is already on the page as that plan's card (`carded`): a thing waits once.
      agents: group(
        "agents",
        all.agents.filter((agent) => !(agent.planWaiting && agent.workingOn !== null && carded.has(agent.workingOn))),
      ),
      gaps: group("gaps", all.gaps),
      stuck: group("stuck", all.stuck),
      accounts: group("accounts", all.accounts),
      errors: group("errors", all.errors),
      incidents: group("incidents", all.incidents),
      by_hand: group("by_hand", all.by_hand),
      triage: group("triage", all.triage),
    };
    return { copied: all.copied, readAt: all.readAt, anyIncident: all.anyIncident, stoppedGaps: all.stoppedGaps, ...waiting, total: WAITING_KINDS.reduce((sum, kind) => sum + waiting[kind].total, 0) };
  });
}

/** Every row of every kind, before a caller's cards are left out and its kinds cut to length. */
type AllWaiting = Pick<Waiting, "copied" | "readAt" | "anyIncident" | "stoppedGaps"> & { [Kind in WaitingKind]: Waiting[Kind]["rows"] };

/**
 * The open issues that could wait on `person` (#7776), and every open incident (the sidebar's red dot is for any): an
 * incident, one done by hand or one in triage, assigned to them or, for the owner, to nobody. A superset of what
 * `theirs` and the kinds below keep, read instead of every open issue; the same rules then decide on what comes back,
 * so it cannot change a row.
 */
const labelled = (name: string) => `i.labels @> '${JSON.stringify([{ name }])}'::jsonb`;
// Each test here must stay a superset of the rule it stands for (work.ts `isByHand` and `HUMAN`, facts.ts `stateOf`, `theirs`
// below): an issue it leaves out never reaches the rule. home.spec.ts checks the two agree.
const MIGHT_WAIT =
  `${labelled("incident")} or ((${labelled("human")} or ${labelled(STATE_LABEL.triage)} or i.title ilike '%[human]%') ` +
  "and (exists (select 1 from jsonb_array_elements_text(i.assignees) a where lower(a) = $1) or ($2 and i.assignees = '[]'::jsonb)))";

async function readWaitingOn(db: Db, person: Person, now: Date): Promise<AllWaiting> {
  const [issues, pulls, agents, read, gaps, stalls, errors, accounts] = await Promise.all([
    openIssues(db, { where: MIGHT_WAIT, params: [person.login.toLowerCase(), person.owner] }),
    person.owner ? pullBoard(db, now).then((board) => board.open.filter(isReadyToMerge)) : Promise.resolve([] as PullRow[]),
    agentsSeen(db, new Date(now.getTime() - AGENT_WAITS_DAYS * 86_400_000), AGENTS_MOST, { githubId: person.githubId, states: AGENT_WAITS }).then((seen) => withWork(db, seen, now)),
    copyRead(db),
    once("openGaps", () => openGaps(db)),
    once("stalledNow", () => stalledNow(db)).then((all) => all.filter((one) => stallWaitsOn(one, person))),
    person.owner ? newTodayUnfiled(db, now) : Promise.resolve([] as SentryError[]),
    flaggedAccounts(db, person.githubId, now),
  ]);
  const login = person.login.toLowerCase();
  // Assignees are logins, which is all GitHub's list of issues gives. An issue an agent account has claimed is in hand: it waits on nobody.
  const theirs = (issue: IssueRow) =>
    issue.assignees.length > 0 ? issue.assignees.some((assignee) => assignee.toLowerCase() === login) : person.owner && issue.claimedBy === null;
  const mine = issues.filter(theirs);
  return {
    copied: read.copied,
    readAt: read.readAt,
    anyIncident: issues.some((issue) => issue.incident),
    merge: pulls,
    // What its check-in said is not enough: an agent waits on its person only while what is true of its work says so
    // (facts.ts `stateSentence`), and a merge is in "merge" above.
    agents: rowsOf(agents).filter((agent) => agent.summary.who === "person"),
    gaps: gaps.filter((one) => waitsOnPerson(one, person)),
    stoppedGaps: stoppedKeys(gaps),
    stuck: stalls,
    // Only an account's own person can fix it, in their own Claude account, so only they are shown it.
    accounts,
    errors,
    incidents: mine.filter((issue) => issue.incident).sort(byChange),
    // A parked issue is held on purpose: it waits on nobody until it is taken off hold.
    by_hand: mine.filter((issue) => issue.byHand && !issue.incident && issue.state !== "parked").sort(byPriorityThenChange),
    triage: mine.filter((issue) => issue.state === "triage" && !issue.priority && !issue.byHand && !issue.incident).sort(byChange),
  };
}
