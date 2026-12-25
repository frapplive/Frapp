import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  cleanFacts,
  isCode,
  isQuietEvent,
  isQuietRow,
  isWord,
  type ClientRow,
  type Facts,
  type RecordFact,
  type Row,
} from '@repo/observability';
import type { LakeChapterWeek, LakeState } from '#domain/entities';
import { readDeployedCommit } from './deployed-commit';
import { pseudonymizeChapterId, pseudonymizeUserId } from './pseudonyms';
import { reportCaughtFailure } from './report-caught-failure';
import { currentTrips, type RowWho } from './request-trips';

/**
 * The records of what happened: one row per request, scheduled run and named
 * event, and the rows the apps send, written to stdout, which Google's log
 * keeps (`spec/behavior/observability.md` § Records).
 */

/** Off until a deleted account's rows have been seen to leave the lake (#8969). The Privacy Policy is live. */
const MEMBERS_CARRY_A_PERSON: boolean = false;

/** A row before it is known what it may say. The API's own gets its id and its time here. */
export type NewRow = Omit<
  Row,
  'id' | 'at' | 'kind' | 'person' | 'chapter' | 'api_commit' | 'facts'
> &
  Partial<Pick<Row, 'id' | 'at'>> &
  (
    | { kind: ClientRow['kind']; facts?: Facts }
    | { kind: 'request' | 'job'; facts?: Record<string, Facts> }
  );

/** Who may not be recorded, and whose rows name them now (`RecordingRulesService`). */
export interface RecordingRules {
  /** Chapters that turned recording off, and people whose every chapter did. */
  off: ReadonlySet<string>;
  /** The user ids of the team's own accounts. */
  team: ReadonlySet<string>;
}
let rules: RecordingRules | undefined;
export function setRecordingRules(next: RecordingRules | undefined): void {
  rules = next;
}

/**
/**
 * Whether nothing may be recorded about `who`: their chapter turned recording
 * off, or, where no chapter is named, every chapter of the person did.
 */
export function isRecordingOff(who: RowWho): boolean {
  // As the database writes them: a caller may send an id in capitals.
  const id = (who.chapterId ?? who.userId ?? '').toLowerCase();
  return rules?.off.has(id) ?? false;
}

/**
 * The one place that decides what a row may say, and whether it is written:
 * the API's own, and every one an app sends. Only the nightly count's
 * (`NightRow`) go by it.
 *
 *  - Recording is off for whoever it is about ({@link isRecordingOff}): null.
 *  - A quiet feature (`quiet-features.ts` in `@repo/observability`): the
 *    chapter, what happened and how it ended, on the day it got here. No facts,
 *    app or time, because each narrows down who it was. An app's row can come
 *    days late, and which days would say whose phone had been off.
 *  - One of the team's own accounts: everything, with the person's code.
 *  - Anyone else: nothing that leads to the person, nor to another of their
 *    rows.
 *
 * A quiet event told by a request that isn't quiet (an invite redeemed by a
 * prospect) is left out altogether: beside that request's own row it would say
 * who.
 *
 * Until the rules have loaded nobody is known to have agreed, so a row names
 * neither person nor chapter.
 */
export function allowedRow(
  row: NewRow,
  who: RowWho,
  membersCarryAPerson = MEMBERS_CARRY_A_PERSON,
): Row | null {
  if (isRecordingOff(who)) return null;
  const userId = who.userId?.toLowerCase();
  const chapterId = who.chapterId?.toLowerCase();
  const now = new Date().toISOString();
  const base: Row = {
    id: row.id ?? randomUUID(),
    at: row.at ?? now,
    kind: row.kind,
    name: row.name,
    outcome: row.outcome,
    code: isCode(row.code) ? row.code : undefined,
    chapter: rules && pseudonymizeChapterId(chapterId),
  };
  if (who.quiet || isQuietRow(row)) {
    if (who.quiet === false) return null;
    return { ...base, at: `${now.slice(0, 10)}T00:00:00.000Z` };
  }
  const facts =
    row.kind === 'request' && who.quiet === false
      ? Object.fromEntries(
          Object.entries(row.facts ?? {}).filter(
            ([name, fact]) => !isQuietEvent(name, fact),
          ),
        )
      : row.facts;
  const nameless: Row = {
    ...base,
    ms: row.ms,
    app: row.app,
    platform: row.platform,
    version: row.version,
    update_id: row.update_id,
    screen: row.screen,
    api_commit: readDeployedCommit(),
    facts:
      facts && Object.keys(facts).length > 0
        ? JSON.stringify(facts)
        : undefined,
  };
  const team = userId ? rules?.team.has(userId) : undefined;
  if (!rules || !(membersCarryAPerson || team)) return nameless;
  return {
    ...nameless,
    person: pseudonymizeUserId(userId),
    team,
    visit: row.visit,
    seq: row.seq,
    target: row.target,
    request_id: row.request_id,
    sentry_id: row.sentry_id,
  };
}

