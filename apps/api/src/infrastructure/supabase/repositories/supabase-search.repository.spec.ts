import { isRefusal } from '#domain/errors/domain-error';
import {
  BACKWORK_SEARCH_COLUMNS,
  EVENT_SEARCH_COLUMNS,
  SupabaseSearchRepository,
} from './supabase-search.repository';
import { SupabaseQueryError } from '../supabase-query-error';
import type { FrappSupabaseClient } from '../database.types';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';
import { pagedIds, pagedRows } from '#test/helpers/paged-rows.fixture';

/**
 * Tenant scope for the global-search reads, then the query shapes that decide
 * whether search is indexed, injection-proof and complete.
 *
 * Every chapter-scoped source filters on its own `chapter_id`. Messages are the
 * exception: `chat_messages` has no chapter column, and the read is scoped by
 * the channel ids `SearchService` already reduced to what the caller may read,
 * so that case asserts the channel narrowing directly.
 */

const CHANNEL_A = '0a000000-0000-4000-8000-000000000500';
const CHANNEL_B = '0b000000-0000-4000-8000-000000000500';

const seed = () => ({
  backwork_resources: [
    inA({
      id: '0a000000-0000-4000-8000-000000000501',
      title: 'Budget memo',
      search_vector: 'budget memo',
    }),
    inB({
      id: '0b000000-0000-4000-8000-000000000501',
      title: 'Budget memo',
      search_vector: 'budget memo',
    }),
  ],
  events: [
    inA({
      id: '0a000000-0000-4000-8000-000000000502',
      name: 'Budget meeting',
      search_vector: 'budget meeting',
    }),
    inB({
      id: '0b000000-0000-4000-8000-000000000502',
      name: 'Budget meeting',
      search_vector: 'budget meeting',
    }),
  ],
  members: [
    inA({
      id: '0a000000-0000-4000-8000-000000000503',
      user_id: USER_SHARED,
      role_ids: ['role-officer'],
      users: {
        id: USER_SHARED,
        display_name: 'Ann Budgetson',
        display_name_search: 'ann budgetson',
        email: 'ann@x.dev',
      },
    }),
    inB({
      id: '0b000000-0000-4000-8000-000000000503',
      user_id: USER_SHARED,
      role_ids: ['role-officer'],
      users: {
        id: USER_SHARED,
        display_name: 'Ann Budgetson',
        display_name_search: 'ann budgetson',
        email: 'ann@x.dev',
      },
    }),
  ],
  chat_channels: [
    inA({
      id: CHANNEL_A,
      type: 'PUBLIC',
      member_ids: null,
      who_can_see: null,
      who_can_post: null,
    }),
    inB({
      id: CHANNEL_B,
      type: 'PUBLIC',
      member_ids: null,
      who_can_see: null,
      who_can_post: null,
    }),
  ],
  chat_messages: [
    {
      id: '0a000000-0000-4000-8000-000000000504',
      channel_id: CHANNEL_A,
      content: 'budget is due',
      content_search: 'budget is due',
      is_deleted: false,
      created_at: '2026-03-01T00:00:00.000Z',
    },
    {
      id: '0b000000-0000-4000-8000-000000000504',
      channel_id: CHANNEL_B,
      content: 'budget is due',
      content_search: 'budget is due',
      is_deleted: false,
      created_at: '2026-03-01T00:00:00.000Z',
    },
    {
      id: '0b000000-0000-4000-8000-000000000505',
      channel_id: CHANNEL_B,
      content: 'old budget',
      content_search: 'old budget',
      is_deleted: true,
      created_at: '2026-02-01T00:00:00.000Z',
    },
  ],
});

