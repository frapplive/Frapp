export interface SupabaseAuthUser {
  id: string;
  email?: string | null;
}

export function createSupabaseQueryBuilder(response?: {
  data?: unknown;
  error?: unknown;
}) {
  return {
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(),
    lt: jest.fn().mockReturnThis(),
    lte: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    or: jest.fn().mockReturnThis(),
    contains: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    maybeSingle: jest
      .fn()
      .mockResolvedValue({ data: response?.data ?? null, error: null }),
    single: jest
      .fn()
      .mockResolvedValue({ data: response?.data ?? null, error: null }),
  };
}

export function createSupabaseMock(options?: {
  authUser?: SupabaseAuthUser | null;
  tableData?: Record<string, unknown>;
}) {
  return {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: options?.authUser ?? null },
        error: null,
      }),
    },
    from: jest.fn().mockImplementation(() =>
      createSupabaseQueryBuilder({
        data: options?.tableData ?? null,
      }),
    ),
  };
}

/** Rows keyed by table name, e.g. `{ members: [{ id, user_id, chapter_id }] }`. */
export type SeededTables = Record<string, Record<string, unknown>[]>;

type Row = Record<string, unknown>;

/**
 * A Supabase double that actually applies `.eq()` / `.in()` / `.is()` filters
 * against seeded rows, instead of returning one canned payload for every table.
 *
 * `createSupabaseMock` is enough for specs that stub the guards, but a
 * cross-tenant test has to drive the **real** `ChapterGuard`, which reads
 * `users` -> `members` -> `chapters` and branches on what comes back. With the
 * canned mock every table returns the same object and the guard cannot tell a
 * member from a non-member, so the test would pass no matter what the guard did.
 *
 * Supported: `select` / `insert` / `update` / `delete`, the filters the API's
 * repositories actually use, `order` / `limit` / `range`, `single` /
 * `maybeSingle`, and awaiting the builder directly (PostgREST builders are
 * thenable). Unsupported operators are no-ops that widen the result set rather
 * than narrowing it — safe for a test whose assertions are all "this must be
 * rejected".
 *
 * `range` is an exception to that widening rule: it narrows, because a
 * `range` that ignored its window would make a paged read loop rather than
 * fail (#1628). `order` does **not** sort, so `range` slices seed order — this
 * mock cannot prove a paging query carries a stable sort tiebreaker.
 *
 * `gt('id', …)` narrows too, for the same reason: it is the cursor of
 * `fetchAllById`. Seed those rows in id order. `gt` on any other column
 * passes rows through.
 *
 * `.eq(col, undefined)` answers the error the database does: supabase-js sends
 * it as the text `undefined`, which no uuid column takes (#8968). Matching no
 * rows instead would read as "not found", which some services take as a yes.
 */
