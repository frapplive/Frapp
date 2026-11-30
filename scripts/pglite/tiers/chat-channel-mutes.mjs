import { readFileSync } from "node:fs";
import { join } from "node:path";

import { db, miss } from "../harness.mjs";

// ─── Functional: chat mutes and the Moderator role (20261130070554, #6334) ──
//
// Replay runs the migration against empty tables, so replay alone proves
// nothing about its backfills. This tier seeds two chapters and a council,
// runs the migration again, and checks:
//
//   - `members:mute` joins every tier and role holding `members:timeout`;
//   - a chapter with a position-2 tier gets one Moderator role in that tier,
//     holding what its Actives role holds plus `members:timeout` and
//     `members:mute`, with the tier's other permissions switched off;
//   - a chapter that already has a role named moderator (any case), and a
//     council, get none; re-running adds none;
//   - a mute row goes when its channel or its membership does.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: chat mutes and Moderator (20261130070554) ===");
{
  const ID = (n) => `a6334000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = ID(1);
  const TOP = ID(2);
  const CHAIRS = ID(3);
  const MEMBERS = ID(4);
  const ACTIVES = ID(5);
  const CHAIR_ROLE = ID(6);
  const CH_TAKEN = ID(7);
  const TAKEN_TIER = ID(8);
  const COUNCIL = ID(9);
  const COUNCIL_TIER = ID(10);
  const U = ID(11);
  const CHANNEL = ID(12);
  const MEMBER_ROW = ID(13);
  const SCHOOL = ID(14);
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/20261130070554_chat_channel_mutes.sql",
    ),
    "utf8",
  );
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values
        ('${CH}', 'Mutes', 'U'),
        ('${CH_TAKEN}', 'Has one', 'U');
      insert into schools (id, name, short_name) values
        ('${SCHOOL}', 'Mutes School', 'MS');
      insert into chapters (id, name, university, kind, council_type,
                            recruitment_model, council_school_id, org_archetype)
        values ('${COUNCIL}', 'IFC', 'U', 'council', 'ifc', 'none',
                '${SCHOOL}', 'council');
      insert into role_tiers (id, chapter_id, position, name, permissions) values
        ('${TOP}', '${CH}', 1, 'Exec', '{members:view,members:timeout,roles:manage}'),
        ('${CHAIRS}', '${CH}', 2, 'Chairs', '{members:view,events:create,members:timeout,channels:manage,tasks:manage}'),
        ('${MEMBERS}', '${CH}', 3, 'Members', '{members:view,events:create}'),
        ('${TAKEN_TIER}', '${CH_TAKEN}', 2, 'Chairs', '{members:view,members:timeout}'),
        ('${COUNCIL_TIER}', '${COUNCIL}', 2, 'Delegates', '{members:view,members:timeout}');
      insert into roles (id, chapter_id, name, system_key, tier_id, display_order, permission_overrides) values
        ('${ACTIVES}', '${CH}', 'Actives', 'MEMBER', '${MEMBERS}', 5, '{}'),
        ('${CHAIR_ROLE}', '${CH}', 'Social', null, null, 7, '{"members:timeout": true}');
      insert into roles (chapter_id, name, tier_id, display_order) values
        ('${CH_TAKEN}', 'MODERATOR', '${TAKEN_TIER}', 1);
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${U}', gen_random_uuid(), 'mutes@test.local', 'A');
      insert into members (id, user_id, chapter_id, role_ids) values
        ('${MEMBER_ROW}', '${U}', '${CH}', '{${ACTIVES}}');
      insert into chat_channels (id, chapter_id, name, type) values
        ('${CHANNEL}', '${CH}', 'general', 'PUBLIC');
    `);

    await db.exec(sql);
    await db.exec(sql);

    const tiers = await rows(
      `select id from role_tiers where id = any ($1) and not ('members:mute' = any (permissions))`,
      [[TOP, CHAIRS, TAKEN_TIER, COUNCIL_TIER]],
    );
    const chair = (
      await rows(`select permissions from roles where id = $1`, [CHAIR_ROLE])
    )[0];
    check(
      "members:mute joins every tier and role holding members:timeout",
      tiers.length === 0 && chair.permissions.includes("members:mute"),
      { tiers, chair },
    );

    const mods = await rows(
      `select tier_id, is_system, system_key, color, mentionable, display_order, permissions
         from roles where chapter_id = $1 and name = 'Moderator'`,
      [CH],
    );
    const mod = mods[0];
    check(
      "one Moderator, in the position-2 tier, not a system role, after every other role",
      mods.length === 1 &&
        mod.tier_id === CHAIRS &&
        mod.is_system === false &&
        mod.system_key === null &&
        mod.color === "#B392F0" &&
        mod.mentionable === true &&
        mod.display_order === 8,
      mods,
    );
    check(
      "it holds what an active holds plus timing out and muting, and none of the tier's other powers",
      same(mod?.permissions, [
        "events:create",
        "members:mute",
        "members:timeout",
        "members:view",
      ]),
      mod?.permissions,
    );
    const others = await rows(
      `select chapter_id from roles where chapter_id = any ($1) and lower(name) = 'moderator'`,
      [[CH_TAKEN, COUNCIL]],
    );
    check(
      "a chapter with a moderator role already, and a council, get none",
      same(others, [{ chapter_id: CH_TAKEN }]),
      others,
    );

    await db.query(
      `insert into chat_channel_mutes (channel_id, member_id, chapter_id, reason) values ($1, $2, $3, 'Spam')`,
      [CHANNEL, MEMBER_ROW, CH],
    );
    let tooLong = false;
    try {
      await db.exec("savepoint long_reason");
      await db.query(
        `update chat_channel_mutes set reason = repeat('x', 201) where channel_id = $1`,
        [CHANNEL],
      );
    } catch {
      tooLong = true;
    } finally {
      await db.exec("rollback to savepoint long_reason");
    }
    check("a reason over 200 characters is refused", tooLong, null);
    await db.query(`delete from members where id = $1`, [MEMBER_ROW]);
    const left = await rows(`select 1 from chat_channel_mutes`);
    check("a mute goes with its membership", left.length === 0, left);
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