const logger = new Logger('Rows');

/**
 * Runs one step of the recorder. Whatever it throws stays here, because
 * recording must never cost the request or the job it records, and is
 * reported, because a recorder that broke otherwise shows only as silence.
 */
export function neverFails(step: () => void): void {
  try {
    step();
  } catch (error) {
    try {
      reportCaughtFailure(logger, {
        level: 'warning',
        site: 'row-write',
        message: 'A row could not be written',
        error,
      });
    } catch {
      // Nowhere left to say it.
    }
  }
}

/** Bytes waiting in this process because the log reader is behind. */
const MAX_BACKLOG_BYTES = 1_000_000;

const isBehind = (): boolean =>
  process.stdout.writableLength > MAX_BACKLOG_BYTES;

/**
 * A row as the marked line that is copied out of the log. One row a line: what
 * holds several says that one person sent them.
 */
const lineOf = (row: Row): string =>
  `${JSON.stringify({ lake: 1, rows: JSON.stringify([row]) })}\n`;

/** Writes one row as a marked line, or drops it when stdout is far behind. */
export function writeRow(row: NewRow, who: RowWho): void {
  neverFails(() => {
    if (isBehind()) return;
    const allowed = allowedRow(row, who);
    if (allowed) process.stdout.write(lineOf(allowed));
  });
}

type WithoutId<Chapter> = Chapter extends unknown ? Omit<Chapter, 'id'> : never;

/**
 * A row of the nightly count, which only `LakeStateService` writes. Its facts
 * don't pass `cleanFacts`, which would drop a chapter's public name and every
 * date. What the database puts in them is held to an exact list of keys by
 * `scripts/pglite/tiers/lake-state.mjs`.
 */
export type NightRow = Pick<Row, 'id' | 'at' | 'name'> &
  (
    | { kind: 'forget'; person: string; facts?: undefined }
    | {
        kind: 'state';
        chapter?: string;
        facts:
          | WithoutId<LakeState['chapters'][number]>
          | {
              week: string;
              kinds: ({ kind: string } & LakeChapterWeek['kinds']['any'])[];
            }
          | { rows: number; team_left_out: boolean };
      }
  );

/**
 * Writes one row of the night, and resolves once stdout has taken it, so a long
 * night never fills the backlog that makes `writeRow` give up a request's row.
 * Unlike `writeRow` it throws: the job must know that the night isn't whole.
 */
export function writeNightRow({ facts, ...row }: NightRow): Promise<void> {
  const line = lineOf({ ...row, facts: facts && JSON.stringify(facts) });
  return new Promise((resolve, reject) => {
    process.stdout.write(line, 'utf8', (error) =>
      error ? reject(error) : resolve(),
    );
  });
}

/**
 * Writes the rows an app sent. False when they should come again later: stdout
 * is far behind or gone, or it isn't known yet who turned recording off. A row
 * that can't be written is left out by itself.
 */
export async function writeRows(
  entries: readonly { row: NewRow; who: RowWho }[],
): Promise<boolean> {
  if (!rules || isBehind()) return false;
  const lines: string[] = [];
  for (const { row, who } of entries) {
    neverFails(() => {
      const allowed = allowedRow(row, who);
      if (allowed) lines.push(lineOf(allowed));
    });
  }
  if (lines.length === 0) return true;
  return new Promise((resolve) => {
    try {
      process.stdout.write(lines.join(''), (error) => resolve(!error));
    } catch {
      resolve(false);
    }
  });
}

/**
 * Adds something only this feature knows, in one line. Inside a request or a
 * job it lands on that row, under `name`; after its row is written, outside
 * both, or when the name is already taken there, it is a row of its own.
 */
export const record: RecordFact = (name, facts) => {
  neverFails(() => {
    if (!isWord(name)) return;
    const row = currentTrips()?.row;
    const kept = cleanFacts(facts);
    if (row && !row.written && !(name in row.facts)) {
      row.facts[name] = kept;
      return;
    }
    writeRow({ kind: 'fact', name, facts: kept }, row?.about?.() ?? {});
  });
};

/** The row of a named event (`AnalyticsService`), about whoever `who` says. */
export function recordEvent(
  name: string,
  who: RowWho,
  event: {
    properties?: Readonly<Record<string, unknown>>;
    app?: string;
    appVersion?: { version: string };
  },
): void {
  neverFails(() => {
    if (!isWord(name)) return;
    writeRow(
      {
        kind: 'fact',
        name,
        app: event.app,
        version: event.appVersion?.version,
        facts: cleanFacts(event.properties ?? {}),
      },
      { ...who, quiet: currentTrips()?.row.about?.().quiet },
    );
  });
}
