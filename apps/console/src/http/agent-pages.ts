/**
 * The agent door's own pages: the screen where a person lets a Claude
 * account in, and the one that says it was. The MCP gateway (who is
 * connected, the tools, and the log of every call) is React
 * (web/pages/gateway.tsx), as are the Agents pages (web/pages/agents.tsx).
 */

import type { Client, ConnectRequest } from "../agent-door.js";
import type { Session } from "../sessions.js";
import { door, escapeHtml, post, status } from "./pages.js";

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
