/**
 * The call log as pages show it: the list on the gateway, a row that opens
 * to everything recorded about its call, and a page of its own for one
 * call. The same row is what the live stream sends when a call is made
 * while the page is open.
 *
 * How other consoles do it, read before this was drawn: Vercel's runtime
 * logs and Supabase's logs explorer open a selected line into a panel of
 * its fields and its raw JSON; Cloudflare's and Stripe's event logs open a
 * line in place, under itself. In place is what is here: it needs no second
 * column, so it reads the same at a phone's width. Live with a way to pause
 * is the concept canvas's own Logs board.
 */

import { CALLS_COUNTED, DETAILS_KEPT_DAYS, keptValue, OUTCOMES, TEXT_KEPT, type Call, type CallDetail, type CallFilter, type CallPage, type DoorSummary, type Outcome } from "../call-log.js";
import { dayIn, ZONE } from "../day.js";
import type { Session } from "../sessions.js";
import { callHref } from "../tools-calls.js";
import { TOOLS } from "../tools.js";
import { GATEWAY_PATH } from "../starts.js";
import { hrefOf } from "../work.js";
import { count, emptyRow, escapeHtml, face, heading, icon, menu, shell, status, type Symbol } from "./pages.js";

export const GATEWAY = GATEWAY_PATH;
export const STREAM_PATH = `${GATEWAY}/stream`;

type FilterKey = "person" | "connection" | "session" | "issue" | "tool" | "outcome" | "all";
export const OUTCOME_WORD: Record<Outcome, string> = { ok: "Done", refused: "Refused", invalid: "Not valid", failed: "Failed" };
export const OUTCOME_SYMBOL: Record<Outcome, Symbol> = { ok: "ok", refused: "bad", invalid: "wt", failed: "bad" };

/** The log's short codes, in words. One the list does not know is shown as it is. */
const REASON_WORD: Record<string, string> = {
  read_only: "the console can't write to GitHub",
  not_ready: "the console was still starting",
  key_busy: "the first call with that key was still running",
  key_unknown: "the first call with that key stopped partway",
  not_valid: "",
  not_allowed: "not an agent's to do",
  not_started: "no agent was started",
  // A start Anthropic did not make (src/starts.ts).
  no_answer: "Anthropic did not answer",
  token_unreadable: "the stored token can't be read",
  bad_address: "the stored address is not a start address",
  not_post: "not a POST",
  not_read: "did not arrive whole",
  reused: "a spent refresh token came back, so its tokens were ended",
  no_token: "no token",
  bad_token: "token not accepted",
  not_on_allowlist: "its person is off the allowlist",
  session_over: "its session had ended",
  unknown_tool: "no such tool",
  unknown_method: "no such method",
  not_json: "not JSON",
  not_a_message: "not a message",
  too_large: "too large",
  verifier: "the code's proof did not match",
  client: "the code was for another client",
  code: "code spent or expired",
  refresh_token: "refresh token spent or expired",
  ended: "connection ended",
  grant_type: "not a kind of token the console gives",
  unreadable: "unreadable",
  error: "the console failed",
};
const reasonWord = (reason: string | null) => (reason === null ? "" : (REASON_WORD[reason] ?? reason.replace(/^github_(\d+)$/, "GitHub answered $1").replace(/^http_(\d+)$/, "Anthropic answered $1")));
const outcomeWords = (call: Pick<Call, "outcome" | "reason">) => {
  const reason = reasonWord(call.reason);
  return OUTCOME_WORD[call.outcome] + (reason ? `: ${reason}` : "");
};

/** The filter the address asks for. Anything it does not recognise is dropped. */
export function parseCallFilter(query: URLSearchParams): CallFilter {
  const text = (key: FilterKey) => (query.get(key) ?? "").trim().slice(0, 80);
  const number = (key: FilterKey) => (/^\d{1,9}$/.test(text(key)) ? Number(text(key)) : undefined);
  const connection = number("connection");
  const issue = number("issue");
  const outcome = text("outcome");
  return {
    ...(text("person") ? { person: text("person") } : {}),
    ...(connection !== undefined ? { connection } : {}),
    ...(/^[A-Za-z0-9_-]{43}$/.test(text("session")) ? { session: text("session") } : {}),
    ...(issue !== undefined ? { issue } : {}),
    ...(/^[a-z_]{1,64}$/.test(text("tool")) ? { tool: text("tool") } : {}),
    ...((OUTCOMES as readonly string[]).includes(outcome) ? { outcome: outcome as Outcome } : {}),
    ...(text("all") === "1" ? { everything: true } : {}),
  };
}

