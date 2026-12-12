/**
 * What an agent could not reach (#6884): a connector, a permission, a host,
 * a tool, a secret or a repository it needed and did not have. An agent
 * says so with `report_gap` (tools-agents.ts) the moment it finds out, so
 * the gap reaches a person instead of going quiet in a session nobody reads.
 *
 * A person sees one flag per account and thing, however many sessions
 * report it: "Account A cannot reach Sentry: needed for #6881. Connect it in
 * that account's claude.ai connector settings." It waits on whoever can
 * grant it (`waitsOn`): a connector, a host or a tool is in the account's own
 * settings, so on the account's person; a secret, a repository or a
 * permission is a credential or a GitHub setting, which only the owner
 * gives (AGENTS.md), so on the owner. One row per missing thing however
 * many accounts hit it (`gapGroups`, #7600): one that stopped an agent is a
 * row of Work's Needs you for whoever it waits on; one every agent went on
 * without is a row of Health › Access, with no badge.
 *
 * A gap clears when one who can grant it presses "Granted", or by itself
 * when a later session of the same account lists the connector in its
 * check-in. That is the one case the console can prove; a host, a
 * permission or a tool clears only by hand. A new report opens a cleared gap
 * again. A gap of a connection that has been ended is no longer shown.
 *
 * What each account can reach is the connector list its newest session sent
 * with check_in (names only), kept in `account_reach`. The issue page reads
 * it to warn before a start, and `start_agent` answers the same warnings
 * after one; neither ever refuses.
 *
 * Nothing secret is kept: a `what` shaped like a secret is refused, a
 * `needed_for` is blanked as the call log is (secret-shapes.ts), and a
 * connector name shaped like one is dropped.
 */

import type { Db } from "./db.js";
import { clean, NotValid } from "./github-act.js";
import { holdsSecret, withoutSecretShapes } from "./secret-shapes.js";
import type { ReadFamily } from "./tool-switches.js";

export const GAP_KINDS = ["connector", "permission", "host", "tool", "secret", "repository"] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export const WHAT_MOST = 80;
export const NEEDED_FOR_MOST = 200;
/** The most connector names kept from a check-in, and the longest name kept. More, or longer, are cut, never refused. */
export const CONNECTORS_MOST = 40;
export const CONNECTOR_NAME_MOST = 60;
/** What a check-in may send before it is cut: room for a long list, so the check-in itself is never refused for it. */
export const CONNECTORS_SENT_MOST = 200;
export const CONNECTOR_NAME_SENT_MOST = 200;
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

/**
 * The console's own read tool that covers what a gap names, or null: a
 * staging database read is `staging_query` (#7764), so an agent that
 * reported it hears it can read through the console instead. Only while that
 * tool can read (`stagingReady`), and never for the tool's own secret, which
 * is what an agent reports when `staging_query` could not connect.
 */
export function readToolFor(report: { kind: GapKind; what: string; neededFor: string }, stagingReady: boolean): { tool: string; say: string } | null {
  if (!stagingReady || report.kind === "secret" || /STAGING_READ_DATABASE_URL/i.test(report.what)) return null;
  const words = `${report.what} ${report.neededFor}`;
  if (/staging/i.test(words) && /\b(database|db|sql|postgres|supabase)\b/i.test(words)) {
    return { tool: "staging_query", say: "Read staging through the console's staging_query tool: one read-only statement, ids, times, numbers and status codes, never a member's names or words." };
  }
  return null;
}

/** Where each kind of gap is put right. */
const FIX_PLACE: Record<GapKind, string> = {
  connector: "Connect it in that account's claude.ai connector settings.",
  host: "Allow the host in that account's environment network settings.",
  tool: "Install it in that account's environment setup script.",
  permission: "The owner grants it, in the repository's or the provider's settings.",
  repository: "The owner gives that account the repository, in the GitHub app's settings.",
  secret: "The owner sets it where it is read: the account's environment variables for a session's credential, Infisical by name for an app's secret. Never in a chat or an issue.",
};

export const fixPlace = (kind: GapKind) => FIX_PLACE[kind];

/** Who can grant a kind of gap: the account's own person, or only the owner. */
const OWNER_GRANTS: ReadonlySet<GapKind> = new Set(["permission", "repository", "secret"]);
export const waitsOn = (kind: GapKind): "person" | "owner" => (OWNER_GRANTS.has(kind) ? "owner" : "person");

