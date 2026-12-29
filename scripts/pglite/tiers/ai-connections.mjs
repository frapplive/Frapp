import { db, miss } from "../harness.mjs";

// ─── Connected AI apps (#8039) ──────────────────────────────────────────────
//
// What keeps a member's own Claude or ChatGPT to the questions Frapp answers
// it is mostly SQL that no API test runs:
// - `custom_access_token_hook` gives an app's token an identity of its own.
//   Left as Auth issues it, the token is the member's whole sign-in;
// - no connection, an ended one, or a sign-in that asked for `openid` gets no
//   token at all, and so does an app's when the hook itself fails;
// - a member's ordinary sign-in is what it was;
// - `ai_connection` is no Postgres role, so PostgREST can never act as it;
// - a connection counts as live while its app has a session (#9419);
// - leaving the chapter ends the connection, and one member connects one
//   client once.
console.log("\n=== Functional: connected AI apps (20261229035138) ===");
try {
  const CH = "a8039000-0000-4000-8000-0000000000c1";
  const USER = "a8039000-0000-4000-8000-0000000000d1";
  const AUTH = "a8039000-0000-4000-8000-0000000000e1";
  const CLIENT = "a8039000-0000-4000-8000-0000000000f1";
  const ROW = "a8039000-0000-4000-8000-0000000000a1";
  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'Apps', 'U');
    insert into users (id, supabase_auth_id, email, display_name)
      values ('${USER}', '${AUTH}', 'apps@example.com', 'A');
    insert into members (user_id, chapter_id, role_ids) values ('${USER}', '${CH}', '{}');
  `);

  const own = {
    sub: AUTH,
    role: "authenticated",
    aud: "authenticated",
    email: "apps@example.com",
    user_metadata: { full_name: "A" },
    app_metadata: { provider: "email" },
    session_id: "s",
  };
  const app = { ...own, client_id: CLIENT, scope: "email" };
  const mint = async (claims, extra = {}) =>
    (
      await db.query(`select public.custom_access_token_hook($1::jsonb) as e`, [
        JSON.stringify({ user_id: AUTH, claims, ...extra }),
      ])
    ).rows[0].e;
  const refused = (event, code = 403) =>
    event.error?.http_code === code && !event.claims;
  const checks = [];

  checks.push([
    refused(await mint(app)),
    "an app with no connection gets no token",
  ]);
  await db.exec(`
    insert into ai_connections (id, chapter_id, user_id, client_id, app)
      values ('${ROW}', '${CH}', '${USER}', '${CLIENT}', 'claude');
  `);
  const { claims } = await mint(app);
  checks.push([
    claims?.sub === ROW &&
      claims.role === "ai_connection" &&
      claims.aud === "frapp-mcp",
    "a connected app's token names the connection, not the member",
  ]);
  checks.push([
    !JSON.stringify(claims).includes("apps@example.com") &&
      !JSON.stringify(claims).includes("full_name") &&
      !("active_chapter_id" in claims),
    "nothing about the member is on it",
  ]);
  checks.push([
    refused(await mint({ ...app, scope: "openid email" })) &&
      refused(await mint({ ...app, scope: undefined })),
    "asking for the member's own sign-in (openid), or not saying, is refused",
  ]);
  // Auth marks an app's sign-in three ways; any one is enough.
  const unmarked = { ...own, scope: "email" };
  checks.push([
    refused(
      await mint(unmarked, {
        authentication_method: "oauth_provider/authorization_code",
      }),
    ) &&
      refused(
        await mint({
          ...unmarked,
          amr: [{ method: "oauth_provider/authorization_code" }],
        }),
      ),
    "an app's sign-in is known by any of its marks",
  ]);
  checks.push([
    refused(await mint({ ...app, client_id: "not-a-uuid" }), 503),
    "a failure inside the hook gives an app nothing",
  ]);
  const ordinary = await mint(own);
  checks.push([
    ordinary.claims.sub === AUTH &&
      ordinary.claims.role === "authenticated" &&
      ordinary.claims.aud === "authenticated" &&
      ordinary.claims.email === "apps@example.com" &&
      ordinary.claims.active_chapter_id === CH,
    "a member's ordinary sign-in is unchanged",
  ]);
  checks.push([
    (await db.query(`select 1 from pg_roles where rolname = 'ai_connection'`))
      .rows.length === 0,
    "ai_connection is not a Postgres role",
  ]);

  const live = async (user = USER) =>
    (await db.query(`select id from live_ai_connections($1)`, [user])).rows.map(
      ({ id }) => id,
    );
  const session = (id, client, notAfter = "null", auth = AUTH) =>
    db.exec(
      `insert into auth.sessions (id, user_id, oauth_client_id, not_after)
         values ('${id}', '${auth}', ${client}, ${notAfter})`,
    );
  const justConnected = await live();
  await db.exec(
    `update ai_connections set created_at = now() - interval '1 day' where id = '${ROW}'`,
  );
  // None of these is this member's live sign-in for this app: their own
  // device, the app's that ran out, another app's, another member's.
  await session("a8039000-0000-4000-8000-0000000000b1", "null");
  await session(
    "a8039000-0000-4000-8000-0000000000b2",
    `'${CLIENT}'`,
    "now() - interval '1 day'",
  );
  await session("a8039000-0000-4000-8000-0000000000b4", "gen_random_uuid()");
  await session(
    "a8039000-0000-4000-8000-0000000000b5",
    `'${CLIENT}'`,
    "null",
    "a8039000-0000-4000-8000-0000000000c5",
  );
  const before = await live();
  await session("a8039000-0000-4000-8000-0000000000b3", `'${CLIENT}'`);
  const during = await live();
  const theirs = await live("a8039000-0000-4000-8000-0000000000c6");
  const grants = (
    await db.query(`
      select has_function_privilege('authenticated', 'live_ai_connections(uuid)', 'execute') as member,
             has_function_privilege('service_role', 'live_ai_connections(uuid)', 'execute') as api
    `)
  ).rows[0];
  checks.push([
    justConnected.join() === ROW &&
      before.length === 0 &&
      during.join() === ROW &&
      theirs.length === 0,
    "a connection is live while its app has a session, or is about to",
  ]);
  checks.push([
    grants.member === false && grants.api === true,
    "only the service role asks which are live",
  ]);
  await db.exec(
    `delete from auth.sessions where id::text like 'a8039000-0000-4000-8000-0000000000b%'`,
  );

  let twice = false;
  try {
    await db.exec(
      `insert into ai_connections (chapter_id, user_id, client_id, app)
         values ('${CH}', '${USER}', '${CLIENT}', 'claude')`,
    );
  } catch {
    twice = true;
  }
  checks.push([twice, "one member connects one client once"]);

  await db.exec(
    `delete from members where user_id = '${USER}' and chapter_id = '${CH}'`,
  );
  checks.push([refused(await mint(app)), "leaving the chapter ends it"]);

  for (const [ok, name] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#8039)`);
    }
  }

  await db.exec(`
    delete from chapters where id = '${CH}';
    delete from users where id = '${USER}';
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  connected AI apps (#8039)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
