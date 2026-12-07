import { SupabaseCustomFieldRepository } from './supabase-custom-field.repository';
import { CustomFieldKeyConflictError } from '#domain/repositories/custom-field.repository.interface';
import { SupabaseQueryError } from '../supabase-query-error';
import type { FrappSupabaseClient } from '../database.types';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type Row,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';
import { pagedId, pagedNs, pagedRows } from '#test/helpers/paged-rows.fixture';

/**
 * Tenant scope for `chapter_custom_fields` and the `member_custom_field_values`
 * reads behind the member directory and search.
 *
 * The value reads carry no chapter predicate of their own: they take field ids
 * the caller already resolved through a chapter-scoped definition read, and the
 * composite `(field_id, chapter_id)` foreign key keeps a value row in its
 * field's chapter. So those cases assert the field-id narrowing directly
 * instead of through `expectTenantScoped`, which would rightly report the
 * missing predicate.
 */

const FIELD_A = '0a000000-0000-4000-8000-000000000300';
const FIELD_B = '0b000000-0000-4000-8000-000000000300';
const FIELD_A2 = '0a000000-0000-4000-8000-000000000303';
const FIELD_B2 = '0b000000-0000-4000-8000-000000000303';
const MEMBER_A = '0a000000-0000-4000-8000-000000000301';
const MEMBER_B = '0b000000-0000-4000-8000-000000000301';

