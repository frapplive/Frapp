import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DOCUMENT_FOLDERS_STATEMENT,
  DOCUMENTS_LIST_STATEMENT,
} from './resources-pg-statements';

/**
 * Way B sends the bodies of Way A's two SQL functions as its own statements
 * (#7606, PROOF ONLY). This derives them from the migration the way the
 * constants were made, and fails when the two drift, so the ways can't
 * decide who sees what differently.
 */
const MIGRATION = join(
  __dirname,
  '../../../../../supabase/migrations/20261214050634_minutes_readers_and_closed_folders.sql',
);

const TABLES = [
  'chapter_document_folders',
  'chapter_documents',
  'chapter_group_memberships',
  'chapters',
  'events',
  'meeting_transcript_flags',
  'meetings',
  'members',
  'roles',
];

function body(sql: string, name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  const from = sql.indexOf('as $$\n', start) + 'as $$\n'.length;
  return sql.slice(from, sql.indexOf('\n$$;', from));
}

/** Comments dropped, tables named with their schema, arguments numbered. */
function asStatement(
  text: string,
  args: readonly [name: string, type: string][],
): string {
  let out = text
    .split('\n')
    .map((line) => line.split('--')[0].trimEnd())
    .filter((line) => line.trim() !== '')
    .join('\n')
    .replace(
      new RegExp(`\\b(from|join) (${TABLES.join('|')})\\b`, 'g'),
      '$1 public.$2',
    );
  const longestFirst = args
    .map((arg, index) => ({ arg, index }))
    .sort((a, b) => b.arg[0].length - a.arg[0].length);
  for (const {
    arg: [name, type],
    index,
  } of longestFirst) {
    out = out.replace(
      new RegExp(`\\b${name}\\b`, 'g'),
      `$${index + 1}::${type}`,
    );
  }
  return out.trimEnd().replace(/;$/, '');
}

describe('Way B statements (#7606)', () => {
  const sql = readFileSync(MIGRATION, 'utf8');

  it('is documents_list_for, as a statement', () => {
    expect(DOCUMENTS_LIST_STATEMENT.trim()).toBe(
      asStatement(body(sql, 'documents_list_for'), [
        ['p_chapter_id', 'uuid'],
        ['p_user_id', 'uuid'],
        ['p_by_folder', 'boolean'],
        ['p_folder', 'text'],
        ['p_title_pattern', 'text'],
        ['p_with_minutes', 'boolean'],
      ]).trim(),
    );
  });

  it('is document_folders_for, as a statement', () => {
    expect(DOCUMENT_FOLDERS_STATEMENT.trim()).toBe(
      asStatement(body(sql, 'document_folders_for'), [
        ['p_chapter_id', 'uuid'],
        ['p_user_id', 'uuid'],
      ]).trim(),
    );
  });
});
