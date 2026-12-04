/**
 * The pages about agents: the screen where a person lets a Claude account
 * in, the gateway (its address, who is connected, the tools, and the log of
 * every call), and the Agents page's list of sessions at work.
 */

import { CALLS_COUNTED, MCP_PATH, type Call, type CallFilter, type Client, type Connection, type ConnectRequest, type DoorSummary, type Outcome, type SeenAgent } from "../agent-door.js";
import { dayIn, ZONE } from "../day.js";
import type { Session } from "../sessions.js";
import { TOOLS } from "../tools.js";
import { hrefOf } from "../work.js";
import { agoInline, count, door, emptyRow, escapeHtml, face, heading, icon, menu, post, section, shell, status, type Symbol } from "./pages.js";

/** An agent's account: a rounded square, where a person is a circle. */
const account = (name: string, extra = "") => `<span class="who${extra}">${face(name, true, true)}<span class="el">${escapeHtml(name)}</span></span>`;

// ── Letting a Claude account in ──────────────────────────────────────────────

/** "Account A", then B, and so on: the first name no connection of this person's has. */
export function nextLabel(taken: readonly string[]): string {
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") if (!taken.includes(`Account ${letter}`)) return `Account ${letter}`;
  return "";
}

/**
 * What a person sees when Claude asks to be connected: who is asking and
 * where the answer goes, what it will be able to do, and a name to know the
 * connection by. Everything Claude sent rides along in the form, and is
 * checked again when it comes back.
 */
export function connectPage(session: Session, client: Client, request: ConnectRequest, typed: { label: string; problem?: string }): string {
  const hidden = Object.entries({
    response_type: "code",
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    state: request.state,
    code_challenge: request.challenge,
    code_challenge_method: "S256",
  })
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
    .join("");
  const returnsTo = new URL(request.redirectUri).host;
  return door(
    "Connect Claude",
    `<p class="mu">${escapeHtml(client.name)}, at ${escapeHtml(returnsTo)}, will read the tracker and change issues as ${escapeHtml(session.login)}.</p>` +
      // The page cannot tell which Claude account asked, so the person is told what a yes hands over, and to whom.
      `<p class="fa sm">Whichever Claude account opened this page is the one that gets in.</p>` +
      post(
        session,
        "/connect",
        hidden +
          `<label class="lbl" for="label">Name this connection</label>` +
          `<span class="fld"><input id="label" name="label" required maxlength="40" autocomplete="off" spellcheck="false" value="${escapeHtml(typed.label)}"></span>` +
          (typed.problem ? `<p class="say" role="alert">${status("bad", "Not done")}<span>${escapeHtml(typed.problem)}</span></p>` : "") +
          `<div class="mid two"><button class="btn gh" type="submit" name="decision" value="cancel" formnovalidate>Cancel</button>` +
          `<button class="btn" type="submit" name="decision" value="connect">Connect</button></div>`,
        ` class="cn" data-once`,
      ),
  );
}

/** How long the page that says a connection was made is shown before the browser goes back to Claude. */
const CONNECTED_SECONDS = 2;

/**
 * What a person sees once they have pressed Connect: that the connection was
 * made, under which name and for whom. Their browser then goes back to
 * Claude with the code by itself; the button is the same address, for a
 * browser that does not follow the page there.
 */
export function connectedPage(session: Session, client: Client, label: string, location: string): string {
  return door(
    "Connected",
    `<p class="mu">${escapeHtml(client.name)} is connected as ${escapeHtml(label)}, acting for ${escapeHtml(session.login)}.</p>` +
      `<a class="btn" href="${escapeHtml(location)}">Back to ${escapeHtml(client.name)}</a>`,
    `<meta http-equiv="refresh" content="${CONNECTED_SECONDS};url=${escapeHtml(location)}">`,
  );
}

// ── The log ──────────────────────────────────────────────────────────────────

type FilterKey = "person" | "connection" | "session" | "issue" | "tool" | "outcome" | "all";
const OUTCOMES: readonly Outcome[] = ["ok", "refused", "invalid", "failed"];
const OUTCOME_WORD: Record<Outcome, string> = { ok: "Done", refused: "Refused", invalid: "Not valid", failed: "Failed" };
const OUTCOME_SYMBOL: Record<Outcome, Symbol> = { ok: "ok", refused: "bad", invalid: "wt", failed: "bad" };

/** The log's short codes, in words. One the list does not know is shown as it is. */
const REASON_WORD: Record<string, string> = {
  read_only: "the console can't write to GitHub",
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

const GATEWAY = "/settings/gateway";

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

/** The gateway's address with the current filter, one part of it changed or dropped. */
function logHref(filter: CallFilter, change: Partial<Record<FilterKey, string | null>> = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filterQuery(filter), ...change })) if (value) query.set(key, value);
  const text = query.toString();
  return escapeHtml(`${text ? `${GATEWAY}?${text}` : GATEWAY}#calls`);
}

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
      group("Show", choice("all", "1", "Every request, not only tool calls", filter.everything ? "1" : undefined)) +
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
    (filter.everything ? chip("all", "Every request") : "");
  return chips ? `<div class="mid fl">${chips}<span class="fx"></span><a href="${GATEWAY}#calls">Clear filters</a></div>` : "";
}

