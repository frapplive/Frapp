/**
 * What an agent could not reach (#6884): a connector, a permission, a host,
 * a tool, a secret or a repository it needed and did not have. An agent
 * says so with `report_gap` (tools-agents.ts) the moment it finds out, so
 * the gap reaches a person instead of going quiet in a session nobody reads.
 *
 * A person sees one flag per account and thing, however many sessions
 * report it: "Account A cannot reach Sentry: needed for #6881. Connect it in
 * that account's connector settings." It waits on the account's person, who
 * alone can grant it, in "For you" and on "Needs you" (home.ts,
 * http/card-pages.ts).
 *
 * A gap clears when a person presses "Granted", or by itself when a later
 * session of the same account lists the connector in its check-in. That is
 * the one case the console can prove; a host, a permission or a tool clears
 * only by hand. A new report opens a cleared gap again.
 *
 * What each account can reach is the connector list its newest session sent
 * with check_in (names only), kept in `account_reach`. A start reads it to
 * warn, never to refuse, when an issue names a connector its account lacks.
 *
 * Nothing secret is kept: `what` and `needed_for` are blanked as the call
 * log is (secret-shapes.ts), and a `what` that is itself shaped like a
 * secret is refused.
 */

import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";
import { holdsSecret, withoutSecretShapes } from "./secret-shapes.js";

export const GAP_KINDS = ["connector", "permission", "host", "tool", "secret", "repository"] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export const WHAT_MOST = 80;
export const NEEDED_FOR_MOST = 200;
/** The most connector names a check-in sends, and the longest name kept. */
export const CONNECTORS_MOST = 40;
export const CONNECTOR_NAME_MOST = 60;
/** A blocked check-in gets a hint unless its session reported a gap this recently. */
export const HINT_MINUTES = 10;

/** A Claude account: a person's connection, by its name. */
export interface GapAccount {
  githubId: number;
  login: string;
  label: string;
}

export interface Gap {
  id: number;
  githubId: number;
  login: string;
  label: string;
  kind: GapKind;
  what: string;
  neededFor: string;
  issue: number | null;
  couldGoOn: boolean;
  reports: number;
  firstAt: Date;
  lastAt: Date;
  clearedAt: Date | null;
  clearedBy: "person" | "seen" | null;
}

/** Where each kind of gap is put right. */
const FIX_PLACE: Record<GapKind, string> = {
  connector: "Connect it in that account's claude.ai connector settings.",
  host: "Allow the host in that account's environment network settings.",
  permission: "Grant it in the repository's or the app's settings.",
  repository: "Give that account the repository in the GitHub app's settings.",
  secret: "Add it to Infisical by name (never paste its value anywhere else).",
  tool: "Install it in that account's environment setup script.",
};

export const fixPlace = (kind: GapKind) => FIX_PLACE[kind];

/** What a person reads: who cannot reach what, for which issue, and where it is put right. */
export const gapSentence = (gap: Pick<Gap, "label" | "kind" | "what" | "neededFor" | "issue">) =>
  `${gap.label} cannot reach ${gap.what}: needed for ${gap.issue !== null ? `#${gap.issue}` : gap.neededFor}. ${fixPlace(gap.kind)}`;

/** The same thing however it is spelled: lowercased, spaces folded, a trailing "connector" or "mcp" dropped. */
export const keyOf = (what: string) =>
  what
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+(connector|mcp|mcp server)$/, "");

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

type Stamp = Date | string;
interface GapRecord {
  id: string | number;
  github_id: string | number;
  github_login: string;
  label: string;
  kind: GapKind;
  what: string;
  needed_for: string;
  issue: number | null;
  could_go_on: boolean;
  reports: number;
  first_at: Stamp;
  last_at: Stamp;
  cleared_at: Stamp | null;
  cleared_by: "person" | "seen" | null;
}
const COLUMNS = "id, github_id, github_login, label, kind, what, needed_for, issue, could_go_on, reports, first_at, last_at, cleared_at, cleared_by";
const toGap = (row: GapRecord): Gap => ({
  id: Number(row.id),
  githubId: Number(row.github_id),
  login: row.github_login,
  label: row.label,
  kind: row.kind,
  what: row.what,
  neededFor: row.needed_for,
  issue: row.issue,
  couldGoOn: row.could_go_on,
  reports: row.reports,
  firstAt: new Date(row.first_at),
  lastAt: new Date(row.last_at),
  clearedAt: row.cleared_at ? new Date(row.cleared_at) : null,
  clearedBy: row.cleared_by,
});

