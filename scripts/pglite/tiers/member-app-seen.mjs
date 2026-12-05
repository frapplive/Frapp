import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: which app each member last used, once a day (#6611) ===",
);
{
  // `AppSeenService` remembers the day it last wrote per member and app, but
  // a second API instance or a fresh process doesn't share that memo: the
  // once-a-day rule that holds across them is `record_member_app_seen`'s
  // `on conflict ... where`. The unit suite mocks the repository, so this is
  // the CI-run proof of that rule, of the tombstone guard, and of the trigger
  // that deletes a member's rows with their account (anonymize_user keeps the
  // users row, so the foreign key's cascade never fires).
  const USER = "a6611000-0000-4000-8000-0000000000a1";
  const OTHER = "a6611000-0000-4000-8000-0000000000a2";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const record = async (userId, app, platform, version, build) =>
    (
      await db.query(
        `select record_member_app_seen($1, $2, $3, $4, $5) as wrote`,
        [userId, app, platform, version, build],
      )
    ).rows[0].wrote;
  const row = async (userId, app) =>
    (
      await db.query(
        `select platform, version, build, last_seen_on = (now() at time zone 'utc')::date as today,
                xmin::text as xmin
           from member_app_seen where user_id = $1 and app = $2`,
        [userId, app],
      )
    ).rows[0] ?? null;
  const refused = async (label, sql) => {
    await db.exec(`savepoint p6611_${label};`);
    try {
      await db.exec(sql);
      return null;
    } catch (e) {
      return String(e?.message ?? e);
    } finally {
      await db.exec(`rollback to savepoint p6611_${label};`);
    }
  };

  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${USER}', gen_random_uuid(), 'a6611@example.test', 'App Seen'),
        ('${OTHER}', gen_random_uuid(), 'a6611b@example.test', 'App Seen Too');
    `);

    const first = await record(USER, "desktop", "windows", "0.4.1", null);
    const before = await row(USER, "desktop");
    const second = await record(USER, "desktop", "windows", "0.4.1", null);
    const otherDevice = await record(USER, "desktop", "mac", "0.4.2", null);
    const after = await row(USER, "desktop");
    check(
      "the first request of the day writes, and a second, even from another device, writes nothing",
      first === true &&
        second === false &&
        otherDevice === false &&
        after?.xmin === before?.xmin &&
        after?.platform === "windows" &&
        after?.version === "0.4.1" &&
        after?.today === true,
      { first, second, otherDevice, before, after },
    );

    const web = await record(USER, "web", null, null, null);
    const phone = await record(USER, "mobile", "ios", "0.13", 19);
    const apps = (
      await db.query(
        `select app from member_app_seen where user_id = $1 order by app`,
        [USER],
      )
    ).rows.map((r) => r.app);
    check(
      "each app a member uses gets its own row",
      web === true && phone === true && apps.join(",") === "desktop,mobile,web",
      { web, phone, apps },
    );

    await db.exec(
      `update member_app_seen set last_seen_on = last_seen_on - 1 where user_id = '${USER}' and app = 'mobile';`,
    );
    const nextDay = await record(USER, "mobile", "android", "0.14", 20);
    const moved = await row(USER, "mobile");
    check(
      "the first request of a new day moves the row to today and its device",
      nextDay === true &&
        moved?.today === true &&
        moved?.platform === "android" &&
        moved?.version === "0.14" &&
        moved?.build === 20,
      { nextDay, moved },
    );

    const badApp = await refused(
      "app",
      `select record_member_app_seen('${OTHER}', 'tv', null, null, null);`,
    );
    const badPlatform = await refused(
      "platform",
      `select record_member_app_seen('${OTHER}', 'desktop', 'amiga', '1.0', null);`,
    );
    const badVersion = await refused(
      "version",
      `select record_member_app_seen('${OTHER}', 'desktop', 'mac', '1.0-beta', null);`,
    );
    check(
      "an unknown app or platform, or a version that isn't digits and dots, is refused",
      /member_app_seen_app_check/.test(badApp ?? "") &&
        /member_app_seen_platform_check/.test(badPlatform ?? "") &&
        /member_app_seen_version_check/.test(badVersion ?? ""),
      { badApp, badPlatform, badVersion },
    );

    await record(OTHER, "web", null, null, null);
    await db.exec(`select anonymize_user('${USER}');`);
    const left = (
      await db.query(
        `select count(*)::int as n from member_app_seen where user_id = $1`,
        [USER],
      )
    ).rows[0].n;
    const kept = (
      await db.query(
        `select count(*)::int as n from member_app_seen where user_id = $1`,
        [OTHER],
      )
    ).rows[0].n;
    const afterDeletion = await record(USER, "web", null, null, null);
    const reinserted = (
      await db.query(
        `select count(*)::int as n from member_app_seen where user_id = $1`,
        [USER],
      )
    ).rows[0].n;
    check(
      "deleting an account deletes its rows, and a request still in flight writes none back",
      left === 0 && kept === 1 && afterDeletion === false && reinserted === 0,
      { left, kept, afterDeletion, reinserted },
    );

    const grants = (
      await db.query(`
        select has_function_privilege('authenticated', 'record_member_app_seen(uuid, text, text, text, integer)', 'execute') as auth_exec,
               has_function_privilege('anon', 'record_member_app_seen(uuid, text, text, text, integer)', 'execute') as anon_exec,
               has_table_privilege('authenticated', 'member_app_seen', 'select') as auth_select,
               (select relrowsecurity from pg_class where relname = 'member_app_seen') as rls
      `)
    ).rows[0];
    check(
      "only the service role reaches the table and the function",
      grants.auth_exec === false &&
        grants.anon_exec === false &&
        grants.auth_select === false &&
        grants.rls === true,
      grants,
    );
  } catch (e) {
    check(
      "member-app-seen scenario ran",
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
