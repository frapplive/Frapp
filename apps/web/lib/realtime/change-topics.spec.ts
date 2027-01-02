// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite-pgvector";
import {
  BID_VOTE_COUNT_EVENT,
  CHANGE_EVENT,
  CHANGE_TOPIC_BUILDERS,
  CHAT_REQUESTS_EVENT,
  bidVoteCountTopic,
  bidVoteTopic,
  changeTopic,
  inboxTopic,
  type ChangeTable,
} from "@repo/chat-core/change-topics";
import { chapterPresenceTopic } from "@repo/hooks/presence-topics";

/**
 * Pins the database → client change-ping contract.
 *
 * The other half is SQL: four trigger functions build these same topics, twelve
 * statement-level triggers fire them (and two and five more the chat inbox's,
 * whose contents `scripts/pglite/tiers/chat-signals.mjs` drives), and `realtime_messages_scoped_select`
 * authorises them by prefix. Drift between the halves does not fail loudly —
 * the channel still joins and still reports `SUBSCRIBED`, it simply never
 * receives anything, which is indistinguishable from "nothing has changed yet".
 * That silent-success failure mode is exactly what left every
 * `postgres_changes` subscription dead in production for months before #867
 * pinned it down, so it gets a test rather than a comment.
 *
 * It checks what the migrations leave IN EFFECT by applying every
 * `supabase/migrations/*.sql`, in order, to an in-process Postgres (PGlite),
 * then reading the catalogs and driving the objects. `20260816140000_realtime_
 * carrier_repair.sql` first wrote these objects and later migrations re-create
 * several (#2593). An earlier version of this test read that one file's text,
 * and a text reader can't keep up with SQL: guards, CASCADE, routine lists,
 * `format()`, block comments and extra permissive policies each slipped past a
 * regex. Postgres resolves all of them itself.
 *
 * PGlite has no `realtime` schema, so {@link SUBSTRATE} stands up the three
 * pieces the contract touches, each with Supabase's own signature:
 * `realtime.messages` (RLS on), `realtime.topic()` (reads the `realtime.topic`
 * setting, as Supabase's does) and `realtime.send()` (records its arguments
 * here instead of broadcasting).
 *
 * If this fails, change the other half to match; do not edit the expectation.
 * On the SQL side that is always a NEW migration, never an edit to a shipped
 * one: `supabase db push` skips a version a hosted database already applied,
 * so the edit never reaches staging or production. This test replays files,
 * not those databases, so it can't see that happen (#2751).
 */

const MIGRATIONS_DIR = join(__dirname, "../../../../supabase/migrations");

/**
 * What a hosted Supabase database has before the first migration, reduced to
 * what the migrations and these checks need. Supabase's four roles must exist
 * before the migrations run, because most of them grant, revoke or create
 * policies only `if exists (select 1 from pg_roles where rolname = …)`, and a
 * statement skipped here is one this test can't see. Attributes follow the
 * local Supabase image, as in the other harness. So do the default
 * privileges: hosted grants every table, sequence and function a migration
 * creates in `public` straight to the three client roles, and a migration
 * revokes what it does not want them to have (#3052).
 * `scripts/pglite/` builds its own, different substrate
 * (`auth.*` stubbed per scenario, its own probe roles) for its own tiers: a
 * migration that needs a new extension or role has to be registered in both.
 */
const SUBSTRATE = `
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql stable
    as $$ select 'authenticated'::text $$;
  create function auth.jwt() returns jsonb language sql stable
    as $$ select '{}'::jsonb $$;
  -- The columns of Auth's own accounts that migrations read.
  create table auth.users (
    id uuid primary key,
    email text,
    encrypted_password text,
    email_confirmed_at timestamptz,
    confirmation_sent_at timestamptz
  );
  -- And of its ways to sign in, which a trigger watches (#6598).
  create table auth.identities (
    id uuid primary key,
    user_id uuid not null,
    provider text not null,
    identity_data jsonb not null
  );
  -- The columns of Auth's own table that migrations read (#6564's
  -- member_devices references it and its functions read these).
  create table auth.sessions (
    id uuid primary key,
    user_id uuid not null,
    created_at timestamptz,
    updated_at timestamptz,
    not_after timestamptz,
    user_agent text,
    oauth_client_id uuid
  );
  create role authenticated nologin;
  create role anon nologin;
  create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin noinherit createrole;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant usage, select, update on sequences to anon, authenticated, service_role;
  alter default privileges in schema public
    grant execute on functions to anon, authenticated, service_role;

  create schema realtime;
  create table realtime.messages (
    id uuid primary key default gen_random_uuid(),
    topic text not null,
    extension text not null default 'broadcast',
    event text,
    payload jsonb,
    private boolean not null default true
  );
  alter table realtime.messages enable row level security;
  grant usage on schema realtime to authenticated, anon;
  grant select, insert on realtime.messages to authenticated, anon;
  create function realtime.topic() returns text language sql stable
    as $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create table realtime.sent (payload jsonb, event text, topic text, private boolean);
  create function realtime.send(
    payload jsonb, event text, topic text, private boolean default true
  ) returns void language sql
    as $$ insert into realtime.sent values (payload, event, topic, private) $$;
`;