export interface GapReport {
  kind: GapKind;
  what: string;
  neededFor: string;
  couldGoOn: boolean;
  issue: number | null;
  session: string | null;
}

/**
 * Records a report: a new gap, one more report of an open one, or a cleared
 * one opened again. Answers the gap as it now stands, and whether it was
 * open already.
 */
export async function reportGap(db: Db, account: GapAccount, report: GapReport, now: Date): Promise<{ gap: Gap; already: boolean }> {
  const what = oneLine(report.what);
  if (!what) throw new NotValid('"what" is empty.');
  // A name that is itself a key would put the key on a page; the reason is blanked instead, as the call log does.
  if (holdsSecret(what)) throw new NotValid('"what" looks like a token or a key. Name the thing ("Sentry connector", "host api.example.com"), never its secret.');
  const neededFor = withoutSecretShapes(oneLine(report.neededFor), "[hidden]").slice(0, NEEDED_FOR_MOST);
  if (!neededFor) throw new NotValid('"needed_for" is empty.');
  const key = keyOf(what);
  const { rows: before } = await db.query<{ cleared_at: Stamp | null }>(
    "select cleared_at from console.access_gaps where github_id = $1 and label = $2 and kind = $3 and what_key = $4",
    [account.githubId, account.label, report.kind, key],
  );
  const { rows } = await db.query<GapRecord>(
    "insert into console.access_gaps (github_id, github_login, label, kind, what, what_key, needed_for, issue, could_go_on, last_session, first_at, last_at) " +
      "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) " +
      "on conflict (github_id, label, kind, what_key) do update set github_login = excluded.github_login, what = excluded.what, needed_for = excluded.needed_for, " +
      "issue = excluded.issue, could_go_on = excluded.could_go_on, last_session = excluded.last_session, last_at = excluded.last_at, " +
      // A report on a cleared gap opens it again, counted afresh from this report.
      "reports = case when console.access_gaps.cleared_at is null then console.access_gaps.reports + 1 else 1 end, " +
      "first_at = case when console.access_gaps.cleared_at is null then console.access_gaps.first_at else excluded.first_at end, " +
      "cleared_at = null, cleared_by = null, cleared_by_login = null " +
      `returning ${COLUMNS}`,
    [account.githubId, account.login, account.label, report.kind, what.slice(0, WHAT_MOST), key, neededFor, report.issue, report.couldGoOn, report.session, now],
  );
  const row = rows[0];
  if (!row) throw new Error("The gap was not written.");
  return { gap: toGap(row), already: before.length > 0 && before[0]?.cleared_at === null };
}

/** The open gaps, newest report first: every account's, one account's, or one person's accounts'. */
export async function openGaps(db: Db, of: { githubId: number; label?: string } | null = null, limit = 200): Promise<Gap[]> {
  const where = ["cleared_at is null"];
  const params: unknown[] = [];
  if (of) {
    params.push(of.githubId);
    where.push(`github_id = $${params.length}`);
    if (of.label !== undefined) {
      params.push(of.label);
      where.push(`label = $${params.length}`);
    }
  }
  params.push(limit);
  const { rows } = await db.query<GapRecord>(`select ${COLUMNS} from console.access_gaps where ${where.join(" and ")} order by last_at desc, id desc limit $${params.length}`, params);
  return rows.map(toGap);
}

export async function gap(db: Db, id: number): Promise<Gap | null> {
  const { rows } = await db.query<GapRecord>(`select ${COLUMNS} from console.access_gaps where id = $1`, [id]);
  return rows[0] ? toGap(rows[0]) : null;
}

/** Whether a person may press "Granted": the account's own person, or the owner. */
export const mayGrant = (found: Pick<Gap, "githubId">, person: { githubId: number; owner: boolean }) => person.owner || found.githubId === person.githubId;

/** A person says it is granted. Answers false when it was not open (already granted, or seen). */
export async function grantGap(db: Db, id: number, by: { login: string }, now: Date): Promise<boolean> {
  const { rows } = await db.query("update console.access_gaps set cleared_at = $2, cleared_by = 'person', cleared_by_login = $3 where id = $1 and cleared_at is null returning id", [id, now, by.login]);
  return rows.length > 0;
}

