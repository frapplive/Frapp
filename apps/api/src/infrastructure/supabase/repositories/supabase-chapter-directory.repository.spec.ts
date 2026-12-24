import { SupabaseChapterDirectoryRepository } from './supabase-chapter-directory.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for the onboarding directory.
 *
 * `chapter_directory` is a global curated catalog with no chapter column, so
 * `search` has nothing to scope; it is an RPC, outside the PostgREST subset
 * the tenant harness implements, so the call shape is pinned against a
 * recording client below instead. The function itself runs against Postgres
 * in the PGlite job (`scripts/pglite/tiers/chapter-directory-seed.mjs`). `chapter_directory_requests` does carry the chapter that
 * raised the request, and that is what the harness pins: the insert lands in
 * the chapter it names and nowhere else.
 */

const REQUEST = {
  requested_by: USER_SHARED,
  org_letters: 'ΦΓΔ',
  org_name: 'Phi Gamma Delta',
  chapter_designation: 'Tau Nu',
  university: 'State University',
  university_short: 'SU',
  founded_year: 1990,
  archetype: 'ifc',
};

describe('SupabaseChapterDirectoryRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChapterDirectoryRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        chapter_directory_requests: [
          inA({ id: 'request-a', ...REQUEST }),
          inB({ id: 'request-b', ...REQUEST }),
        ],
      },
    });
    repo = new SupabaseChapterDirectoryRepository(harness.client);
  });

  it('createRequest writes the request under the chapter that raised it', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.createRequest({ ...REQUEST, chapter_id: CHAPTER_B }),
    );

    const rows = harness.rows('chapter_directory_requests');
    expect(rows.filter((r) => r.chapter_id === CHAPTER_B)).toHaveLength(2);
    expect(rows.filter((r) => r.chapter_id === CHAPTER_A)).toHaveLength(1);
  });
});

describe('SupabaseChapterDirectoryRepository — search query', () => {
  function recordingClient(rows: unknown[] = []) {
    const builder: Record<string, unknown> = {};
    builder.select = jest.fn(() => builder);
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(resolve);
    const client = { rpc: jest.fn(() => builder) };
    const repo = new SupabaseChapterDirectoryRepository(
      client as unknown as ConstructorParameters<
        typeof SupabaseChapterDirectoryRepository
      >[0],
    );
    return { client, builder: builder as Record<string, jest.Mock>, repo };
  }

  it('passes the raw query, school and cap to search_chapter_directory', async () => {
    const { client, builder, repo } = recordingClient([{ id: 'dir-1' }]);

    await expect(repo.search('phi gam rens', 'RPI', 20)).resolves.toEqual([
      { id: 'dir-1' },
    ]);

    expect(client.rpc).toHaveBeenCalledWith('search_chapter_directory', {
      p_query: 'phi gam rens',
      p_university: 'RPI',
      p_limit: 20,
    });
    // The projection is the autocomplete contract; the generated `search_*`
    // columns and the aliases stay out.
    const [columns] = builder.select.mock.calls[0] as [string];
    expect(columns.split(', ')).toEqual([
      'id',
      'org_letters',
      'org_name',
      'archetype',
      'chapter_designation',
      'university',
      'university_short',
      'founded_year',
      'default_colors',
      'website',
    ]);
  });

  it('sends no school when it was not given one', async () => {
    const { client, repo } = recordingClient();

    await repo.search('fiji', undefined, 20);

    expect(client.rpc).toHaveBeenCalledWith('search_chapter_directory', {
      p_query: 'fiji',
      p_university: null,
      p_limit: 20,
    });
  });
});

describe('SupabaseChapterDirectoryRepository — findOrgNameById', () => {
  // `chapter_directory` has no chapter column, so the tenant harness (which
  // insists on a seed in both chapters) can't hold it; a recording client
  // pins the query instead, as for `search` above.
  function readingClient(row: { org_name: string } | null) {
    const builder: Record<string, jest.Mock> = {};
    builder.select = jest.fn(() => builder);
    builder.eq = jest.fn(() => builder);
    builder.maybeSingle = jest.fn(() =>
      Promise.resolve({ data: row, error: null }),
    );
    const client = { from: jest.fn(() => builder) };
    const repo = new SupabaseChapterDirectoryRepository(
      client as unknown as ConstructorParameters<
        typeof SupabaseChapterDirectoryRepository
      >[0],
    );
    return { client, builder, repo };
  }

  it("reads one row's organization name by its id", async () => {
    const { client, builder, repo } = readingClient({
      org_name: 'Phi Gamma Delta',
    });

    await expect(repo.findOrgNameById('dir-1')).resolves.toBe(
      'Phi Gamma Delta',
    );
    expect(client.from).toHaveBeenCalledWith('chapter_directory');
    expect(builder.select).toHaveBeenCalledWith('org_name');
    expect(builder.eq).toHaveBeenCalledWith('id', 'dir-1');
  });

  it('returns null for an id no row has', async () => {
    const { repo } = readingClient(null);

    await expect(repo.findOrgNameById('dir-missing')).resolves.toBeNull();
  });
});