export function createTableAwareSupabaseMock(options: {
  authUser?: SupabaseAuthUser | null;
  claims?: Record<string, unknown> | null;
  tables: SeededTables;
  /** What a database function answers, by its name. */
  rpcs?: Record<string, (args: Record<string, unknown>) => unknown>;
}) {
  const tables = options.tables;

  const taskReadDetails = (args: Record<string, unknown>) => {
    const chapter = args.p_chapter_id;
    const ids = new Set((args.p_task_ids as string[] | undefined) ?? []);
    const inChapter = (table: string) =>
      (tables[table] ?? []).filter((row) => row.chapter_id === chapter);
    const read = inChapter('tasks').filter((row) => ids.has(row.id as string));
    const groupIds = new Set(read.map((row) => row.group_id).filter(Boolean));
    const seriesIds = new Set(read.map((row) => row.series_id).filter(Boolean));
    const forRead = (table: string) =>
      inChapter(table).filter((row) => ids.has(row.task_id as string));
    const newest = new Map<string, Row>();
    for (const row of forRead('task_extension_requests')) {
      const seen = newest.get(row.task_id as string);
      if (!seen || String(row.created_at) > String(seen.created_at)) {
        newest.set(row.task_id as string, row);
      }
    }
    return {
      subtasks: forRead('task_subtasks'),
      photos: forRead('task_photos'),
      series: inChapter('task_series').filter((row) => seriesIds.has(row.id)),
      groups: inChapter('task_groups').filter((row) => groupIds.has(row.id)),
      copy_states: inChapter('tasks').filter((row) =>
        groupIds.has(row.group_id),
      ),
      claimed_from: inChapter('open_tasks')
        .filter((row) => ids.has(row.claimed_task_id as string))
        .map((row) => ({ id: row.id, claimed_task_id: row.claimed_task_id })),
      extensions: [...newest.values()],
      names: [],
    };
  };

  const build = (table: string) => {
    let rows: Row[] = [...(tables[table] ?? [])];
    let mode: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Row | Row[] | null = null;
    let refused: { code: string; message: string } | null = null;

    const result = () => {
      if (mode === 'insert') {
        const inserted = Array.isArray(payload) ? payload : [payload ?? {}];
        (tables[table] ??= []).push(...inserted);
        return inserted;
      }
      if (mode === 'update') {
        rows.forEach((r) => Object.assign(r, payload ?? {}));
        return rows;
      }
      if (mode === 'delete') {
        tables[table] = (tables[table] ?? []).filter((r) => !rows.includes(r));
        return rows;
      }
      return rows;
    };

    const builder: Record<string, unknown> = {
      select: jest.fn(() => builder),
      insert: jest.fn((v: Row | Row[]) => {
        mode = 'insert';
        payload = v;
        return builder;
      }),
      update: jest.fn((v: Row) => {
        mode = 'update';
        payload = v;
        return builder;
      }),
      upsert: jest.fn((v: Row) => {
        mode = 'insert';
        payload = v;
        return builder;
      }),
      delete: jest.fn(() => {
        mode = 'delete';
        return builder;
      }),
      eq: jest.fn((col: string, val: unknown) => {
        if (val === undefined) {
          refused = {
            code: '22P02',
            message: 'invalid input syntax for type uuid: "undefined"',
          };
        }
        rows = rows.filter((r) => r[col] === val);
        return builder;
      }),
      neq: jest.fn((col: string, val: unknown) => {
        rows = rows.filter((r) => r[col] !== val);
        return builder;
      }),
      // `(A,B)` is how PostgREST writes a list.
      not: jest.fn((col: string, operator: string, val: unknown) => {
        const left =
          operator === 'in' ? String(val).slice(1, -1).split(',') : [val];
        rows = rows.filter((r) => !left.includes(r[col] ?? null));
        return builder;
      }),
      in: jest.fn((col: string, vals: unknown[]) => {
        rows = rows.filter((r) => vals.includes(r[col]));
        return builder;
      }),
      // A seeded row that omits a nullable column holds null in Postgres, so
      // `.is(col, null)` matches it (the guards' `deleted_at` filter, #5043).
      is: jest.fn((col: string, val: unknown) => {
        rows = rows.filter((r) =>
          val === null
            ? r[col] === null || r[col] === undefined
            : r[col] === val,
        );
        return builder;
      }),
      // Range/text operators the repositories use for reporting windows. Not
      // meaningful for tenancy, so they pass rows through untouched.
      lt: jest.fn(() => builder),
      lte: jest.fn(() => builder),
      gt: jest.fn((col: string, val: unknown) => {
        if (col === 'id') rows = rows.filter((r) => String(r.id) > String(val));
        return builder;
      }),
      gte: jest.fn(() => builder),
      or: jest.fn(() => builder),
      ilike: jest.fn(() => builder),
      contains: jest.fn(() => builder),
      overlaps: jest.fn(() => builder),
      order: jest.fn(() => builder),
      // Honours the window, both bounds inclusive, as PostgREST does — and it
      // has to. Paged reads terminate only on an *empty* page (#1628), so a
      // `range` that ignored its offset and re-served the same rows forever
      // would drive a caller into `fetchAllPages`' runaway guard instead of
      // returning. Note this narrows on *seed order*: `order` below is a
      // pass-through, so the mock cannot catch a missing sort tiebreaker.
      range: jest.fn((from: number, to: number) => {
        rows = rows.slice(from, to + 1);
        return builder;
      }),
      limit: jest.fn((n: number) => {
        rows = rows.slice(0, n);
        return builder;
      }),
      single: jest.fn(() => {
        if (refused) return Promise.resolve({ data: null, error: refused });
        const found = result();
        return Promise.resolve(
          found.length === 1
            ? { data: found[0], error: null }
            : {
                data: null,
                error: { code: 'PGRST116', message: 'no rows returned' },
              },
        );
      }),
      maybeSingle: jest.fn(() => {
        if (refused) return Promise.resolve({ data: null, error: refused });
        const found = result();
        return Promise.resolve({ data: found[0] ?? null, error: null });
      }),
      then: (
        resolve: (v: { data: Row[] | null; error: unknown }) => unknown,
        reject?: (e: unknown) => unknown,
      ) =>
        Promise.resolve(
          refused
            ? { data: null, error: refused }
            : { data: result(), error: null },
        ).then(resolve, reject),
    };

    return builder;
  };

  return {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: options.authUser ?? null },
        error: null,
      }),
      getClaims: jest.fn().mockResolvedValue({
        data: options.claims ? { claims: options.claims } : null,
        error: null,
      }),
    },
    from: jest.fn().mockImplementation((table: string) => build(table)),
    // `task_read_details` (#5746) answers from the seeded tables, inside the
    // chapter it is given, like the per-table reads it replaced; every other
    // function answers nothing unless the test gives it an answer.
    rpc: jest.fn((fn: string, args: Record<string, unknown> = {}) =>
      Promise.resolve({
        data:
          (fn === 'task_read_details'
            ? taskReadDetails(args)
            : options.rpcs?.[fn]?.(args)) ?? null,
        error: null,
      }),
    ),
    // The chat push/bridge workers subscribe on bootstrap. They catch and log
    // their own failures, so the app boots either way — this just keeps the
    // suite's output free of two stack traces per `app.init()`.
    channel: jest.fn().mockImplementation(() => {
      const ch: Record<string, unknown> = {
        on: jest.fn(() => ch),
        subscribe: jest.fn(() => ch),
        unsubscribe: jest.fn().mockResolvedValue('ok'),
        send: jest.fn().mockResolvedValue('ok'),
        track: jest.fn().mockResolvedValue('ok'),
      };
      return ch;
    }),
    removeChannel: jest.fn().mockResolvedValue('ok'),
  };
}
