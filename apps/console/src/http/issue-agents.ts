/**
 * The agents and notes an issue's server page draws (start-pages.ts
 * `issueAgents`, agent-view-http.ts `itemTalk`). The Agents pages moved to
 * React (#7402); these two pieces stay for the server issue page alone, and
 * 12b (#7400) deletes them with it.
 */

import type { Note, WorkingAgent } from "../agent-talk.js";
import { hrefOf } from "../work.js";
import { markdown } from "./markdown.js";
import { ago, agoInline, escapeHtml, face, icon, startLead, status, writtenDate } from "./pages.js";
import { NOTE_WORD, rowHref } from "./agents-data.js";
import { account } from "./who.js";

/** One agent on an issue's own page, which already says what the work is: the sentence for its state leads, whole. */
export function agentRow(agent: WorkingAgent, now: Date, reader: { githubId: number; owner: boolean }): string {
  return (
    `<a class="r t ag" href="${rowHref(agent, reader)}">${status(agent.summary.symbol, agent.summary.words, agent.summary.until)}` +
    `<div class="bx"><div class="tt">${escapeHtml(agent.summary.words)}</div>` +
    `<div class="mt mid gap">${account(agent.label)}<span class="el">${startLead(agent)}${agent.workingOn === null ? "" : `#${agent.workingOn} · `}${escapeHtml(agoInline(agent.lastSeenAt, now))}</span></div></div>` +
    `${icon("open", "cv")}</a>`
  );
}

const noteEntry = (note: Note, now: Date, withIssue: boolean) =>
  `<article class="cm">${face(note.label ?? note.login, false, note.label !== null)}<div class="bx"><div class="by"><span class="tt">${escapeHtml(note.label ?? note.login)}</span>` +
  `<span class="chip">${NOTE_WORD[note.kind]}</span>${withIssue ? `<a class="mono mu" href="${hrefOf({ isPull: false, number: note.issue })}">#${note.issue}</a>` : ""}` +
  `<span class="fa sm" title="${escapeHtml(writtenDate(note.at))}">${escapeHtml(ago(note.at, now))}</span></div>` +
  `<div class="md">${markdown(note.text)}</div></div></article>`;

/** The notes on an issue, for that issue's page. Nothing when there are none. */
export const notesSection = (notes: readonly Note[], now: Date, withIssue: boolean) =>
  notes.length
    ? `<section class="st" id="notes"><div class="sec">Notes from agents <span class="n">${notes.length}</span></div><div class="grp">${[...notes]
        .reverse()
        .map((note) => noteEntry(note, now, withIssue))
        .join("")}</div></section>`
    : "";
