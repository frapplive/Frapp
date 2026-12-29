import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: signed-in devices touch only the member's own sessions (#6564) ===",
);
{
  // The unit suite mocks the repository, so this is the CI-run proof that
  // each `security definer` function in 20261216064227_member_devices.sql
  // matches the member's `users.id` to `auth.sessions.user_id` and never
  // reaches another member's session, that a sign-out takes the row with it
  // (the foreign key's cascade), and that only the service role may call any
  // of them. PGlite has no GoTrue: `auth.sessions` is the bootstrap's stub.
  const ME = "a6564000-0000-4000-8000-0000000000a1";
  const ME_AUTH = "a6564000-0000-4000-8000-0000000000b1";
  const THEM = "a6564000-0000-4000-8000-0000000000a2";
  const THEM_AUTH = "a6564000-0000-4000-8000-0000000000b2";
  const HERE = "a6564000-0000-4000-8000-0000000000c1";
  const OLD_PHONE = "a6564000-0000-4000-8000-0000000000c2";
  const LAPTOP = "a6564000-0000-4000-8000-0000000000c3";
  const EXPIRED = "a6564000-0000-4000-8000-0000000000c4";
  const THEIRS = "a6564000-0000-4000-8000-0000000000c9";
  // A connected AI app's sign-in: a session of the member's, but no device.
  const APP = "a6564000-0000-4000-8000-0000000000c5";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const sessions = async () =>
    (await db.query(`select id from auth.sessions order by id`)).rows.map(
      (r) => r.id,
    );

  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${ME}', '${ME_AUTH}', 'a6564@example.test', 'Jordan Reyes'),
        ('${THEM}', '${THEM_AUTH}', 'a6564b@example.test', 'Sam Okafor');
      insert into auth.sessions (id, user_id, created_at, updated_at, not_after, user_agent) values
        ('${HERE}', '${ME_AUTH}', now() - interval '1 day', now(), null, null),
        ('${OLD_PHONE}', '${ME_AUTH}', now() - interval '40 days', now() - interval '30 days', null, null),
        ('${LAPTOP}', '${ME_AUTH}', now() - interval '3 days', now() - interval '2 days', null, 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0'),
        ('${EXPIRED}', '${ME_AUTH}', now() - interval '90 days', now() - interval '60 days', now() - interval '1 day', null),
        ('${THEIRS}', '${THEM_AUTH}', now(), now(), null, null);
      insert into auth.sessions (id, user_id, created_at, updated_at, oauth_client_id)
        values ('${APP}', '${ME_AUTH}', now(), now(), gen_random_uuid());
    `);

    const wrote = (
      await one(
        `select record_member_device($1, $2, 'mobile', 'ios', 'iPhone 17') as w`,
        [ME, HERE],
      )
    ).w;
    const wroteTheirs = (
      await one(
        `select record_member_device($1, $2, 'web', null, 'Chrome on Windows') as w`,
        [ME, THEIRS],
      )
    ).w;
    const keptLabel = (
      await one(
        `select record_member_device($1, $2, 'mobile', 'ios', null) as w`,
        [ME, HERE],
      )
    ).w;
    const label = (
      await one(`select label from member_devices where session_id = $1`, [
        HERE,
      ])
    )?.label;
    check(
      "a request records its own session, keeps the label when one isn't sent, and never another member's",
      wrote === true &&
        wroteTheirs === false &&
        keptLabel === true &&
        label === "iPhone 17",
      { wrote, wroteTheirs, keptLabel, label },
    );

    const listed = (
      await db.query(`select * from list_member_devices($1)`, [ME])
    ).rows;
    const ids = listed.map((r) => r.session_id);
    check(
      "the list is the member's live devices only, newest first, with no app and no address",
      ids.length === 3 &&
        ids[0] === HERE &&
        !ids.includes(EXPIRED) &&
        !ids.includes(THEIRS) &&
        !ids.includes(APP) &&
        listed.find((r) => r.session_id === HERE)?.label === "iPhone 17" &&
        listed
          .find((r) => r.session_id === LAPTOP)
          ?.user_agent?.includes("Chrome") &&
        !Object.keys(listed[0]).includes("ip"),
      { ids, columns: Object.keys(listed[0] ?? {}) },
    );

    const theirs = (
      await one(`select sign_out_member_device($1, $2) as ok`, [ME, THEIRS])
    ).ok;
    const mine = (
      await one(`select sign_out_member_device($1, $2) as ok`, [ME, OLD_PHONE])
    ).ok;
    const again = (
      await one(`select sign_out_member_device($1, $2) as ok`, [ME, OLD_PHONE])
    ).ok;
    const left = await sessions();
    check(
      "signing out ends only the member's own session, once",
      theirs === false &&
        mine === true &&
        again === false &&
        left.includes(THEIRS) &&
        !left.includes(OLD_PHONE),
      { theirs, mine, again, left },
    );

    const alive = await one(
      `select member_session_alive($1) as here, member_session_alive($2) as gone,
                member_session_alive($3) as expired`,
      [HERE, OLD_PHONE, EXPIRED],
    );
    check(
      "a session is live until it is signed out or passes its not_after",
      alive.here === true && alive.gone === false && alive.expired === false,
      alive,
    );

    const count = (
      await one(`select sign_out_other_member_devices($1, $2) as n`, [ME, HERE])
    ).n;
    const finally_ = await sessions();
    const rows = (
      await one(
        `select count(*)::int as n from member_devices where user_id = $1`,
        [ME],
      )
    ).n;
    check(
      "signing out everywhere else keeps this one, a connected app and the other member's, and the row of a signed-out session goes with it",
      count === 2 &&
        finally_.length === 3 &&
        finally_.includes(APP) &&
        finally_.includes(HERE) &&
        finally_.includes(THEIRS) &&
        rows === 1,
      { count, finally_, rows },
    );

    const grants = await one(`
      select has_function_privilege('authenticated', 'sign_out_member_device(uuid, uuid)', 'execute') as auth_out,
             has_function_privilege('anon', 'list_member_devices(uuid)', 'execute') as anon_list,
             has_function_privilege('authenticated', 'member_session_alive(uuid)', 'execute') as auth_alive,
             has_function_privilege('service_role', 'sign_out_other_member_devices(uuid, uuid)', 'execute') as service_out,
             has_table_privilege('authenticated', 'member_devices', 'select') as auth_select,
             (select relrowsecurity from pg_class where relname = 'member_devices') as rls
    `);
    check(
      "only the service role reaches the table and the functions",
      grants.auth_out === false &&
        grants.anon_list === false &&
        grants.auth_alive === false &&
        grants.service_out === true &&
        grants.auth_select === false &&
        grants.rls === true,
      grants,
    );
  } catch (e) {
    check(
      "member-devices scenario ran",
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