/** A cursor or an event id from an address: a whole number, or nothing. */
export const parseId = (text: string | null | undefined) => (text && /^\d{1,15}$/.test(text) ? Number(text) : undefined);

function filterQuery(filter: CallFilter): Partial<Record<FilterKey, string>> {
  return {
    ...(filter.person ? { person: filter.person } : {}),
    ...(filter.connection !== undefined ? { connection: String(filter.connection) } : {}),
    ...(filter.session ? { session: filter.session } : {}),
    ...(filter.issue !== undefined ? { issue: String(filter.issue) } : {}),
    ...(filter.tool ? { tool: filter.tool } : {}),
    ...(filter.outcome ? { outcome: filter.outcome } : {}),
    ...(filter.everything ? { all: "1" } : {}),
  };
}

function addressOf(path: string, filter: CallFilter, change: Record<string, string | null> = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filterQuery(filter), ...change })) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/** The gateway's address with the current filter, one part of it changed or dropped. */
export const logHref = (filter: CallFilter, change: Partial<Record<FilterKey | "before", string | null>> = {}): string => escapeHtml(`${addressOf(GATEWAY, filter, change)}#calls`);

function filterMenu(summary: DoorSummary, filter: CallFilter): string {
  const choice = (key: FilterKey, value: string, label: string, current: string | undefined) =>
    `<a class="chip${current === value ? " on" : ""}" href="${logHref(filter, { [key]: current === value ? null : value })}"${current === value ? ' aria-current="true"' : ""}>${escapeHtml(label)}</a>`;
  const group = (title: string, chips: string) => (chips ? `<div class="fg"><div class="lb">${title}</div><div class="chips">${chips}</div></div>` : "");
  const connection = filter.connection === undefined ? undefined : String(filter.connection);
  return menu(
    "Filter calls",
    icon("filter"),
    group("Person", summary.people.map((login) => choice("person", login, login, filter.person)).join("")) +
      group("Connection", summary.labels.map((one) => choice("connection", String(one.id), one.label, connection)).join("")) +
      group("Tool", TOOLS.map((tool) => choice("tool", tool.name, tool.name, filter.tool)).join("")) +
      group("Outcome", OUTCOMES.map((outcome) => choice("outcome", outcome, OUTCOME_WORD[outcome], filter.outcome)).join("")) +
      group("Show", choice("all", "1", "Handshakes too", filter.everything ? "1" : undefined)) +
      `<form class="fg" method="get" action="${GATEWAY}">` +
      Object.entries(filterQuery(filter))
        .filter(([key]) => key !== "issue")
        .map(([key, value]) => `<input type="hidden" name="${key}" value="${escapeHtml(value)}">`)
        .join("") +
      `<label class="lb" for="log-issue">Issue or pull request</label><div class="mid gap"><span class="fld sm"><input id="log-issue" name="issue" inputmode="numeric" pattern="[0-9]{1,9}" placeholder="Number" value="${filter.issue ?? ""}"></span>` +
      `<button class="btn gh sm" type="submit">Show</button></div></form>`,
    { wide: true },
  );
}

