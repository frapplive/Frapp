import { db, miss } from "../harness.mjs";

// ─── Switch account on the connect page (#9416) ─────────────────────────────
//
// The unit suite mocks the repository, so this is the CI-run proof that
// `release_app_sign_in_request` unties only the member's own request, only
// while it waits for an answer, and that no client can call it. PGlite has no
// GoTrue: `auth.oauth_authorizations` is the bootstrap's stub.
console.log(
  "\n=== Functional: letting go of an app's sign-in request (#9416) ===",
);
try {
  const id = (n) => `a9416000-0000-4000-8000-0000000000${n}`;
  const [ME, ME_AUTH, THEM, THEM_AUTH] = ["a1", "b1", "a2", "b2"].map(id);
  await db.exec(`
    begin;
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${ME}', '${ME_AUTH}', 'a9416@example.test', 'Jordan Reyes'),
      ('${THEM}', '${THEM_AUTH}', 'a9416b@example.test', 'Sam Okafor');
    insert into auth.oauth_authorizations (authorization_id, user_id, status, expires_at) values
      ('mine', '${ME_AUTH}', 'pending', now() + interval '5 minutes'),
      ('unopened', null, 'pending', now() + interval '5 minutes'),
      ('theirs', '${THEM_AUTH}', 'pending', now() + interval '5 minutes'),
      ('answered', '${ME_AUTH}', 'approved', now() + interval '5 minutes'),
      ('expired', '${ME_AUTH}', 'pending', now() - interval '1 minute');
  `);
  const release = async (request) =>
    (
      await db.query(`select release_app_sign_in_request($1, $2) as ok`, [
        ME,
        request,
      ])
    ).rows[0].ok;
  const checks = [
    [await release("mine"), "the member's own waiting request is let go of"],
    [await release("mine"), "and again, when the sign-out after it failed"],
    [await release("unopened"), "one nobody opened yet goes on"],
    [!(await release("theirs")), "another account's is refused"],
    [!(await release("answered")), "an answered one is over"],
    [!(await release("expired")), "an expired one is over"],
    [!(await release("nothing")), "an unknown one is over"],
  ];
  const held = (
    await db.query(
      `select authorization_id from auth.oauth_authorizations
        where user_id is not null order by 1`,
    )
  ).rows.map((row) => row.authorization_id);
  checks.push([
    held.join() === "answered,expired,theirs",
    `only the member's own waiting request changed (tied: ${held})`,
  ]);
  const callers = (
    await db.query(
      `select rolname from pg_roles
        where rolname in ('anon', 'authenticated', 'service_role')
          and has_function_privilege(rolname, 'release_app_sign_in_request(uuid, text)', 'execute')`,
    )
  ).rows.map((row) => row.rolname);
  checks.push([callers.join() === "service_role", "only the API may call it"]);
  for (const [ok, name] of checks) {
    if (ok) console.log(`OK    ${name}`);
    else {
      miss();
      console.log(`MISS  ${name} (#9416)`);
    }
  }
} catch (e) {
  miss();
  console.log(
    `MISS  letting go of an app's sign-in request (#9416)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
} finally {
  await db.exec("rollback;");
}
