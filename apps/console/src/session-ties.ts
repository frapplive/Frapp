/**
 * How a start is tied to the sessions it became, and when one of them has
 * stopped, as SQL over a start `s` and a session `g`. Its own module (#6887
 * step 2b) so the readers of card answers (card-answers.ts, which agent-talk.ts
 * imports) share the start queue's rule without importing queue.ts, which
 * reaches agent-talk.ts back through the Hub.
 */

import { SESSION_ID } from "./session-key.js";

/** A start that has run this long with no call from its session no longer holds a slot (queue.ts), nor counts as live to resume (card-answers.ts). One constant, so it can move. */
export const SILENT_SLOT_HOURS = 2;

/**
 * Which sessions a start became (#7196). Three ties, any one is enough.
 * Before, a plan, a build and a fix had the link alone (only an answer and an
 * investigation were recorded at get_start), and it did not hold in
 * production: the console's own answer for start 340 carried a `cse_…` page,
 * while a session checks in with a `…/code/session_…` link, so the start's id
 * is never found in the link and the start kept its slot for two hours.
 *
 * - `get_start`: the session that called get_start for it (starts.ts `steps`
 *   records it for every kind).
 * - `link`: the checked-in link names the start's Claude session, as text, or
 *   by the `session_…` id both carry (session-key.ts `sessionKey`).
 * - `account_and_issue`: a session of the start's account, checked in on the
 *   start's issue, that began after the start was made and before the next
 *   start Anthropic took on that issue in that account. It is the tie for a
 *   session whose MCP session changed after get_start and that checks in
 *   without its link. A session whose link names another Claude session than
 *   the start's page, or than the session that called get_start, is somebody
 *   else's (a person's own chat on the issue), and is not tied. An answer has
 *   no issue, so it is never tied this way.
 */
export const BOUND = "g.id = s.bound_session";
const KEY = (text: string) => `substring(${text} from '${SESSION_ID}')`;
/** Both name a Claude session, and not the same one. */
const OTHER_SESSION = (one: string, other: string) => `(${KEY(one)} is not null and ${KEY(other)} is not null and ${KEY(one)} <> ${KEY(other)})`;
const LINKED =
  "(g.session_link is not null and ((s.session_id is not null and strpos(g.session_link, s.session_id) > 0) " +
  `or ${KEY("g.session_link")} = ${KEY("s.session_url")} or ${KEY("g.session_link")} = ${KEY("s.session_id")}))`;
const SAME_ACCOUNT_AND_ISSUE =
  "(s.issue is not null and s.kind <> 'answer' and g.working_on = s.issue and g.started_at >= s.created_at " +
  "and exists (select 1 from console.agent_connections c where c.id = g.connection_id and c.github_id = s.account_github_id and c.label = s.account_label) " +
  `and not ${OTHER_SESSION("g.session_link", "coalesce(s.session_url, s.session_id)")} ` +
  `and not exists (select 1 from console.agent_sessions b where b.id = s.bound_session and ${OTHER_SESSION("g.session_link", "b.session_link")}) ` +
  // A later start Anthropic turned away made no session, so it ends nothing; one given back for never checking in did make one.
  "and not exists (select 1 from console.agent_starts n where n.id > s.id and n.issue = s.issue and n.kind <> 'test' and (n.outcome = 'started' or n.given_back_at is not null) " +
  "and n.account_github_id = s.account_github_id and n.account_label = s.account_label and n.created_at <= g.started_at))";
/** Every session of start `s`, as `g`, by the ties above: the running count and a plan's journey (journeys.ts) read it. */
export const SESSION_OF = `(${BOUND} or ${LINKED} or ${SAME_ACCOUNT_AND_ISSUE})`;
/** Which tie holds for a session, the surest first. */
export const TIED_BY = `case when ${BOUND} then 'get_start' when ${LINKED} then 'link' else 'account_and_issue' end`;
/** Its branch's open pull request is in GitHub's merge queue: the work is done but for the merge. */
export const QUEUED_PULL =
  "exists (select 1 from console.github_items q join console.github_pulls d on d.number = q.number where q.is_pull and q.state = 'open' and g.branch is not null and d.head_ref = g.branch and d.auto_merge)";

/** Start `s` builds: a build, or a resume of one. */
const BUILDS = "(s.kind = 'build' or (s.kind = 'resume' and s.resumes = 'build'))";

/**
 * A session that has stopped: it checked in done, at its limit, or blocked;
 * or, for any start but a build, waiting for review, which is where a plan's
 * and an investigation's steps end (a build waits for review while it
 * watches its pull request's checks, so it still runs). A resume (#6887)
 * picks up the earlier start's work, so a resumed build counts as a build.
 */
export const STOPPED = `(coalesce(g.state, '') in ('done', 'limit_hit', 'blocked') or (not ${BUILDS} and g.state = 'waiting_for_review'))`;

/**
 * For a session `g`: its work is not over. The same facts `isFinished`
 * (facts.ts) reads from `pullOf` (agent-talk.ts), as SQL: its issue is not closed, and
 * the pull request its state is read from has not merged or closed. That is
 * the one made from its branch when there is one (the open one of those, else
 * the newest); else one that closes its issue, where a merged one counts
 * only when it merged after the session started. agent-state.spec.ts runs
 * both on the same cases.
 */