/** The filters in force, each a chip that takes itself off. */
function filterChips(summary: DoorSummary, filter: CallFilter): string {
  const chip = (key: FilterKey, label: string) =>
    `<a class="chip on" href="${logHref(filter, { [key]: null })}" aria-label="Remove the filter ${escapeHtml(label)}">${escapeHtml(label)}<span aria-hidden="true">&#215;</span></a>`;
  const chips =
    (filter.person ? chip("person", filter.person) : "") +
    (filter.connection !== undefined ? chip("connection", summary.labels.find((one) => one.id === filter.connection)?.label ?? `Connection ${filter.connection}`) : "") +
    (filter.session ? chip("session", "One session") : "") +
    (filter.issue !== undefined ? chip("issue", `#${filter.issue}`) : "") +
    (filter.tool ? chip("tool", filter.tool) : "") +
    (filter.outcome ? chip("outcome", OUTCOME_WORD[filter.outcome]) : "") +
    (filter.everything ? chip("all", "Handshakes too") : "");
  return chips ? `<div class="mid fl">${chips}<span class="fx"></span><a href="${GATEWAY}#calls">Clear filters</a></div>` : "";
}

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit", second: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric" });
const FULL = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

/** "2:14:07 PM" for today, "December 3, 2:14:07 PM" before it, in the owner's time zone. A log is read to the second. */
function clock(date: Date, now: Date): string {
  const time = TIME.format(date);
  return dayIn(date) === dayIn(now) ? time : `${DAY.format(date)}, ${time}`;
}

const what = (call: Pick<Call, "tool" | "method">) => (call.tool ? `<span class="mono el">${escapeHtml(call.tool)}</span>` : `<span class="mono mu el">${escapeHtml(call.method)}</span>`);

/**
 * One call in the list. It is a `details`: closed, the line; opened, what
 * was recorded, which the script fetches the first time. Without the script
 * it opens to a link to the call's own page.
 */
export function callRow(call: Call, now: Date): string {
  const who = call.label
    ? `<span class="who" title="${escapeHtml(`${call.label}, for ${call.login ?? "no one"}`)}">${face(call.label, true, true)}<span class="el">${escapeHtml(call.label)}</span></span>`
    : `<span class="who fa"><span class="el">Not signed in</span></span>`;
  const number = call.target ?? call.workingOn;
  const about =
    number === null
      ? `<span class="fa x-about">None</span>`
      : `<span class="x-about mono${call.target === null ? " fa" : ""} el"${call.target === null ? ' title="The issue it was working on"' : ""}>#${number}</span>`;
  const word = outcomeWords(call);
  return (
    `<details class="cl" id="call-${call.id}" data-call="${call.id}"><summary class="tb"><span class="fa num el">${escapeHtml(clock(call.at, now))}</span>${who}${what(call)}${about}` +
    `<span class="mid gap x-out">${status(OUTCOME_SYMBOL[call.outcome], word)}<span class="${call.outcome === "ok" ? "mu" : ""} el">${escapeHtml(word)}</span></span>` +
    `<span class="x-sym">${status(OUTCOME_SYMBOL[call.outcome], word)}</span>` +
    `<span class="fa num x-ms">${count(call.ms)} ms</span></summary>` +
    `<div class="cd"><a href="${callHref(call.id)}">Everything recorded for this call</a></div></details>`
  );
}

// ── One call, opened ─────────────────────────────────────────────────────────

const bytes = (value: number) => `${count(value)} ${value === 1 ? "byte" : "bytes"}`;

function payloadBlock(title: string, id: string, text: string | null, size: number | null): string {
  if (text === null) return "";
  const { value, cut } = keptValue(text, size);
  return (
    `<div class="pl"><div class="sec">${title}${size === null ? "" : ` <span class="n">${bytes(size)}</span>`}` +
    (cut ? `<span class="n">The first ${count(TEXT_KEPT)} characters are kept</span>` : "") +
    `<button class="ib cp tail" type="button" data-copy-from="${id}" aria-label="Copy" title="Copy">${icon("copy")}</button></div>` +
    `<pre class="code wrap" id="${id}" tabindex="0">${escapeHtml(typeof value === "string" ? value : JSON.stringify(value, null, 2))}</pre></div>`
  );
}

const PART_WORD: Record<"caller" | "read" | "tool", string> = { caller: "finding the caller", read: "reading the request", tool: "the tool" };

/** A call's neighbour in its session: a line that goes to that call's own page. */
const neighbour = (call: Call, now: Date) =>
  `<a class="tb nb" href="${callHref(call.id)}"><span class="fa num el">${escapeHtml(clock(call.at, now))}</span>${what(call)}` +
  `<span>${status(OUTCOME_SYMBOL[call.outcome], outcomeWords(call))}</span><span class="fa num x-ms">${count(call.ms)} ms</span></a>`;