async function replayMigrations(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto, pg_trgm, vector } });
  await db.waitReady;
  await db.exec(SUBSTRATE);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
    } catch (error) {
      throw new Error(`${file} did not apply: ${String(error)}`);
    }
  }
  return db;
}

/**
 * Runs `body` in a transaction that is always rolled back, so each check and
 * each drift fixture sees the replayed schema and nothing another one did.
 */
async function rolledBack<T>(db: PGlite, body: () => Promise<T>): Promise<T> {
  await db.exec("begin");
  try {
    return await body();
  } finally {
    await db.exec("rollback");
  }
}

/**
 * Per table: the column each ping is scoped by, and the function the policy
 * authorises that scope with. The scope id mirrors `change-topics.ts`'s notes.
 */
const SCOPES = {
  notifications: {
    column: "user_id",
    authorise: "realtime_can_read_user_scope",
  },
  events: {
    column: "chapter_id",
    authorise: "realtime_can_read_chapter_scope",
  },
  event_attendance: {
    column: "event_id",
    authorise: "realtime_can_read_event_scope",
  },
  members: {
    column: "chapter_id",
    authorise: "realtime_can_read_chapter_scope",
  },
} satisfies Record<ChangeTable, { column: string; authorise: string }>;

const TABLES = Object.keys(SCOPES) as ChangeTable[];

/**
 * The ping function sends one private `change` ping per distinct scope, on
 * the client's topic.
 *
 * Driven, not read: a temp table carrying only the scope column gets the same
 * three statement-level triggers the real tables have, and three rows over two
 * scopes are inserted, updated and deleted, so a function that behaves
 * differently per `tg_op` can't hide behind the insert path. A function that
 * reads another column errors on the missing column (its handler turns that
 * into a warning and no pings); a wrong prefix or event shows in the recorded
 * topic; and `private` must be `true`, because a non-private ping bypasses
 * `realtime.messages` RLS and reaches any client that guessed the topic string.
 */
async function checkPingFunction(db: PGlite, table: ChangeTable) {
  const fn = `public.realtime_notify_${table}()`;
  const exists = await db.query<{ oid: string | null }>(
    `select to_regprocedure($1)::text as oid`,
    [fn],
  );
  expect(exists.rows[0]?.oid, `${fn} exists`).not.toBeNull();

  const [a, b] = [randomUUID(), randomUUID()];
  const column = SCOPES[table].column;
  await db.exec(`
    create temp table ping_probe (${column} uuid);
    create trigger ping_probe_ins after insert on pg_temp.ping_probe
      referencing new table as changed for each statement execute function ${fn};
    create trigger ping_probe_upd after update on pg_temp.ping_probe
      referencing new table as changed for each statement execute function ${fn};
    create trigger ping_probe_del after delete on pg_temp.ping_probe
      referencing old table as changed for each statement execute function ${fn};
  `);
  const expected = [a, b]
    .map((id) => changeTopic(table, id))
    .sort()
    .map((topic) => ({ event: CHANGE_EVENT, topic, private: true }));
  const writes: [string, string, string[]][] = [
    ["insert", `insert into ping_probe values ($1), ($1), ($2)`, [a, b]],
    ["update", `update ping_probe set ${column} = ${column}`, []],
    ["delete", `delete from ping_probe`, []],
  ];
  for (const [op, sql, params] of writes) {
    await db.exec("delete from realtime.sent");
    await db.query(sql, params);
    const sent = await db.query<{
      event: string;
      topic: string;
      private: boolean;
    }>(`select event, topic, private from realtime.sent order by topic`);
    expect(sent.rows, `pings sent on ${op}`).toEqual(expected);
  }
}

const TG = { ROW: 1, BEFORE: 2, INSERT: 4, DELETE: 8, UPDATE: 16, INSTEAD: 64 };
/** The chat inbox's triggers: a message row deleted for good sends nothing. */
const CHAT_TRIGGERS = [
  ["chat_messages", "chat_messages", ["insert", "update"]],
  ["chat_message_actions", "chat_actions", ["insert", "update", "delete"]],
] as const;
const OPS = [
  ["insert", TG.INSERT],
  ["update", TG.UPDATE],
  ["delete", TG.DELETE],
] as const;

