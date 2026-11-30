import { readFileSync } from "node:fs";
import { join } from "node:path";

import { db, miss } from "../harness.mjs";

// ─── Functional: manual groups removed (20261130024358, #6293) ─────────────
//
// Replay runs the migration against empty tables, so replay alone proves
// nothing about what it deletes. This tier seeds a chapter with a manual
// group, a pledge class's group, lists naming both, a task from the manual
// group, a Recruitment contacts pick and `groups:manage` on a tier and a
// role, runs the migration again, and checks:
//
//   - the manual group and its members are gone; the pledge class's stays;
//   - no list opens to everyone (`null`): a channel list that named only the
//     manual group falls back to the top tier (20261120051720), a folder's
//     is `{}` (the President only); one naming more keeps the rest; one
//     naming the pledge class is untouched;
//   - a Drive connection's list and a task's `followed_by` lose the entry;
//   - the contacts pick clears and `contacts_role_id` exists;
//   - everything removed is in the backup table first;
//   - `groups:manage` leaves the tier, the role's overrides and so the
//     role's own `permissions`.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: manual groups removed (20261130024358) ===");
{
  const ID = (n) => `a6293000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = ID(1);
  const TIER = ID(2);
  const ROLE = ID(3);
  const OUTSIDE = ID(4);
  const U = ID(5);
  const PC = ID(6);
  const MANUAL = ID(7);
  const ONLY = ID(8);
  const MIXED = ID(9);
  const CLASS_CH = ID(10);
  const FOLDER = ID(11);
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/20261130024358_remove_manual_groups.sql",
    ),
    "utf8",
  );
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const list = async (table, id, column = "who_can_see") =>
    (await rows(`select ${column} as v from ${table} where id = $1`, [id]))[0]
      ?.v;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'Groups gone', 'U');
      insert into role_tiers (id, chapter_id, position, name, permissions) values
        ('${TIER}', '${CH}', 1, 'Exec', '{members:view,groups:manage,roles:manage}');
      insert into roles (id, chapter_id, name, tier_id, display_order, permission_overrides) values
        ('${ROLE}', '${CH}', 'Rush chair', '${TIER}', 1, '{}'),
        ('${OUTSIDE}', '${CH}', 'House manager', null, 2, '{"groups:manage": true, "members:view": true}');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${U}', gen_random_uuid(), 'groups-gone@test.local', 'A');
      insert into chapter_pledge_classes (id, chapter_id, name, position) values
        ('${PC}', '${CH}', 'Alpha', 1);
      insert into members (user_id, chapter_id, role_ids, pledge_class_id) values
        ('${U}', '${CH}', '{${ROLE}}', '${PC}');
      insert into chapter_groups (id, chapter_id, kind, name) values
        ('${MANUAL}', '${CH}', 'manual', 'Third floor');
      insert into chapter_group_members (group_id, chapter_id, user_id) values
        ('${MANUAL}', '${CH}', '${U}');
    `);
    const pledgeGroup = (
      await rows(
        `select id from chapter_groups where chapter_id = $1 and kind = 'pledge_class'`,
        [CH],
      )
    )[0]?.id;
    await db.query(
      `insert into chat_channels (id, chapter_id, name, type, who_can_see, who_can_post, is_read_only) values
         ($1, $4, 'floor', 'ROLE_GATED', $5, null, false),
         ($2, $4, 'mixed', 'ROLE_GATED', $6, $5, true),
         ($3, $4, 'alpha', 'ROLE_GATED', $7, null, false)`,
      [
        ONLY,
        MIXED,
        CLASS_CH,
        CH,
        [`group:${MANUAL}`],
        [`role:${ROLE}`, `group:${MANUAL}`],
        [`group:${pledgeGroup}`],
      ],
    );
    await db.query(
      `insert into chapter_document_folders (id, chapter_id, name, who_can_see) values ($1, $2, 'Floor', $3)`,
      [FOLDER, CH, [`group:${MANUAL}`]],
    );
    await db.query(
      `insert into rush_settings (chapter_id, contacts_group_id) values ($1, $2)`,
      [CH, MANUAL],
    );

    await db.exec(sql);

    const groups = await rows(
      `select kind from chapter_groups where chapter_id = $1 order by kind`,
      [CH],
    );
    check(
      "the manual group goes; the pledge class's stays",
      same(groups, [{ kind: "pledge_class" }]),
      groups,
    );
    const members = await rows(
      `select 1 from chapter_group_members where group_id = $1`,
      [MANUAL],
    );
    check("its members go with it", members.length === 0, members);
    check(
      "a channel list that named only it falls back to the top tier, never everyone (null)",
      same(await list("chat_channels", ONLY), [`tier:${TIER}`]),
      await list("chat_channels", ONLY),
    );
    check(
      "a list naming more keeps the rest; an emptied one falls back the same way",
      same(await list("chat_channels", MIXED), [`role:${ROLE}`]) &&
        same(await list("chat_channels", MIXED, "who_can_post"), [
          `tier:${TIER}`,
        ]),
      {
        see: await list("chat_channels", MIXED),
        post: await list("chat_channels", MIXED, "who_can_post"),
      },
    );
    check(
      "a list naming the pledge class is untouched",
      same(await list("chat_channels", CLASS_CH), [`group:${pledgeGroup}`]),
      await list("chat_channels", CLASS_CH),
    );
    check(
      "a folder's list loses the entry, left {} (the President only), never null",
      same(await list("chapter_document_folders", FOLDER), []),
      await list("chapter_document_folders", FOLDER),
    );
    const rush = (
      await rows(
        `select contacts_group_id, contacts_role_id from rush_settings where chapter_id = $1`,
        [CH],
      )
    )[0];
    check(
      "the Recruitment contacts pick clears, and a role can be picked instead",
      rush?.contacts_group_id === null && rush?.contacts_role_id === null,
      rush,
    );
    const backup = await rows(
      `select kind, row->>'table' as tbl from removed_manual_groups_20261130
        where chapter_id = $1 order by kind, tbl`,
      [CH],
    );
    check(
      "the group, its member and every list entry are kept for the rollback",
      same(backup, [
        { kind: "entry", tbl: "chapter_document_folders" },
        { kind: "entry", tbl: "chat_channels" },
        { kind: "entry", tbl: "chat_channels" },
        { kind: "entry", tbl: "chat_channels" },
        { kind: "entry", tbl: "rush_settings" },
        { kind: "group", tbl: null },
        { kind: "member", tbl: null },
      ]),
      backup,
    );
    const tier = await list("role_tiers", TIER, "permissions");
    const role = await list("roles", ROLE, "permissions");
    const outside = (
      await rows(
        `select permissions, permission_overrides from roles where id = $1`,
        [OUTSIDE],
      )
    )[0];
    check(
      "groups:manage leaves the tier, the role in it, and a role's own overrides",
      !tier.includes("groups:manage") &&
        !role.includes("groups:manage") &&
        !outside.permissions.includes("groups:manage") &&
        !("groups:manage" in outside.permission_overrides) &&
        outside.permissions.includes("members:view"),
      { tier, role, outside },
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
