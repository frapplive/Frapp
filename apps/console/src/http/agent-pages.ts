/**
 * The pages about agents: the screen where a person lets a Claude account
 * in, the gateway (its address, who is connected, the tools, and the log of
 * every call), and the Agents page's list of sessions at work.
 */

import { MCP_PATH, type Client, type Connection, type ConnectRequest, type SeenAgent } from "../agent-door.js";
import { CALLS_KEPT_DAYS, DETAILS_KEPT_DAYS, type CallFilter, type CallPage, type DoorSummary } from "../call-log.js";
import type { Session } from "../sessions.js";
import { TOOLS } from "../tools.js";
import { hrefOf } from "../work.js";
import { callsSection, GATEWAY, logHref } from "./call-pages.js";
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

// ── The gateway ──────────────────────────────────────────────────────────────

export interface GatewayData {
  publicUrl: string;
  connections: readonly Connection[];
  summary: DoorSummary;
  log: CallPage;
  /** The newest call there was when the page was read: where its stream starts. */
  newest: number;
  filter: CallFilter;
  /** The cursor of the page shown, when it is not the newest. */
  before?: number;
  now: Date;
}

/** A count of today. `tally` names it for the script, which adds to it as calls arrive. */
const tile = (label: string, value: number, tally = "") => `<div class="tile"><div class="mt">${label}</div><div class="big num"${tally ? ` data-tally="${tally}"` : ""}>${count(value)}</div></div>`;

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
      `<span class="fa x-kind">${tool.writes ? "Writes" : "Reads"}</span><span class="num" data-tally-tool="${tool.name}">${count(summary.byTool.get(tool.name) ?? 0)}</span></a>`,
  ).join("");

  const calls =
    callsSection({ summary, log: data.log, newest: data.newest, filter, ...(data.before === undefined ? {} : { before: data.before }), now }) +
    `<p class="note">A row is kept ${CALLS_KEPT_DAYS} days, and what a call sent and was answered ${DETAILS_KEPT_DAYS}. A token, a code or a cookie is never recorded.</p>`;

  const body =
    `<div class="tiles">${tile("Calls today", summary.callsToday, "calls")}${tile("Refused or failed today", summary.refusedToday, "refused")}${tile("Connections used today", summary.connectionsToday)}</div>` +
    `<div class="g21"><div class="stack">` +
    `<section class="st"><div class="sec">Tools <span class="n">${TOOLS.length}</span><span class="fa sm tail">Calls today</span></div><div class="grp tl">${tools}</div></section>` +
    `</div><div class="stack">` +
    section("Claude accounts", connections, { count: data.connections.length }) +
    `</div></div>` +
    calls;
  return shell("/settings", session, "The gateway", header, body);
}

// ── Agents ───────────────────────────────────────────────────────────────────

export const STATE_WORD: Record<string, string> = { starting: "Starting", working: "Working", blocked: "Blocked", waiting_for_review: "Waiting for review", done: "Done" };
export const STATE_SYMBOL: Record<string, Symbol> = { starting: "run", working: "run", blocked: "wt", waiting_for_review: "dr", done: "ok" };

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
