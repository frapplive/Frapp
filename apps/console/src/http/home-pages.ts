/**
 * The Hub's "For you": the console's first page, and what Home was until
 * the sidebar was laid out again (#6861). It leads with what waits on the
 * person signed in (src/home.ts), each a row that opens the thing, and one
 * line when nothing does. Under that, two short looks at pages of their own:
 * Health as three tiles, and the agents that have called in the last day.
 * The Hub becomes a team chat in #6866, and this list is rebuilt there.
 */

import type { WorkingAgent } from "../agent-talk.js";
import { fixPlace, type Gap } from "../gaps.js";
import type { Loaded, RepoHealth } from "../github.js";
import type { SentryError } from "../sentry.js";
import type { Stall } from "../stalls.js";
import { errorFacts, errorHref, symbolOf } from "./error-pages.js";
import { WAITING_ALONE, WAITING_KINDS, WAITING_WORD, type AgentsNow, type Waiting, type WaitingKind } from "../home.js";
import { hrefOf, type IssueRow, type PullRow } from "../work.js";
import { PRIORITY_WORD } from "./work-pages.js";
import { agoInline, CHECK_SYMBOL, count, emptyRow, escapeHtml, face, heading, section, shell, startLead, status, type Viewer } from "./pages.js";

/** The kind the address asks to read at length; anything else is the whole page. */
export const parseShow = (query: URLSearchParams): WaitingKind | undefined => WAITING_KINDS.find((kind) => kind === query.get("show"));

const number = (value: number) => `<span class="mono">#${value}</span>`;
const when = (date: Date, now: Date) => `<span class="fa sm">${escapeHtml(agoInline(date, now))}</span>`;
const row = (href: string, symbol: string, title: string, chips: string, about: string, at: Date, now: Date) =>
  `<a class="r t" href="${href}">${symbol}<div class="bx"><div class="ttl"><span class="tt el">${escapeHtml(title)}</span>${chips}</div>` +
  `<div class="mt el">${about}</div></div>${when(at, now)}</a>`;

const pullRow = (pull: PullRow, now: Date) =>
  row(
    hrefOf({ isPull: true, number: pull.number }),
    status("ok", "Ready to merge"),
    pull.title,
    "",
    `Pull request ${number(pull.number)} · Ready to merge · Asked by ${escapeHtml(pull.askedBy)}`,
    pull.changedAt,
    now,
  );

/** The row opens what the agent is on. A session's own link opens only for the Claude account that owns it, so it is not offered. */
function agentRow(agent: WorkingAgent, now: Date): string {
  const word = agent.summary.words;
  return (
    `<a class="r t" href="${agent.workingOn === null ? "/agents" : hrefOf({ isPull: false, number: agent.workingOn })}">${status(agent.summary.symbol, word, agent.summary.until)}` +
    `<div class="bx"><div class="ttl"><span class="tt el${agent.workingOn === null ? " mu" : ""}">${escapeHtml(agent.workingOn === null ? "No issue named" : (agent.title ?? `Issue ${agent.workingOn}`))}</span></div>` +
    `<div class="mt mid gap"><span class="who">${face(agent.label, true, true)}</span><span class="el">${escapeHtml(agent.label)} · ${startLead(agent)}${escapeHtml(word)}` +
    (agent.workingOn === null ? "" : ` · ${number(agent.workingOn)}`) +
    `</span></div></div>${when(agent.checkedInAt ?? agent.lastSeenAt, now)}</a>`
  );
}

/** A gap opens on "Needs you", where it is granted. */
const gapRow = (gap: Gap, now: Date) =>
  row(
    `/needs-you#gap-${gap.id}`,
    status(gap.couldGoOn ? "wt" : "bad", "Can't reach"),
    `${gap.label} cannot reach ${gap.what}`,
    gap.reports > 1 ? `<span class="chip">${count(gap.reports)} reports</span>` : "",
    `${gap.issue !== null ? `Issue ${number(gap.issue)} · ` : ""}${escapeHtml(gap.neededFor)} · ${escapeHtml(fixPlace(gap.kind))}`,
    gap.lastAt,
    now,
  );