/**
 * Every trigger that runs a ping function, in any schema, under any name: for
 * each table exactly one AFTER, STATEMENT-level, enabled trigger per insert,
 * update and delete, reading the transition table the function expects.
 *
 * Per-row turns one bulk write (markAutoAbsent inserts a row per member) into
 * N subtransactions, N broadcast frames on one topic, and 2N client
 * invalidations that each cancel the in-flight refetch. Statement level with
 * `select distinct` collapses it to one ping per scope. A second trigger on the
 * same op would double every ping, and a disabled one, or one with a `WHEN`
 * condition, silences it.
 */
async function checkPingTriggers(db: PGlite) {
  const { rows } = await db.query<{
    table_schema: string;
    table_name: string;
    fn_schema: string;
    fn_name: string;
    tgtype: number;
    tgenabled: string;
    unconditional: boolean;
    oldtable: string | null;
    newtable: string | null;
  }>(`
    select tn.nspname as table_schema, c.relname as table_name,
           pn.nspname as fn_schema, p.proname as fn_name,
           t.tgtype, t.tgenabled, t.tgqual is null as unconditional,
           t.tgoldtable as oldtable, t.tgnewtable as newtable
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace tn on tn.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace pn on pn.oid = p.pronamespace
    where not t.tgisinternal and p.proname like 'realtime\\_notify\\_%'
  `);
  const found = rows
    .map((r) => {
      const ops = OPS.filter(([, bit]) => r.tgtype & bit).map(([op]) => op);
      const shape = [
        r.tgtype & TG.ROW ? "row" : "statement",
        r.tgtype & (TG.BEFORE | TG.INSTEAD) ? "before" : "after",
        r.tgenabled === "O" || r.tgenabled === "A" ? "enabled" : "disabled",
        r.unconditional ? "always" : "when",
        r.newtable
          ? `new:${r.newtable}`
          : r.oldtable
            ? `old:${r.oldtable}`
            : "no-table",
      ].join(" ");
      return `${r.table_schema}.${r.table_name} ${ops.join("|")} → ${r.fn_schema}.${r.fn_name} (${shape})`;
    })
    .sort();
  const expected = [
    ...TABLES.map((table) => [table, table, OPS.map(([op]) => op)] as const),
    ...CHAT_TRIGGERS,
  ];
  expect(found).toEqual(
    expected
      .flatMap(([table, fn, ops]) =>
        ops.map(
          (op) =>
            `public.${table} ${op} → public.realtime_notify_${fn} (statement after enabled always ${op === "delete" ? "old" : "new"}:changed)`,
        ),
      )
      .sort(),
  );
}

/**
 * Every topic family `realtime_messages_scoped_select` admits, with the scope
 * function its arm must ask. The three change-ping families come from
 * `change-topics.ts`; the other two share the policy, so an arm broken there
 * breaks it for all. Directory presence is `@repo/hooks/presence-topics`; the chat topic
 * is built inline in `packages/chat-core/src/realtime-manager.ts`.
 *
 * `writes` is the client extensions `realtime_messages_scoped_insert` must
 * admit, through the same scope check: none on a change-ping topic, which
 * only the database's triggers send; `track()` on Directory presence; and
 * `track()` plus the typing broadcast on a chat channel.
 *
 * `seesPresence` is the scope function for reading who is there, where it isn't
 * `authorise`: a chat between chapters never tells a client who has it open.
 */
const TOPIC_FAMILIES: {
  label: string;
  topic: (id: string) => string;
  authorise: string;
  seesPresence?: string;
  writes: string[];
}[] = [
  ...TABLES.map((table) => ({
    label: table,
    topic: (id: string) => changeTopic(table, id),
    authorise: SCOPES[table].authorise,
    writes: [],
  })),
  {
    label: "chat inbox",
    topic: inboxTopic,
    authorise: "realtime_can_read_user_scope",
    writes: [],
  },
  {
    label: "Directory presence",
    topic: chapterPresenceTopic,
    authorise: "realtime_can_read_chapter_scope",
    writes: ["presence"],
  },
  {
    label: "bid vote",
    topic: bidVoteTopic,
    authorise: "realtime_can_read_chapter_scope",
    writes: [],
  },
  {
    label: "bid vote count",
    topic: bidVoteCountTopic,
    authorise: "realtime_can_read_bid_vote_scope",
    writes: [],
  },
  {
    label: "chat channel",
    topic: (id: string) => `chat:channel:${id}`,
    authorise: "can_read_chat_channel",
    seesPresence: "can_see_chat_presence",
    writes: ["presence", "broadcast"],
  },
];

