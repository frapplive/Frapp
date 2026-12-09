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
