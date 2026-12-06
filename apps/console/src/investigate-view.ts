/**
 * What an incident's row draws for "Investigate" (#7059), as a pure rule with no imports, so the pages that
 * draw it (pages.ts, card-pages.ts, issue-now.ts) depend on nothing the reads in investigations.ts need.
 */

/** How long a finding waiting for an answer keeps the button off its incident: after this, a new look is worth a press. */
export const FINDING_HOURS = 24;

/** An incident as the rule reads it: open, and labelled `incident`. */
export interface IncidentKey {
  number: number;
  incident: boolean;
  open: boolean;
  /** Parked by its owner, or a person's to do by hand: held, so no agent is started on it. */
  parked?: boolean;
}

/** Who is on an incident now, read for many at once. */
export interface IncidentLive {
  /** An investigate start on it, on its way or answered by a session still at work on it. */
  investigating: { account: string; start: number } | null;
  /** An investigation's finding posted in the last FINDING_HOURS, still waiting for an answer: its plan and card. */
  finding: { plan: number; card: number | null } | null;
  /** Another agent live on it: "Shawn's agent". */
  on: string | null;
}

/** What a row draws for an incident: the button, the investigation under way, its finding, who is on it, or nothing. */
export type InvestigateView =
  | { kind: "investigate" }
  | { kind: "investigating"; account: string }
  | { kind: "finding"; plan: number; card: number | null }
  | { kind: "on"; words: string }
  | null;

/** The one rule: the button only on an open incident with no investigation under way, no finding waiting, and nobody live on it. */
export function investigateView(incident: IncidentKey, live: IncidentLive | undefined): InvestigateView {
  if (!incident.incident || !incident.open || incident.parked) return null;
  // A finding posted is the investigation's end, even while its session is still checking in.
  if (live?.finding) return { kind: "finding", plan: live.finding.plan, card: live.finding.card };
  if (live?.investigating) return { kind: "investigating", account: live.investigating.account };
  if (live?.on) return { kind: "on", words: `${live.on} is on it` };
  return { kind: "investigate" };
}