/**
 * `realtime.messages` lets a signed-in client read a topic, and make the
 * writes its family allows, exactly when that family's scope function says so,
 * called with the id parsed from the topic. Everything else is denied: other
 * topics, other extensions, every `anon` read and write, and any client write
 * to a change-ping topic, which only the database's own triggers send.
 *
 * Driven, not read. The scope functions are swapped (inside the rolled-back
 * transaction) for stand-ins that log their call and return a chosen answer,
 * and non-owner members of `authenticated` and `anon` read one row per topic.
 * So a policy that grants a family without asking (`then true`, `or true`, an
 * earlier catch-all arm, `else true`, a second permissive policy, one for
 * `anon`), asks the wrong function, or reads the id from the wrong offset
 * (`substring(... from N)` is 1-indexed: the cast then raises on every
 * subscribe) fails here. What the real scope functions decide is theirs to pin,
 * not this contract's (#2755).
 */
async function checkChangePolicy(db: PGlite) {
  const reads = await db.query<{
    policyname: string;
    cmd: string;
    roles: string[];
  }>(
    `select policyname, cmd, roles from pg_policies
     where schemaname = 'realtime' and tablename = 'messages'
       and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')`,
  );
  expect(
    reads.rows,
    "the only permissive read policy on realtime.messages",
  ).toEqual([
    {
      policyname: "realtime_messages_scoped_select",
      cmd: "SELECT",
      roles: ["authenticated"],
    },
  ]);

  const stubs = new Map<string, string>();
  for (const authorise of TOPIC_FAMILIES.flatMap((family) => [
    family.authorise,
    family.seesPresence ?? family.authorise,
  ])) {
    const arg = await db.query<{ name: string }>(
      `select (proargnames)[1] as name from pg_proc
       where oid = to_regprocedure('public.' || $1 || '(uuid)')`,
      [authorise],
    );
    expect(arg.rows[0]?.name, `public.${authorise}(uuid) exists`).toBeTruthy();
    stubs.set(authorise, arg.rows[0]?.name as string);
  }
  await db.exec(`
    create temp table scope_calls (fn text, id uuid);
    create role signed_in_probe nologin;
    grant authenticated to signed_in_probe;
    create role anon_probe nologin;
    grant anon to anon_probe;
    insert into realtime.messages (topic) values ('any');
    ${[...stubs]
      .map(
        ([fn, arg]) => `
    create or replace function public.${fn}(${arg} uuid) returns boolean
      language sql volatile security definer set search_path = pg_catalog, pg_temp
      as $$ insert into pg_temp.scope_calls values ('${fn}', ${arg})
            returning current_setting('test.scope_answer')::boolean $$;`,
      )
      .join("\n")}
  `);

  type Outcome =
    | { visible: number | undefined; calls: { fn: string; id: string }[] }
    | { wrote: false }
    | { wrote: true; calls: { fn: string; id: string }[] }
    | { error: string };
  /** Runs `probe` as `role` under `topic`, and reports what it saw or did. */
  const as = async (
    role: "signed_in_probe" | "anon_probe",
    topic: string,
    answer: boolean,
    probe: "read" | "read presence" | "broadcast" | "presence",
  ): Promise<Outcome> => {
    await db.exec("savepoint probe; delete from scope_calls");
    try {
      await db.query(`select set_config('realtime.topic', $1, true)`, [topic]);
      await db.query(`select set_config('test.scope_answer', $1, true)`, [
        String(answer),
      ]);
      if (probe === "read presence") {
        await db.exec(`update realtime.messages set extension = 'presence'`);
      }
      await db.exec(`set local role ${role}`);
      if (probe === "broadcast" || probe === "presence") {
        try {
          await db.query(
            `insert into realtime.messages (topic, extension) values ($1, $2)`,
            [topic, probe],
          );
          await db.exec("reset role");
          const calls = await db.query<{ fn: string; id: string }>(
            `select fn, id::text from scope_calls`,
          );
          return { wrote: true, calls: calls.rows };
        } catch (error) {
          if (/row-level security/.test(String(error))) return { wrote: false };
          throw error;
        }
      }
      const seen = await db.query<{ n: number }>(
        `select count(*)::int as n from realtime.messages`,
      );
      await db.exec("reset role");
      const calls = await db.query<{ fn: string; id: string }>(
        `select fn, id::text from scope_calls`,
      );
      return { visible: seen.rows[0]?.n, calls: calls.rows };
    } catch (error) {
      return { error: String(error) };
    } finally {
      await db.exec("rollback to savepoint probe; reset role");
    }
  };
  const denied = { visible: 0, calls: [] };

  for (const family of TOPIC_FAMILIES) {
    const id = randomUUID();
    const topic = family.topic(id);
    const call = [{ fn: family.authorise, id }];
    expect(
      await as("signed_in_probe", topic, true, "read"),
      `${topic} when its scope allows`,
    ).toEqual({ visible: 1, calls: call });
    expect(
      await as("signed_in_probe", topic, false, "read"),
      `${topic} when its scope denies`,
    ).toEqual({ visible: 0, calls: call });
    expect(
      await as("anon_probe", topic, true, "read"),
      `${topic} for anon`,
    ).toEqual(denied);
    const presenceCall = [{ fn: family.seesPresence ?? family.authorise, id }];
    expect(
      await as("signed_in_probe", topic, true, "read presence"),
      `who is on ${topic} when its scope allows`,
    ).toEqual({ visible: 1, calls: presenceCall });
    expect(
      await as("signed_in_probe", topic, false, "read presence"),
      `who is on ${topic} when its scope denies`,
    ).toEqual({ visible: 0, calls: presenceCall });
    const prefix = family.topic("");
    for (const other of [
      `${prefix}not-a-uuid`,
      `${topic}x`,
      `x${topic}`,
      prefix,
    ]) {
      expect(
        await as("signed_in_probe", other, true, "read"),
        `${other} is not a ${family.label} topic`,
      ).toEqual(denied);
    }
    // Writes. A refused write rolls back the scope calls its check made, so
    // only an admitted one reports them; the admitted cases are also the
    // control that a `wrote: false` isn't the harness refusing every write.
    for (const extension of ["presence", "broadcast"] as const) {
      const admitted = family.writes.includes(extension);
      expect(
        await as("signed_in_probe", topic, true, extension),
        `a client ${extension} on ${topic} when its scope allows`,
      ).toEqual(admitted ? { wrote: true, calls: call } : { wrote: false });
      expect(
        await as("signed_in_probe", topic, false, extension),
        `a client ${extension} on ${topic} when its scope denies`,
      ).toEqual({ wrote: false });
      expect(
        await as("anon_probe", topic, true, extension),
        `an anon ${extension} on ${topic}`,
      ).toEqual({ wrote: false });
    }
  }
  expect(
    await as("signed_in_probe", `unknown:${randomUUID()}`, true, "read"),
  ).toEqual(denied);
}

