import { readFileSync } from "node:fs";
import { join } from "node:path";

import { db, miss } from "../harness.mjs";

// ─── Functional: who came, read only (20261203212747, #6068) ────────────────
//
// Replay runs the migration against empty tables, so replay alone proves
// nothing about its backfill. This tier seeds one chapter, runs the
// migration twice, and checks:
//
//   - `events:view_attendance` joins every tier holding `events:update` or
//     `tasks:manage`, and no other tier;
//   - a role outside those tiers holding either key gets it as an override;
//   - a role in such a tier that its chapter switched both keys off for gets
//     it switched off, so it doesn't gain the read through its tier;
//   - a role holding `*` gets no override; re-running adds nothing.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: who came, read only (20261203212747) ===");
{
  const ID = (n) => `a6068000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = ID(1);
  const EXEC = ID(2);
  const CHAIRS = ID(3);
  const MEMBERS = ID(4);
  const PRESIDENT = ID(5);
  const ACTIVES = ID(6);
  const SOCIAL = ID(7); // outside the tiers, events:update as an override
  const HELD_BACK = ID(8); // in Chairs, tasks:manage switched off
  const HOUSE = ID(9); // in Chairs, nothing switched
  const KEY = "events:view_attendance";
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/20261203212747_event_attendance_view.sql",
    ),
    "utf8",
  );
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const perms = async (id) =>
    (await rows(`select permissions from roles where id = $1`, [id]))[0]
      ?.permissions ?? [];
  const overrides = async (id) =>
    (
      await rows(`select permission_overrides from roles where id = $1`, [id])
    )[0]?.permission_overrides ?? {};
  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values
        ('${CH}', 'Who came', 'U');
      insert into role_tiers (id, chapter_id, position, name, permissions) values
        ('${EXEC}', '${CH}', 1, 'Exec', '{members:view,events:update,tasks:manage}'),
        ('${CHAIRS}', '${CH}', 2, 'Chairs', '{members:view,tasks:manage}'),
        ('${MEMBERS}', '${CH}', 3, 'Members', '{members:view,events:create}');
      insert into roles (id, chapter_id, name, system_key, tier_id, display_order, permission_overrides) values
        ('${PRESIDENT}', '${CH}', 'President', 'PRESIDENT', '${EXEC}', 1, '{"*": true}'),
        ('${ACTIVES}', '${CH}', 'Actives', 'MEMBER', '${MEMBERS}', 5, '{}'),
        ('${SOCIAL}', '${CH}', 'Social', null, null, 7, '{"events:update": true}'),
        ('${HELD_BACK}', '${CH}', 'Scholarship', null, '${CHAIRS}', 6, '{"tasks:manage": false}'),
        ('${HOUSE}', '${CH}', 'House', null, '${CHAIRS}', 8, '{}');
    `);

    await db.exec(sql);
    const tiers = await rows(
      `select name, (${"'" + KEY + "'"} = any (permissions)) as has
         from role_tiers where chapter_id = $1 order by position`,
      [CH],
    );
    check(
      "it joins the tiers holding events:update or tasks:manage, and no other",
      JSON.stringify(tiers.map((t) => [t.name, t.has])) ===
        JSON.stringify([
          ["Exec", true],
          ["Chairs", true],
          ["Members", false],
        ]),
      tiers,
    );
    check(
      "a chair in such a tier holds it through the tier",
      (await perms(HOUSE)).includes(KEY),
      await perms(HOUSE),
    );
    check(
      "a role outside the tiers holding events:update gets it as an override",
      (await overrides(SOCIAL))[KEY] === true &&
        (await perms(SOCIAL)).includes(KEY),
      await overrides(SOCIAL),
    );
    check(
      "a role its chapter switched both keys off for doesn't gain it through its tier",
      (await overrides(HELD_BACK))[KEY] === false &&
        !(await perms(HELD_BACK)).includes(KEY),
      await overrides(HELD_BACK),
    );
    check(
      "a member's role doesn't get it",
      !(await perms(ACTIVES)).includes(KEY),
      await perms(ACTIVES),
    );
    check(
      "the wildcard role gets no override",
      !(KEY in (await overrides(PRESIDENT))),
      await overrides(PRESIDENT),
    );

    const before = await rows(
      `select id, permissions, permission_overrides from roles where chapter_id = $1 order by id`,
      [CH],
    );
    await db.exec(sql);
    const after = await rows(
      `select id, permissions, permission_overrides from roles where chapter_id = $1 order by id`,
      [CH],
    );
    const tierPerms = await rows(
      `select permissions from role_tiers where id = $1`,
      [EXEC],
    );
    check(
      "re-running changes nothing",
      JSON.stringify(before) === JSON.stringify(after) &&
        tierPerms[0].permissions.filter((p) => p === KEY).length === 1,
      { before, after },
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