describe('SupabaseChapterDirectoryRepository — findLinkedIds', () => {
  const HOUR = 3_600_000;
  const except = {
    startedBy: 'casey',
    since: new Date(Date.now() - 24 * HOUR),
  };
  type Linking = {
    id: string;
    directory_id: string;
    legal_accepted_by: string;
    created_at: string;
    members: { user_id: string }[];
  };
  const chapter = (over: Partial<Linking> = {}): Linking => ({
    id: 'ch-1',
    directory_id: 'dir-2',
    legal_accepted_by: 'ashleigh',
    created_at: new Date(Date.now() - HOUR).toISOString(),
    members: [{ user_id: 'ashleigh' }],
    ...over,
  });

  /** `usedIn` names a table that has a row for a chapter with no members. */
  function linkingClient(chapters: Linking[], usedIn: string | null = null) {
    const chaptersQuery: Record<string, jest.Mock> = {};
    chaptersQuery.select = jest.fn(() => chaptersQuery);
    chaptersQuery.limit = jest.fn(() => chaptersQuery);
    chaptersQuery.in = jest.fn(() => chaptersQuery);
    chaptersQuery.eq = jest.fn(() =>
      Promise.resolve({ data: chapters, error: null }),
    );
    const from = jest.fn((table: string) => {
      if (table === 'chapters') return chaptersQuery;
      const query: Record<string, jest.Mock> = {};
      query.select = jest.fn(() => query);
      query.eq = jest.fn(() => query);
      query.limit = jest.fn(() =>
        Promise.resolve({
          data: table === usedIn ? [{ id: 'x' }] : [],
          error: null,
        }),
      );
      return query;
    });
    const repo = new SupabaseChapterDirectoryRepository({
      from,
    } as unknown as ConstructorParameters<
      typeof SupabaseChapterDirectoryRepository
    >[0]);
    return { from, chaptersQuery, repo };
  }

  it('answers the directory ids a chapter links, and nothing else (#6562)', async () => {
    const { from, chaptersQuery, repo } = linkingClient([chapter()]);

    await expect(
      repo.findLinkedIds(['dir-1', 'dir-2', 'dir-1'], except),
    ).resolves.toEqual(new Set(['dir-2']));
    expect(chaptersQuery.in).toHaveBeenCalledWith('directory_id', [
      'dir-1',
      'dir-2',
    ]);
    // The walk chapter (#7640) never makes a real row read as taken.
    expect(chaptersQuery.eq).toHaveBeenCalledWith('synthetic', false);
    // A chapter with people in it is one read, however many rows match.
    expect(from).toHaveBeenCalledTimes(1);
  });

  // The two that picking the row can still open (#8873), and what is close
  // to one of them and isn't.
  const own = {
    legal_accepted_by: 'casey',
    members: [{ user_id: 'casey' }],
  };
  it.each<[string, boolean, Partial<Linking>, string | null]>([
    ['one nobody ever got into', false, { members: [] }, null],
    [
      'one whose last member left, with messages',
      true,
      { members: [] },
      'chat_messages',
    ],
    [
      'one whose last member left, with no messages',
      true,
      { members: [] },
      'chapter_activation_milestones',
    ],
    ['the one they just started, alone in it', false, own, null],
    [
      'the one they started once others are in it',
      true,
      { ...own, members: [{ user_id: 'casey' }, { user_id: 'rusty' }] },
      null,
    ],
    [
      'the one they started days ago',
      true,
      { ...own, created_at: new Date(Date.now() - 25 * HOUR).toISOString() },
      null,
    ],
    [
      'one somebody else started that they are alone in',
      true,
      { members: [{ user_id: 'casey' }] },
      null,
    ],
  ])('%s: linked is %s', async (_what, linked, over, usedIn) => {
    const { repo } = linkingClient([chapter(over)], usedIn);
    await expect(repo.findLinkedIds(['dir-2'], except)).resolves.toEqual(
      new Set(linked ? ['dir-2'] : []),
    );
  });

  it("counts the caller's own without an exception, and names the chapter", async () => {
    const { repo } = linkingClient([chapter(own)], null);
    await expect(repo.findLinkedIds(['dir-2'])).resolves.toEqual(
      new Set(['dir-2']),
    );
    const linked = await repo.findLinkedChapters(['dir-2']);
    expect([...linked.keys()]).toEqual(['dir-2']);
  });

  it('reads nothing for no ids', async () => {
    const { from, repo } = linkingClient([]);

    await expect(repo.findLinkedIds([], except)).resolves.toEqual(new Set());
    expect(from).not.toHaveBeenCalled();
  });
});