/**
 * A running bid vote sends `count` to the vote's own topic for a first answer
 * on a name, with how many have voted and nothing else, no signal for a changed
 * answer, and an empty `change` to the chapter when a name closes. Driven on
 * one open name with two voters, with the foreign keys to chapters, prospects
 * and members off.
 */
async function checkBidVoteSignals(db: PGlite) {
  const [chapter, vote, name, candidate, first, second] = Array.from(
    { length: 6 },
    () => randomUUID(),
  ) as [string, string, string, string, string, string];
  await db.exec("set local session_replication_role = replica");
  await db.query(
    `insert into public.rush_bid_votes (id, chapter_id, mode) values ($1, $2, 'room')`,
    [vote, chapter],
  );
  await db.query(
    `insert into public.rush_bid_vote_names
       (id, vote_id, chapter_id, candidate_id, position, round, status, opened_at,
        eligible, quorum_needed, pass_percent, can_abstain, names_seen_by)
     values ($1, $2, $3, $4, 1, 2, 'open', now(), 2, 1, 67, true, 'nobody')`,
    [name, vote, chapter, candidate],
  );
  await db.query(
    `insert into public.rush_bid_vote_voters (name_id, user_id) values ($1, $2), ($1, $3)`,
    [name, first, second],
  );
  const after = async (sql: string, params: unknown[]) => {
    await db.exec("delete from realtime.sent");
    const answer = await db.query<{ ok: boolean }>(
      `select (${sql} ->> 'ok')::boolean as ok`,
      params,
    );
    expect(answer.rows, sql).toEqual([{ ok: true }]);
    return (await db.query(`select * from realtime.sent`)).rows;
  };
  const cast = (user: string, answer: string) =>
    after(`public.cast_rush_bid_vote($1, $2, $3, $4)`, [
      chapter,
      name,
      user,
      answer,
    ]);
  const count = (voted: number) => [
    {
      payload: { name_id: name, round: 2, voted },
      event: BID_VOTE_COUNT_EVENT,
      topic: bidVoteCountTopic(vote),
      private: true,
    },
  ];
  expect(await cast(first, "yes"), "a first answer").toEqual(count(1));
  expect(await cast(first, "no"), "a changed answer").toEqual([]);
  expect(await cast(second, "abstain"), "another first answer").toEqual(
    count(2),
  );
  expect(
    await after(`public.close_rush_bid_vote($1, null, $2)`, [chapter, name]),
    "the name closed",
  ).toEqual([
    {
      payload: {},
      event: CHANGE_EVENT,
      topic: bidVoteTopic(chapter),
      private: true,
    },
  ]);
}