describe('SupabaseSearchRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseSearchRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseSearchRepository(harness.client);
  });

  it('searchBackwork names the caller chapter to the search function', async () => {
    // The function's own chapter filter is proven against real Postgres in
    // `scripts/pglite/tiers/backwork-search.mjs`; this pins that the
    // repository hands it the caller's chapter under `p_chapter_id`.
    harness = createTenantHarness({
      tables: seed(),
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
      rpc: {
        search_backwork_resources: { data: [seed().backwork_resources[1]] },
      },
    });
    repo = new SupabaseSearchRepository(harness.client);

    const hits = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.searchBackwork(CHAPTER_B, 'budget', 10),
    );

    expect(hits.map((h) => h.chapter_id)).toEqual([CHAPTER_B]);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'search_backwork_resources',
        args: { p_chapter_id: CHAPTER_B, p_query: 'budget', p_limit: 10 },
      },
    ]);
  });

  it('searchEvents matches only in the caller chapter', async () => {
    const hits = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.searchEvents(CHAPTER_B, 'budget', 10),
    );

    expect(hits.map((h) => h.chapter_id)).toEqual([CHAPTER_B]);
  });

  it('searchMembers matches a shared user only through the caller chapter membership', async () => {
    // `users` is global and the same person belongs to both chapters, so the
    // outer chapter filter is the only thing keeping this source local.
    const hits = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.searchMembers(CHAPTER_B, 'budgetson', 10),
    );

    expect(hits).toEqual([
      {
        id: '0b000000-0000-4000-8000-000000000503',
        user_id: USER_SHARED,
        chapter_id: CHAPTER_B,
        display_name: 'Ann Budgetson',
        email: 'ann@x.dev',
        alumni_email: null,
        role_ids: ['role-officer'],
      },
    ]);
  });

  it('findChannelsForAccess reads the caller chapter channels', async () => {
    const channels = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannelsForAccess(CHAPTER_B),
    );

    expect(channels.map((c) => c.id)).toEqual([CHANNEL_B]);
  });

  it('findChannelsForAccess finds nothing for another chapter channel id', async () => {
    const channels = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannelsForAccess(CHAPTER_B, CHANNEL_A),
    );

    expect(channels).toEqual([]);
  });

  it('searchMessages hands the text function only the channels it was given', async () => {
    // The function's own channel, deleted-row and thread filters are proven
    // against real Postgres in `scripts/pglite/tiers/chat-search-text.mjs`;
    // this pins that the repository passes the caller's channels through.
    harness = createTenantHarness({
      tables: seed(),
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
      rpc: {
        search_chat_messages_text: { data: [seed().chat_messages[1]] },
      },
    });
    repo = new SupabaseSearchRepository(harness.client);

    const hits = await repo.searchMessages([CHANNEL_B], 'budget', 10);

    expect(hits.map((h) => h.id)).toEqual([
      '0b000000-0000-4000-8000-000000000504',
    ]);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'search_chat_messages_text',
        args: {
          p_channel_ids: [CHANNEL_B],
          p_query: 'budget',
          p_sender_id: null,
          p_after: null,
          p_before: null,
          p_has: [],
          p_limit: 10,
        },
      },
    ]);
  });
});

/**
 * The shapes below are what a passthrough harness cannot see: which
 * text-search parse mode reaches PostgREST, which columns are selected, and
 * which builder methods are never called. Each `from()` gets a recording chain
 * that resolves with `result`.
 */
