/**
 * "Investigate" on an incident (#7059): whether an open incident gets the
 * button, whether an investigation is under way or its finding waits, and
 * the start that does it. A press is the yes, so this kind of start
 * (`investigate`) has no plan and no card before it. Its agent reads the
 * incident, finds the root cause, and posts it as a plan whose card offers
 * the kinds of fix (START_STEPS.investigate, starts.ts). A code fix then
 * builds only on a person's pick.
 *
 * One rule decides the button for the Inbox's incidents, the dashboard's
 * incidents, an incident's own page and the `investigate` tool, so they
 * cannot disagree: `investigateView` draws what `investigateRefusal` allows.
 */

import { isLive, LIVE_MINUTES, QUIET_HOURS } from "./agent-state.js";
import type { Db } from "./db.js";
import { isByHand } from "./work.js";
// COUNTED: what counts as an investigation asked for, the same rule a second press is refused by, so the row and the press agree.
import { COUNTED, NotStarted, type StartAsk, type Started } from "./starts.js";

/** Parked by its owner, or a person's to do by hand (work.ts `isByHand`): the holds notStartable keeps. */
const heldBy = (title: string, labels: { name?: string }[] | null) => {
  const names = (labels ?? []).flatMap((label) => (label?.name ? [label.name] : []));
  return names.includes("parked") || isByHand(title, names);
};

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


/**
 * For each incident: who is live on it, the investigation under way, and a
 * finding still waiting. Three reads however many incidents there are. A
 * session counts as live as the Now line counts it (agent-state.ts `isLive`).
 * `except` leaves the asking session out, as `start_agent` does.
 */
export async function incidentFacts(db: Db, numbers: readonly number[], now: Date, except: string | null = null): Promise<Map<number, IncidentLive>> {
  const live = new Map<number, IncidentLive>();
  if (!numbers.length) return live;
  const [sessions, investigations, findings] = await Promise.all([
    db.query<{ id: string; working_on: number; started_at: Date | string; last_seen_at: Date | string; label: string }>(
      "select s.id, s.working_on, s.started_at, s.last_seen_at, c.label from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id " +
        "where s.last_seen_at >= $1 and s.state in ('starting', 'working') and s.working_on = any($2::int[]) order by s.last_seen_at desc",
      [new Date(now.getTime() - LIVE_MINUTES * 60_000), [...numbers]],
    ),
    db.query<{ id: string | number; issue: number; account_label: string; created_at: Date | string; bound_session: string | null }>(
      `select s.id, s.issue, s.account_label, s.created_at, s.bound_session from console.agent_starts s where s.kind = 'investigate' and s.issue = any($1::int[]) and ${COUNTED} and s.created_at >= $2 order by s.created_at desc, s.id desc`,
      [[...numbers], new Date(now.getTime() - QUIET_HOURS * 3_600_000)],
    ),
    // A finding is a plan an investigate start's own session posted on its incident (the session get_start bound to it).
    db.query<{ issue: number; id: string | number; card: string | number | null }>(
      // It waits while its card is open: a card answered with an option that builds nothing leaves its plan waiting, but nobody is asked any more.
      "select distinct on (p.issue) p.issue, p.id, c.id as card " +
        "from console.agent_plans p join console.agent_cards c on c.plan_id = p.id and c.state = 'open' where p.issue = any($1::int[]) and p.state = 'waiting' and p.posted_at >= $2 " +
        "and exists (select 1 from console.agent_starts s where s.kind = 'investigate' and s.issue = p.issue and s.bound_session = p.by_session) order by p.issue, p.posted_at desc",
      [[...numbers], new Date(now.getTime() - FINDING_HOURS * 3_600_000)],
    ),
  ]);
  for (const number of numbers) {
    const mine = sessions.rows.filter((row) => row.id !== except && row.working_on === number && isLive(new Date(row.last_seen_at), now));
    const start = investigations.rows.find((row) => row.issue === number);
    const startAt = start ? new Date(start.created_at) : null;
    // Under way while it is on its way (not yet ten minutes old), or while the session get_start bound it to is live on the incident.
    // Any other session there (a build of its finding, someone else's agent) is "on it", not investigating.
    const ownSession = start?.bound_session ? mine.find((row) => row.id === start.bound_session) : undefined;
    const investigating = start && startAt && (isLive(startAt, now) || ownSession) ? { account: start.account_label, start: Number(start.id) } : null;
    const found = findings.rows.find((row) => row.issue === number);
    const finding = found ? { plan: Number(found.id), card: found.card === null ? null : Number(found.card) } : null;
    const other = mine.find((row) => row !== ownSession);
    if (investigating || finding || other) live.set(number, { investigating, finding, on: other ? `${other.label}'s agent` : null });
  }
  return live;
}