/**
 * Chat is the opposite case: its subscriber consumes `payload.new`, so its two
 * tables need real replication plus a row-level policy, not a ping.
 * `chapter_audit_log` was the sixth dead subscription, and the only one outside
 * the browser: `ChatBridgeWorkerService` subscribes to its INSERTs with the
 * service-role client, which bypasses RLS, so publication membership is the
 * entire fix. Who may read a chat row is `check:pglite-migrations`' enforcement
 * tier's to prove; here it is only that one policy, gated on
 * `can_read_chat_message`, is the whole read path.
 */
const PUBLISHED_TABLES = [
  "chat_message_actions",
  "chat_messages",
  "chapter_audit_log",
];

async function checkPublication(db: PGlite) {
  // Whole rows, every change: a row filter or a column list would starve
  // `payload.new` (or the worker's INSERTs) as silently as dropping the table.
  const tables = await db.query<{
    name: string;
    rowfilter: string | null;
    partial: boolean;
  }>(
    `select pt.schemaname || '.' || pt.tablename as name, pt.rowfilter,
            pt.attnames <> array(
              select a.attname from pg_attribute a
              where a.attrelid = format('%I.%I', pt.schemaname, pt.tablename)::regclass
                and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
              order by a.attnum
            )::name[] as partial
     from pg_publication_tables pt
     where pt.pubname = 'supabase_realtime'`,
  );
  expect(tables.rows).toEqual(
    expect.arrayContaining(
      PUBLISHED_TABLES.map((t) => ({
        name: `public.${t}`,
        rowfilter: null,
        partial: false,
      })),
    ),
  );
  const publishes = await db.query(
    `select pubinsert, pubupdate, pubdelete from pg_publication
     where pubname = 'supabase_realtime'`,
  );
  expect(publishes.rows).toEqual([
    { pubinsert: true, pubupdate: true, pubdelete: true },
  ]);

  const reads = await db.query<{ policyname: string; qual: string }>(
    `select policyname, qual from pg_policies
     where schemaname = 'public' and tablename = 'chat_messages'
       and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')`,
  );
  expect(reads.rows.map((r) => r.policyname)).toEqual(["chat_messages_select"]);
  expect(reads.rows[0]?.qual).toContain("can_read_chat_message(id)");
  expect(reads.rows[0]?.qual).not.toMatch(/\bOR\b/i);
}

let db: PGlite;

