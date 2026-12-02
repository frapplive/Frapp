import { db, miss } from "../harness.mjs";

// ─── Folder levels: Can view, Can edit, Can manage (#6449 item 6) ───────────
//
// The API's unit suite mocks `set_document_folder_access` and never runs the
// trigger, so the rules only the database keeps are proven here:
// - a level goes to a tier or a role, never a group (the check constraints);
//   a null list is stored as an empty one;
// - an entry holds one level, and on a limited folder nobody holds a level
//   the folder doesn't show to (`chapter_document_folders_keep_levels`),
//   which is what makes the legacy screens' who-can-see save take a dropped
//   entry's level with it;
// - deleting a role or a tier takes its entry off the level lists, on a
//   folder everyone sees too;
// - a repeating meeting's own folder starts with the Minutes folder's levels;
// - the save lands only on the lists its caller read, and on those of the
//   folders under it the caller names that held the same lists, never on one
//   with lists of its own, one that only shares a name's start, another
//   chapter's, or one the caller didn't name (a folder hidden from them);
// - a folder made inside another takes its parent's name and lists as they
//   are when it is written.
try {
  const CH = "d6449000-0000-4000-8000-00000000000a";
  const OTHER = "d6449000-0000-4000-8000-00000000000b";
  const U = "d6449000-0000-4000-8000-0000000000a0";
  const T_EXEC = "d6449000-0000-4000-8000-0000000000e1";
  const T_SPARE = "d6449000-0000-4000-8000-0000000000e2";
  const R_VP = "d6449000-0000-4000-8000-0000000000f1";
  const R_CHAIR = "d6449000-0000-4000-8000-0000000000f2";
  const R_GONE = "d6449000-0000-4000-8000-0000000000f3";
  const tier = (id) => `tier:${id}`;
  const role = (id) => `role:${id}`;
  const GROUP = "group:d6449000-0000-4000-8000-0000000000c1";
  const f = (n) => `d6449000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
  const arr = (list) =>
    list === null ? "null" : `array[${list.map((e) => `'${e}'`).join(",")}]::text[]`;

  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH}', 'Levels', 'U'), ('${OTHER}', 'Other levels', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${U}', gen_random_uuid(), 'folder-levels@example.com', 'A');
    insert into role_tiers (id, chapter_id, position, name) values
      ('${T_EXEC}', '${CH}', 1, 'Exec'), ('${T_SPARE}', '${CH}', 2, 'Spare');
    insert into roles (id, chapter_id, name, is_system, display_order, permissions, tier_id) values
      ('${R_VP}', '${CH}', 'VP', false, 20, '{}', '${T_EXEC}'),
      ('${R_CHAIR}', '${CH}', 'Chair', false, 21, '{}', null),
      ('${R_GONE}', '${CH}', 'Going', false, 22, '{}', null);
  `);

  const rejects = async (sql) => {
    try {
      await db.exec(sql);
      return false;
    } catch {
      return true;
    }
  };
  const row = async (sql) => (await db.query(sql)).rows[0];
  const lists = async (id) => {
    const r = await row(
      `select who_can_see, can_edit, can_manage from chapter_document_folders where id = '${id}'`,
    );
    return JSON.stringify([r.who_can_see, r.can_edit, r.can_manage]);
  };
  const is = (...expected) => JSON.stringify(expected);
  const save = async (
    chapter,
    id,
    expected,
    next,
    inside = [],
  ) =>
    (
      await row(
        `select public.set_document_folder_access('${chapter}', '${id}',
           ${arr(expected[0])}, ${arr(expected[1])}, ${arr(expected[2])},
           ${arr(next[0])}, ${arr(next[1])}, ${arr(next[2])},
           array[${inside.map((x) => `'${x}'`).join(",")}]::uuid[]) as r`,
      )
    ).r;
  const checks = [];

  // 1. What a level list may hold.
  await db.exec(
    `insert into chapter_document_folders (id, chapter_id, name) values ('${f(1)}', '${CH}', 'Open');`,
  );
  checks.push([
    (await rejects(
      `update chapter_document_folders set can_edit = array['${GROUP}'] where id = '${f(1)}';`,
    )) &&
      (await rejects(
        `update chapter_document_folders set can_manage = array['everyone'] where id = '${f(1)}';`,
      )) &&
      // Null is stored as the empty list (the trigger rebuilds both lists).
      !(await rejects(
        `update chapter_document_folders set can_edit = null where id = '${f(1)}';`,
      )) &&
      (await lists(f(1))) === is(null, [], []),
    "a level goes to a tier or a role: a group or another word is refused, and a new folder gives none",
  ]);

  // 2. One level each, inside who can see.
  await db.exec(`
    insert into chapter_document_folders (id, chapter_id, name, who_can_see, can_edit, can_manage) values
      ('${f(2)}', '${CH}', 'Rush',
        ${arr([tier(T_EXEC), role(R_VP)])},
        ${arr([role(R_VP), role(R_CHAIR), tier(T_EXEC), tier(T_EXEC)])},
        ${arr([role(R_VP)])});
  `);
  checks.push([
    (await lists(f(2))) ===
      is([tier(T_EXEC), role(R_VP)], [tier(T_EXEC)], [role(R_VP)]),
    "an entry holds one level (Can manage over Can edit, once), and none on a folder that doesn't show to it",
  ]);

  // 3. The legacy screens' save writes who_can_see alone.
  await db.exec(
    `update chapter_document_folders set who_can_see = ${arr([tier(T_EXEC)])} where id = '${f(2)}';`,
  );
  checks.push([
    (await lists(f(2))) === is([tier(T_EXEC)], [tier(T_EXEC)], []),
    "a who-can-see save that drops an entry takes its level with it, in the same statement",
  ]);

  // 4. Everyone sees it: levels stand on their own.
  await db.exec(
    `update chapter_document_folders
        set can_edit = ${arr([role(R_CHAIR), role(R_GONE)])}, can_manage = ${arr([tier(T_SPARE), role(R_GONE)])}
      where id = '${f(1)}';`,
  );
  checks.push([
    (await lists(f(1))) ===
      is(null, [role(R_CHAIR)], [role(R_GONE), tier(T_SPARE)]),
    "a folder everyone sees keeps a level for anyone named",
  ]);

  // 5. Deleting a role or a tier strips its entry, where who_can_see is null too.
  await db.exec(`
    delete from roles where id = '${R_GONE}';
    delete from role_tiers where id = '${T_SPARE}';
  `);
  checks.push([
    (await lists(f(1))) === is(null, [role(R_CHAIR)], []),
    "deleting a role or a tier takes its entry off the level lists of a folder everyone sees",
  ]);

  // 6. A repeating meeting's own folder starts with the Minutes folder's levels.
  await db.exec(`
    insert into chapter_document_folders (id, chapter_id, name, minutes_series_key, can_manage) values
      ('${f(3)}', '${CH}', 'Minutes', 'root', ${arr([role(R_VP)])});
    insert into chapter_document_folders (id, chapter_id, name, minutes_series_key) values
      ('${f(4)}', '${CH}', 'Minutes / Chapter Meeting', '${f(90)}'),
      ('${f(5)}', '${OTHER}', 'Minutes / Chapter Meeting', '${f(91)}');
  `);
  checks.push([
    (await lists(f(4))) === is(null, [], [role(R_VP)]) &&
      (await lists(f(5))) === is(null, [], []),
    "a series' minutes folder starts with its chapter's Minutes folder's levels, and none where there is no Minutes folder",
  ]);

  // 7. The save: only on the lists its caller read.
  const before = await lists(f(2));
  const stale = await save(
    CH,
    f(2),
    [null, [], []],
    [null, [], [role(R_CHAIR)]],
  );
  const missing = await save(
    OTHER,
    f(2),
    [[tier(T_EXEC)], [tier(T_EXEC)], []],
    [null, [], []],
  );
  checks.push([
    stale.status === "stale" &&
      missing.status === "missing" &&
      (await lists(f(2))) === before,
    "a save over lists that moved answers stale, one from another chapter answers missing, and neither changes anything",
  ]);

  // 8. Saved, and the folders inside that held the same lists.
  await db.exec(`
    insert into chapter_document_folders (id, chapter_id, name, who_can_see, can_edit) values
      ('${f(10)}', '${CH}', 'Rush / Flyers', ${arr([tier(T_EXEC)])}, ${arr([tier(T_EXEC)])}),
      ('${f(11)}', '${CH}', 'Rush / Flyers / 2025', ${arr([tier(T_EXEC)])}, ${arr([tier(T_EXEC)])}),
      ('${f(12)}', '${CH}', 'Rush / Bids', ${arr([tier(T_EXEC)])}, '{}'),
      ('${f(13)}', '${CH}', 'Rush Week', ${arr([tier(T_EXEC)])}, ${arr([tier(T_EXEC)])}),
      ('${f(14)}', '${OTHER}', 'Rush / Flyers', ${arr([tier(T_EXEC)])}, ${arr([tier(T_EXEC)])});
  `);
  const alone = await save(
    CH,
    f(2),
    // The lists as read, in another order than stored: still the same lists.
    [[tier(T_EXEC)], [tier(T_EXEC)], []],
    [[tier(T_EXEC), role(R_VP)], [tier(T_EXEC)], [role(R_VP)]],
  );
  checks.push([
    alone.status === "saved" &&
      alone.inside_changed === 0 &&
      alone.inside_kept === 0 &&
      alone.folder.id === f(2) &&
      JSON.stringify(alone.folder.can_manage) === is(role(R_VP)) &&
      (await lists(f(10))) === is([tier(T_EXEC)], [tier(T_EXEC)], []),
    "a save without the folders inside changes that folder alone and answers it as stored",
  ]);

  // Put the two following folders back in step with Rush, then save for all.
  await db.exec(`
    update chapter_document_folders
       set who_can_see = ${arr([tier(T_EXEC), role(R_VP)])}, can_manage = ${arr([role(R_VP)])}
     where id in ('${f(10)}', '${f(11)}');
  `);
  await db.exec(`
    insert into chapter_document_folders (id, chapter_id, name, who_can_see, can_edit, can_manage) values
      ('${f(15)}', '${CH}', 'Rush / Hidden', ${arr([tier(T_EXEC), role(R_VP)])}, ${arr([tier(T_EXEC)])}, ${arr([role(R_VP)])});
  `);
  const next = [[role(R_CHAIR), role(R_VP)], [role(R_CHAIR)], [role(R_VP)]];
  const all = await save(
    CH,
    f(2),
    [[role(R_VP), tier(T_EXEC)], [tier(T_EXEC)], [role(R_VP)]],
    next,
    // Everything the caller sees: the two that follow, the one with its own
    // lists, a name that only starts the same, and another chapter's folder.
    // `Rush / Hidden` follows Rush too, but the caller doesn't see it.
    [f(10), f(11), f(12), f(13), f(14)],
  );
  checks.push([
    all.status === "saved" &&
      all.inside_changed === 2 &&
      all.inside_kept === 1 &&
      // Hidden from the caller: neither rewritten nor counted.
      (await lists(f(15))) ===
        is([tier(T_EXEC), role(R_VP)], [tier(T_EXEC)], [role(R_VP)]) &&
      (await lists(f(2))) === is(...next) &&
      (await lists(f(10))) === is(...next) &&
      (await lists(f(11))) === is(...next) &&
      // Its own lists: kept.
      (await lists(f(12))) === is([tier(T_EXEC)], [], []) &&
      // A name that only starts the same is not inside it.
      (await lists(f(13))) === is([tier(T_EXEC)], [tier(T_EXEC)], []) &&
      // Another chapter's folder of the same name.
      (await lists(f(14))) === is([tier(T_EXEC)], [tier(T_EXEC)], []),
    "of the folders inside it the caller names, those that held the same lists take the new ones; one with its own, a name that only starts the same, another chapter's, and one the caller didn't name are left",
  ]);

  // 9. A folder made inside another: its parent's name and lists as they are
  //    now, in one statement.
  const inside = async (chapter, parent, name, order = null, max = 100) =>
    (
      await row(
        `select public.create_document_folder_inside('${chapter}', '${parent}', '${name}', ${order}, ${max}) as r`,
      )
    ).r;
  const made = await inside(CH, f(2), "Bid day");
  const ordered = await inside(CH, f(2), "Formal", 3);
  const highest = await row(
    `select max(sort_order) as n from chapter_document_folders where chapter_id = '${CH}' and id <> '${made.folder?.id}' and id <> '${ordered.folder?.id}'`,
  );
  checks.push([
    made.status === "created" &&
      made.folder.name === "Rush / Bid day" &&
      made.folder.sort_order === highest.n + 1 &&
      (await lists(made.folder.id)) === is(...next) &&
      ordered.folder.sort_order === 3,
    "a folder made inside another is named under it, starts with its three lists, and goes last unless given a place",
  ]);
  checks.push([
    (await inside(OTHER, f(2), "Theirs")).status === "missing" &&
      (await inside(CH, f(2), "x".repeat(94))).status === "too_long" &&
      (await rejects(
        `select public.create_document_folder_inside('${CH}', '${f(2)}', 'Bid day', null, 100);`,
      )) &&
      (await row(
        `select count(*)::int as n from chapter_document_folders where name like 'Rush / %' and chapter_id = '${OTHER}'`,
      )).n === 1,
    "one from another chapter answers missing, a name past the limit answers too_long, a name the chapter uses is refused, and none makes a folder",
  ]);

  // 10. API-only.
  const grants = await row(`
    select
      (select count(*)::int from pg_roles where rolname = 'authenticated') as has_role,
      coalesce((
        select has_function_privilege('authenticated',
          'public.set_document_folder_access(uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[])',
          'execute')
          from pg_roles where rolname = 'authenticated'), false) as can_run,
      coalesce((
        select has_function_privilege('authenticated',
          'public.create_document_folder_inside(uuid, uuid, text, integer, integer)',
          'execute')
          from pg_roles where rolname = 'authenticated'), false) as can_make
  `);
  checks.push([
    grants.can_run === false && grants.can_make === false,
    "a signed-in member's own connection can run neither function",
  ]);

  console.log("\n=== Folder levels: Can view, Can edit, Can manage (#6449) ===");
  for (const [ok, name] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#6449)`);
    }
  }

  await db.exec(`
    delete from chapters where id in ('${CH}', '${OTHER}');
    delete from users where id = '${U}';
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  folder levels (#6449)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
