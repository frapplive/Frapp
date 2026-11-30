import { readFileSync } from "node:fs";
import { join } from "node:path";

import { db, miss } from "../harness.mjs";

// ─── Functional: chat mutes and the Moderator role (20261130215135, #6334) ──
//
// Replay runs the migration against empty tables, so replay alone proves
// nothing about its backfills. This tier seeds two chapters and a council,
// runs the migration again, and checks:
//
//   - `members:mute` joins every tier and role holding `members:timeout`;
//   - a chapter gets a Moderators tier directly above its Actives role's
//     tier (the tiers below move down one), giving what that tier gives plus
//     `members:timeout` and `members:mute`, and one Moderator role in it;
//   - a chapter that already has a role named moderator (any case), one with
//     no Actives role, and a council, get none; re-running adds none;
//   - a mute row goes when its channel or its membership does.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: chat mutes and Moderator (20261130215135) ===");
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
  const HELD_BACK = ID(15);
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261130215135_chat_mutes.sql"),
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
        ('${TAKEN_TIER}', '${CH_TAKEN}', 1, 'Members', '{members:view}'),
        ('${COUNCIL_TIER}', '${COUNCIL}', 2, 'Delegates', '{members:view,members:timeout}');
      insert into roles (id, chapter_id, name, system_key, tier_id, display_order, permission_overrides) values
        ('${ACTIVES}', '${CH}', 'Actives', 'MEMBER', '${MEMBERS}', 5, '{}'),
        ('${CHAIR_ROLE}', '${CH}', 'Social', null, null, 7, '{"members:timeout": true}'),
        ('${HELD_BACK}', '${CH}', 'Scholarship', null, '${CHAIRS}', 6, '{"members:timeout": false}');
      insert into roles (chapter_id, name, system_key, tier_id, display_order) values
        ('${CH_TAKEN}', 'Actives', 'MEMBER', '${TAKEN_TIER}', 1),
        ('${CH_TAKEN}', 'MODERATOR', null, '${TAKEN_TIER}', 2);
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
      [[TOP, CHAIRS, COUNCIL_TIER]],
    );
    const chair = (
      await rows(`select permissions from roles where id = $1`, [CHAIR_ROLE])
    )[0];
    check(
      "members:mute joins every tier and role holding members:timeout",
      tiers.length === 0 && chair.permissions.includes("members:mute"),
      { tiers, chair },
    );

    const heldBack = (
      await rows(`select permissions from roles where id = $1`, [HELD_BACK])
    )[0];
    check(
      "a role with members:timeout switched off doesn't gain members:mute through its tier",
      !heldBack.permissions.includes("members:mute") &&
        !heldBack.permissions.includes("members:timeout"),
      heldBack,
    );

    const tierRows = await rows(
      `select name, position, permissions from role_tiers where chapter_id = $1 order by position`,
      [CH],
    );
    check(
      "a Moderators tier goes directly above the Actives' tier, and the tiers below move down one",
      same(
        tierRows.map((t) => [t.name, t.position]),
        [
          ["Exec", 1],
          ["Chairs", 2],
          ["Moderators", 3],
          ["Members", 4],
        ],
      ),
      tierRows,
    );
    check(
      "it gives what the Actives' tier gives plus timing out and muting",
      same(tierRows[2]?.permissions, [
        "events:create",
        "members:mute",
        "members:timeout",
        "members:view",
      ]),
      tierRows[2],
    );
    const mods = await rows(
      `select r.is_system, r.system_key, r.color, r.mentionable, r.display_order, r.permissions, t.name as tier
         from roles r join role_tiers t on t.id = r.tier_id
        where r.chapter_id = $1 and r.name = 'Moderator'`,
      [CH],
    );
    const mod = mods[0];
    check(
      "one Moderator, in the Moderators tier, not a system role, after every other role",
      mods.length === 1 &&
        mod.tier === "Moderators" &&
        mod.is_system === false &&
        mod.system_key === null &&
        mod.color === "#B392F0" &&
        mod.mentionable === true &&
        mod.display_order === 8,
      mods,
    );
    check(
      "it holds what an active holds plus timing out and muting",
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
    const otherTiers = await rows(
      `select chapter_id from role_tiers where chapter_id = any ($1) and name = 'Moderators'`,
      [[CH_TAKEN, COUNCIL]],
    );
    check(
      "a chapter with a moderator role already, and a council, get no role and no tier",
      same(others, [{ chapter_id: CH_TAKEN }]) && otherTiers.length === 0,
      { others, otherTiers },
    );

    await db.query(
      `insert into chat_mutes (channel_id, member_id, chapter_id, reason) values ($1, $2, $3, 'Spam')`,
      [CHANNEL, MEMBER_ROW, CH],
    );
    let tooLong = false;
    try {
      await db.exec("savepoint long_reason");
      await db.query(
        `update chat_mutes set reason = repeat('x', 201) where channel_id = $1`,
        [CHANNEL],
      );
    } catch {
      tooLong = true;
    } finally {
      await db.exec("rollback to savepoint long_reason");
    }
    check("a reason over 200 characters is refused", tooLong, null);
    // One mute per member per channel, and one on every channel (null).
    const refused = async (sql, params) => {
      await db.exec("savepoint dup");
      try {
        await db.query(sql, params);
        return false;
      } catch {
        return true;
      } finally {
        await db.exec("rollback to savepoint dup");
      }
    };
    await db.query(
      `insert into chat_mutes (channel_id, member_id, chapter_id) values (null, $1, $2)`,
      [MEMBER_ROW, CH],
    );
    check(
      "a member has one mute per channel and one on every channel",
      (await refused(
        `insert into chat_mutes (channel_id, member_id, chapter_id) values ($1, $2, $3)`,
        [CHANNEL, MEMBER_ROW, CH],
      )) &&
        (await refused(
          `insert into chat_mutes (channel_id, member_id, chapter_id) values (null, $1, $2)`,
          [MEMBER_ROW, CH],
        )),
      null,
    );
    await db.query(`delete from members where id = $1`, [MEMBER_ROW]);
    const left = await rows(`select 1 from chat_mutes`);
    check("a mute goes with its membership", left.length === 0, left);
    await db.query(
      `insert into members (id, user_id, chapter_id, role_ids) values ($1, $2, $3, $4)`,
      [MEMBER_ROW, U, CH, [ACTIVES]],
    );
    await db.query(
      `insert into chat_mutes (channel_id, member_id, chapter_id) values ($1, $2, $3)`,
      [CHANNEL, MEMBER_ROW, CH],
    );
    await db.query(`delete from chat_channels where id = $1`, [CHANNEL]);
    const afterChannel = await rows(`select 1 from chat_mutes`);
    check("and with its channel", afterChannel.length === 0, afterChannel);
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
