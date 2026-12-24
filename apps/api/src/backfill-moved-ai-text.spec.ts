import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  openAiText,
  parseAiTextKeyRing,
  sealAiText,
} from '#domain/utils/ai-text-cipher';
import {
  SEALED_STORES,
  databaseRows,
  readKeys,
  run,
  type SealedRow,
  type SealedRows,
  type SealedStore,
} from './backfill-moved-ai-text';

const setting = (id: string) => `${id}:${randomBytes(32).toString('base64')}`;
// Both environments named their key `k1`, which is why production calls
// staging's rows tampered with rather than sealed by a key it doesn't know.
const env = {
  AI_STORED_TEXT_KEY: setting('k1'),
  STAGING_AI_STORED_TEXT_KEY: setting('k1'),
};
const keys = readKeys(env);
const [names, turns] = SEALED_STORES;

/** Rows in memory, two to a page. */
function fakeRows(seed: [SealedStore, SealedRow][]) {
  const held = new Map<SealedStore, SealedRow[]>();
  for (const [store, row] of seed) {
    held.set(store, [...(held.get(store) ?? []), { ...row }]);
  }
  const writes: string[] = [];
  const rows: SealedRows = {
    page: (store, after) =>
      Promise.resolve(
        (held.get(store) ?? [])
          .filter((row) => after === null || row.id > after)
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, 2)
          .map((row) => ({ ...row })),
      ),
    replace: (store, row, fresh) => {
      const now = held.get(store)?.find(({ id }) => id === row.id);
      if (!now || now.envelope !== row.envelope) return Promise.resolve(false);
      now.envelope = fresh;
      writes.push(row.id);
      return Promise.resolve(true);
    },
  };
  return {
    rows,
    writes,
    envelope: (store: SealedStore, id: string) =>
      held.get(store)!.find((row) => row.id === id)!.envelope,
  };
}

const sealed = (
  ring: ReturnType<typeof parseAiTextKeyRing>,
  id: string,
  text: string,
  context = 'ask-history:user-1:turn',
): SealedRow => ({ id, context, envelope: sealAiText(ring, text, context) });