const fieldRow = () => ({
  key: 'major',
  label: 'Major',
  type: 'text' as const,
  required: false,
  visibility: 'chapter' as const,
  sensitive: false,
  options: null,
  sort: 3,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const valueRow = () => ({
  value: 'Physics',
  created_at: '2026-01-02T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
});

const seed = () => ({
  chapter_custom_fields: [
    inA({ id: FIELD_A, ...fieldRow() }),
    inB({ id: FIELD_B, ...fieldRow() }),
  ],
  member_custom_field_values: [
    inA({
      id: '0a000000-0000-4000-8000-000000000302',
      member_id: MEMBER_A,
      field_id: FIELD_A,
      ...valueRow(),
    }),
    inB({
      id: '0b000000-0000-4000-8000-000000000302',
      member_id: MEMBER_B,
      field_id: FIELD_B,
      ...valueRow(),
    }),
  ],
});

describe('SupabaseCustomFieldRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseCustomFieldRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      collisionExempt: {
        // A value row points at its own chapter's field and member.
        member_custom_field_values: ['member_id', 'field_id'],
      },
    });
    repo = new SupabaseCustomFieldRepository(harness.client);
  });

  it('findByChapter returns only the caller chapter fields', async () => {
    const fields = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B),
    );

    expect(fields.map((f) => f.id)).toEqual([FIELD_B]);
  });

  it('findByVisibility and findIdsByVisibility stay in the chapter', async () => {
    const fields = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByVisibility(CHAPTER_B, ['chapter']),
    );
    const ids = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findIdsByVisibility(CHAPTER_B, ['chapter']),
    );

    expect(fields.map((f) => f.id)).toEqual([FIELD_B]);
    expect(ids.map((f) => f.id)).toEqual([FIELD_B]);
  });

  it('findById misses an id belonging to another chapter', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findById(FIELD_A, CHAPTER_B),
      ),
    ).resolves.toBeNull();
  });

  it('findMaxSort reads the caller chapter, highest first', async () => {
    harness = createTenantHarness({
      tables: {
        chapter_custom_fields: [
          inA({ id: FIELD_A, ...fieldRow(), sort: 9 }),
          inB({ id: FIELD_B, ...fieldRow(), sort: 9 }),
          inA({
            id: '0a000000-0000-4000-8000-000000000303',
            ...fieldRow(),
            key: 'minor',
            sort: 2,
          }),
          inB({
            id: '0b000000-0000-4000-8000-000000000303',
            ...fieldRow(),
            key: 'minor',
            sort: 2,
          }),
        ],
      },
    });
    repo = new SupabaseCustomFieldRepository(harness.client);

    await expect(
      harness.expectTenantScoped(CHAPTER_B, () => repo.findMaxSort(CHAPTER_B)),
    ).resolves.toBe(9);
  });

  it('findMaxSort is null for a chapter with no fields', async () => {
    const EMPTY_CHAPTER = '66666666-6666-4666-8666-666666666666';

    await expect(repo.findMaxSort(EMPTY_CHAPTER)).resolves.toBeNull();
  });

  it('findMaxSort reports a highest sort of 0 as 0, not as no fields', async () => {
    harness = createTenantHarness({
      tables: {
        chapter_custom_fields: [
          inA({ id: FIELD_A, ...fieldRow(), sort: 0 }),
          inB({ id: FIELD_B, ...fieldRow(), sort: 0 }),
        ],
      },
    });
    repo = new SupabaseCustomFieldRepository(harness.client);

    await expect(repo.findMaxSort(CHAPTER_B)).resolves.toBe(0);
  });

  it('create writes into the caller chapter', async () => {
    const created = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.create({
        id: '0b000000-0000-4000-8000-000000000304',
        chapter_id: CHAPTER_B,
        ...fieldRow(),
        key: 'hometown',
      }),
    );

    expect(created.chapter_id).toBe(CHAPTER_B);
  });

  it('seedDefaults writes only into the caller chapter', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.seedDefaults([
        { chapter_id: CHAPTER_B, ...fieldRow(), key: 'hometown' },
      ]),
    );

    const seeded = harness
      .rows('chapter_custom_fields')
      .filter((r) => r.key === 'hometown');
    expect(seeded.map((r) => r.chapter_id)).toEqual([CHAPTER_B]);
  });

  it('seedDefaults conflicts on (chapter_id, key), so a same-key twin in another chapter is untouched', async () => {
    // Both chapters already hold `major`. A conflict target of `key` alone
    // would land this row on A's definition.
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.seedDefaults([
        { chapter_id: CHAPTER_B, ...fieldRow(), label: 'Field of study' },
      ]),
    );

    const rows = harness.rows('chapter_custom_fields');
    expect(rows.find((r) => r.id === FIELD_A)?.label).toBe('Major');
    expect(rows.filter((r) => r.key === 'major')).toHaveLength(2);
  });

  it('update refuses an id belonging to another chapter and writes nothing', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.update(FIELD_A, CHAPTER_B, { label: 'Hijacked' }),
      ),
    ).resolves.toBeNull();

    expect(
      harness.rows('chapter_custom_fields').find((r) => r.id === FIELD_A)
        ?.label,
    ).toBe('Major');
  });

  it('delete leaves another chapter field in place', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.delete(FIELD_A, CHAPTER_B),
    );

    expect(harness.rows('chapter_custom_fields').map((r) => r.id)).toContain(
      FIELD_A,
    );
  });

  it('value reads return only rows for the field ids they are handed', async () => {
    const forMember = await repo.findValuesForMember(MEMBER_B, [FIELD_B]);
    const byField = await repo.findValuesMatching([FIELD_B], 'phys');

    expect(forMember).toEqual([
      expect.objectContaining({ field_id: FIELD_B, value: 'Physics' }),
    ]);
    expect(byField).toEqual([
      expect.objectContaining({ member_id: MEMBER_B, field_id: FIELD_B }),
    ]);
  });

  it('upsertValues stores a cleared field as a null value in the caller chapter (#581)', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.upsertValues([
        {
          chapter_id: CHAPTER_B,
          member_id: MEMBER_B,
          field_id: FIELD_B,
          value: null,
        },
      ]),
    );

    expect(
      harness
        .rows('member_custom_field_values')
        .filter((r) => r.field_id === FIELD_B)
        .map((r) => r.value),
    ).toEqual([null]);
  });

  it('upsertValues overwrites the member row for a field instead of adding a twin (#581)', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.upsertValues([
        {
          chapter_id: CHAPTER_B,
          member_id: MEMBER_B,
          field_id: FIELD_B,
          value: 'Chemistry',
        },
      ]),
    );

    const rows = harness
      .rows('member_custom_field_values')
      .filter((r) => r.field_id === FIELD_B);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      chapter_id: CHAPTER_B,
      value: 'Chemistry',
    });
    expect(
      harness
        .rows('member_custom_field_values')
        .find((r) => r.field_id === FIELD_A)?.value,
    ).toBe('Physics');
  });

  it('value writes do not query for an empty list', async () => {
    await repo.upsertValues([]);
    expect(harness.ops).toHaveLength(0);
  });

  it('findValuesMatching does not query for an empty id list, an empty search, or one longer than any value', async () => {
    await expect(repo.findValuesMatching([], 'phys')).resolves.toEqual([]);
    await expect(repo.findValuesMatching([FIELD_B], '')).resolves.toEqual([]);
    await expect(
      repo.findValuesMatching([FIELD_B], 'a'.repeat(501)),
    ).resolves.toEqual([]);
    expect(harness.ops).toHaveLength(0);
  });

  it('findValuesMatching sends the search as a literal, contains-match pattern', async () => {
    await repo.findValuesMatching([FIELD_B], '50%_off\\');

    expect(harness.ops[0].filters).toContainEqual(
      expect.objectContaining({
        op: 'ilike',
        column: 'value',
        value: '%50\\%\\_off\\\\%',
      }),
    );
  });
});

