/**
 * One report back on an issue (#7617), in the shape docs/guides/agent-handoff.md § Reporting back gives it: the issue
 * comment (the full report, which is the record), one line to the connection that briefed the agent, and one line to the
 * Hub channel the issue's epic maps to (hub.ts `channelForEpic`) while the Hub is on (hub-switch.ts, #7172). The `report`
 * tool (tools-agents.ts) calls it, so an agent makes one call instead of a comment, a message and a post.
 *
 * Every text an agent sends passes the secret check before anything is written (agent-talk.ts `readText`), and nothing
 * member-written is read or stored by it.
 */

import { readText, sendMessage, type Writer } from "./agent-talk.js";
import { CLAIM_VERDICTS, CLAIMS_MOST, EVIDENCE_MOST, type ClaimVerdict } from "./cards.js";
import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";
import { HUB_ENABLED } from "./hub-switch.js";
import { channelForEpic, postMessage } from "./hub.js";

export const REPORT_KINDS = ["plan", "question", "pr", "done", "stopped"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
/** The heading word of each kind, as the guide writes it. */
const KIND_WORD: Record<ReportKind, string> = { plan: "plan", question: "question", pr: "PR", done: "done", stopped: "stopped" };

export const STATUS_MOST = 300;
export const LINE_MOST = 500;
export const CHECKS_MOST = 8;
export const CHECK_MOST = 200;
/** A question's what-was-tried and options, or a closing report's detail: the one part kept on several lines. */
export const DETAILS_MOST = 2_000;

/** A report as an agent sends it, before it is checked. */
export interface ReportAsk {
  kind: ReportKind;
  status: string;
  claims?: readonly { n: number; verdict: string; evidence: string }[] | undefined;
  changed?: string | undefined;
  checks_run?: readonly string[] | undefined;
  needs_a_person?: string | undefined;
  brief_gaps?: string | undefined;
  details?: string | undefined;
}

export interface Report {
  kind: ReportKind;
  status: string;
  claims: { n: number; verdict: ClaimVerdict; evidence: string }[];
  changed: string | null;
  checksRun: string[];
  needsAPerson: string | null;
  briefGaps: string | null;
  details: string | null;
}

/** One line: what was typed, checked for secrets, with its line breaks folded. */
const oneLine = (text: string, name: string, most: number): string => {
  const said = readText(text).replace(/\s+/g, " ");
  if (said.length > most) throw new NotValid(`"${name}" is ${said.length} characters; the most is ${most}. Keep it to one line.`);
  return said;
};

const optionalLine = (text: string | undefined, name: string, most: number): string | null => (text === undefined || !text.trim() ? null : oneLine(text, name, most));

/** The several-line part, checked for secrets and bounded. */
function readDetails(text: string): string {
  const said = readText(text);
  if (said.length > DETAILS_MOST) throw new NotValid(`"details" is ${said.length} characters; the most is ${DETAILS_MOST}. Link to a note or a file for the rest.`);
  return said;
}

/** A report, checked: each part one line, nothing shaped like a token or a key, and every claim row a verdict with evidence. Refused before anything is written. */
export function readReport(ask: ReportAsk): Report {
  if ((ask.claims ?? []).length > CLAIMS_MOST) throw new NotValid(`"claims" has ${ask.claims?.length} rows; the most is ${CLAIMS_MOST}.`);
  const claims = (ask.claims ?? []).map((row, index) => {
    const verdict = CLAIM_VERDICTS.find((one) => one === row.verdict);
    if (!verdict) throw new NotValid(`"claims" ${index + 1} "verdict" is not one of: ${CLAIM_VERDICTS.join(", ")}.`);
    return { n: row.n, verdict, evidence: oneLine(row.evidence, `claims ${index + 1} evidence`, EVIDENCE_MOST) };
  });
  const checksRun = (ask.checks_run ?? []).filter((one) => one.trim()).map((one, index) => oneLine(one, `checks_run ${index + 1}`, CHECK_MOST));
  if (checksRun.length > CHECKS_MOST) throw new NotValid(`"checks_run" has ${checksRun.length} lines; the most is ${CHECKS_MOST}.`);
  return {
    kind: ask.kind,
    status: oneLine(ask.status, "status", STATUS_MOST),
    claims,
    changed: optionalLine(ask.changed, "changed", LINE_MOST),
    checksRun,
    needsAPerson: optionalLine(ask.needs_a_person, "needs_a_person", LINE_MOST),
    briefGaps: optionalLine(ask.brief_gaps, "brief_gaps", LINE_MOST),
    details: ask.details === undefined || !ask.details.trim() ? null : readDetails(ask.details),
  };
}

/** The issue comment, in the guide's shape: every line is there, with "none" or "nothing yet" where nothing was sent. */
export function reportComment(issue: number, report: Report): string {
  const claims = report.claims.length ? report.claims.map((row) => `${row.n} ${row.verdict}: ${row.evidence}`).join("; ") : "none changed";
  return [
    `### Report: ${KIND_WORD[report.kind]} · #${issue}`,
    `Status: ${report.status}`,
    `Claims: ${claims}`,
    `Changed: ${report.changed ?? "nothing yet"}`,
    `Checks run: ${report.checksRun.length ? report.checksRun.join("; ") : "none"}`,
    `Needs a person: ${report.needsAPerson ?? "none"}`,
    `Brief gaps: ${report.briefGaps ?? "none"}`,
    ...(report.details ? ["", report.details] : []),
  ].join("\n");
}

/** The one line the connection that briefed the agent is sent. */
export const inboxLine = (issue: number, report: Report): string =>
  `Report: ${KIND_WORD[report.kind]} on #${issue}. ${report.status}${report.needsAPerson ? ` Needs a person: ${report.needsAPerson}` : ""}`;

/**
 * The one line for the Hub, as the guide's table says it, or null when the kind posts none: a question goes to the
 * channel only when a person must answer it.
 */
export function hubLine(issue: number, report: Report, url: string): string | null {
  switch (report.kind) {
    case "plan":
      return `Plan for #${issue} waits for a yes: ${url}`;
    case "question":
      return report.needsAPerson ? `#${issue} needs a person: ${report.needsAPerson} ${url}` : null;
    case "pr":
      return `PR for #${issue} is ready: ${report.changed ?? url}`;
    case "done":
      return `#${issue} done: ${report.status} ${url}`;
    case "stopped":
      return `#${issue} stopped: ${report.status} ${url}`;
  }
}

/**
 * Who briefed this session: the start it took with get_start, made by an agent's session (told by that session, so the
 * other sessions of its connection are not) or by a connection with no session named. Null when no connection made the
 * start this session took: a person's press, or a session the console did not start.
 */
export async function briefedBy(db: Db, session: string | null): Promise<{ id: number; label: string; session: string | null } | null> {
  if (!session) return null;
  const { rows } = await db.query<{ id: string | number; label: string; by_session: string | null }>(
    "select c.id, c.label, s.by_session from console.agent_starts s join console.agent_connections c on c.id = s.by_connection_id " +
      "where s.bound_session = $1 and c.revoked_at is null order by s.created_at desc, s.id desc limit 1",
    [session],
  );
  const row = rows[0];
  return row ? { id: Number(row.id), label: row.label, session: row.by_session } : null;
}

/** What the answer says when nobody can be told through the console: the agent tells whoever briefed it itself. */
export const NOBODY_TOLD =
  "No connection made the start this session took (a person started it, or the console did not), so nobody was told. If an agent or person briefed you, send_message them one line pointing to the issue.";

/** What became of the parts past the comment, as the tool answers them. */
export interface Sent {
  inbox: { sent: true; to: string; message: number } | { sent: false; why: string };
  hub: { posted: true; channel: string; message: number } | { posted: false; why: string };
}

/**
 * Sends the inbox line and the Hub line, after the comment is written. Neither is thrown: the comment is the record,
 * and a second report would make a second comment, so a failure here is said in the answer.
 */
export async function sendOnward(
  db: Db,
  writer: Writer & { connectionId: number; label: string },
  said: { issue: number; epic: number | null; url: string; report: Report },
  now: Date,
  { hub = HUB_ENABLED }: { hub?: boolean } = {},
): Promise<Sent> {
  const by = await briefedBy(db, writer.sessionId).then(
    (found) => ({ found }),
    (error: unknown) => ({ failed: error }),
  );
  const inbox: Sent["inbox"] =
    "failed" in by
      ? { sent: false, why: "Who briefed this session could not be read, so nobody was told. send_message them one line pointing to the issue." }
      : by.found
        ? await sendMessage(db, writer, by.found.session ? { session: by.found.session } : { connection: by.found }, { text: inboxLine(said.issue, said.report), about: said.issue }, now).then(
            (sent) => ({ sent: true as const, to: by.found?.label ?? "", message: sent.id }),
            () => ({ sent: false as const, why: "The line could not be stored. send_message them one line pointing to the issue." }),
          )
        : { sent: false, why: NOBODY_TOLD };
  const line = hubLine(said.issue, said.report, said.url);
  const channel = channelForEpic(said.epic);
  const hubSent: Sent["hub"] = !hub
    ? { posted: false, why: "off (#7172)" }
    : line === null
      ? { posted: false, why: "A question goes to the channel only when a person must answer it." }
      : await postMessage(db, writer, { channel, text: line }, now).then(
          (message) => ({ posted: true as const, channel, message: message.id }),
          () => ({ posted: false as const, why: "The line could not be stored." }),
        );
  return { inbox, hub: hubSent };
}
