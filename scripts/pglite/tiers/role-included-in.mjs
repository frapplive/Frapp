import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss } from "../harness.mjs";

// ─── Functional: a role's switches start as the old rules left it ────────────
//
// #8816 (role_included_in): each role says whether its holders are in events
// and tasks for everyone, study hours and points. What already exists keeps
// who it was for, so the migration must read the same for a chapter with an
// Alumni role and one without, and only what is made after may differ.
//
// The migration ran on an empty database before the tiers, so this seeds rows
// as the API before it wrote them and runs the file again (each statement
// skips or replaces what exists).
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: a role's switches start as the old rules left it (#8816) ===",
);
{
  const id = (n) => `a8816000-0000-4000-8000-0000000000${n}`;
  const WITH = id("ca");
  const WITHOUT = id("cb");
  const USER = id("01");
  const ROLE = {
    actives: id("a1"),
    alumni: id("a2"),
    abroad: id("a3"),
    lone: id("b1"),
  };
  const EVENT = { with: id("e1"), without: id("e2") };
  const TASK = {
    chapter: id("f1"),
    claimed: id("f2"),
    role: id("f3"),
    people: id("f4"),
    lone: id("f5"),
  };
  const DIR = join(process.cwd(), "supabase/migrations");
  const migration = readFileSync(
    join(
      DIR,
      readdirSync(DIR).find((file) => file.endsWith("_role_included_in.sql")),
    ),
    "utf8",
  );
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const switches = async (roleId) =>
    Object.values(
      (
        await rows(
          `select included_in_events, included_in_tasks, included_in_study_hours, included_in_points
             from roles where id = $1`,
          [roleId],
        )
      )[0],
    );
  const refused = async (text) => {
    await db.exec("savepoint try_write");
    try {
      await db.exec(text);
      await db.exec("release savepoint try_write");
      return null;
    } catch (error) {
      await db.exec("rollback to savepoint try_write");
      return error.code;
    }
  };
  const event = (eventId, chapter) => `
    insert into events (id, chapter_id, name, start_time, end_time, is_mandatory) values
      ('${eventId}', '${chapter}', 'Chapter', now(), now() + interval '1 hour', true);`;

  try {
    await db.exec("begin;");
    await db.exec(`
      insert into users (id, supabase_auth_id, email) values
        ('${USER}', gen_random_uuid(), 'u8816@example.com');
      insert into chapters (id, name, university) values
        ('${WITH}', 'A8816', 'U'), ('${WITHOUT}', 'B8816', 'U');
      insert into roles (id, chapter_id, name, permissions, is_system, system_key) values
        ('${ROLE.actives}', '${WITH}', 'Actives', '{}', true, 'MEMBER'),
        ('${ROLE.alumni}', '${WITH}', 'Alumni', '{}', true, 'ALUMNI'),
        ('${ROLE.abroad}', '${WITH}', 'Abroad', '{}', false, null),
        ('${ROLE.lone}', '${WITHOUT}', 'Actives', '{}', true, 'MEMBER');
      ${event(EVENT.with, WITH)}
      ${event(EVENT.without, WITHOUT)}
      update events set unheld_role_ids = null where id in ('${EVENT.with}', '${EVENT.without}');
      insert into open_tasks (id, chapter_id, created_by, title, due_date, scope, scope_id, scope_user_ids, status) values
        ('${TASK.chapter}', '${WITH}', '${USER}', 't', current_date, 'chapter', null, null, 'open'),
        ('${TASK.claimed}', '${WITH}', '${USER}', 't', current_date, 'chapter', null, null, 'claimed'),
        ('${TASK.role}', '${WITH}', '${USER}', 't', current_date, 'role', '${ROLE.actives}', null, 'open'),
        ('${TASK.people}', '${WITH}', '${USER}', 't', current_date, 'people', null, array['${USER}']::uuid[], 'claimed'),
        ('${TASK.lone}', '${WITHOUT}', '${USER}', 't', current_date, 'role', '${ROLE.lone}', null, 'open');
    `);
    const eventRow = async (eventId) => {
      const [row] = await rows(`select * from events where id = $1`, [eventId]);
      const { unheld_role_ids, updated_at: _, ...rest } = row;
      return { unheld_role_ids, rest };
    };
    const before = await eventRow(EVENT.with);

    await db.exec(migration);

    check(
      "Alumni start with all four off, and every other role with all four on",
      same(await switches(ROLE.alumni), [false, false, false, false]) &&
        same(await switches(ROLE.actives), [true, true, true, true]) &&
        same(await switches(ROLE.abroad), [true, true, true, true]),
      await rows(`select * from roles where chapter_id = $1`, [WITH]),
    );
    const after = await eventRow(EVENT.with);
    check(
      "an event already made keeps alumni invited and held to nothing, and asks nothing new of anyone",
      same(after.unheld_role_ids, [ROLE.alumni]) &&
        same(after.rest, before.rest) &&
        after.rest.no_base_role === null,
      after,
    );
    const lone = await eventRow(EVENT.without);
    check(
      "one in a chapter with no Alumni role holds everyone, as before",
      same(lone.unheld_role_ids, []) && lone.rest.no_base_role === null,
      lone,
    );
    const tasks = Object.fromEntries(
      (
        await rows(
          `select id, also_no_base_role as none, skips_role_ids::text[] as skips
             from open_tasks where id = any($1)`,
          [Object.values(TASK)],
        )
      ).map((row) => [row.id, [row.none, row.skips]]),
    );
    check(
      "a task up for grabs keeps who could claim it, a claimed one that may come back included",
      same(tasks[TASK.chapter], [true, []]) &&
        same(tasks[TASK.claimed], [true, []]) &&
        same(tasks[TASK.role], [false, [ROLE.alumni]]) &&
        same(tasks[TASK.people], [false, [ROLE.alumni]]) &&
        same(tasks[TASK.lone], [false, []]),
      tasks,
    );

    // The API before this one never sends the column.
    await db.exec(
      `update roles set included_in_events = false where id = '${ROLE.abroad}'`,
    );
    await db.exec(event(id("e3"), WITH));
    const old = await eventRow(id("e3"));
    check(
      "an event the API before this one makes reads as an older one: whoever is switched off sees it and is held to nothing",
      same([...old.unheld_role_ids].sort(), [ROLE.alumni, ROLE.abroad].sort()),
      old,
    );
    await db.exec(`
      insert into events (id, chapter_id, name, start_time, end_time, unheld_role_ids) values
        ('${id("e4")}', '${WITH}', 'Chapter', now(), now() + interval '1 hour', '{}');`);
    check(
      "one the API makes now keeps the empty list it sends",
      same((await eventRow(id("e4"))).unheld_role_ids, []),
      await eventRow(id("e4")),
    );

    check(
      "a role members pick for themselves can't leave them out of anything",
      (await refused(
        `update roles set self_assignable = true where id = '${ROLE.abroad}'`,
      )) === "23514" &&
        (await refused(
          `update roles set included_in_events = true, self_assignable = true where id = '${ROLE.abroad}'`,
        )) === null &&
        (await refused(
          `update roles set included_in_points = false where id = '${ROLE.abroad}'`,
        )) === "23514",
      await switches(ROLE.abroad),
    );
  } catch (e) {
    check("role switches", false, {
      error: String(e?.message ?? e).split("\n")[0],
    });
  } finally {
    await db.exec("rollback;");
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name} (#8816)`);
      console.log(`        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