/** A stalled claim opens on "Needs you", where it is released or given to another agent. */
const stalledRow = (stall: Stall, now: Date) =>
  row(
    `/needs-you#stall-${stall.number}`,
    status("wt", "Stalled"),
    stall.title ?? `Issue ${stall.number}`,
    "",
    `Issue ${number(stall.number)} · ${stallWords(stall, now)}`,
    stall.lastActivityAt,
    now,
  );

/** A new error opens on Health, where it is filed as an issue or opened in Sentry. */
const errorRow = (error: SentryError, now: Date) => {
  const [symbol, word] = symbolOf(error);
  return row(errorHref(error.sentryId), status(symbol, word), error.title, "", errorFacts(error, now), error.seenNewAt, now);
};

/** "No activity for 4 hours, last was Account A": what a stalled row says. */
export const stallWords = (stall: Pick<Stall, "lastActivityAt" | "lastBy">, now: Date) =>
  `No activity for ${count(Math.max(0, Math.floor((now.getTime() - stall.lastActivityAt.getTime()) / 3_600_000)))} hours${stall.lastBy ? `, last was ${escapeHtml(stall.lastBy)}` : ""}`;

const ISSUE_SYMBOL: Record<Exclude<WaitingKind, "merge" | "agents" | "gaps" | "stalled" | "errors">, string> = {
  incidents: status("bad", "Open incident"),
  by_hand: status("wt", "Done by hand"),
  triage: status("dr", "Triage, no priority"),
};

const issueRow = (kind: keyof typeof ISSUE_SYMBOL) => (issue: IssueRow, now: Date) =>
  row(
    hrefOf({ isPull: false, number: issue.number }),
    ISSUE_SYMBOL[kind],
    issue.title,
    issue.priority === "P1" || issue.priority === "P2" ? `<span class="chip">${PRIORITY_WORD[issue.priority]}</span>` : "",
    `Issue ${number(issue.number)}${issue.areas[0] ? ` · ${escapeHtml(issue.areas[0])}` : ""} · Asked by ${escapeHtml(issue.askedBy)}`,
    issue.changedAt,
    now,
  );

/** One kind: its name, how many wait, its rows, and the way to the rest of them. */
function kindSection<Row>(kind: WaitingKind, group: { total: number; rows: Row[] }, draw: (one: Row, now: Date) => string, now: Date, alone: boolean): string {
  if (group.total === 0 && !alone) return "";
  const more =
    group.total > group.rows.length
      ? alone
        ? `<span class="fa sm tail">The first ${WAITING_ALONE}</span>`
        : `<a href="/hub?show=${kind}">Show all ${count(group.total)}</a>`
      : "";
  return (
    `<section class="st"><div class="sec">${WAITING_WORD[kind]} <span class="n">${count(group.total)}</span>${more}</div>` +
    `<div class="grp">${group.rows.length ? group.rows.map((one) => draw(one, now)).join("") : emptyRow("None waiting.")}</div></section>`
  );
}

const tile = (symbol: string, name: string, about: string) =>
  `<div class="tile"><div class="mid gap">${symbol}<span class="tt">${name}</span></div><div class="mt el">${escapeHtml(about)}</div></div>`;

