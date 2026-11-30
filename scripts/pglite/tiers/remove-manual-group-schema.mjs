import { readFileSync } from "node:fs";
import { join } from "node:path";

import { db, miss } from "../harness.mjs";

// ─── Functional: manual group schema dropped (20261130163446, #6294) ───────
//
// Manual groups were removed (Paul, 2026-11-30, #6290). 20261130024358
// deleted them; this file drops what only they used. Its own tier replaced
// 20261130024358's, which seeded manual groups the schema now refuses.
//
// Replay runs the file against empty tables. This tier seeds a leftover
// manual group (one an older API made in step 2's deploy window) by lifting
// the kind checks inside the transaction, puts it on channel lists and a
// task, runs the file again, and checks:
//
//   - the manual group goes; the pledge class's stays;
//   - a channel list that named only it falls back to the top tier, never
//     everyone (null); one naming a role too keeps the role;
//   - a task from it follows nothing; one from the pledge class keeps it;
//   - a manual group is refused afterwards, the member table, its RPC and
//     `rush_settings.contacts_group_id` are gone;
//   - `can_read_chat_channel` admits a group entry for a pledge class only.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: manual group schema dropped (20261130163446) ===",
);
{
  const ID = (n) => `a6294000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = ID(1);
  const TIER = ID(2);
  const ROLE = ID(3);
  const U = ID(4);
  const PC = ID(5);
  const MANUAL = ID(6);
  const ONLY = ID(7);
  const MIXED = ID(8);
  const TASK_MANUAL = ID(9);
  const TASK_CLASS = ID(10);
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/20261130163446_remove_manual_group_schema.sql",
    ),
    "utf8",
  );
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const refused = async (text, params = []) => {
    await db.exec("savepoint expect_refusal");
    try {
      await db.query(text, params);
      await db.exec("release savepoint expect_refusal");
      return false;
    } catch {
      await db.exec("rollback to savepoint expect_refusal");
      return true;
    }
  };
  const list = async (id, column = "who_can_see") =>
    (
      await rows(`select ${column} as v from chat_channels where id = $1`, [
        id,
      ])
    )[0]?.v;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'Schema gone', 'U');
      insert into role_tiers (id, chapter_id, position, name, permissions) values
        ('${TIER}', '${CH}', 1, 'Exec', '{members:view}');
      insert into roles (id, chapter_id, name, tier_id, display_order, permission_overrides) values
        ('${ROLE}', '${CH}', 'Rush chair', '${TIER}', 1, '{}');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${U}', gen_random_uuid(), 'schema-gone@test.local', 'A');
      insert into chapter_pledge_classes (id, chapter_id, name, position) values
        ('${PC}', '${CH}', 'Alpha', 1);
      insert into members (user_id, chapter_id, role_ids, pledge_class_id) values
        ('${U}', '${CH}', '{${ROLE}}', '${PC}');
      -- A leftover manual group: lift the checks this file adds back.
      alter table chapter_groups drop constraint chapter_groups_kind;
      alter table chapter_groups drop constraint chapter_groups_source;
      insert into chapter_groups (id, chapter_id, kind, name) values
        ('${MANUAL}', '${CH}', 'manual', 'Third floor');
    `);
    const pledgeGroup = (
      await rows(
        `select id from chapter_groups where chapter_id = $1 and kind = 'pledge_class'`,
        [CH],
      )
    )[0]?.id;
    await db.query(
      `insert into chat_channels (id, chapter_id, name, type, who_can_see, who_can_post, is_read_only) values
         ($1, $3, 'floor', 'ROLE_GATED', $4, null, false),
         ($2, $3, 'mixed', 'ROLE_GATED', $5, null, false)`,
      [
        ONLY,
        MIXED,
        CH,
        [`group:${MANUAL}`],
        [`role:${ROLE}`, `group:${MANUAL}`],
      ],
    );
    await db.query(
      `insert into tasks (id, chapter_id, title, assignee_id, created_by, due_date, followed_by) values
         ($1, $3, 'From the floor', $4, $4, '2091-03-04', $5),
         ($2, $3, 'From Alpha', $4, $4, '2091-03-04', $6)`,
      [
        TASK_MANUAL,
        TASK_CLASS,
        CH,
        U,
        `group:${MANUAL}`,
        `group:${pledgeGroup}`,
      ],
    );

    await db.exec(sql);

    const groups = await rows(
      `select kind from chapter_groups where chapter_id = $1 order by kind`,
      [CH],
    );
    check(
      "a leftover manual group goes; the pledge class's stays",
      same(groups, [{ kind: "pledge_class" }]),
      groups,
    );
    check(
      "a channel list that named only it falls back to the top tier; one naming a role too keeps the role",
      same(await list(ONLY), [`tier:${TIER}`]) &&
        same(await list(MIXED), [`role:${ROLE}`]),
      { only: await list(ONLY), mixed: await list(MIXED) },
    );
    const followed = await rows(
      `select id, followed_by from tasks where id = any ($1) order by id`,
      [[TASK_MANUAL, TASK_CLASS]],
    );
    check(
      "a task from it follows nothing; one from the pledge class keeps it",
      same(followed, [
        { id: TASK_MANUAL, followed_by: null },
        { id: TASK_CLASS, followed_by: `group:${pledgeGroup}` },
      ]),
      followed,
    );
    check(
      "a manual group is refused afterwards",
      await refused(
        `insert into chapter_groups (chapter_id, kind, name) values ($1, 'manual', 'Fourth floor')`,
        [CH],
      ),
    );
    const gone = (
      await rows(
        `select to_regclass('public.chapter_group_members') as members_table,
                to_regprocedure('public.set_chapter_group_members(uuid,uuid,uuid[])') as rpc,
                exists (
                  select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'rush_settings'
                     and column_name = 'contacts_group_id'
                ) as contacts_column`,
      )
    )[0];
    check(
      "the member table, its RPC and rush_settings.contacts_group_id are gone",
      gone.members_table === null &&
        gone.rpc === null &&
        gone.contacts_column === false,
      gone,
    );
    const view = (
      await rows(
        `select kind from chapter_group_memberships where group_id = $1 and user_id = $2`,
        [pledgeGroup, U],
      )
    )[0]?.kind;
    check(
      "chapter_group_memberships still holds a pledge class's members",
      view === "pledge_class",
      { view },
    );
    const body = (
      await rows(
        `select pg_get_functiondef('public.can_read_chat_channel(uuid)'::regprocedure) as d`,
      )
    )[0].d;
    check(
      "can_read_chat_channel admits a group entry for a pledge class only",
      body.includes("gm.kind = 'pledge_class'") && !body.includes("not in ("),
      {},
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