describe('backfill-moved-ai-text', () => {
  const said: string[] = [];
  const say = (line: string) => void said.push(line);
  beforeEach(() => said.splice(0));

  const cameOver: [SealedStore, SealedRow][] = [
    [names, sealed(keys.staging, 'a', 'Formal', 'ask-history:user-1:title')],
    [turns, sealed(keys.staging, 'a', 'When is formal?')],
    [turns, sealed(keys.production, 'b', 'Who has keys?')],
    [turns, sealed(keys.staging, 'd', 'Where is it?')],
  ];
  const lost = sealed(parseAiTextKeyRing(setting('k1')), 'c', 'lost');
  const moved = () => fakeRows(cameOver);
  const movedWithOneLost = () => fakeRows([...cameOver, [turns, lost]]);

  it('counts what each key opens, and changes nothing', async () => {
    const { rows, writes } = movedWithOneLost();
    await run('count', rows, keys, say);
    expect(writes).toEqual([]);
    expect(said.join('\n')).toContain(
      '| Ask questions and answers | 1 | 2 | 1 |',
    );
    expect(said.at(-1)).toBe(
      'Nothing was changed. 3 rows would be sealed again, and 1 open with neither key.',
    );
  });

  it("seals staging's rows again under production's key, and only those", async () => {
    const { rows, writes, envelope } = moved();
    const untouched = envelope(turns, 'b');
    await run('reseal', rows, keys, say);
    expect(writes).toEqual(['a', 'a', 'd']);
    expect(
      openAiText(
        keys.production,
        envelope(names, 'a'),
        'ask-history:user-1:title',
      ),
    ).toBe('Formal');
    expect(
      openAiText(
        keys.production,
        envelope(turns, 'd'),
        'ask-history:user-1:turn',
      ),
    ).toBe('Where is it?');
    expect(envelope(turns, 'b')).toBe(untouched);
    expect(said.join('\n')).toContain(
      '| Ask questions and answers | 3 | 0 | 0 |',
    );

    await run('reseal', rows, keys, say);
    expect(writes).toHaveLength(3);
  });

  it('never prints the text', async () => {
    const { rows } = moved();
    await run('reseal', rows, keys, say);
    expect(said.join('\n')).not.toMatch(/formal|Where is it|user-1/i);
  });

  it('writes nothing while no row shows production’s key is the one in use', async () => {
    const { rows, writes } = fakeRows([
      [turns, sealed(keys.staging, 'a', 'When is formal?')],
    ]);
    await expect(run('reseal', rows, keys, say)).rejects.toThrow(
      /no row opens with production's key/,
    );
    expect(writes).toEqual([]);
  });

  it('fails while a row is left under staging’s key', async () => {
    const { rows } = moved();
    await expect(
      run(
        'reseal',
        { ...rows, replace: () => Promise.resolve(false) },
        keys,
        say,
      ),
    ).rejects.toThrow(/3 rows still open only with staging's key/);
  });

  it('leaves a row neither key opens as it is, and fails so it gets looked at', async () => {
    const { rows, writes, envelope } = movedWithOneLost();
    await expect(run('reseal', rows, keys, say)).rejects.toThrow(
      /^0 rows still open only with staging's key and 1 with neither\. Keep/,
    );
    expect(writes).toEqual(['a', 'a', 'd']);
    expect(envelope(turns, 'c')).toBe(lost.envelope);
  });

  it('refuses a missing key, and the same key twice, without echoing it', () => {
    expect(() => readKeys({ AI_STORED_TEXT_KEY: setting('k1') })).toThrow(
      'STAGING_AI_STORED_TEXT_KEY is not set',
    );
    expect(() =>
      readKeys({ STAGING_AI_STORED_TEXT_KEY: setting('k1') }),
    ).toThrow('AI_STORED_TEXT_KEY is not set');
    const same = setting('k1');
    expect(() =>
      readKeys({ AI_STORED_TEXT_KEY: same, STAGING_AI_STORED_TEXT_KEY: same }),
    ).toThrow(/nothing to seal again/);
  });
});

// What each value was sealed to, written out: a store that asked with anything
// else would find no key that opens its rows, and leave them behind.
it('names every sealed column, its key and what its text is bound to', () => {
  const row = {
    user_id: 'U',
    chapter_id: 'C',
    batch_id: 'B',
    suggestion_id: 'S',
  };
  expect(
    SEALED_STORES.map(({ table, column, key, boundTo, context }) => [
      `${table}.${column} by ${key}`,
      context(
        Object.fromEntries(
          Object.entries(row).filter(([name]) => boundTo.includes(name)),
        ),
      ),
    ]),
  ).toEqual([
    ['ai_ask_conversations.sealed_title by id', 'ask-history:U:title'],
    ['ai_ask_conversation_turns.sealed by id', 'ask-history:U:turn'],
    ['ai_reports.sealed by id', 'ai-report:C'],
    [
      'ai_suggestion_changes.words_sealed by suggestion_id',
      'ai-suggestion-change:S',
    ],
    ['ai_suggestions.request_sealed by id', 'ai-suggestion-request:C:B'],
  ]);
});

describe('databaseRows', () => {
  const asked: { method: string; url: URL; body: unknown }[] = [];
  let answer: unknown[] = [];
  const rows = databaseRows(
    createClient('http://db.test', 'key', {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        fetch: (url, init) => {
          asked.push({
            method: init?.method ?? 'GET',
            url: new URL(url as string),
            body: init?.body ? JSON.parse(init.body as string) : null,
          });
          return Promise.resolve(Response.json(answer));
        },
      },
    }),
  );
  const [, , , changes] = SEALED_STORES;
  beforeEach(() => asked.splice(0));

  it('reads the sealed rows a page at a time, each after the last', async () => {
    answer = [{ suggestion_id: 'S', words_sealed: 'v1.k1.n.t.words' }];
    expect(await rows.page(changes, null)).toEqual([
      {
        id: 'S',
        envelope: 'v1.k1.n.t.words',
        context: 'ai-suggestion-change:S',
      },
    ]);
    await rows.page(changes, 'S');
    const [first, second] = asked.map(({ url }) => url.searchParams);
    expect(first.get('words_sealed')).toBe('not.is.null');
    expect(first.get('order')).toBe('suggestion_id.asc');
    expect(first.has('suggestion_id')).toBe(false);
    expect(second.get('suggestion_id')).toBe('gt.S');
  });

  it('writes over a row only while it holds the value that was read', async () => {
    const row = { id: 'S', envelope: 'v1.k1.n.t.words', context: '' };
    answer = [{ suggestion_id: 'S' }];
    expect(await rows.replace(changes, row, 'fresh')).toBe(true);
    const [{ method, url, body }] = asked;
    expect([method, body]).toEqual(['PATCH', { words_sealed: 'fresh' }]);
    expect(url.pathname).toBe('/rest/v1/ai_suggestion_changes');
    expect(url.searchParams.get('suggestion_id')).toBe('eq.S');
    expect(url.searchParams.get('words_sealed')).toBe('like.v1.k1.n.t.%');

    // The API got there first, so the filter found nothing to write over.
    answer = [];
    expect(await rows.replace(changes, row, 'fresh')).toBe(false);
  });
});