/**
 * Everything recorded about one call: its facts, what it sent and what it
 * was answered, and the calls around it in its session. The same markup
 * under an opened row and on the call's own page.
 */
export function callDetailPart(call: CallDetail, now: Date, { own = false }: { own?: boolean } = {}): string {
  const fact = (name: string, value: string) => (value ? `<dt>${name}</dt><dd>${value}</dd>` : "");
  const filter: CallFilter = call.quiet ? { everything: true } : {};
  const client = [call.clientName, call.clientVersion].filter(Boolean).join(" ");
  const session = call.sessionId
    ? `<span>${escapeHtml(client || "A client that gave no name")}</span>` +
      (call.protocol ? `<span class="mu">MCP ${escapeHtml(call.protocol)}</span>` : "") +
      (call.sessionStartedAt ? `<span class="mu">began ${escapeHtml(clock(call.sessionStartedAt, now))}</span>` : "") +
      `<a href="${logHref(filter, { session: call.sessionId })}">This session's calls</a>`
    : "";
  const about =
    (call.target === null ? "" : `<a class="mono" href="${hrefOf({ isPull: false, number: call.target })}">#${call.target}</a>`) +
    (call.workingOn === null || call.workingOn === call.target ? "" : `<span class="mu">while working on <a class="mono" href="${hrefOf({ isPull: false, number: call.workingOn })}">#${call.workingOn}</a></span>`);
  const word = outcomeWords(call);
  // In the order they happen, whatever order the database hands them back in.
  const parts = (["caller", "read", "tool"] as const)
    .flatMap((name) => (call.parts[name] === undefined ? [] : [`<span class="mu">${PART_WORD[name]} ${count(Number(call.parts[name]))} ms</span>`]))
    .join("");
  const sizes =
    (call.requestBytes === null ? "" : `<span>${bytes(call.requestBytes)} sent</span>`) + (call.responseBytes === null ? "" : `<span>${bytes(call.responseBytes)} answered</span>`);
  const facts =
    `<dl class="kv">` +
    fact("When", `<span>${escapeHtml(FULL.format(call.at))} Eastern</span>`) +
    fact(
      "Connection",
      call.label
        ? `<span class="who">${face(call.label, true, true)}<span>${escapeHtml(call.label)}</span></span><span class="mu">for ${escapeHtml(call.login ?? "no one")}</span>` +
            (call.connectionId === null ? "" : `<a href="${logHref(filter, { connection: String(call.connectionId) })}">Its calls</a>`)
        : `<span class="mu">Not signed in</span>`,
    ) +
    fact("Session", session) +
    fact(
      "Request",
      `<span class="mono">${escapeHtml(call.method)}</span>` +
        (call.tool ? `<a class="mono" href="${logHref({}, { tool: call.tool })}">${escapeHtml(call.tool)}</a>` : "") +
        (call.rpcId === null ? "" : `<span class="mu">request id ${escapeHtml(call.rpcId)}</span>`),
    ) +
    fact("About", about) +
    fact(
      "Outcome",
      `<span class="mid gap">${status(OUTCOME_SYMBOL[call.outcome], word)}<span>${escapeHtml(word)}</span></span>` + (call.status === null ? "" : `<span class="mu">HTTP ${call.status}</span>`),
    ) +
    fact("Error", call.error ? `<span class="mono wr">${escapeHtml(call.error)}</span>` : "") +
    fact("Took", `<span>${count(call.ms)} ms</span>${parts}`) +
    fact("Size", sizes) +
    fact("From", (call.source ? `<span class="mono">${escapeHtml(call.source)}</span>` : "") + (call.userAgent ? `<span class="mu wr">${escapeHtml(call.userAgent)}</span>` : "")) +
    (own ? "" : fact("Call", `<a class="mono" href="${callHref(call.id)}">${count(call.id)}</a>`)) +
    `</dl>`;
  const payloads = payloadBlock("Sent", `sent-${call.id}`, call.sent, call.sentBytes) + payloadBlock("Answered", `answered-${call.id}`, call.answered, call.answeredBytes);
  // What a tool call sent and got is gone after its keep; the row stays.
  const gone = !payloads && call.method === "tools/call" ? `<p class="note">What a call sent and was answered is kept ${DETAILS_KEPT_DAYS} days.</p>` : "";
  const around =
    call.before.length + call.after.length
      ? `<div class="st"><div class="sec">Around it in this session</div><div class="grp nbs">` +
        call.before.map((one) => neighbour(one, now)).join("") +
        `<div class="tb nb on" aria-current="true"><span class="fa num el">${escapeHtml(clock(call.at, now))}</span>${what(call)}<span>${status(OUTCOME_SYMBOL[call.outcome], word)}</span><span class="fa num x-ms">${count(call.ms)} ms</span></div>` +
        call.after.map((one) => neighbour(one, now)).join("") +
        `</div></div>`
      : "";
  return `<div class="cdg"><div class="stack">${facts}${around}</div><div class="stack">${payloads || gone}</div></div>`;
}