const BRANCH_PULL = "console.github_items q join console.github_pulls d on d.number = q.number where q.is_pull and g.branch is not null and d.head_ref = g.branch";
export const WORK_NOT_OVER =
  "not exists (select 1 from console.github_items w where w.number = g.working_on and not w.is_pull and w.state <> 'open') " +
  // Its branch's pull request: over when none of them is open and one is merged or closed.
  `and not (exists (select 1 from ${BRANCH_PULL}) and not exists (select 1 from ${BRANCH_PULL} and q.state = 'open')) ` +
  // No pull request from its branch: over when none closing its issue is open and one merged after it started.
  `and not (not exists (select 1 from ${BRANCH_PULL}) ` +
  "and not exists (select 1 from console.github_items o where o.is_pull and o.state = 'open' and o.closes @> to_jsonb(array[g.working_on])) " +
  "and exists (select 1 from console.github_items m where m.is_pull and m.merged_at >= g.started_at and m.closes @> to_jsonb(array[g.working_on])))";


/** A start older than this holds no slot, whatever its session says: the running count reads no further back. */
export const RUNNING_DAYS = 3;

/**
 * A start holds a slot while it is running: Anthropic started it (not a test),
 * made in the last RUNNING_DAYS, and either no session of it has reached the
 * console yet and it was made in the last SILENT_SLOT_HOURS, or its newest
 * session (the one that called last) called within that time, has not stopped
 * (`STOPPED`), and its work is not over (`WORK_NOT_OVER`: its issue
 * open, its pull request not merged or closed) nor waiting only for the merge
 * queue, and nobody released it (#7353). The newest session decides alone (#7196): after a reconnect the old
 * session's row still says working, and must not keep the slot once the new
 * one said done. $1 is the silent cutoff, $2 the RUNNING_DAYS one.
 */
export const RUNNING_STARTS =
  "select s.id, s.kind, s.resumes, s.issue, i.title, s.scheduled_job, s.account_github_id, s.account_label, s.account_login, s.by_github_id, s.created_at, (select max(q.id) from console.agent_queue q where q.start_id = s.id) as queue_row, " +
  "g.id as session, g.last_seen_at, g.state, g.tied_by, g.step, g.steps, g.step_name, l.until as limit_until " +
  "from console.agent_starts s left join console.github_items i on i.number = s.issue " +
  "left join console.account_limits l on l.github_id = s.account_github_id and l.label = s.account_label left join lateral (" +
  `select g.*, ${TIED_BY} as tied_by from console.agent_sessions g where ${SESSION_OF} order by g.last_seen_at desc, g.started_at desc, g.id desc limit 1` +
  ") g on true where s.outcome = 'started' and s.kind <> 'test' and s.created_at >= $2 and s.released_at is null and (" +
  "(g.id is null and s.created_at >= $1) " +
  `or (g.id is not null and g.last_seen_at >= $1 and not ${STOPPED} and ${WORK_NOT_OVER} and not ${QUEUED_PULL})) order by s.id`;

/** RUNNING_STARTS' two parameters at `at`: the silent cutoff, then the RUNNING_DAYS one. */
export const runningCutoffs = (at: Date): [Date, Date] => [new Date(at.getTime() - SILENT_SLOT_HOURS * 3_600_000), new Date(at.getTime() - RUNNING_DAYS * 86_400_000)];


/**
 * A build stopped at its account's usage limit (#7732, #7769), with its work not over and nobody having released it: its
 * newest session checked in `limit_hit`, as the console tells an agent to, or it went silent past SILENT_SLOT_HOURS without
 * stopping, as an agent cut off mid-run does. Either way it holds no slot and is no row of RUNNING_STARTS. Whether its
 * account is out now, said or by its meter, is not read here: queue.ts `stoppedAtLimit` keeps a silent one only while a
 * limit someone said holds, or its meter does and was what stopped it (account-hold.ts `meterStopped`, the rule Work's
 * paused claims read too), so this query and Work read one limit source. It is what Work draws as paused
 * and what Move to another account moves. The same columns as RUNNING_STARTS; $1 is the RUNNING_DAYS cutoff, $2 the silent one.
 */
export const LIMIT_STOPPED_STARTS =
  "select s.id, s.kind, s.resumes, s.issue, i.title, s.scheduled_job, s.account_github_id, s.account_label, s.account_login, s.by_github_id, s.created_at, (select max(q.id) from console.agent_queue q where q.start_id = s.id) as queue_row, " +
  "g.id as session, g.last_seen_at, g.state, g.tied_by, g.step, g.steps, g.step_name, l.until as limit_until " +
  "from console.agent_starts s left join console.github_items i on i.number = s.issue " +
  "left join console.account_limits l on l.github_id = s.account_github_id and l.label = s.account_label left join lateral (" +
  `select g.*, ${TIED_BY} as tied_by from console.agent_sessions g where ${SESSION_OF} order by g.last_seen_at desc, g.started_at desc, g.id desc limit 1` +
  `) g on true where s.outcome = 'started' and ${BUILDS} and s.created_at >= $1 and s.released_at is null ` +
  // Stopped at the limit by its own word, or silent past SILENT_SLOT_HOURS without stopping (not watching its pull request).
  `and g.id is not null and (g.state = 'limit_hit' or (g.last_seen_at < $2 and not ${STOPPED} and g.state is distinct from 'waiting_for_review')) and ${WORK_NOT_OVER} and not ${QUEUED_PULL} order by s.id`;