/** Whether a person may press "Granted": the owner, or the account's own person for what is in the account's own settings. */
export const mayGrant = (found: Pick<Gap, "githubId" | "kind">, person: { githubId: number; owner: boolean }) =>
  person.owner || (waitsOn(found.kind) === "person" && found.githubId === person.githubId);

/** Whether a gap waits on this person: what they can grant, of their own accounts, and for the owner every gap only the owner grants. */
export const waitsOnPerson = (found: Pick<Gap, "githubId" | "kind">, person: { githubId: number; owner: boolean }) =>
  waitsOn(found.kind) === "owner" ? person.owner : found.githubId === person.githubId;

/**
 * One missing thing, however many accounts hit it (#7600): the gaps of one kind and one `what` (by `keyOf`), newest report
 * first. It stopped an agent when any report in it did: then it waits on a person on Work, and otherwise it is Health ›
 * Access's.
 */
export interface GapGroup {
  key: string;
  kind: GapKind;
  /** As the newest report spelled it. */
  what: string;
  gaps: readonly Gap[];
  /** The accounts that hit it, newest first, each once. */
  accounts: readonly string[];
  reports: number;
  lastAt: Date;
  stopped: boolean;
}

/** A short, stable hash of a text, so two names a slug would fold together keep apart. */
const shortHash = (text: string) => {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(36);
};

/**
 * The same missing thing however agents spelled it (#7762): one canonical name each, matched on the name as `foldOf`
 * reads it, and on it again without a leading name of the console. The refusal to comment on a pull request came in
 * many spellings ("console add_comment on PRs", "FrappCon add_comment on a pull request", "console GitHub App: comment
 * on pull requests"). Each pattern is anchored to the thing itself, so a name that only shares a word ("npm registry",
 * "GitHub Actions artifact") keeps its own row. A canonical name folds spellings of one kind only: host `sentry.io` and
 * connector `Sentry` are granted in different places, so they stay two rows. Read from the reports through 12-11; a new
 * spelling that recurs is a new line here.
 */
const ALIASES: readonly (readonly [RegExp, string])[] = [
  [/\b(add_comment|comments?)\b.*\b(pull requests?|prs?)\b|\bpull requests write\b/, "console comments on pull requests"],
  [/\bauto_merge\b|\bmerge queue\b/, "merge queue auto_merge"],
  [/^get_start \d+$/, "get_start of another session"],
  [/^sentry\b|\bsentry\.io\b/, "sentry"],
  [/\bposthog\b/, "posthog"],
  [/coggvoqsseqvwwnushda|^console (production )?(database|db)\b|^supabase( project)? console\b/, "console database"],
  [/^docker hub\b|^registry-1\.docker\.io\b|^docker registry\b|^pkg-containers\.githubusercontent\.com\b|^public\.ecr\.aws\b/, "container image pulls in the cloud sandbox"],
  [/^docker(d)?\b(?! hub| registry)|^docker daemon\b/, "docker daemon in the cloud sandbox"],
  [/claude\.ai\/artifact\/|\bconcept (artifact|canvas)\b|\bconcept canvas artifact\b/, "claude artifact not shared with this account"],
];