beforeAll(async () => {
  db = await replayMigrations();
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("change-ping topic contract", () => {
  test("topic strings are exactly what the client expects", () => {
    expect(changeTopic("notifications", "u1")).toBe("notif:u1");
    expect(changeTopic("events", "c1")).toBe("events:c1");
    expect(changeTopic("event_attendance", "e1")).toBe("attendance:e1");
    expect(changeTopic("members", "c1")).toBe("house:c1");
  });

  test("the event name is `change`", () => {
    expect(CHANGE_EVENT).toBe("change");
  });

  test("a bid vote's topics and count event", () => {
    expect(bidVoteTopic("c1")).toBe("bid-vote:c1");
    expect(bidVoteCountTopic("v1")).toBe("bid-vote-count:v1");
    expect(BID_VOTE_COUNT_EVENT).toBe("count");
  });

  test("every table has exactly one builder and no extras creep in", () => {
    expect(Object.keys(CHANGE_TOPIC_BUILDERS).sort()).toEqual([
      "event_attendance",
      "events",
      "members",
      "notifications",
    ]);
    expect([...TABLES].sort()).toEqual(
      Object.keys(CHANGE_TOPIC_BUILDERS).sort(),
    );
  });

  describe("the migrations, applied, build the same topics", () => {
    test.each(TABLES)(
      "%s: its ping function sends one private `change` ping per scope, on the client's topic",
      (table) => rolledBack(db, () => checkPingFunction(db, table)),
    );

    test("the ping triggers are the twelve enabled statement-level ones and no others", () =>
      rolledBack(db, () => checkPingTriggers(db)));

    test("the RLS policy admits each change topic only through its own scope check", () =>
      rolledBack(db, () => checkChangePolicy(db)));

    test("a bid vote tells its own topic how many have voted, and never how", () =>
      rolledBack(db, () => checkBidVoteSignals(db)));

    test("a changed request tells each inbox its list is out of date, and nothing else", () =>
      rolledBack(db, async () => {
        const [one, other] = [randomUUID(), randomUUID()].sort();
        await db.exec("delete from realtime.sent");
        await db.query("select public.signal_shared_requests($1)", [
          [one, other],
        ]);
        expect(
          (await db.query("select * from realtime.sent order by topic")).rows,
        ).toEqual(
          [one!, other!].map((id) => ({
            payload: {},
            event: CHAT_REQUESTS_EVENT,
            topic: inboxTopic(id),
            private: true,
          })),
        );
      }));

    test("chat and the audit log are published, and chat rows stay RLS-gated", () =>
      rolledBack(db, () => checkPublication(db)));
  });

  /**
   * Each case applies one more migration that breaks one side of the contract
   * and proves a check above fails on it, with an assertion rather than an
   * error, so a fixture that merely broke the SQL can't pass for one.
   */
  describe("a later migration that drifts fails the check", () => {
    const fails = async (fixture: string, check: () => Promise<void>) =>
      rolledBack(db, async () => {
        await db.exec(fixture);
        const error: unknown = await check().then(
          () => null,
          (e: unknown) => e,
        );
        expect(error, "the check passed on drifted SQL").not.toBeNull();
        expect((error as Error).name).toBe("AssertionError");
      });

    /** Replaces text that must be there, so a fixture can't pass vacuously. */
    const swap = (text: string, from: string | RegExp, to: string) => {
      const next = text.replace(from, to);
      expect(next, `fixture edit ${String(from)} matched nothing`).not.toBe(
        text,
      );
      return next;
    };
    const eventsFn = async () =>
      (
        await db.query<{ def: string }>(
          `select pg_get_functiondef('public.realtime_notify_events()'::regprocedure) as def`,
        )
      ).rows[0]?.def as string;
    const changePolicyQual = async () =>
      (
        await db.query<{ qual: string }>(
          `select qual from pg_policies where schemaname = 'realtime'
           and policyname = 'realtime_messages_scoped_select'`,
        )
      ).rows[0]?.qual as string;
    const insertPolicyCheck = async () =>
      (
        await db.query<{ check: string }>(
          `select with_check as check from pg_policies where schemaname = 'realtime'
           and policyname = 'realtime_messages_scoped_insert'`,
        )
      ).rows[0]?.check as string;
    const recreateInsertPolicy = (check: string) => `
      drop policy "realtime_messages_scoped_insert" on realtime.messages;
      create policy "realtime_messages_scoped_insert" on realtime.messages
        for insert to authenticated with check (${check});`;
    const recreatePolicy = (qual: string) => `
      drop policy "realtime_messages_scoped_select" on realtime.messages;
      create policy "realtime_messages_scoped_select" on realtime.messages
        for select to authenticated using (${qual});`;

    test.each([
      [
        "scopes by another column",
        "select distinct chapter_id",
        "select distinct user_id",
      ],
      ["renames the topic prefix", "'events:'", "'event:'"],
      ["sends the ping non-private", /,\s*true(\s*\))/, ", false$1"],
      [
        "skips deletes",
        /\bbegin\b/,
        "begin if tg_op = 'DELETE' then return null; end if;",
      ],
      [
        "uses another prefix off the insert path",
        "'events:'",
        "case when tg_op = 'INSERT' then 'events:' else 'event:' end",
      ],
    ] as const)("a ping function that %s", async (_case, from, to) => {
      const fixture = swap(await eventsFn(), from, to);
      await fails(fixture, () => checkPingFunction(db, "events"));
    });

    test.each([
      [
        "drops a ping function with CASCADE, in a routine list",
        "drop routine if exists public.realtime_notify_events(), public.realtime_notify_notifications() cascade;",
      ],
      [
        "adds a per-row trigger with an unqualified target",
        `create trigger events_row_ping after insert on public.events
           for each row execute function realtime_notify_events();`,
      ],
      [
        "adds a quoted-name constraint trigger",
        `create constraint trigger "events_row_ping" after insert on public.events
           for each row execute function public.realtime_notify_events();`,
      ],
      [
        "disables every trigger on a table among other actions",
        "alter table public.events add column zz_probe int, disable trigger all;",
      ],
      [
        "re-creates the triggers per-row in a format() loop",
        `do $$ declare t text; begin
           foreach t in array array['notifications', 'events', 'event_attendance'] loop
             execute format('drop trigger if exists %I on public.%I', 'realtime_notify_' || t || '_ins', t);
             execute format('create trigger %I after insert on public.%I for each row execute function public.%I()',
                            'realtime_notify_' || t || '_ins', t, 'realtime_notify_' || t);
           end loop;
         end $$;`,
      ],
      [
        "re-creates one with a WHEN condition that never holds",
        `drop trigger realtime_notify_events_ins on public.events;
         create trigger realtime_notify_events_ins after insert on public.events
           referencing new table as changed for each statement when (false)
           execute function public.realtime_notify_events();`,
      ],
    ])("a migration that %s", (_case, fixture) =>
      fails(fixture, () => checkPingTriggers(db)),
    );

    test.each([
      ["reads the id from the wrong offset", "FROM 12)", "FROM 11)"],
      [
        "asks another table's scope function",
        "THEN realtime_can_read_user_scope(",
        "THEN realtime_can_read_chapter_scope(",
      ],
      [
        "widens an arm with `or true`",
        /(THEN realtime_can_read_chapter_scope\(\(SUBSTRING\(realtime\.topic\(\) FROM 8\)\)::uuid\))/,
        "$1 OR true",
      ],
      [
        "lets every topic through on the fallthrough",
        /ELSE false/,
        "ELSE true",
      ],
      [
        "puts a catch-all arm first",
        /CASE\s+WHEN/,
        "CASE WHEN (realtime.topic() ~* '^events:') THEN true WHEN",
      ],
      ["reads a presence id from the wrong offset", "FROM 18)", "FROM 17)"],
      [
        "lets the whole chapter hear how many have voted",
        "THEN realtime_can_read_bid_vote_scope(",
        "THEN realtime_can_read_chapter_scope(",
      ],
      [
        "tells everyone in a chat who has it open",
        "THEN can_see_chat_presence(",
        "THEN can_read_chat_channel(",
      ],
      [
        "admits every chat channel",
        /CASE\s+WHEN/,
        "CASE WHEN (realtime.topic() ~* '^chat:channel:') THEN true WHEN",
      ],
    ])("a change-ping policy that %s", async (_case, from, to) => {
      const fixture = recreatePolicy(swap(await changePolicyQual(), from, to));
      await fails(fixture, () => checkChangePolicy(db));
    });

    test.each([
      [
        "adds a second permissive read policy",
        `create policy "realtime_debug" on realtime.messages
           for select to authenticated using (realtime.topic() like 'events:%');`,
      ],
      [
        "drops the change-ping policy",
        `drop policy "realtime_messages_scoped_select" on realtime.messages;`,
      ],
      [
        "re-creates the policy for every command, so it also admits writes",
        async () => `
          drop policy "realtime_messages_scoped_select" on realtime.messages;
          create policy "realtime_messages_scoped_select" on realtime.messages
            for all to authenticated using (${await changePolicyQual()});`,
      ],
      [
        "narrows the chat write arm so typing broadcasts are refused",
        async () =>
          recreateInsertPolicy(
            swap(
              await insertPolicyCheck(),
              /ARRAY\['presence'::text, 'broadcast'::text\]/,
              "ARRAY['presence'::text]",
            ),
          ),
      ],
      [
        "asks another scope function for Directory presence writes",
        async () =>
          recreateInsertPolicy(
            swap(
              await insertPolicyCheck(),
              "THEN realtime_can_read_chapter_scope(",
              "THEN realtime_can_read_user_scope(",
            ),
          ),
      ],
      [
        "adds an anon write policy behind the usual role guard",
        `do $x$ begin
           if exists (select 1 from pg_roles where rolname = 'anon') then
             execute 'create policy "anon_write" on realtime.messages for insert to anon with check (true)';
           end if;
         end $x$;`,
      ],
      [
        "adds an anon read policy behind the usual role guard",
        `do $x$ begin
           if exists (select 1 from pg_roles where rolname = 'anon') then
             execute 'create policy "anon_read" on realtime.messages for select to anon using (true)';
           end if;
         end $x$;`,
      ],
    ])("a migration that %s", async (_case, fixture) =>
      fails(typeof fixture === "string" ? fixture : await fixture(), () =>
        checkChangePolicy(db),
      ),
    );

    test.each([
      [
        "drops a table from a list, in dynamic SQL",
        `do $$ begin
           execute 'alter publication supabase_realtime drop table public.chat_message_actions, public.chapter_audit_log';
         end $$;`,
      ],
      [
        "replaces the whole list",
        "alter publication supabase_realtime set table public.chat_messages;",
      ],
      [
        "stops publishing deletes",
        "alter publication supabase_realtime set (publish = 'insert, update');",
      ],
      [
        "publishes a table behind a row filter",
        `alter publication supabase_realtime drop table public.chat_messages;
         alter publication supabase_realtime add table public.chat_messages where (false);`,
      ],
      [
        "publishes only some columns",
        `alter publication supabase_realtime drop table public.chapter_audit_log;
         alter publication supabase_realtime add table public.chapter_audit_log (id);`,
      ],
      [
        "adds a second permissive chat read policy",
        `create policy "chat_open" on public.chat_messages
           for select to authenticated using (true);`,
      ],
    ])("a migration that %s", (_case, fixture) =>
      fails(fixture, () => checkPublication(db)),
    );
  });
});