/** One call on a page of its own: the address an agent's `get_call` answer and a neighbour's line lead to. */
export function callPage(session: Session, call: CallDetail, now: Date): string {
  const header =
    `<a class="ib bk" href="${GATEWAY}#calls" aria-label="Back to the MCP gateway" title="Back to the MCP gateway">${icon("back")}</a>` +
    heading(call.tool ?? call.method, `<span class="chip mono" title="This call's number in the log">${count(call.id)}</span><span class="fx"></span>`);
  return shell("/settings/gateway", session, `Call ${count(call.id)}`, header, `<div class="grp pad">${callDetailPart(call, now, { own: true })}</div>`);
}

// ── The list on the gateway ──────────────────────────────────────────────────

/**
 * The log as the gateway shows it: the filter, a page of rows, and the way
 * to older ones. On its newest page it is live: `data-live` is the stream
 * the script listens to, starting after the newest call there was when the
 * page was read (not the newest row shown, which a filter may put far back).
 */
export function callsSection(data: { summary: DoorSummary; log: CallPage; newest: number; filter: CallFilter; before?: number; now: Date }): string {
  const { summary, filter, now, log } = data;
  const shown = log.rows.length;
  // The total is counted up to a ceiling; past it, it is that many or more.
  const total = log.total > CALLS_COUNTED ? `${count(CALLS_COUNTED)}+` : count(log.total);
  const newest = data.before === undefined;
  const tail = log.total > shown ? `<span class="fa sm">${newest ? `The newest ${count(shown)}` : count(shown)} of ${total}</span>` : "";
  const live = newest
    ? `<span class="lv mid" data-live-state hidden><span class="dot" aria-hidden="true"></span><span>Live</span></span>` +
      `<button class="btn gh sm" type="button" data-live-pause hidden>Pause</button>`
    : `<a href="${logHref(filter)}">Newest</a>`;
  const stream = newest ? ` data-live="${escapeHtml(addressOf(STREAM_PATH, filter))}" data-live-last="${data.newest}"` : "";
  const older = log.older === null ? "" : `<div class="mid ctr"><a class="btn gh sm" href="${logHref(filter, { before: String(log.older) })}">Older</a></div>`;
  return (
    `<section class="st" id="calls"${stream}><div class="sec">${filter.everything ? "Requests" : "Calls"} <span class="n" data-live-count>${total}</span>` +
    `<span class="tail mid gap">${tail}${live}${filterMenu(summary, filter)}</span></div>` +
    filterChips(summary, filter) +
    `<div class="lg stack"><div class="tb th" aria-hidden="true"><span>When</span><span>Connection</span><span>${filter.everything ? "Request" : "Tool"}</span><span class="x-about">About</span><span class="x-out">Outcome</span><span class="x-sym"></span><span class="x-ms">Took</span></div>` +
    `<div class="grp" data-live-list>${shown ? log.rows.map((call) => callRow(call, now)).join("") : `<div data-live-empty>${emptyRow(Object.keys(filter).length ? "No call matches." : "No calls yet.")}</div>`}</div></div>` +
    older +
    `</section>`
  );
}