/** What each of these incidents' rows draws (`investigateView`). Only the ones that draw something are in the map. */
export async function investigateViews(db: Db, incidents: readonly IncidentKey[], now: Date): Promise<Map<number, NonNullable<InvestigateView>>> {
  const views = new Map<number, NonNullable<InvestigateView>>();
  if (!incidents.length) return views;
  // Whether each is held (parked, or by hand), read from the copy here, so no page can forget it.
  const { rows } = await db.query<{ number: number; title: string; labels: { name?: string }[] | null }>("select number, title, labels from console.github_items where number = any($1::int[])", [
    incidents.map((incident) => incident.number),
  ]);
  const parked = new Set(rows.filter((row) => heldBy(row.title, row.labels)).map((row) => row.number));
  const open = incidents.filter((incident) => incident.incident && incident.open && !parked.has(incident.number) && !incident.parked);
  if (!open.length) return views;
  const live = await incidentFacts(
    db,
    open.map((incident) => incident.number),
    now,
  );
  for (const incident of open) {
    const view = investigateView(incident, live.get(incident.number));
    if (view) views.set(incident.number, view);
  }
  return views;
}

/** One issue as the rule reads it, from the console's copy of GitHub; null when the copy does not hold it as an issue. */
export async function incidentTarget(db: Db, number: number): Promise<IncidentKey | null> {
  const { rows } = await db.query<{ is_pull: boolean; state: string; title: string; labels: { name?: string }[] | null }>("select is_pull, state, title, labels from console.github_items where number = $1", [number]);
  const row = rows[0];
  if (!row || row.is_pull) return null;
  const has = (name: string) => (row.labels ?? []).some((label) => label?.name === name);
  return { number, incident: has("incident"), open: row.state === "open", parked: heldBy(row.title, row.labels) };
}

/** Why no investigation is started on this issue, as a sentence, or null when one may be. The same rule as the button, read fresh at the press. */
export async function investigateRefusal(db: Db, target: IncidentKey | null, number: number, now: Date, except: string | null = null): Promise<string | null> {
  if (!target) return `#${number} is not an issue the console holds.`;
  if (!target.incident) return `#${number} is not an incident. Investigate is for an open incident; any other issue starts with a plan.`;
  if (!target.open) return `#${number} is closed.`;
  if (target.parked) return `#${number} is held by its owner (parked, or to do by hand).`;
  const view = investigateView(target, (await incidentFacts(db, [number], now, except)).get(number));
  if (view?.kind === "investigating") return `${view.account}'s agent is already investigating #${number}.`;
  if (view?.kind === "finding") return `An investigation's finding waits for an answer on #${number}: plan ${view.plan}.`;
  if (view?.kind === "on") return `${view.words}: #${number} is left to it.`;
  return null;
}

/** Everything the press and the tool share: the checks, then the start. Answers the start, or throws NotStarted with the reason. */
export async function startInvestigation(
  db: Db,
  starts: { start: (ask: StartAsk) => Promise<Started> },
  number: number,
  by: { githubId: number; login: string },
  now: Date,
  agent?: { connectionId: number; label: string; session: string | null },
): Promise<Started> {
  const refusal = await investigateRefusal(db, await incidentTarget(db, number), number, now, agent?.session ?? null);
  if (refusal) throw new NotStarted(refusal);
  return starts.start({ kind: "investigate", issue: number, account: null, by, ...(agent ? { agent } : {}) });
}

/** Whether this session is the one an investigate start on this incident was bound to (get_start binds it): the only session that may post a plan on an incident. */
export async function investigatesIt(db: Db, session: string | null, issue: number): Promise<boolean> {
  if (!session) return false;
  const { rows } = await db.query("select 1 from console.agent_starts where kind = 'investigate' and issue = $1 and bound_session = $2 limit 1", [issue, session]);
  return rows.length > 0;
}