/** A name as `ALIASES` reads it: `keyOf`, with punctuation a spelling adds (":", ",", brackets, quotes) as spaces, and a leading "the". */
export const foldOf = (what: string) =>
  keyOf(what)
    .replace(/[:,()"'!?;[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");

/** `foldOf` without a leading name of the console itself ("console", "FrappCon", "Frapp console GitHub App"). */
const withoutConsole = (folded: string) => folded.replace(/^(frapp console|frappcon|console)( github app)? /, "");

/** The canonical name of a missing thing, or null when no alias names it. */
export const canonicalOf = (what: string): string | null => {
  const folded = foldOf(what);
  const bare = withoutConsole(folded);
  return ALIASES.find(([pattern]) => pattern.test(folded) || pattern.test(bare))?.[1] ?? null;
};

/** A canonical name as a row shows it: "Sentry", "Console comments on pull requests". */
const canonicalName = (what: string) => {
  const canonical = canonicalOf(what);
  return canonical === null ? null : canonical === "sentry" ? "Sentry" : canonical === "posthog" ? "PostHog" : canonical.charAt(0).toUpperCase() + canonical.slice(1);
};

/**
 * What the console's read tools serve (tools-reads.ts), by canonical name, with the read family that holds them
 * (tool-switches.ts): `report_gap` answers it unless that family is switched off for the caller, and the row says it.
 */
const SERVED_BY: Readonly<Record<string, { family: ReadFamily | null; tools: readonly string[] }>> = {
  sentry: { family: "sentry", tools: ["sentry_error", "sentry_usage", "list_errors"] },
  posthog: { family: "analytics", tools: ["analytics_query"] },
  "console database": { family: "records", tools: ["console_records"] },
};

/** The console's tools that serve a missing thing, or null when none does, or when its family is switched off (`off`). */
export const servedBy = (what: string, off: ReadonlySet<ReadFamily> = new Set()): readonly string[] | null => {
  const canonical = canonicalOf(what);
  const served = canonical ? SERVED_BY[canonical] : undefined;
  return served && !(served.family && off.has(served.family)) ? served.tools : null;
};

/** What a person reads beside a missing thing the console serves. */
export const servedWords = (tools: readonly string[]) => `The console serves this: ${andList(tools)}.`;

/**
 * A group's anchor and key: `gaps-connector-sentry`. Its own gap's, so a link to one gap lands on the row it is drawn in.
 * One missing thing is one name of one kind: its canonical name where `ALIASES` has one, else its `keyOf`. Where the slug
 * drops more than a dot, a dash or a space ("g++", "C#", a name in another script) a hash of the whole name is added, so
 * two things never share a row or one Granted.
 */
export const gapGroupKey = (gap: Pick<Gap, "kind" | "what">) => {
  const key = canonicalOf(gap.what) ?? keyOf(gap.what);
  const slug = key.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // Only what a slug drops loses something: a dot, a dash or a space each becomes a dash, as a reader would expect.
  return `gaps-${gap.kind}-${/^[a-z0-9 ._-]*$/.test(key) && slug ? slug : `${slug || "x"}-${shortHash(key)}`}`;
};

/**
 * The missing things any agent was stopped by, by group key, over every account's open gaps (#7600). Where a person's own
 * report of one is drawn follows this, not their own reports alone: a thing that stopped any agent is on Work's Needs you
 * of everyone with a report of it, and only one nobody was stopped by is Health › Access's. So no report is on neither.
 */
export const stoppedKeys = (all: readonly Gap[]): Set<string> => new Set(all.filter((one) => !one.couldGoOn).map(gapGroupKey));

/** Open gaps as one row per missing thing, newest report first. Pure, so a spec can hand it any gaps. */
export function gapGroups(gaps: readonly Gap[]): GapGroup[] {
  const groups = new Map<string, Gap[]>();
  for (const one of [...gaps].sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime() || b.id - a.id)) {
    const key = gapGroupKey(one);
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return [...groups].map(([key, all]) => {
    const newest = all[0] as Gap;
    return {
      key,
      kind: newest.kind,
      // A thing with a canonical name shows it, so the row reads the same whichever spelling came last.
      what: canonicalName(newest.what) ?? newest.what,
      gaps: all,
      accounts: [...new Set(all.map((one) => one.label))],
      reports: all.reduce((sum, one) => sum + one.reports, 0),
      lastAt: newest.lastAt,
      stopped: all.some((one) => !one.couldGoOn),
    };
  });
}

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

/** One line, with the control characters Postgres would refuse or a page would show dropped (github-act.ts `clean`). */
const oneLine = (text: string) => clean(text).replace(/\s+/g, " ").trim();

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
}

/**
 * Records a report: a new gap, one more report of an open one, or a cleared
 * one opened again. Answers the gap as it now stands, and whether it was
 * open already.
 */