/** Health in three tiles: the two deploys and the checks on main. The Health page holds the rest. */
function healthTiles(loaded: Loaded<RepoHealth>, now: Date): string {
  const link = `<a href="/health">All of Health</a>`;
  const repo = loaded.data;
  // Nothing to show: no read has worked yet, or the first one is still on its way (Home does not hold the page for it).
  if (!repo) return `<section class="st"><div class="sec">Health${link}</div><div class="grp">${emptyRow(loaded.problem ? "GitHub could not be read just now." : "Not loaded yet.")}</div></section>`;
  const deployed = (at: Date) => `Deployed ${agoInline(at, now)}`;
  const behind = repo.waiting === null ? null : repo.waiting === 0 ? "Has all of main" : `${count(repo.waiting)} ${repo.waiting === 1 ? "commit" : "commits"} behind main`;
  const none = status("idle", "No deploy found");
  // A read that failed leaves the answer before it on the page, so the page says how old that answer is.
  const stale = loaded.problem && loaded.syncedAt ? `<p class="note">GitHub could not be read just now. Read ${escapeHtml(agoInline(loaded.syncedAt, now))}.</p>` : "";
  return (
    `<section class="st"><div class="sec">Health${link}</div><div class="tiles stk">` +
    (repo.staging ? tile(status("ok", "Live"), "Staging", deployed(repo.staging.at)) : tile(none, "Staging", "No deploy found")) +
    (repo.production ? tile(status("ok", "Live"), "Production", behind ?? deployed(repo.production.at)) : tile(none, "Production", "No deploy found")) +
    (repo.checks ? tile(CHECK_SYMBOL[repo.checks.state], "Main", `Checks ${repo.checks.state}`) : tile(status("idle", "No run found"), "Main", "No run found")) +
    `</div>${stale}</section>`
  );
}

/** When some of the reader's own are rows above, the empty line does not deny them. */
const agentsNow = (agents: AgentsNow, now: Date) =>
  section("Agents now", agents.rows.length ? agents.rows.map((agent) => agentRow(agent, now)).join("") : emptyRow(`No ${agents.above > 0 ? "other " : ""}agent has called in the last day.`), {
    count: agents.total,
    link: `<a href="/agents">All agents</a>`,
  });

/** The decision cards that wait on the reader (card-pages.ts), already drawn, and how many there are. */
export interface HomeCards {
  html: string;
  total: number;
}

/** What "For you" shows under the waiting rows. */
export interface HomeBeside {
  repo: Loaded<RepoHealth>;
  agents: AgentsNow;
}

export function forYouPage(session: Viewer, waiting: Waiting, now: Date, show?: WaitingKind, beside?: HomeBeside, cards: HomeCards = { html: "", total: 0 }): string {
  const one = (kind: WaitingKind) => !show || show === kind;
  const sections =
    // A question an agent waits on comes before everything else that waits.
    (show ? "" : cards.html) +
    (one("merge") ? kindSection("merge", waiting.merge, pullRow, now, show === "merge") : "") +
    (one("agents") ? kindSection("agents", waiting.agents, agentRow, now, show === "agents") : "") +
    (one("gaps") ? kindSection("gaps", waiting.gaps, gapRow, now, show === "gaps") : "") +
    (one("stalled") ? kindSection("stalled", waiting.stalled, stalledRow, now, show === "stalled") : "") +
    (one("errors") ? kindSection("errors", waiting.errors, errorRow, now, show === "errors") : "") +
    (one("incidents") ? kindSection("incidents", waiting.incidents, issueRow("incidents"), now, show === "incidents") : "") +
    (one("by_hand") ? kindSection("by_hand", waiting.by_hand, issueRow("by_hand"), now, show === "by_hand") : "") +
    (one("triage") ? kindSection("triage", waiting.triage, issueRow("triage"), now, show === "triage") : "");
  // Before the first copy, nothing is known to wait: saying "nothing" would be a guess.
  const nothing = waiting.copied
    ? `<div class="grp"><div class="r">${status("ok", "Nothing waiting")}<span class="mu">Nothing is waiting on you.</span></div></div>`
    : `<div class="grp">${emptyRow("Nothing has been copied from GitHub yet.")}</div>`;
  const back = show ? `<div class="mid fl"><span class="fx"></span><a href="/hub">Everything for you</a></div>` : "";
  const total = waiting.total + cards.total;
  const title = `For you${total > 0 ? ` <span class="n">${count(total)}</span>` : ""}`;
  return shell("/hub", session, "Hub", heading("Hub", `<span class="fx"></span><a class="btn gh sm" href="/hub/dev">#dev</a>`), back + `<div class="sec lead">${title}</div>` + `<div class="stack">${sections || nothing}${show || !beside ? "" : healthTiles(beside.repo, now) + agentsNow(beside.agents, now)}</div>`);
}
