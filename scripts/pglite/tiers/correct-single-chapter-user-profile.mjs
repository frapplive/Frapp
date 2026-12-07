import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: an officer's profile correction writes only a one-chapter member (#4484) ===",
);
{
  // `PATCH /v1/members/{id}/profile` writes the shared `users` row through
  // `correct_single_chapter_user_profile`, which locks the row and re-checks
  // memberships before it writes. The unit suites mock the RPC, so this is the
  // CI-run proof of what the function itself answers. The lock order against a
  // concurrent membership insert needs two connections, which PGlite doesn't
  // have; the PR for #4484 proved it by hand on local Supabase.
  const A = "a4484000-0000-4000-8000-00000000000a";
  const B = "a4484000-0000-4000-8000-00000000000b";
  const USER = "a4484000-0000-4000-8000-0000000000a1";
  const GONE = "a4484000-0000-4000-8000-0000000000a2";
  const LEFT = "a4484000-0000-4000-8000-0000000000a3";
  const NOBODY = "a4484000-0000-4000-8000-0000000000ff";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const correct = async (userId, chapterId, setName, name, setYear, year) =>
    (
      await db.query(
        `select correct_single_chapter_user_profile($1, $2, $3, $4, $5, $6) as r`,
        [userId, chapterId, setName, name, setYear, year],
      )
    ).rows[0].r;
  const row = async (id) =>
    (
      await db.query(
        `select display_name, graduation_year from users where id = $1`,
        [id],
      )
    ).rows[0];

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${A}', 'A', 'U'), ('${B}', 'B', 'U');
      insert into users (id, supabase_auth_id, email, display_name, graduation_year)
        values ('${USER}', gen_random_uuid(), 'a4484@example.test', 'Jonh', 2026),
               ('${GONE}', gen_random_uuid(), 'a4484b@example.test', 'Gone', 2025),
               ('${LEFT}', gen_random_uuid(), 'a4484c@example.test', 'Left', 2024);
      insert into members (user_id, chapter_id) values ('${USER}', '${A}'), ('${GONE}', '${A}');
      update users set deleted_at = now() where id = '${GONE}';
    `);

    const named = await correct(USER, A, true, "John", false, null);
    check(
      "a one-chapter member's name is written, and the year left alone",
      named === "written" &&
        (await row(USER)).display_name === "John" &&
        (await row(USER)).graduation_year === 2026,
      { named, row: await row(USER) },
    );

    const cleared = await correct(USER, A, false, null, true, null);
    check(
      "a null year with its flag set clears it",
      cleared === "written" && (await row(USER)).graduation_year === null,
      { cleared, row: await row(USER) },
    );

    // Removed from A (or left) while the request ran: no membership anywhere.
    const notHere = await correct(LEFT, A, true, "Renamed", false, null);
    check(
      "a person no longer in the chapter gets not_member and writes nothing",
      notHere === "not_member" && (await row(LEFT)).display_name === "Left",
      { notHere, row: await row(LEFT) },
    );

    await db.exec(
      `insert into members (user_id, chapter_id) values ('${USER}', '${B}');`,
    );
    const twoChapters = await correct(USER, A, true, "Renamed", false, null);
    check(
      "a person in another chapter too gets other_chapter and writes nothing",
      twoChapters === "other_chapter" &&
        (await row(USER)).display_name === "John",
      { twoChapters, row: await row(USER) },
    );

    const tombstone = await correct(GONE, A, true, "Back", false, null);
    const absent = await correct(NOBODY, A, true, "X", false, null);
    check(
      "a tombstoned or absent user gets missing and writes nothing",
      tombstone === "missing" &&
        absent === "missing" &&
        (await row(GONE)).display_name === "Gone",
      { tombstone, absent },
    );

    const grants = (
      await db.query(`
        select
          has_function_privilege('authenticated',
            'public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer)', 'execute') as authed,
          has_function_privilege('anon',
            'public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer)', 'execute') as anon
      `)
    ).rows[0];
    check(
      "neither anon nor authenticated may call it",
      grants.authed === false && grants.anon === false,
      grants,
    );
  } catch (e) {
    check(
      "correct-single-chapter-user-profile scenario ran",
      false,
      String(e?.message ?? e).split("\n")[0],
    );
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`,
      );
    }
  }
}