export async function reportGap(db: Db, account: GapAccount, report: GapReport, now: Date): Promise<{ gap: Gap; already: boolean }> {
  const what = oneLine(report.what).slice(0, WHAT_MOST);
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
    "insert into console.access_gaps (github_id, github_login, label, kind, what, what_key, needed_for, issue, could_go_on, first_at, last_at) " +
      "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) " +
      "on conflict (github_id, label, kind, what_key) do update set github_login = excluded.github_login, what = excluded.what, needed_for = excluded.needed_for, " +
      "issue = excluded.issue, could_go_on = excluded.could_go_on, last_at = excluded.last_at, " +
      // A report on a cleared gap opens it again, counted afresh from this report.
      "reports = case when console.access_gaps.cleared_at is null then console.access_gaps.reports + 1 else 1 end, " +
      "first_at = case when console.access_gaps.cleared_at is null then console.access_gaps.first_at else excluded.first_at end, " +
      "cleared_at = null, cleared_by = null, cleared_by_login = null " +
      `returning ${COLUMNS}`,
    [account.githubId, account.login, account.label, report.kind, what, key, neededFor, report.issue, report.couldGoOn, now],
  );
  const row = rows[0];
  if (!row) throw new Error("The gap was not written.");
  return { gap: toGap(row), already: before.length > 0 && before[0]?.cleared_at === null };
}

/** A gap of a connection that has been ended can never be cleared by a check-in, so it is not shown. */
const LIVE = "exists (select 1 from console.agent_connections c where c.github_id = g.github_id and c.label = g.label and c.revoked_at is null)";

/** The open gaps, newest report first: every account's, one account's, or one person's accounts'. */
export async function openGaps(db: Db, of: { githubId: number; label?: string } | null = null, limit = 500): Promise<Gap[]> {
  const where = ["g.cleared_at is null", LIVE];
  const params: unknown[] = [];
  if (of) {
    params.push(of.githubId);
    where.push(`g.github_id = $${params.length}`);
    if (of.label !== undefined) {
      params.push(of.label);
      where.push(`g.label = $${params.length}`);
    }
  }
  params.push(limit);
  const columns = COLUMNS.split(", ").map((column) => `g.${column}`).join(", ");
  const { rows } = await db.query<GapRecord>(`select ${columns} from console.access_gaps g where ${where.join(" and ")} order by g.last_at desc, g.id desc limit $${params.length}`, params);
  return rows.map(toGap);
}

export async function gap(db: Db, id: number): Promise<Gap | null> {
  const { rows } = await db.query<GapRecord>(`select ${COLUMNS} from console.access_gaps where id = $1`, [id]);
  return rows[0] ? toGap(rows[0]) : null;
}

/** Several gaps marked granted at once, in one write: all of them or, if it fails, none (a Granted on a row, #7600). */
export async function grantGaps(db: Db, ids: readonly number[], by: { login: string }, now: Date): Promise<number> {
  const { rows } = await db.query("update console.access_gaps set cleared_at = $2, cleared_by = 'person', cleared_by_login = $3 where id = any($1::bigint[]) and cleared_at is null returning id", [ids, now, by.login]);
  return rows.length;
}

/** One who may grant it says it is granted. Answers false when it was not open (already granted, or seen). */
export async function grantGap(db: Db, id: number, by: { login: string }, now: Date): Promise<boolean> {
  const { rows } = await db.query("update console.access_gaps set cleared_at = $2, cleared_by = 'person', cleared_by_login = $3 where id = $1 and cleared_at is null returning id", [id, now, by.login]);
  return rows.length > 0;
}

/**
 * Whether this session reported a gap in the last few minutes, so a blocked
 * check-in needs no hint. Read from the call log, which keeps every session's
 * own calls: the gap's row keeps only its newest report.
 */
export async function reportedLately(db: Db, session: string, now: Date): Promise<boolean> {
  const { rows } = await db.query("select 1 from console.agent_calls where session_id = $1 and tool = 'report_gap' and outcome = 'ok' and at >= $2 limit 1", [
    session,
    new Date(now.getTime() - HINT_MINUTES * 60_000),
  ]);
  return rows.length > 0;
}

