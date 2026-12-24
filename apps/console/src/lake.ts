import { API_PROJECTS } from "./api-load.js";
import { metadataToken } from "./secrets.js";

/**
 * The console's reader of the member records' answers: small tables of counts in the production project's `answers`
 * dataset, made again every hour (scripts/gcp/lake.sh). The console's machine may read that dataset and nothing under
 * it, so no row about a person can be read from here. An answer is read whole, by a name on this list: no part of a
 * query comes from a person or an agent.
 */

/** BigQuery's API; the machine's token goes nowhere else from here, and a redirect is refused. */
const BIGQUERY = "https://bigquery.googleapis.com/bigquery/v2";
/** An answer is a few kilobytes and Google bills at least 10 MB a table, so a query that would read more than this has gone wrong. */
const MOST_BYTES = 100 * 1024 * 1024;
/** How long BigQuery may take before it answers that it isn't done. */
const WAIT_MS = 10_000;

/** One row: when the answers were last made, and when the newest record was written. */
interface Pulse {
  updated_at: string;
  newest_row_at: string | null;
}
/** One chapter as the last night's count left it. With recording off, only its code and whether it holds a free place are known. */
export interface ChapterRow {
  chapter: string;
  free_place: boolean;
  started_on: string | null;
  /** When its record begins: the day it started, or the day it last turned recording back on. Nothing that happened before is dated or counted, only how many there are tonight. */
  recorded_since: string | null;
  kind: string | null;
  card_on_file: boolean | null;
  recording_off: boolean;
  members: number | null;
  /** Joined at least a week ago, and hasn't opened Frapp since the day they joined. */
  never_returned: number | null;
  can_notify: number | null;
  invites_unused: number | null;
  oldest_invite_days: number | null;
  last_joined_on: string | null;
  first_invite_on: string | null;
  five_writing_on: string | null;
  first_event_on: string | null;
  team_left_out: boolean;
  night: string;
}
/**
 * One kind of act in one chapter and week (its Monday). The kind "any" is doing something at all, and every week since
 * the chapter's record began has it, at 0 when nobody did: a week without it was not counted. A chapter of one or two
 * members has no weeks.
 */
export interface WeekRow {
  chapter: string;
  week: string;
  kind: string;
  times: number;
  /** Whoever did it, those who have left since too. */
  people: number;
  /** How many of them are members tonight. */
  still_in: number;
  /** Null with fewer than five people, whom it would all but name. */
  most_by_one: number | null;
}

interface Answers {
  pulse: Pulse;
  chapters: ChapterRow;
  chapter_names: { chapter: string; name: string };
  chapter_weeks: WeekRow;
}
type AnswerName = keyof Answers;
/** Every answer, whole. */
export type Lake = { [K in AnswerName]: readonly Answers[K][] };
/** What an agent may have of it: a chapter is a code to an agent, never a name. */
export type NamelessLake = Omit<Lake, "chapter_names">;

/** Each answer's columns, and the order its rows come in. */
const QUERIES: Readonly<Record<AnswerName, { columns: string; rest: string }>> = {
  pulse: { columns: "updated_at, newest_row_at, minute_jobs_landed, minute_jobs_due, skipped", rest: "" },
  chapters: {
    columns:
      "chapter, free_place, started_on, recorded_since, kind, plan, founding_number, card_on_file, recording_off, members, officers, never_returned, can_notify, invites_unused, oldest_invite_days, " +
      "last_joined_on, first_invite_on, tenth_member_on, five_writing_on, first_event_on, team_left_out, night",
    rest: "ORDER BY started_on, chapter",
  },
  chapter_names: { columns: "chapter, name", rest: "" },
  chapter_weeks: { columns: "chapter, week, kind, times, people, still_in, most_by_one", rest: "WHERE week > DATE_SUB(CURRENT_DATE(), INTERVAL 26 WEEK) ORDER BY week DESC, chapter, kind" },
};

/** The tables aren't there, or this machine may not read them yet: scripts/gcp/lake.sh makes both so. */
export class LakeNotReady extends Error {}
const NOT_READY = new Set(["accessDenied", "accessNotConfigured", "notFound"]);

/** Every row of one answer, billed to the console's own project. Part of an answer is never given as the whole. */
async function readAnswer<K extends AnswerName>(name: K, billedTo: string, fetchImpl: typeof fetch): Promise<Answers[K][]> {
  const { columns, rest } = QUERIES[name];
  const response = await fetchImpl(`${BIGQUERY}/projects/${billedTo}/queries`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await metadataToken(fetchImpl)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Each row comes as one JSON text, so BigQuery decides how a date, a number and a null are written.
      query: `SELECT TO_JSON_STRING(STRUCT(${columns})) FROM \`${API_PROJECTS.production}.answers.${name}\` ${rest}`.trim(),
      useLegacySql: false,
      location: "US",
      maximumBytesBilled: String(MOST_BYTES),
      timeoutMs: WAIT_MS,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(WAIT_MS + 5_000),
  });
  const body = (await response.json().catch(() => null)) as {
    jobComplete?: boolean;
    pageToken?: string;
    rows?: { f: { v: string }[] }[];
    error?: { message?: string; errors?: { reason?: string }[] };
  } | null;
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason ?? "";
    throw new (NOT_READY.has(reason) ? LakeNotReady : Error)(`BigQuery answered ${response.status} for ${name}: ${reason || "no reason given"}`);
  }
  if (!body?.jobComplete || body.pageToken) throw new Error(`BigQuery gave only part of ${name}`);
  return (body.rows ?? []).map((row) => JSON.parse((row.f[0] as { v: string }).v) as Answers[K]);
}

/** Every answer, read at one moment: a chapter's size from one hour beside its week from another would be a number nobody counted. */
export async function readLake(billedTo: string, fetchImpl: typeof fetch): Promise<Lake> {
  const [pulse, chapters, chapter_names, chapter_weeks] = await Promise.all([
    readAnswer("pulse", billedTo, fetchImpl),
    readAnswer("chapters", billedTo, fetchImpl),
    readAnswer("chapter_names", billedTo, fetchImpl),
    readAnswer("chapter_weeks", billedTo, fetchImpl),
  ]);
  return { pulse, chapters, chapter_names, chapter_weeks };
}