/** Whether this session reported a gap in the last few minutes, so a blocked check-in needs no hint. */
export async function reportedLately(db: Db, session: string, now: Date): Promise<boolean> {
  const { rows } = await db.query("select 1 from console.access_gaps where last_session = $1 and last_at >= $2 limit 1", [session, new Date(now.getTime() - HINT_MINUTES * 60_000)]);
  return rows.length > 0;
}

/** A check-in's connector names, cleaned: names only, one line each, nothing shaped like a secret, no repeats. */
export function cleanConnectors(names: readonly string[]): string[] {
  const kept = new Map<string, string>();
  for (const name of names.slice(0, CONNECTORS_MOST)) {
    const one = oneLine(name).slice(0, CONNECTOR_NAME_MOST);
    if (!one || holdsSecret(one)) continue;
    if (!kept.has(keyOf(one))) kept.set(keyOf(one), one);
  }
  return [...kept.values()];
}

/**
 * Stores what an account's session says it can reach, and clears the open
 * connector gaps of that account that the list now proves are granted.
 * Answers the gaps it cleared.
 */
export async function recordReach(db: Db, account: GapAccount, connectors: readonly string[], now: Date): Promise<Gap[]> {
  const names = cleanConnectors(connectors);
  await db.query(
    "insert into console.account_reach (github_id, label, connectors, sent_at) values ($1, $2, $3::jsonb, $4) on conflict (github_id, label) do update set connectors = excluded.connectors, sent_at = excluded.sent_at",
    [account.githubId, account.label, JSON.stringify(names), now],
  );
  if (!names.length) return [];
  const { rows } = await db.query<GapRecord>(
    "update console.access_gaps set cleared_at = $4, cleared_by = 'seen' where github_id = $1 and label = $2 and kind = 'connector' and cleared_at is null and what_key = any($3::text[]) " + `returning ${COLUMNS}`,
    [account.githubId, account.label, names.map(keyOf), now],
  );
  return rows.map(toGap);
}

export interface Reach {
  githubId: number;
  label: string;
  connectors: string[];
  sentAt: Date;
}

/** What every account last said it can reach. */
export async function reachOf(db: Db): Promise<Reach[]> {
  const { rows } = await db.query<{ github_id: string | number; label: string; connectors: unknown; sent_at: Stamp }>("select github_id, label, connectors, sent_at from console.account_reach order by label");
  return rows.map((row) => ({
    githubId: Number(row.github_id),
    label: row.label,
    connectors: Array.isArray(row.connectors) ? row.connectors.filter((one): one is string => typeof one === "string") : [],
    sentAt: new Date(row.sent_at),
  }));
}

/** Whether a text names a connector as a word of its own: "Sentry" in "read Sentry's errors", not in "sentryish". */
const names = (text: string, name: string) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "i").test(text);
};

/**
 * The warnings a start carries, never a refusal (#6884): the connectors the
 * issue's or plan's words name that the account has an open gap for, or
 * that other accounts have and this one has not listed. Telling an issue's
 * needs from its words is a guess, so it only ever warns.
 */
export async function startWarnings(db: Db, account: { githubId: number; label: string }, issue: number, words: string): Promise<string[]> {
  const [gaps, reach] = await Promise.all([openGaps(db), reachOf(db)]);
  const own = reach.find((one) => one.githubId === account.githubId && one.label === account.label) ?? null;
  const ownKeys = new Set((own?.connectors ?? []).map(keyOf));
  const warnings: string[] = [];
  const said = new Set<string>();
  for (const one of gaps) {
    if (one.githubId !== account.githubId || one.label !== account.label || one.kind !== "connector" || said.has(keyOf(one.what))) continue;
    if (!names(words, one.what) && !names(words, keyOf(one.what))) continue;
    said.add(keyOf(one.what));
    warnings.push(`#${issue} needs ${one.what}; ${account.label} has reported that it cannot reach it.`);
  }
  // Only an account that has sent its list can be said to lack something on it.
  if (own) {
    const known = new Map<string, string>();
    for (const other of reach) for (const name of other.connectors) if (!known.has(keyOf(name))) known.set(keyOf(name), name);
    for (const [key, name] of known) {
      if (ownKeys.has(key) || said.has(key) || !names(words, name)) continue;
      said.add(key);
      warnings.push(`#${issue} needs ${name}; ${account.label} has not reported it.`);
    }
  }
  return warnings;
}