describe('SupabaseSearchRepository — query shape', () => {
  type Chain = Record<string, jest.Mock> & {
    then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
  };

  const recordingClient = (
    result: { data: unknown; error: unknown } = { data: [], error: null },
  ) => {
    const chains: Record<string, Chain> = {};
    const from = jest.fn((table: string) => {
      const chain = {} as Chain;
      for (const method of [
        'select',
        'eq',
        'is',
        'in',
        'ilike',
        'like',
        'gte',
        'lt',
        'or',
        'textSearch',
        'limit',
        'range',
        'order',
      ]) {
        chain[method] = jest.fn(() => chain);
      }
      chain.then = (resolve) => Promise.resolve(result).then(resolve);
      chains[table] = chain;
      return chain;
    });
    // Backwork searches through a function (#585): `rpc(...).select(...)`.
    const rpc = jest.fn(() => {
      const chain = {} as Chain;
      chain.select = jest.fn(() => chain);
      chain.then = (resolve) => Promise.resolve(result).then(resolve);
      chains.rpc = chain;
      return chain;
    });
    return {
      client: { from, rpc } as unknown as FrappSupabaseClient,
      from,
      rpc,
      chains,
    };
  };

  /**
   * These replace a pair of tests that asserted `escapeFilterValue` quoting
   * inside hand-built `.or(title.ilike.X,course_number.ilike.X)` strings. That
   * construct is gone: every source matches through a generated tsvector, so
   * there is no filter expression to inject into.
   *
   * The property still worth pinning is the one that replaced it — the raw
   * query reaches PostgREST as ONE opaque parameter value and is never
   * concatenated into a filter grammar. Verified against the local stack: a
   * `test,id.eq.secret` query serialises to
   * `search_vector=wfts%28english%29.test%2Cid.eq.secret`, with the comma
   * percent-encoded inside the single value, so it cannot become a second
   * filter.
   */
  it('passes a hostile query to text search as one opaque value, never a filter expression', async () => {
    const hostile = 'test,id.eq.secret';
    const { client, chains, rpc } = recordingClient();
    const repo = new SupabaseSearchRepository(client);

    await repo.searchBackwork('ch-1', hostile, 10);
    await repo.searchEvents('ch-1', hostile, 10);
    await repo.searchMembers('ch-1', hostile, 10);
    await repo.searchMessages(['c-1'], hostile, 10);

    // Backwork and messages: one named argument to a function that parses
    // it with `websearch_to_tsquery('english', …)` itself.
    expect(rpc).toHaveBeenCalledWith('search_backwork_resources', {
      p_chapter_id: 'ch-1',
      p_query: hostile,
      p_limit: 10,
    });
    expect(rpc).toHaveBeenCalledWith(
      'search_chat_messages_text',
      expect.objectContaining({ p_query: hostile }),
    );
    for (const [table, column] of [
      ['events', 'search_vector'],
      ['members', 'users.display_name_search'],
    ] as const) {
      // `websearch`, never `to_tsquery`: stray punctuation ("?", "&", a
      // quote) must not become a syntax error and a 500. Confirmed end to end
      // against the local stack for `!!! ???`, `a & b | c`, a quoted phrase,
      // `budget -draft` and `'; drop table users;--`.
      expect(chains[table].textSearch).toHaveBeenCalledWith(
        column,
        // the raw query, unescaped and unwrapped — no `%…%`, no quoting
        hostile,
        { type: 'websearch', config: 'english' },
      );
      // the injection vector this replaces: no filter string is built at all
      expect(chains[table].or).not.toHaveBeenCalled();
      expect(chains[table].ilike).not.toHaveBeenCalled();
    }
  });

  /**
   * #1085. The old implementation selected EVERY `members` row for the
   * chapter and then filtered `users` with `.in(rosterIds).ilike(...)`, so a
   * search cost O(roster) before it could match anything.
   */
  it('member search never loads the chapter roster', async () => {
    const { client, from, chains } = recordingClient();
    const repo = new SupabaseSearchRepository(client);

    await repo.searchMembers('ch-1', 'budgetson', 10);

    // one query, with the join and the match both pushed into SQL
    expect(chains.members.select).toHaveBeenCalledWith(
      'id, user_id, chapter_id, role_ids, users!members_user_id_fkey!inner(id, display_name, email, alumni_email)',
    );
    expect(chains.members.eq).toHaveBeenCalledWith('chapter_id', 'ch-1');
    expect(chains.members.limit).toHaveBeenCalledWith(10);
    // the roster fan-out is gone: no standalone `users` read, no `.in()` list
    expect(from).not.toHaveBeenCalledWith('users');
    expect(chains.members.in).not.toHaveBeenCalled();
  });

  it('maps the member embed whether it arrives as an object or an array', async () => {
    // PostgREST returns a to-one embed as an object; looser typings and some
    // client versions hand back a single-element array. Neither shape should
    // decide whether member search returns anything.
    const { client } = recordingClient({
      data: [
        {
          id: 'm-1',
          user_id: 'u-1',
          chapter_id: 'ch-1',
          role_ids: ['role-alumni'],
          users: { id: 'u-1', display_name: 'Bob Budgetson', email: 'b@x.dev' },
        },
        {
          id: 'm-2',
          user_id: 'u-2',
          chapter_id: 'ch-1',
          users: [
            {
              id: 'u-2',
              display_name: 'Ann Budgetson',
              email: 'a@x.dev',
              alumni_email: 'a@home.dev',
            },
          ],
        },
        // an embed that came back empty must be dropped, not returned blank
        { id: 'm-3', user_id: 'u-3', chapter_id: 'ch-1', users: null },
      ],
      error: null,
    });
    const repo = new SupabaseSearchRepository(client);

    await expect(repo.searchMembers('ch-1', 'budgetson', 10)).resolves.toEqual([
      {
        id: 'm-1',
        user_id: 'u-1',
        chapter_id: 'ch-1',
        display_name: 'Bob Budgetson',
        email: 'b@x.dev',
        alumni_email: null,
        role_ids: ['role-alumni'],
      },
      {
        id: 'm-2',
        user_id: 'u-2',
        chapter_id: 'ch-1',
        display_name: 'Ann Budgetson',
        email: 'a@x.dev',
        alumni_email: 'a@home.dev',
        role_ids: [],
      },
    ]);
  });

  it('message search with text asks the text function, never the table (#3604)', async () => {
    const { client, from, rpc, chains } = recordingClient();
    const repo = new SupabaseSearchRepository(client);

    await repo.searchMessages(['c-1', 'c-2'], 'budget', 10);

    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('search_chat_messages_text', {
      p_channel_ids: ['c-1', 'c-2'],
      p_query: 'budget',
      p_sender_id: null,
      p_after: null,
      p_before: null,
      p_has: [],
      p_limit: 10,
    });
    // Not `*`: that would ship the stored tsvector back with every hit.
    expect(chains.rpc.select).not.toHaveBeenCalledWith('*');
    expect(String(chains.rpc.select.mock.calls[0][0])).not.toContain(
      'content_search',
    );
  });

  it('message search with text and no channels calls nothing', async () => {
    const { client, from, rpc } = recordingClient();
    const repo = new SupabaseSearchRepository(client);

    expect(await repo.searchMessages([], 'budget', 10)).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  describe('message filters (#3958)', () => {
    const SENDER = '99999999-9999-4999-8999-999999999999';

    it('hands every filter to the text function beside the query (#3604)', async () => {
      const { client, rpc } = recordingClient();
      const repo = new SupabaseSearchRepository(client);

      await repo.searchMessages(['c-1'], 'budget', 10, {
        fromUserId: SENDER,
        after: '2026-11-01T00:00:00.000Z',
        before: '2026-11-08T00:00:00.000Z',
        has: ['image', 'link', 'poll'],
      });

      expect(rpc).toHaveBeenCalledWith('search_chat_messages_text', {
        p_channel_ids: ['c-1'],
        p_query: 'budget',
        p_sender_id: SENDER,
        p_after: '2026-11-01T00:00:00.000Z',
        p_before: '2026-11-08T00:00:00.000Z',
        p_has: ['image', 'link', 'poll'],
        p_limit: 10,
      });
    });

    it('surfaces a text function error rather than an empty result', async () => {
      const { client } = recordingClient({
        data: null,
        error: { message: 'boom', code: 'XX000' },
      });
      const repo = new SupabaseSearchRepository(client);

      await expect(
        repo.searchMessages(['c-1'], 'budget', 10),
      ).rejects.toBeInstanceOf(SupabaseQueryError);
    });

    it('with no text, asks the filter function once for every channel, never the table (#3965)', async () => {
      const { client, from, rpc, chains } = recordingClient();
      const repo = new SupabaseSearchRepository(client);
      // More channels than one URL can carry (#3265): the ids go in the body.
      const channels = Array.from({ length: 250 }, (_, i) => `c-${i}`);

      await repo.searchMessages(channels, '', 10, {
        fromUserId: SENDER,
        after: '2026-11-01T00:00:00.000Z',
        has: ['file', 'link'],
      });

      expect(from).not.toHaveBeenCalled();
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('search_chat_messages_filtered', {
        p_channel_ids: channels,
        p_sender_id: SENDER,
        p_after: '2026-11-01T00:00:00.000Z',
        p_before: null,
        p_has: ['file', 'link'],
        p_limit: 10,
      });
      // The generated tsvector is not shipped back per row.
      expect(String(chains.rpc.select.mock.calls[0][0])).not.toContain(
        'content_search',
      );
    });

    it('with no text, returns the newest rows first, cut to the limit', async () => {
      const { client } = recordingClient({
        data: [
          { id: 'b', created_at: '2026-11-01T00:00:00+00:00' },
          { id: 'c', created_at: '2026-11-03T00:00:00+00:00' },
          { id: 'a', created_at: '2026-11-02T00:00:00+00:00' },
        ],
        error: null,
      });
      const repo = new SupabaseSearchRepository(client);

      const hits = await repo.searchMessages(['c-1', 'c-2'], '', 2, {
        has: ['poll'],
      });

      expect(hits.map((h) => h.id)).toEqual(['c', 'a']);
    });

    it('with no text and no channels, calls nothing', async () => {
      const { client, from, rpc } = recordingClient();
      const repo = new SupabaseSearchRepository(client);

      expect(await repo.searchMessages([], '', 10, { has: ['poll'] })).toEqual(
        [],
      );
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
    });

    it('surfaces a function error rather than an empty result', async () => {
      const { client } = recordingClient({
        data: null,
        error: { message: 'boom', code: 'XX000' },
      });
      const repo = new SupabaseSearchRepository(client);

      await expect(
        repo.searchMessages(['c-1'], '', 10, { has: ['link'] }),
      ).rejects.toBeInstanceOf(SupabaseQueryError);
    });
  });

  describe('channel candidate push-down (#469)', () => {
    const CHANNEL = '22222222-2222-4222-8222-222222222222';

    it('narrows the candidate channel query itself, still chapter-scoped', async () => {
      // Without the push-down, validating one known channel still selects
      // every channel row in the chapter — on an archive-imported chapter that
      // is a chapter-wide scan per debounced keystroke, inside a 500ms
      // per-source budget.
      const { client, chains } = recordingClient();
      const repo = new SupabaseSearchRepository(client);

      await repo.findChannelsForAccess('ch-1', CHANNEL);

      expect(chains.chat_channels.eq).toHaveBeenCalledWith('id', CHANNEL);
      expect(chains.chat_channels.eq).toHaveBeenCalledWith(
        'chapter_id',
        'ch-1',
      );
    });

    it('does not push a non-uuid channelId down to a uuid column', async () => {
      // `chat_channels.id` is a uuid column: PostgREST answers a malformed
      // comparison with 22P02, thrown as a `SupabaseQueryError` (a 500). So
      // `?channelId=general` must skip the push-down and leave the answer to
      // the service's intersection — "no matches", which is what the contract
      // promises — rather than erroring.
      const { client, chains } = recordingClient();
      const repo = new SupabaseSearchRepository(client);

      await repo.findChannelsForAccess('ch-1', 'general');

      const columns = chains.chat_channels.eq.mock.calls.map(([col]) => col);
      expect(columns).not.toContain('id');
    });

    it('does not narrow the candidate query for a chapter-wide search', async () => {
      const { client, chains } = recordingClient();
      const repo = new SupabaseSearchRepository(client);

      await repo.findChannelsForAccess('ch-1');

      const columns = chains.chat_channels.eq.mock.calls.map(([col]) => col);
      expect(columns).not.toContain('id');
    });
  });

  it('a failed query surfaces as a SupabaseQueryError, not a 500 carrying its text', async () => {
    // Search's own `throwIfError` used to throw
    // `InternalServerErrorException(error.message)`, which put PostgREST's
    // text in the response body. A `SupabaseQueryError` is not a
    // refusal, so `AllExceptionsFilter` answers it with the generic
    // 500 body and sends the code and the query's stack to Sentry (#1264).
    const { client } = recordingClient({
      data: null,
      error: {
        code: '42P01',
        message: 'relation "backwork_resources" does not exist',
      },
    });
    const repo = new SupabaseSearchRepository(client);

    const thrown: unknown = await repo
      .searchBackwork('ch-1', 'meeting', 10)
      .catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(SupabaseQueryError);
    expect(isRefusal(thrown)).toBe(false);
    expect(thrown).toMatchObject({ code: '42P01' });
  });

  /**
   * Regression: the first draft of the `select('*')` → explicit-list change
   * silently dropped `check_in_zone` / `check_in_zone_name` from event search
   * results. Rows are cast to `Event`, so the types kept claiming the fields
   * were there while `event-editor-dialog.tsx` — which reads `check_in_zone`
   * to populate the geofence editor — would have received `undefined`.
   *
   * `scripts/pglite/landmarks.mjs` asserts the full list against the real
   * schema; this pins the specific columns whose loss is most damaging, so
   * the failure is legible without a database.
   */
  it('selects the geofence columns for event results', async () => {
    const { client, chains } = recordingClient();
    const repo = new SupabaseSearchRepository(client);

    await repo.searchEvents('ch-1', 'meeting', 10);
    await repo.searchBackwork('ch-1', 'meeting', 10);

    expect(chains.events.select).toHaveBeenCalledWith(EVENT_SEARCH_COLUMNS);
    expect(chains.rpc.select).toHaveBeenCalledWith(BACKWORK_SEARCH_COLUMNS);
    expect(EVENT_SEARCH_COLUMNS).toContain('check_in_zone');
    expect(EVENT_SEARCH_COLUMNS).toContain('check_in_zone_name');
    expect(EVENT_SEARCH_COLUMNS).toContain('check_in_opens_minutes');
    // Without these a member the event leaves out would find it (#8816).
    for (const column of ['no_base_role', 'base_role_ids', 'unheld_role_ids']) {
      expect(EVENT_SEARCH_COLUMNS.split(', ')).toContain(column);
    }
    // and the tsvector is still excluded, which is why the list is explicit
    expect(EVENT_SEARCH_COLUMNS).not.toContain('search_vector');
    expect(BACKWORK_SEARCH_COLUMNS).not.toContain('search_vector');
  });
});

/**
 * A chapter-wide search hands `searchMessages` every channel the caller may
 * read. A Discord-imported chapter has hundreds, and one `.in()` list of them
 * overflows the request line (`414 URI Too Long` past ~200 uuids, #3265).
 * Batching them fixed that but repeated the full-text match per batch and
 * still put the query in each URL (#3604), so the text path is one function
 * call whose arguments travel in the request body.
 */
describe('SupabaseSearchRepository — message search over many channels (#3265, #3604)', () => {
  const channels = Array.from(
    { length: 600 },
    (_, n) => `0a000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  );

  const rpcClient = (data: unknown[]) => {
    const select = jest.fn(() => ({
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data, error: null }).then(resolve),
    }));
    const rpc = jest.fn(() => ({ select }));
    const from = jest.fn();
    return {
      client: { rpc, from } as unknown as FrappSupabaseClient,
      rpc,
      from,
    };
  };

  it('sends every channel and a long query in one call, nothing in the URL', async () => {
    const { client, rpc, from } = rpcClient([]);
    const repo = new SupabaseSearchRepository(client);
    // 300 emoji, about 3.6 KB percent-encoded: past what one GET carried
    // beside 100 channel ids.
    const longQuery = '🎉'.repeat(300);

    await repo.searchMessages(channels, longQuery, 10);

    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      'search_chat_messages_text',
      expect.objectContaining({ p_channel_ids: channels, p_query: longQuery }),
    );
  });

  it('orders by instant, then by the microseconds Date drops, then by id, cut to the limit', async () => {
    // 01:00+01:00 is 00:00Z: older than 00:30Z, though it is the later
    // string. And .123456 is newer than .123400, which Date cannot tell
    // apart; the newer one has the lower id, so falling through to the id
    // tie-break would get it wrong. The last pair ties exactly, and the
    // higher id wins, as the function's own order does.
    const { client } = rpcClient([
      { id: 'm-1', created_at: '2026-03-01T01:00:00+01:00' },
      { id: 'm-2', created_at: '2026-03-01T00:30:00+00:00' },
      { id: 'm-3', created_at: '2026-03-01T02:00:00.123456+00:00' },
      { id: 'm-4', created_at: '2026-03-01T02:00:00.123400+00:00' },
      { id: 'm-5', created_at: '2026-02-01T00:00:00+00:00' },
      { id: 'm-6', created_at: '2026-02-01T00:00:00+00:00' },
    ]);
    const repo = new SupabaseSearchRepository(client);

    const hits = await repo.searchMessages(channels, 'budget', 5);

    expect(hits.map((h) => h.id)).toEqual(['m-3', 'm-4', 'm-2', 'm-1', 'm-6']);
  });
});

describe('SupabaseSearchRepository — findChannelsForAccess across pages', () => {
  it('reads every channel in the chapter past the server cap', async () => {
    const harness = createTenantHarness({
      tables: {
        chat_channels: pagedRows(
          () => ({
            type: 'DM',
            member_ids: [USER_SHARED],
            who_can_see: null,
          }),
          'ascending',
        ),
      },
      maxRows: 2,
    });
    const repo = new SupabaseSearchRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findChannelsForAccess(CHAPTER_A),
    );

    expect(rows.map((r) => r.id)).toEqual(pagedIds('ascending'));
  });
});
