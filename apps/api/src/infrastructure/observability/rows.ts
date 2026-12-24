import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Row } from '@repo/observability';
import { isQuietEvent } from '#domain/constants/quiet-features';
import type { LakeChapterWeek, LakeState } from '#domain/entities';
import { readDeployedCommit } from './deployed-commit';
import { pseudonymizeChapterId, pseudonymizeUserId } from './pseudonyms';
import { reportCaughtFailure } from './report-caught-failure';
import { currentTrips, type Facts, type RowWho } from './request-trips';

/**
 * The API's records of what happened: one row per request, scheduled run and
 * named event, written to stdout, which Google's log keeps
 * (`spec/behavior/observability.md` § Records).
 */

/** Off until the new privacy page is live; the pull request that puts it live turns this on. */
const MEMBERS_CARRY_A_PERSON: boolean = false;

/** A row before it is known what it may say. */
export type NewRow = Omit<
  Row,
  'id' | 'at' | 'kind' | 'person' | 'chapter' | 'api_commit' | 'facts'
> &
  (
    | { kind: 'fact'; facts?: Facts }
    | { kind: 'request' | 'job'; facts?: Record<string, Facts> }
  );

/**
 * A short closed word, or a prompt with its version (`minutes.draft@v3`):
 * nothing a sentence, an email, a phone number or an address fits.
 */
const WORD = /^[a-z][\w.:-]{0,39}(?:@v\d{1,4})?$/i;
/** A refusal's code, a catch's site or a place in our source (`thrownAt`). */
const CODE = /^[\w$.:-]{1,120}$/;
const UUID_WITHIN = /[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}/i;
const fits = (shape: RegExp, value: unknown): value is string =>
  typeof value === 'string' && shape.test(value) && !UUID_WITHIN.test(value);

/** Past this many facts, a client is filling a row on purpose. */
const MAX_FACTS = 40;

/** What may be kept of `facts`: numbers, yes or no, and short closed words. */
function cleanFacts(facts: Readonly<Record<string, unknown>>): Facts {
  const kept = Object.entries(facts).filter(
    (entry): entry is [string, Facts[string]] =>
      fits(WORD, entry[0]) &&
      (Number.isFinite(entry[1]) ||
        typeof entry[1] === 'boolean' ||
        fits(WORD, entry[1])),
  );
  return Object.fromEntries(kept.slice(0, MAX_FACTS));
}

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
 * Whether nothing may be recorded about `who`: their chapter turned recording
 * off, or, where no chapter is named, every chapter of the person did.
 */
export function isRecordingOff(who: RowWho): boolean {
  // As the database writes them: a caller may send an id in capitals.
  const id = (who.chapterId ?? who.userId ?? '').toLowerCase();
  return rules?.off.has(id) ?? false;
}

/**
 * The one place that decides what a row may say, and whether it is written,
 * for every row but the nightly count's (`NightRow`).
 *
 *  - Recording is off for whoever it is about ({@link isRecordingOff}): null.
 *  - A quiet feature (`quiet-features.ts`): the chapter, what happened and how
 *    it ended, on that day. No facts, app or time, because each narrows down
 *    who it was.
 *  - One of the team's own accounts: everything, with the person's code.
 *  - Anyone else: nothing that leads to the person.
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
  const at = new Date().toISOString();
  const base: Row = {
    id: randomUUID(),
    at,
    kind: row.kind,
    name: row.name,
    outcome: row.outcome,
    code: fits(CODE, row.code) ? row.code : undefined,
    chapter: rules && pseudonymizeChapterId(chapterId),
  };
  const quietEvent = row.kind === 'fact' && isQuietEvent(row.name, row.facts);
  const elsewhere = who.quiet === false;
  if (quietEvent && elsewhere) return null;
  if (who.quiet || quietEvent) {
    return { ...base, at: `${at.slice(0, 10)}T00:00:00.000Z` };
  }
  const facts =
    row.kind === 'fact' || !elsewhere
      ? row.facts
      : Object.fromEntries(
          Object.entries(row.facts ?? {}).filter(
            ([name, fact]) => !isQuietEvent(name, fact),
          ),
        );
  const nameless: Row = {
    ...base,
    ms: row.ms,
    app: row.app,
    platform: row.platform,
    version: row.version,
    api_commit: readDeployedCommit(),
    facts:
      facts && Object.keys(facts).length > 0
        ? JSON.stringify(facts)
        : undefined,
  };
  const named = rules && (membersCarryAPerson || rules.team.has(userId ?? ''));
  if (!named) return nameless;
  return {
    ...nameless,
    person: pseudonymizeUserId(userId),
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

/** A row as the marked line that is copied out of the log. */
const lineOf = (row: Row) =>
  `${JSON.stringify({ lake: 1, rows: JSON.stringify([row]) })}\n`;

/** Bytes waiting in this process because the log reader is behind. */
const MAX_BACKLOG_BYTES = 1_000_000;

/** Writes one row as a marked line, or drops it when stdout is far behind. */
export function writeRow(row: NewRow, who: RowWho): void {
  neverFails(() => {
    if (process.stdout.writableLength > MAX_BACKLOG_BYTES) return;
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

type Trusted = string & { readonly trusted: true };

/**
 * For a word our own code picks although its type is only `string`: `record()`
 * takes it on trust, and only the writer's own check is left to drop it.
 */
export const trustedWord = (value: string | undefined) =>
  value as Trusted | undefined;

/**
 * Refuses a plain `string`, and one built from another (`x-${string}`), which
 * could hold anything a member typed. `{}` fits only a record whose keys are
 * open, which is what tells such a type from a list of words.
 */
type ClosedWord<V> = V extends Trusted
  ? V
  : V extends string
    ? Record<never, never> extends Record<V, 1>
      ? never
      : V
    : V;
type Closed<F> = { [K in keyof F]: ClosedWord<F[K]> };

/**
 * Adds something only this feature knows, in one line. Inside a request or a
 * job it lands on that row, under `name`; after its row is written, outside
 * both, or when the name is already taken there, it is a row of its own.
 */
export function record<
  const N extends string,
  const F extends Readonly<
    Record<string, string | number | boolean | undefined>
  >,
>(name: N & ClosedWord<N>, facts: F & Closed<F>): void {
  neverFails(() => {
    if (!fits(WORD, name)) return;
    const row = currentTrips()?.row;
    const kept = cleanFacts(facts);
    if (row && !row.written && !(name in row.facts)) {
      row.facts[name] = kept;
      return;
    }
    writeRow({ kind: 'fact', name, facts: kept }, row?.about?.() ?? {});
  });
}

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
    if (!fits(WORD, name)) return;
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