describe('SupabaseCustomFieldRepository — findValuesMatching across pages (#3262)', () => {
  it('returns every matching value past the server cap, and no other value', async () => {
    const twinField: Record<string, string> = {
      [FIELD_A]: FIELD_B,
      [FIELD_A2]: FIELD_B2,
    };
    // Chapter B's twin of each row sits on chapter B's matching field.
    const matching = pagedRows(
      (n) => ({
        member_id: pagedId('0c', n),
        field_id: n % 2 ? FIELD_A : FIELD_A2,
        ...valueRow(),
        value: `Mechanical Engineering ${n}`,
      }),
      'ascending',
    ).map((row: Row) =>
      row.chapter_id === CHAPTER_A
        ? row
        : { ...row, field_id: twinField[row.field_id as string] },
    );
    const harness = createTenantHarness({
      tables: {
        chapter_custom_fields: [
          inA({ id: FIELD_A, ...fieldRow() }),
          inB({ id: FIELD_B, ...fieldRow() }),
          inA({ id: FIELD_A2, ...fieldRow(), key: 'minor' }),
          inB({ id: FIELD_B2, ...fieldRow(), key: 'minor' }),
        ],
        member_custom_field_values: [
          ...matching,
          inA({
            id: pagedId('0a', 90),
            member_id: pagedId('0c', 90),
            field_id: FIELD_A,
            ...valueRow(),
          }),
          inB({
            id: pagedId('0b', 90),
            member_id: pagedId('0c', 90),
            field_id: FIELD_B,
            ...valueRow(),
          }),
        ],
      },
      collisionExempt: {
        member_custom_field_values: ['member_id', 'field_id'],
      },
      maxRows: 2,
    });
    const repo = new SupabaseCustomFieldRepository(harness.client);

    const rows = await repo.findValuesMatching(
      [FIELD_A, FIELD_A2],
      'MECHANICAL',
    );

    // Five matches through a two-row cap: an unpaged read returns two, and
    // the non-matching "Physics" row never travels.
    expect(rows.map((r) => r.member_id)).toEqual(
      pagedNs('ascending').map((n) => pagedId('0c', n)),
    );
  });
});

describe('SupabaseCustomFieldRepository — seed options', () => {
  // Named for what it asserts: the upsert options reaching the client. That
  // this yields true idempotency is a PostgREST/Postgres property of the
  // `unique (chapter_id, key)` constraint, which a mocked client cannot
  // demonstrate — only an integration test against a real DB could.
  it('asks PostgREST to skip existing (chapter_id, key) rows', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const client = { from: jest.fn(() => ({ upsert })) };
    const repo = new SupabaseCustomFieldRepository(
      client as unknown as FrappSupabaseClient,
    );

    await repo.seedDefaults([
      { chapter_id: CHAPTER_B, key: 'major', label: 'Major', type: 'text' },
    ]);

    expect(client.from).toHaveBeenCalledWith('chapter_custom_fields');
    expect(upsert.mock.calls[0][1]).toEqual({
      onConflict: 'chapter_id,key',
      ignoreDuplicates: true,
    });
  });
});

describe('SupabaseCustomFieldRepository — error mapping', () => {
  /** A client whose every chain settles with `result`. */
  const failingClient = (result: { data: unknown; error: unknown }) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'insert', 'update', 'eq', 'order']) {
      chain[method] = jest.fn(() => chain);
    }
    chain.single = jest.fn(() => Promise.resolve(result));
    chain.maybeSingle = jest.fn(() => Promise.resolve(result));
    chain.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve(result).then(resolve);
    return { from: jest.fn(() => chain) } as unknown as FrappSupabaseClient;
  };

  it('translates a duplicate key into CustomFieldKeyConflictError', async () => {
    const repo = new SupabaseCustomFieldRepository(
      failingClient({ data: null, error: { code: '23505', message: 'dup' } }),
    );

    await expect(
      repo.create({ chapter_id: CHAPTER_A, key: 'major' }),
    ).rejects.toBeInstanceOf(CustomFieldKeyConflictError);
  });

  it('wraps any other insert failure in SupabaseQueryError', async () => {
    const repo = new SupabaseCustomFieldRepository(
      failingClient({ data: null, error: { code: '42P01', message: 'gone' } }),
    );

    await expect(
      repo.create({ chapter_id: CHAPTER_A, key: 'major' }),
    ).rejects.toBeInstanceOf(SupabaseQueryError);
  });

  // #2459: a failed read or write throws, so the service answers 5xx and the
  // error is logged, instead of telling the officer the field doesn't exist.
  it('throws SupabaseQueryError when findById fails (#2459)', async () => {
    const repo = new SupabaseCustomFieldRepository(
      failingClient({ data: null, error: { code: '57014', message: 'slow' } }),
    );

    await expect(repo.findById(FIELD_A, CHAPTER_A)).rejects.toBeInstanceOf(
      SupabaseQueryError,
    );
  });

  it('throws SupabaseQueryError when update fails (#2459)', async () => {
    const repo = new SupabaseCustomFieldRepository(
      failingClient({
        data: null,
        error: { code: '22003', message: 'out of range' },
      }),
    );

    await expect(
      repo.update(FIELD_A, CHAPTER_A, { label: 'New' }),
    ).rejects.toBeInstanceOf(SupabaseQueryError);
  });

  it('reports an update that matched no row as a miss', async () => {
    const repo = new SupabaseCustomFieldRepository(
      failingClient({ data: null, error: null }),
    );

    await expect(
      repo.update(FIELD_A, CHAPTER_A, { label: 'New' }),
    ).resolves.toBeNull();
  });
});
