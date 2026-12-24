import { appendFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  AiTextCipherError,
  openAiText,
  parseAiTextKeyRing,
  sealAiText,
  type AiTextKeyRing,
} from '#domain/utils/ai-text-cipher';
import { aiReportContext } from './application/services/ai/ai-report.service';
import {
  aiSuggestionChangeContext,
  aiSuggestionRequestContext,
} from './application/services/ai-suggestion-change-log.service';
import {
  askHistoryTitleContext,
  askHistoryTurnContext,
} from './application/services/ask/ask-history.service';

/**
 * One-time job (#8957), deleted once it has run on production.
 *
 * The rows that came over from staging on 2026-12-20 are sealed with staging's
 * `AI_STORED_TEXT_KEY`, so production can't open them and members don't see
 * their older Ask chats. This opens each one with staging's key and seals it
 * again with production's. Only `backfill-moved-ai-text.yml` runs it.
 *
 *   count   says how many rows each key opens. Writes nothing.
 *   reseal  counts, seals staging's rows again, and counts once more.
 *
 * It prints counts and never a row: the workflow's log is public. It is not a
 * reader for members' chats, which `spec/behavior/ai.md` § Stored AI text
 * says must not exist.
 *
 * Safe to run twice, and beside the running API: a row is replaced only while
 * it still holds the value that was read, and a row neither key opens is left
 * as it is. `reseal` ends green only when production's key opens every row,
 * which is what has to be true before staging's key is deleted.
 */

type Row = Record<string, string>;

/** Every column sealed with `AI_STORED_TEXT_KEY`, and what each is bound to. */
export interface SealedStore {
  label: string;
  table: string;
  column: string;
  /** The table's primary key. */
  key: string;
  /** The columns the context is made from. */
  boundTo: string[];
  context: (row: Row) => string;
}

export const SEALED_STORES: SealedStore[] = [
  {
    label: 'Ask chat names',
    table: 'ai_ask_conversations',
    column: 'sealed_title',
    key: 'id',
    boundTo: ['user_id'],
    context: (row) => askHistoryTitleContext(row.user_id),
  },
  {
    label: 'Ask questions and answers',
    table: 'ai_ask_conversation_turns',
    column: 'sealed',
    key: 'id',
    boundTo: ['user_id'],
    context: (row) => askHistoryTurnContext(row.user_id),
  },
  {
    label: 'Reported answers',
    table: 'ai_reports',
    column: 'sealed',
    key: 'id',
    boundTo: ['chapter_id'],
    context: (row) => aiReportContext(row.chapter_id),
  },
  {
    label: 'Words people changed in suggestions',
    table: 'ai_suggestion_changes',
    column: 'words_sealed',
    key: 'suggestion_id',
    boundTo: ['suggestion_id'],
    context: (row) => aiSuggestionChangeContext(row.suggestion_id),
  },
  {
    label: 'Questions behind waiting cards',
    table: 'ai_suggestions',
    column: 'request_sealed',
    key: 'id',
    boundTo: ['chapter_id', 'batch_id'],
    context: (row) => aiSuggestionRequestContext(row.chapter_id, row.batch_id),
  },
];

export interface SealedRow {
  id: string;
  envelope: string;
  context: string;
}

export interface SealedRows {
  /** Up to a page of a store's sealed rows, by id, after `after`. */
  page: (store: SealedStore, after: string | null) => Promise<SealedRow[]>;
  /** Writes `fresh` over the row while it still holds `row.envelope`. */
  replace: (
    store: SealedStore,
    row: SealedRow,
    fresh: string,
  ) => Promise<boolean>;
}

export interface Keys {
  production: AiTextKeyRing;
  staging: AiTextKeyRing;
}

export interface Tally {
  store: SealedStore;
  production: number;
  staging: number;
  neither: number;
  resealed: number;
}

function opened(ring: AiTextKeyRing, row: SealedRow): string | null {
  try {
    return openAiText(ring, row.envelope, row.context);
  } catch (error) {
    if (error instanceof AiTextCipherError) return null;
    throw error;
  }
}

/** Goes through every sealed row once, sealing staging's again when asked. */
export async function pass(
  rows: SealedRows,
  keys: Keys,
  reseal: boolean,
): Promise<Tally[]> {
  const tallies: Tally[] = [];
  for (const store of SEALED_STORES) {
    const tally = { store, production: 0, staging: 0, neither: 0, resealed: 0 };
    tallies.push(tally);
    let after: string | null = null;
    for (;;) {
      const page = await rows.page(store, after);
      if (page.length === 0) break;
      after = page[page.length - 1].id;
      for (const row of page) {
        if (opened(keys.production, row) !== null) {
          tally.production += 1;
          continue;
        }
        const text = opened(keys.staging, row);
        if (text === null) {
          tally.neither += 1;
          continue;
        }
        tally.staging += 1;
        if (!reseal) continue;
        const fresh = sealAiText(keys.production, text, row.context);
        // The old value is gone once this is written, so prove the new one.
        if (opened(keys.production, { ...row, envelope: fresh }) !== text) {
          throw new Error(`${store.table}: a value did not open again`);
        }
        if (await rows.replace(store, row, fresh)) tally.resealed += 1;
      }
    }
  }
  return tallies;
}