/** A check-in's connector names, cleaned: names only, one line each, nothing shaped like a secret, no repeats, cut to the most kept. */
export function cleanConnectors(names: readonly string[]): string[] {
  const kept = new Map<string, string>();
  for (const name of names) {
    if (kept.size >= CONNECTORS_MOST) break;
    const one = oneLine(name).slice(0, CONNECTOR_NAME_MOST).trim();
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

/**
 * Whether a text names a connector as a word of its own and as it is
 * spelled: "Render" in "deploy on Render", not in "render the screen", and
 * "Sentry" not in "sentryish". A guess either way, which is why it only warns.
 */
const names = (text: string, name: string) => {
  const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return escaped !== "" && new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`).test(text);
};

/** The words a start is warned from: the issue's title and body, and the plan's when there is one. One rule for the page and the tool. */
export const startWords = (item: { title: string; body: string | null }, planBody: string | null) => `${item.title}\n${item.body ?? ""}\n${planBody ?? ""}`;

/** What every account is known to lack and to reach, read once for any number of accounts. */
export interface Known {
  gaps: readonly Gap[];
  reach: readonly Reach[];
}
export const readKnown = async (db: Db): Promise<Known> => {
  const [gaps, reach] = await Promise.all([openGaps(db), reachOf(db)]);
  return { gaps, reach };
};

/** One thing an account is said to lack for a start: a connector the words name. */
export interface StartWarning {
  connector: string;
  account: { githubId: number; label: string };
  /** True when the account's agents reported they cannot reach it (a gap); false when its last list of connectors leaves it out. */
  reported: boolean;
}

/**
 * The warnings a start carries, never a refusal (#6884): the connectors the
 * issue's or plan's words name that the account has an open gap for, or
 * that other accounts have and this one did not list. A guess from the
 * words, so it is said as one, and never recorded as a gap (#6950).
 */
export function startWarnings(known: Known, account: { githubId: number; label: string }, words: string): StartWarning[] {
  const own = known.reach.find((one) => one.githubId === account.githubId && one.label === account.label) ?? null;
  const ownKeys = new Set((own?.connectors ?? []).map(keyOf));
  const warnings: StartWarning[] = [];
  const said = new Set<string>();
  const of = { githubId: account.githubId, label: account.label };
  for (const one of known.gaps) {
    if (one.githubId !== account.githubId || one.label !== account.label || one.kind !== "connector" || said.has(keyOf(one.what))) continue;
    if (!names(words, one.what)) continue;
    said.add(keyOf(one.what));
    warnings.push({ connector: one.what, account: of, reported: true });
  }
  // Only an account that has sent its list can be said to lack something on it.
  if (own) {
    const known_ = new Map<string, string>();
    for (const other of known.reach) for (const name of other.connectors) if (!known_.has(keyOf(name))) known_.set(keyOf(name), name);
    for (const [key, name] of known_) {
      if (ownKeys.has(key) || said.has(key) || !names(words, name)) continue;
      said.add(key);
      warnings.push({ connector: name, account: of, reported: false });
    }
  }
  return warnings;
}

/** The warnings of several accounts, said once per connector, naming each account and what is known of its lack (#6950). */
export interface WarningLine {
  connector: string;
  /** Accounts whose agents reported they cannot reach it. */
  reported: { githubId: number; label: string }[];
  /** Accounts whose last list of connectors leaves it out. */
  unlisted: { githubId: number; label: string }[];
}

export function warningLines(warnings: readonly StartWarning[]): WarningLine[] {
  const lines = new Map<string, WarningLine>();
  for (const one of warnings) {
    const key = keyOf(one.connector);
    const line = lines.get(key) ?? { connector: one.connector, reported: [], unlisted: [] };
    const into = one.reported ? line.reported : line.unlisted;
    if (!into.some((account) => account.githubId === one.account.githubId && account.label === one.account.label)) into.push(one.account);
    lines.set(key, line);
  }
  return [...lines.values()];
}

/** "Shawn", "Shawn and Account B", "A, B and C". */
export const andList = (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The lead of a warning line: what the words name, said as the console's guess. */
export const warningLead = (line: Pick<WarningLine, "connector">) => `Needs the ${line.connector} connector, by its words.`;

/**
 * Who lacks it, in two parts ("A reported that it cannot reach it", "B did
 * not list it"), each with its accounts drawn by `name` (the page links each
 * to its row in Settings).
 */
export function warningParts(line: WarningLine, name: (account: { githubId: number; label: string }) => string): string[] {
  return [
    ...(line.reported.length ? [`${andList(line.reported.map(name))} reported that ${line.reported.length === 1 ? "it cannot" : "they cannot"} reach it`] : []),
    ...(line.unlisted.length ? [`${andList(line.unlisted.map(name))} did not list it`] : []),
  ];
}

/** "Needs the Mobbin connector, by its words. Shawn did not list it.": a warning line as plain words, for `start_agent`. */
export const warningSentence = (line: WarningLine) => `${warningLead(line)} ${warningParts(line, (account) => account.label).join("; ")}.`;