/** "2:14 PM" for today, "December 3, 2:14 PM" before it, in the owner's time zone. */
function clock(date: Date, now: Date): string {
  const time = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" }).format(date);
  return dayIn(date) === dayIn(now) ? time : `${new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric" }).format(date)}, ${time}`;
}

function callRow(call: Call, filter: CallFilter, now: Date): string {
  const who = call.label
    ? `<a class="who" href="${logHref(filter, { connection: String(call.connectionId) })}" title="${escapeHtml(`${call.label}, for ${call.login ?? "no one"}`)}">${face(call.label, true, true)}<span class="el">${escapeHtml(call.label)}</span></a>`
    : `<span class="who fa"><span class="el">Not signed in</span></span>`;
  const what = call.tool
    ? `<a class="mono el" href="${logHref(filter, { tool: call.tool })}">${escapeHtml(call.tool)}</a>`
    : `<span class="mono mu el">${escapeHtml(call.method)}</span>`;
  const number = call.target ?? call.workingOn;
  const about =
    number === null
      ? `<span class="fa x-about">None</span>`
      : `<span class="x-about el"><a class="mono${call.target === null ? " fa" : ""}" href="${hrefOf({ isPull: false, number })}"${call.target === null ? ' title="The issue it was working on"' : ""}>#${number}</a></span>`;
  const reason = reasonWord(call.reason);
  const word = OUTCOME_WORD[call.outcome] + (reason ? `: ${reason}` : "");
  const time = clock(call.at, now);
  const when = call.sessionId
    ? `<a class="fa num el" href="${logHref(filter, { session: call.sessionId })}" title="This session's calls">${escapeHtml(time)}</a>`
    : `<span class="fa num el">${escapeHtml(time)}</span>`;
  return (
    `<div class="tb">${when}${who}${what}${about}` +
    `<span class="mid gap x-out">${status(OUTCOME_SYMBOL[call.outcome], word)}<span class="${call.outcome === "ok" ? "mu" : ""} el">${escapeHtml(word)}</span></span>` +
    `<span class="x-sym">${status(OUTCOME_SYMBOL[call.outcome], word)}</span>` +
    `<span class="fa num x-ms">${count(call.ms)} ms</span></div>`
  );
}

// ── The gateway ──────────────────────────────────────────────────────────────

export interface GatewayData {
  publicUrl: string;
  connections: readonly Connection[];
  summary: DoorSummary;
  log: { total: number; rows: readonly Call[] };
  filter: CallFilter;
  keptDays: number;
  now: Date;
}

const tile = (label: string, value: number) => `<div class="tile"><div class="mt">${label}</div><div class="big num">${count(value)}</div></div>`;