const total = (
  tallies: Tally[],
  key: 'production' | 'staging' | 'neither' | 'resealed',
): number => tallies.reduce((sum, tally) => sum + tally[key], 0);

/** The two key rings, or an error that names the setting and never its value. */
export function readKeys(env: Record<string, string | undefined>): Keys {
  const production = parseAiTextKeyRing(env.AI_STORED_TEXT_KEY);
  const staging = parseAiTextKeyRing(
    env.STAGING_AI_STORED_TEXT_KEY,
    'STAGING_AI_STORED_TEXT_KEY',
  );
  if (!production) throw new Error('AI_STORED_TEXT_KEY is not set');
  if (!staging) throw new Error('STAGING_AI_STORED_TEXT_KEY is not set');
  if (staging.some(({ key }) => key.equals(production[0].key))) {
    throw new Error(
      "production's first key is one of staging's, so there is nothing to seal again",
    );
  }
  return { production, staging };
}

export async function run(
  mode: 'count' | 'reseal',
  rows: SealedRows,
  keys: Keys,
  say: (line: string) => void,
): Promise<void> {
  const before = await pass(rows, keys, false);
  say(table(mode === 'count' ? 'Now' : 'Before', before));
  if (mode === 'count') {
    say(
      `Nothing was changed. ${total(before, 'staging')} rows would be sealed again, and ${total(before, 'neither')} open with neither key.`,
    );
    return;
  }
  // A row production's API sealed itself is the proof that this job holds the
  // key the API runs with. Sealing under any other would lose the text.
  if (total(before, 'production') === 0) {
    throw new Error(
      "no row opens with production's key, so nothing shows it is the key the API uses. Nothing was changed. Ask Frapp something on production, then run this again",
    );
  }
  const resealed = total(await pass(rows, keys, true), 'resealed');
  const after = await pass(rows, keys, false);
  say(table('After', after));
  say(`${resealed} rows were sealed again.`);
  const left = total(after, 'staging');
  const neither = total(after, 'neither');
  if (left + neither > 0) {
    throw new Error(
      `${left} rows still open only with staging's key and ${neither} with neither. Keep staging's key. Run this again for the first; the second stay hidden from their members until somebody finds their key or deletes them`,
    );
  }
}

function table(title: string, tallies: Tally[]): string {
  return [
    `### ${title}`,
    '',
    "| What | Opens with production's key | Opens only with staging's key | Opens with neither |",
    '| --- | ---: | ---: | ---: |',
    ...tallies.map(
      ({ store, production, staging, neither }) =>
        `| ${store.label} | ${production} | ${staging} | ${neither} |`,
    ),
    '',
  ].join('\n');
}

const PAGE = 100;

/** The rows on the database, through a service-role client. */
export function databaseRows(supabase: SupabaseClient): SealedRows {
  // The code only: a Postgres message can quote the row.
  const failed = (store: SealedStore, error: { code?: string }) =>
    new Error(
      `${store.table}: the database answered ${error.code || 'an error'}`,
    );
  return {
    async page(store, after) {
      let query = supabase
        .from(store.table)
        .select([store.key, store.column, ...store.boundTo].join(', '))
        .not(store.column, 'is', null)
        .order(store.key)
        .limit(PAGE);
      if (after !== null) query = query.gt(store.key, after);
      const { data, error } = await query;
      if (error) throw failed(store, error);
      return (data as unknown as Row[]).map((row) => ({
        id: row[store.key],
        envelope: row[store.column],
        context: store.context(row),
      }));
    },
    async replace(store, row, fresh) {
      // The version, key id, nonce and tag, which no two values share. The
      // whole envelope is too long for the address the filter travels in.
      const head = row.envelope.split('.').slice(0, 4).join('.');
      const { data, error } = await supabase
        .from(store.table)
        .update({ [store.column]: fresh })
        .eq(store.key, row.id)
        .like(store.column, `${head}.%`)
        .select(store.key);
      if (error) throw failed(store, error);
      return data.length === 1;
    },
  };
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode !== 'count' && mode !== 'reseal') {
    throw new Error('say count or reseal');
  }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GITHUB_STEP_SUMMARY } =
    process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set');
  }
  await run(
    mode,
    databaseRows(
      createClient<any, 'public'>(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      }),
    ),
    readKeys(process.env),
    (line) => {
      console.log(line);
      if (GITHUB_STEP_SUMMARY) {
        appendFileSync(GITHUB_STEP_SUMMARY, `${line}\n`);
      }
    },
  );
}

if (require.main === module) {
  main().catch((error: unknown) => {
    // caught-failure-exempt: runs on a GitHub runner, outside the app, and the
    // red run is what reports it.
    console.error(
      `::error::${error instanceof Error ? error.message : 'the job failed'}`,
    );
    process.exitCode = 1;
  });
}
