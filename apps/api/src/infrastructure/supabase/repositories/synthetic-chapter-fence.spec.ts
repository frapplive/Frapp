import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The synthetic chapter's fence, in the API (#7640).
 *
 * The deploy walk's chapter (`chapters.synthetic`, migration
 * 20261212010159_deploy_walk_chapter.sql) lives in the real database beside
 * real chapters. It must appear in no list, count or sweep across chapters.
 * Every read of `chapters` in the API is one of:
 *
 *  - limited to named ids (`.eq('id', …)` / `.in('id', …)`), so it reads only
 *    chapters the caller already holds;
 *  - a write (insert, update, delete);
 *  - a single-row lookup by a key a synthetic chapter never has (a Stripe
 *    id: the database refuses one on a synthetic chapter);
 *  - councils only (`.eq('kind', 'council')`: the database keeps a
 *    synthetic chapter's kind `chapter`);
 *  - filtered with `.eq('synthetic', false)`;
 *  - or named in ALLOWED below with its reason.
 *
 * A new `.from('chapters')` read that is none of these fails here: add the
 * filter, or add it to ALLOWED with the reason it can't reach the walk
 * chapter. The PGlite tier `scripts/pglite/tiers/deploy-walk-chapter.mjs`
 * holds the database side.
 */

const SRC = join(__dirname, '..', '..', '..');

/** Reads that need none of the shapes above, by file and a phrase of the query. */
const ALLOWED: ReadonlyArray<{ file: string; phrase: string; reason: string }> =
  [
    {
      file: 'infrastructure/supabase/repositories/supabase-chapter.repository.ts',
      phrase: ".eq('legal_accepted_by'",
      reason:
        "One person's chapter starts in a day; no one accepts legal terms for the walk chapter.",
    },
    {
      file: 'interface/controllers/health.controller.ts',
      phrase: '.limit(1)',
      reason: 'The readiness probe reads one id to prove the database answers.',
    },
  ];

const PASSING_SHAPES: readonly RegExp[] = [
  /\.(eq|in)\(\s*'id'/,
  /\.(insert|update|upsert|delete)\(/,
  /\.eq\(\s*'(subscription_id|stripe_customer_id)'/,
  /\.eq\(\s*'kind',\s*'council'\s*\)/,
  /\.eq\(\s*'synthetic',\s*false\s*\)/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

/** Each `.from('chapters')` with the rest of its statement. */
function chapterReads(): Array<{ file: string; line: number; query: string }> {
  const reads: Array<{ file: string; line: number; query: string }> = [];
  for (const path of sourceFiles(SRC)) {
    const text = readFileSync(path, 'utf8');
    const pattern = /\.from\(\s*['"]chapters['"]\s*\)/g;
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      const end = text.indexOf(';', match.index);
      reads.push({
        file: relative(SRC, path).split('\\').join('/'),
        line: text.slice(0, match.index).split('\n').length,
        query: text.slice(match.index, end === -1 ? undefined : end),
      });
    }
  }
  return reads;
}

describe('synthetic chapter fence (#7640)', () => {
  const reads = chapterReads();

  it('finds the chapter reads it is meant to judge', () => {
    expect(reads.length).toBeGreaterThan(10);
  });

  it('leaves no cross-chapter read of `chapters` unfiltered', () => {
    const unfenced = reads
      .filter(({ query }) => !PASSING_SHAPES.some((shape) => shape.test(query)))
      .filter(
        ({ file, query }) =>
          !ALLOWED.some(
            (allowed) =>
              allowed.file === file && query.includes(allowed.phrase),
          ),
      )
      .map(({ file, line }) => `${file}:${line}`);
    expect(unfenced).toEqual([]);
  });

  it('keeps every allowance in use', () => {
    const stale = ALLOWED.filter(
      (allowed) =>
        !reads.some(
          ({ file, query }) =>
            file === allowed.file && query.includes(allowed.phrase),
        ),
    ).map(({ file, phrase }) => `${file} ${phrase}`);
    expect(stale).toEqual([]);
  });

  it('filters the sweeps that loop over every chapter', () => {
    const filtered = (file: string, phrase: string) =>
      reads.some(
        (read) =>
          read.file === file &&
          read.query.includes(phrase) &&
          /\.eq\(\s*'synthetic',\s*false\s*\)/.test(read.query),
      );
    const repos = 'infrastructure/supabase/repositories';
    expect(
      filtered(
        `${repos}/supabase-chapter.repository.ts`,
        "'id, name, enabled_modules'",
      ),
    ).toBe(true);
    expect(
      filtered(
        `${repos}/supabase-chapter.repository.ts`,
        "'birthday_channel_id', 'is', null",
      ),
    ).toBe(true);
    expect(
      filtered(`${repos}/supabase-ai-consent.repository.ts`, ".order('id')"),
    ).toBe(true);
    expect(
      filtered(
        `${repos}/supabase-scheduled-jobs.repository.ts`,
        'stalePaletteFilter',
      ),
    ).toBe(true);
  });
});