export function gatewayPage(session: Session, data: GatewayData): string {
  const { summary, filter, now } = data;
  const address = `${data.publicUrl}${MCP_PATH}`;
  const header =
    `<a class="ib bk" href="/settings" aria-label="Back to settings" title="Back to settings">${icon("back")}</a>` +
    heading(
      "The gateway",
      `<span class="chip mono adr el" title="The address a Claude account is given">${escapeHtml(address.replace(/^https?:\/\//, ""))}</span>` +
      `<button class="ib cp" type="button" data-copy="${escapeHtml(address)}" aria-label="Copy the address" title="Copy the address">${icon("copy")}</button><span class="fx"></span>`,
    );

  const connections = data.connections.length
    ? data.connections
        .map(
          (connection) =>
            `<div class="r t">${face(connection.label, false, true)}<div class="bx"><div class="tt el">${escapeHtml(connection.label)}</div>` +
            `<div class="mt el">${escapeHtml(connection.login)} · ${escapeHtml(connection.clientName)} · ${connection.lastUsedAt ? `Used ${escapeHtml(agoInline(connection.lastUsedAt, now))}` : "Not used yet"}</div></div>` +
            menu(
              `More for ${connection.label}`,
              icon("more", "dots"),
              `<a class="mi" href="${logHref({}, { connection: String(connection.id) })}">Its calls</a>` +
                // Ended by the person it acts for, and by nobody else.
                (connection.githubId === session.githubId
                  ? post(session, `/settings/connections/${connection.id}/end`, `<button class="mi" type="submit">End this connection</button>`, " data-once")
                  : ""),
            ) +
            `</div>`,
        )
        .join("")
    : emptyRow("No Claude account is connected.");

  const tools = TOOLS.map(
    (tool) =>
      `<a class="tb" href="${logHref({}, { tool: tool.name })}"><span class="mono el">${tool.name}</span><span class="mu el x-what">${escapeHtml(tool.title)}</span>` +
      `<span class="fa x-kind">${tool.writes ? "Writes" : "Reads"}</span><span class="num">${count(summary.byTool.get(tool.name) ?? 0)}</span></a>`,
  ).join("");

  const shown = data.log.rows.length;
  // The total is counted up to a ceiling; past it, it is that many or more.
  const total = data.log.total > CALLS_COUNTED ? `${count(CALLS_COUNTED)}+` : count(data.log.total);
  const tail = data.log.total > shown ? `<span class="fa sm tail">The newest ${count(shown)} of ${total}</span>` : "";
  const calls =
    `<section class="st" id="calls"><div class="sec">${filter.everything ? "Requests" : "Calls"} <span class="n">${total}</span>${tail}` +
    `<span class="${tail ? "" : "tail "}mid">${filterMenu(summary, filter)}</span></div>` +
    filterChips(summary, filter) +
    `<div class="lg stack"><div class="tb th" aria-hidden="true"><span>When</span><span>Connection</span><span>${filter.everything ? "Request" : "Tool"}</span><span class="x-about">About</span><span class="x-out">Outcome</span><span class="x-sym"></span><span class="x-ms">Took</span></div>` +
    `<div class="grp">${shown ? data.log.rows.map((call) => callRow(call, filter, now)).join("") : emptyRow(Object.keys(filter).length ? "No call matches." : "No calls yet.")}</div></div>` +
    `<p class="note">Kept ${data.keptDays} days. A row says who called, which tool and which issue, never what was written.</p></section>`;

  const body =
    `<div class="tiles">${tile("Calls today", summary.callsToday)}${tile("Refused or failed today", summary.refusedToday)}${tile("Connections used today", summary.connectionsToday)}</div>` +
    `<div class="g21"><div class="stack">` +
    `<section class="st"><div class="sec">Tools <span class="n">${TOOLS.length}</span><span class="fa sm tail">Calls today</span></div><div class="grp tl">${tools}</div></section>` +
    `</div><div class="stack">` +
    section("Claude accounts", connections, { count: data.connections.length }) +
    `</div></div>` +
    calls;
  return shell("/settings", session, "The gateway", header, body);
}

// ── Agents ───────────────────────────────────────────────────────────────────

const STATE_WORD: Record<string, string> = { starting: "Starting", working: "Working", blocked: "Blocked", waiting_for_review: "Waiting for review", done: "Done" };
const STATE_SYMBOL: Record<string, Symbol> = { starting: "run", working: "run", blocked: "wt", waiting_for_review: "dr", done: "ok" };

/** How long a session stays on the Agents page after its last call. */
export const AGENTS_SEEN_HOURS = 24;

export function agentsPage(session: Session, agents: readonly SeenAgent[], now: Date): string {
  const rows = agents
    .map((agent) => {
      const word = agent.state ? (STATE_WORD[agent.state] ?? "Calling") : "Has not checked in";
      const on =
        agent.workingOn === null
          ? `<span class="tt mu el">No issue named</span>`
          : `<a class="tt el" href="${hrefOf({ isPull: false, number: agent.workingOn })}">${escapeHtml(agent.title ?? `Issue ${agent.workingOn}`)}</a><span class="mono mu">#${agent.workingOn}</span>`;
      const open = agent.sessionLink
        ? `<a class="btn gh sm op" href="${escapeHtml(agent.sessionLink)}" rel="noreferrer" title="Open session">${icon("out")}<span class="x-lbl">Open session</span></a>`
        : "";
      return (
        `<div class="r t ag">${status(agent.state ? (STATE_SYMBOL[agent.state] ?? "idle") : "idle", word)}` +
        `<div class="bx"><div class="ttl">${on}</div>` +
        `<div class="mt mid gap">${account(agent.label)}<span class="el">${escapeHtml(word)}<span class="x-for"> · for ${escapeHtml(agent.login)}</span> · <span class="x-for">last call </span>${escapeHtml(agoInline(agent.lastSeenAt, now))}</span></div></div>` +
        open +
        menu(
          `More for this session`,
          icon("more", "dots"),
          (agent.workingOn === null ? "" : `<a class="mi" href="${hrefOf({ isPull: false, number: agent.workingOn })}">Open #${agent.workingOn}</a>`) +
            `<a class="mi" href="${logHref({}, { session: agent.id })}">Its calls</a>`,
        ) +
        `</div>`
      );
    })
    .join("");
  const body = section("Sessions", rows || emptyRow("No agent has called in the last day."), { count: agents.length, link: `<a href="${GATEWAY}">The gateway</a>` });
  return shell("/agents", session, "Agents", heading("Agents"), body);
}
