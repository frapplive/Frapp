import { db, miss } from "../harness.mjs";

console.log("\n=== Functional: who gets the beta ring (#7336) ===");
{
  // The rule is `release_ring_of`'s SQL, and the unit suite mocks the
  // repository, so this is the CI-run proof of it: the chapter's ring, the
  // alumni in it, a person's own row, and the deleted account.
  const BETA = "a7336000-0000-4000-8000-0000000000c1";
  const PLAIN = "a7336000-0000-4000-8000-0000000000c2";
  const user = (n) => `a7336000-0000-4000-8000-0000000000a${n}`;
  const ACTIVE = user(1);
  const GRAD = user(2);
  const ELSEWHERE = user(3);
  const GRAD_AND_ACTIVE = user(4);
  const NOBODY = user(5);
  const BETA_ALUMNI = "a7336000-0000-4000-8000-0000000000b1";
  const BETA_MEMBER = "a7336000-0000-4000-8000-0000000000b2";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const ringOf = async (id) => {
    const { rows } = await db.query(`select * from release_ring_of($1)`, [id]);
    return rows.length === 1
      ? `${rows[0].own_ring ?? "-"}/${rows[0].default_ring}`
      : `${rows.length} rows`;
  };
  const refused = async (label, sql) => {
    await db.exec(`savepoint p7336_${label};`);
    try {
      await db.exec(sql);
      return null;
    } catch (e) {
      return String(e?.message ?? e);
    } finally {
      await db.exec(`rollback to savepoint p7336_${label};`);
    }
  };

  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${ACTIVE}', gen_random_uuid(), 'a7336a@example.test', 'Active'),
        ('${GRAD}', gen_random_uuid(), 'a7336b@example.test', 'Grad'),
        ('${ELSEWHERE}', gen_random_uuid(), 'a7336c@example.test', 'Elsewhere'),
        ('${GRAD_AND_ACTIVE}', gen_random_uuid(), 'a7336d@example.test', 'Both'),
        ('${NOBODY}', gen_random_uuid(), 'a7336e@example.test', 'No Chapter');
      insert into chapters (id, name, university) values
        ('${BETA}', 'Beta Chapter', 'Test U'),
        ('${PLAIN}', 'Plain Chapter', 'Test U');
      insert into roles (id, chapter_id, name, system_key) values
        ('${BETA_ALUMNI}', '${BETA}', 'Grads', 'ALUMNI'),
        ('${BETA_MEMBER}', '${BETA}', 'Brothers', null);
      insert into members (user_id, chapter_id, role_ids) values
        ('${ACTIVE}', '${BETA}', array['${BETA_MEMBER}']::text[]),
        ('${GRAD}', '${BETA}', array['${BETA_ALUMNI}']::text[]),
        ('${ELSEWHERE}', '${PLAIN}', '{}'),
        ('${GRAD_AND_ACTIVE}', '${BETA}', array['${BETA_ALUMNI}', '${BETA_MEMBER}']::text[]);
    `);

    check(
      "with no ring set anywhere, everyone is stable",
      (await ringOf(ACTIVE)) === "-/stable" &&
        (await ringOf(NOBODY)) === "-/stable",
      [await ringOf(ACTIVE), await ringOf(NOBODY)],
    );

    await db.exec(`
      insert into chapter_release_rings (chapter_id, ring) values ('${BETA}', 'beta');
    `);
    const got = {
      active: await ringOf(ACTIVE),
      grad: await ringOf(GRAD),
      both: await ringOf(GRAD_AND_ACTIVE),
      elsewhere: await ringOf(ELSEWHERE),
      nobody: await ringOf(NOBODY),
      unknown: await ringOf("a7336000-0000-4000-8000-0000000000ff"),
    };
    check(
      "a beta chapter's members are beta, its alumni included, and everyone else is stable",
      got.active === "-/beta" &&
        got.grad === "-/beta" &&
        got.both === "-/beta" &&
        got.elsewhere === "-/stable" &&
        got.nobody === "-/stable" &&
        got.unknown === "-/stable",
      got,
    );

    await db.exec(`
      insert into user_release_rings (user_id, ring, set_by) values
        ('${GRAD}', 'stable', '${ACTIVE}'), ('${ELSEWHERE}', 'beta', '${ACTIVE}'),
        ('${ACTIVE}', 'stable', '${ACTIVE}');
    `);
    check(
      "a person's own ring comes back beside their default",
      (await ringOf(GRAD)) === "stable/beta" &&
        (await ringOf(ELSEWHERE)) === "beta/stable" &&
        (await ringOf(ACTIVE)) === "stable/beta",
      [await ringOf(GRAD), await ringOf(ELSEWHERE), await ringOf(ACTIVE)],
    );

    await db.exec(`
      update chapter_release_rings set ring = 'stable' where chapter_id = '${BETA}';
      delete from user_release_rings where user_id = '${ACTIVE}';
    `);
    check(
      "a chapter set back to stable takes its members with it",
      (await ringOf(ACTIVE)) === "-/stable",
      await ringOf(ACTIVE),
    );

    const badChapter = await refused(
      "chapter",
      `insert into chapter_release_rings (chapter_id, ring) values ('${PLAIN}', 'alpha');`,
    );
    const badUser = await refused(
      "user",
      `insert into user_release_rings (user_id, ring) values ('${NOBODY}', 'Beta');`,
    );
    check(
      "a ring that isn't beta or stable is refused",
      /chapter_release_rings_ring_check/.test(badChapter ?? "") &&
        /user_release_rings_ring_check/.test(badUser ?? ""),
      { badChapter, badUser },
    );

    await db.exec(`
      update chapter_release_rings set ring = 'beta' where chapter_id = '${BETA}';
      insert into user_release_rings (user_id, ring) values ('${ACTIVE}', 'beta');
      select anonymize_user('${ACTIVE}');
    `);
    const kept = (
      await db.query(`select user_id::text as id from user_release_rings`)
    ).rows.map((r) => r.id);
    check(
      "deleting an account drops its own ring and leaves it stable; another person's stays",
      (await ringOf(ACTIVE)) === "-/stable" &&
        kept.length === 2 &&
        kept.includes(GRAD) &&
        kept.includes(ELSEWHERE),
      { ring: await ringOf(ACTIVE), kept },
    );

    // `anonymize_user` drops the memberships, so only a leftover one reaches
    // the function's own guard.
    await db.exec(`
      insert into members (user_id, chapter_id, role_ids)
        values ('${ACTIVE}', '${BETA}', array['${BETA_MEMBER}']::text[]);
    `);
    check(
      "a deleted account still listed in a beta chapter is stable",
      (await ringOf(ACTIVE)) === "-/stable",
      await ringOf(ACTIVE),
    );

    const grants = (
      await db.query(`
        select has_function_privilege('authenticated', 'release_ring_of(uuid)', 'execute') as auth_exec,
               has_function_privilege('anon', 'release_ring_of(uuid)', 'execute') as anon_exec,
               bool_or(has_table_privilege(r, t, p)) as client_table,
               (select bool_and(relrowsecurity) from pg_class
                 where relname in ('chapter_release_rings', 'user_release_rings')) as rls
          from unnest(array['anon', 'authenticated']) r,
               unnest(array['chapter_release_rings', 'user_release_rings']) t,
               unnest(array['select', 'insert', 'update', 'delete']) p
      `)
    ).rows[0];
    check(
      "only the service role reaches the tables and the read",
      grants.auth_exec === false &&
        grants.anon_exec === false &&
        grants.client_table === false &&
        grants.rls === true,
      grants,
    );
  } catch (e) {
    check(
      "release-rings scenario ran",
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
