import { db, miss } from "../harness.mjs";
import { COLUMNS_SQL, mayRead } from "../../console-reader-rule.mjs";

// ─── Functional: console_reader (20261212003802, #7764) ──────────────────────
//
// The role the developer console's `staging_query` tool reads staging as. It
// checks:
//
//   - every column the role may read passes `scripts/console-reader-rule.mjs`,
//     so a hand-written grant cannot slip a name or a text column in;
//   - it holds no table-level privilege, and nothing on a view, a sequence or
//     a function in `public`: column grants only;
//   - it cannot log in, is no superuser, makes no roles, and its sessions are
//     read-only with a 5 s limit (the role's settings; a session that logs in
//     takes them, which `set role` here does not, so they are read off the
//     catalog);
//   - as the role: counts and status reads work, a private column, a write
//     and the auth schema are refused.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: console_reader (20261212003802) ===");
{
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  /** Runs `sql` as console_reader in a savepoint: its rows, or the error's first line. */
  const asReader = async (sql) => {
    await db.exec("savepoint as_reader");
    try {
      await db.exec("set local role console_reader");
      const found = (await db.query(sql)).rows;
      await db.exec("reset role; release savepoint as_reader");
      return { rows: found, error: null };
    } catch (e) {
      await db.exec(
        "rollback to savepoint as_reader; release savepoint as_reader",
      );
      return { rows: null, error: String(e?.message ?? e).split("\n")[0] };
    }
  };

  try {
    await db.exec("begin");

    const [role] = await rows(
      `select rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolinherit, rolbypassrls, rolconfig
         from pg_roles where rolname = 'console_reader'`,
    );
    check(
      "the role exists, cannot log in, is no superuser and makes no roles or databases",
      role !== undefined &&
        !role.rolcanlogin &&
        !role.rolsuper &&
        !role.rolcreaterole &&
        !role.rolcreatedb &&
        !role.rolinherit,
      { role },
    );
    const config = role?.rolconfig ?? [];
    check(
      "its sessions are read-only by default, with a 5 s statement limit",
      config.includes("default_transaction_read_only=on") &&
        config.includes("statement_timeout=5s"),
      { config },
    );
    const member = await rows(
      `select r.rolname from pg_auth_members m join pg_roles r on r.oid = m.roleid
        where m.member = (select oid from pg_roles where rolname = 'console_reader')`,
    );
    check("it is a member of no other role", member.length === 0, { member });

    const columns = await rows(COLUMNS_SQL);
    const held = new Set(
      (
        await rows(
          `select a.attrelid::regclass::text as rel, a.attname
             from pg_attribute a join pg_class c on c.oid = a.attrelid
            where c.relnamespace = 'public'::regnamespace and a.attnum > 0 and not a.attisdropped
              and has_column_privilege('console_reader', a.attrelid, a.attnum, 'select')
              and not has_table_privilege('public', a.attrelid, 'select')`,
        )
      ).map((r) => `${r.rel.replace(/^public\./, "")}.${r.attname}`),
    );
    const outsideRule = columns.filter(
      (c) => held.has(`${c.table_name}.${c.column_name}`) && !mayRead(c),
    );
    check(
      "every column it may read passes the rule (no name, email, text or jsonb)",
      held.size > 0 && outsideRule.length === 0,
      {
        outsideRule: outsideRule
          .map((c) => `${c.table_name}.${c.column_name} (${c.data_type})`)
          .slice(0, 20),
      },
    );
    const knownColumns = new Set(
      columns.map((c) => `${c.table_name}.${c.column_name}`),
    );
    const notATable = [...held].filter((name) => !knownColumns.has(name));
    check(
      "it reads columns of tables only, never of a view",
      notATable.length === 0,
      { notATable: notATable.slice(0, 20) },
    );

    const tableLevel = await rows(
      `select c.relname, p.privilege_type
         from pg_class c
         cross join lateral aclexplode(c.relacl) p
        where c.relnamespace = 'public'::regnamespace
          and p.grantee = (select oid from pg_roles where rolname = 'console_reader')`,
    );
    check(
      "it holds no table-, view- or sequence-level privilege in public",
      tableLevel.length === 0,
      { tableLevel: tableLevel.slice(0, 20) },
    );
    const columnWrites = await rows(
      `select a.attrelid::regclass::text as rel, a.attname
         from pg_attribute a join pg_class c on c.oid = a.attrelid
        where c.relnamespace = 'public'::regnamespace and a.attnum > 0
          and (has_column_privilege('console_reader', a.attrelid, a.attnum, 'insert')
            or has_column_privilege('console_reader', a.attrelid, a.attnum, 'update'))
          and not has_table_privilege('public', a.attrelid, 'insert')`,
    );
    check("it may write no column", columnWrites.length === 0, {
      columnWrites: columnWrites.slice(0, 10),
    });
    const functions = await rows(
      `select p.oid::regprocedure::text as fn
         from pg_proc p cross join lateral aclexplode(p.proacl) a
        where p.pronamespace = 'public'::regnamespace
          and a.grantee = (select oid from pg_roles where rolname = 'console_reader')`,
    );
    check("it is granted no function in public", functions.length === 0, {
      functions: functions.slice(0, 10),
    });

    const counted = await asReader("select count(*)::int as n from users");
    check(
      "as the role: a count reads",
      counted.error === null && typeof counted.rows?.[0]?.n === "number",
      counted,
    );
    const statuses = await asReader(
      "select status, count(*) from event_attendance group by status",
    );
    check(
      "as the role: a status column reads",
      statuses.error === null,
      statuses,
    );
    for (const [label, sql] of [
      ["users.email", "select email from users limit 1"],
      ["users.display_name", "select display_name from users limit 1"],
      ["chat_messages.content", "select content from chat_messages limit 1"],
      ["select * from users", "select * from users limit 1"],
      [
        "user_settings.custom_status",
        "select custom_status from user_settings limit 1",
      ],
      [
        "birthday_posts (members' birthdays)",
        "select count(*) from birthday_posts",
      ],
      [
        "chapter_documents.document_type (typed names)",
        "select document_type from chapter_documents limit 1",
      ],
      ["invites.role (a role's name)", "select role from invites limit 1"],
    ]) {
      const read = await asReader(sql);
      check(
        `as the role: ${label} is refused`,
        /permission denied/.test(read.error ?? ""),
        read,
      );
    }
    for (const [label, sql] of [
      [
        "insert",
        "insert into chapters (id) values (gen_random_uuid()) returning id",
      ],
      ["update", "update users set graduation_year = 1 returning id"],
      ["delete", "delete from users returning id"],
      [
        "a data-modifying CTE",
        "with gone as (delete from users returning id) select count(*) from gone",
      ],
    ]) {
      const write = await asReader(sql);
      check(
        `as the role: ${label} is refused`,
        /permission denied/.test(write.error ?? ""),
        write,
      );
    }
    const auth = await asReader("select id from auth.users limit 1");
    check(
      "as the role: auth.users is refused",
      /permission denied/.test(auth.error ?? ""),
      auth,
    );

    // The query statistics (20261213234541, #7513): two functions in a schema of
    // their own, executable by console_reader and by nobody through PUBLIC.
    const statsFunctions = await rows(
      `select p.oid::regprocedure::text as fn, p.prosecdef,
              has_function_privilege('console_reader', p.oid, 'execute') as reader,
              -- A NULL ACL is the default, EXECUTE for PUBLIC: read it as that.
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as everyone
         from pg_proc p
        where p.pronamespace = 'console_reader'::regnamespace
        order by 1`,
    );
    // Beta Watch's two (20261214165014, #7943) beside them: four in all.
    check(
      "the console_reader functions are four security definer functions only console_reader may run",
      statsFunctions.length === 4 &&
        statsFunctions.every((f) => f.prosecdef && f.reader && !f.everyone),
      { statsFunctions },
    );
    // The Dev Discussion read takes a moment and nothing else: no argument can point it at another channel or chapter.
    const devSignature = statsFunctions.find((f) => f.fn.startsWith("console_reader.dev_channel_messages"));
    check(
      "the Dev Discussion read takes only a time, so no caller can name another channel",
      devSignature?.fn === "console_reader.dev_channel_messages(timestamp with time zone)",
      { devSignature },
    );
    const devRead = await asReader(
      "select * from console_reader.dev_channel_messages(now() - interval '1 day')",
    );
    // Seeded inside this rolled-back transaction: the team's chapter and Dev Discussion channel (the ids the function
    // fixes), a member and an outsider, and another channel of the same chapter. Only the member's live message in
    // that one channel comes back, with the author's first name.
    const TEAM = "dea81f09-3755-4870-8a9b-558762105106";
    const DEV = "19656f4e-b76c-49d8-a3be-c84c41489b0c";
    const OTHER = "c0c0c0c0-0000-4000-8000-0000000000aa";
    const MEMBER = "c0c0c0c0-0000-4000-8000-0000000000b1";
    const OUTSIDER = "c0c0c0c0-0000-4000-8000-0000000000b2";
    await db.exec(`
      insert into chapters (id, name, university) values ('${TEAM}', 'Team', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${MEMBER}', gen_random_uuid(), 'dev-member@example.com', 'Pat Member'),
        ('${OUTSIDER}', gen_random_uuid(), 'dev-outsider@example.com', 'Out Sider');
      insert into members (user_id, chapter_id) values ('${MEMBER}', '${TEAM}');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${DEV}', '${TEAM}', 'dev-discussion', 'PUBLIC', '{}'::uuid[]),
        ('${OTHER}', '${TEAM}', 'general', 'PUBLIC', '{}'::uuid[]);
      insert into chat_messages (channel_id, sender_id, content, metadata, is_deleted, created_at) values
        ('${DEV}', '${MEMBER}', 'dev idea', '{}', false, now() - interval '1 hour'),
        ('${DEV}', '${MEMBER}', 'deleted idea', '{}', true, now() - interval '1 hour'),
        ('${DEV}', '${MEMBER}', 'too old', '{}', false, now() - interval '3 days'),
        ('${DEV}', '${OUTSIDER}', 'not a member', '{}', false, now() - interval '1 hour'),
        ('${OTHER}', '${MEMBER}', 'general chatter', '{}', false, now() - interval '1 hour');
    `);
    const seeded = await asReader(
      "select author, content from console_reader.dev_channel_messages(now() - interval '1 day')",
    );
    check(
      "as the role: only a member's live message in the Dev Discussion channel comes back, by first name",
      seeded.error === null &&
        seeded.rows?.length === 1 &&
        seeded.rows[0].author === "Pat" &&
        seeded.rows[0].content === "dev idea",
      seeded,
    );
    const scans = await asReader("select * from console_reader.table_scans()");
    check(
      "as the role: the Dev Discussion and table-scan reads run (no rows on an empty database)",
      devRead.error === null && scans.error === null,
      { devRead, scans },
    );
    const stats = await asReader(
      "select * from console_reader.top_queries(5)",
    );
    const totals = await asReader(
      "select * from console_reader.statement_totals()",
    );
    // PGlite has no pg_stat_statements: both answer no rows rather than fail.
    check(
      "as the role: the query statistics read (no rows without pg_stat_statements)",
      stats.error === null && totals.error === null,
      { stats, totals },
    );

    // A stand-in for the extension's two views, inside this rolled-back transaction, so the functions' own filtering
    // runs: a literal a statement kept is blanked, and a utility statement (a password set in it) never comes back.
    await db.exec(`
      create schema if not exists extensions;
      create table extensions.pg_stat_statements (userid oid, queryid bigint, toplevel boolean, query text, calls bigint, total_exec_time float8, mean_exec_time float8);
      create table extensions.pg_stat_statements_info (stats_reset timestamptz);
      insert into extensions.pg_stat_statements_info values ('2026-12-01T00:00:00Z');
      insert into extensions.pg_stat_statements values
        ((select oid from pg_roles where rolname = current_user), 1, true, 'select * from chat_messages where content = ''a member''''s words''', 10, 900, 90),
        ((select oid from pg_roles where rolname = current_user), 2, true, 'alter role console_reader with login password ''hunter2''', 1, 800, 800),
        ((select oid from pg_roles where rolname = current_user), 3, true, 'select wal from realtime.list_changes($1, $2, $3, $4)', 50, 700, 14),
        ((select oid from pg_roles where rolname = current_user), 4, false, 'select 1 from users where id = $1', 5, 600, 120);
    `);
    const stubbed = await asReader(
      "select queryid, query from console_reader.top_queries(10) order by queryid",
    );
    const said = JSON.stringify(stubbed.rows ?? []);
    check(
      "as the role: a kept literal is blanked, and utility and nested statements never come back",
      stubbed.error === null &&
        stubbed.rows?.length === 2 &&
        !said.includes("member") &&
        !said.includes("hunter2") &&
        said.includes("content = '…'"),
      stubbed,
    );
    const summed = await asReader(
      "select total_ms, calls::int as calls, realtime_ms from console_reader.statement_totals()",
    );
    check(
      "as the role: the totals add every top-level statement, Realtime polling apart",
      summed.error === null &&
        summed.rows?.[0]?.total_ms === 2400 &&
        summed.rows?.[0]?.calls === 61 &&
        summed.rows?.[0]?.realtime_ms === 700,
      summed,
    );
  } catch (e) {
    check("the tier ran to the end", false, {
      error: String(e?.message ?? e).split("\n")[0],
    });
  } finally {
    await db.exec("rollback");
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail).slice(0, 600)}`,
      );
    }
  }
}
