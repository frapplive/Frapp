import { db, miss } from "../harness.mjs";

// ─── The deploy walk's chapter and its fence (#7640) ─────────────────────────
//
// 20261212010159_deploy_walk_chapter.sql makes a synthetic chapter that each
// API deploy signs into, and `deploy_walk_reset()`, which hard-deletes what a
// walk wrote. The reset runs against the real database beside real chapters,
// so this tier is where its fence is held. What each scenario catches:
// - the fixture exists, synthetic, opted out of analytics, every AI switch off;
// - a synthetic chapter with a Stripe customer is refused;
// - no walk function or table is reachable by `anon` or `authenticated`;
// - enroll records the walk's accounts and gives each its profile and exactly
//   one membership, dropping any other;
// - enroll refuses an account that already holds someone else's profile;
// - reset empties the walk chapter's messages, its people's push tokens and
//   any channel beside the fixture's two, and leaves the fixture whole;
// - reset leaves a real chapter's channel, its messages (one of them written
//   by a walk account) and a real person's push token untouched, so a filter
//   widened to another chapter, or to whatever a walk account wrote, fails here.
//
// Nothing here needs the `auth` schema: the walk's functions never touch it.

const WALK = "d0e9a1c0-0000-4000-8000-000000000001";
const WALK_CHANNEL = "d0e9a1c0-0000-4000-8000-000000000004";
const OFFICERS_CHANNEL = "d0e9a1c0-0000-4000-8000-000000000005";
const REAL = "f7e70000-0000-4000-8000-000000007640";
const REAL_CHANNEL = "f7e70001-0000-4000-8000-000000007640";
const REAL_USER = "f7e70002-0000-4000-8000-000000007640";
const OTHER_CHAPTER = "f7e70003-0000-4000-8000-000000007640";
const AUTH_OFFICER = "f7e70004-0000-4000-8000-000000007640";
const AUTH_MEMBER = "f7e70005-0000-4000-8000-000000007640";
const WALK_DM = "f7e70006-0000-4000-8000-000000007640";
const REAL_AUTH = "f7e70007-0000-4000-8000-000000007640";

const scenarios = [];
const check = (name, got, want) =>
  scenarios.push({
    name,
    got: JSON.stringify(got),
    want: JSON.stringify(want),
  });
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const refusal = async (sql, pattern) => {
  try {
    await db.query(sql);
    return "accepted";
  } catch (e) {
    return pattern.test(String(e?.message)) ? "refused" : String(e?.message);
  }
};
const walkUser = (auth) =>
  `(select id from users where supabase_auth_id = '${auth}')`;

try {
  check(
    "the walk chapter is synthetic, opted out of analytics, with every AI switch off",
    await one(
      `select c.synthetic, c.analytics_opt_out, c.stripe_customer_id,
              (s.ask_enabled or s.meeting_notes_enabled or s.chat_source_enabled or s.nudges_enabled) as any_ai
         from chapters c join chapter_ai_settings s on s.chapter_id = c.id where c.id = $1`,
      [WALK],
    ),
    {
      synthetic: true,
      analytics_opt_out: true,
      stripe_customer_id: null,
      any_ai: false,
    },
  );

  check(
    "a synthetic chapter with a Stripe customer is refused",
    await refusal(
      `insert into chapters (id, name, university, synthetic, analytics_opt_out, stripe_customer_id)
       values (gen_random_uuid(), 'Billed fake', 'U', true, true, 'cus_fake7640')`,
      /chapters_synthetic_fenced/,
    ),
    "refused",
  );

  check(
    "no walk function or table is reachable by anon or authenticated",
    await one(
      `select bool_or(has_function_privilege(r, f, 'execute')) as functions,
              bool_or(has_table_privilege(r, 'public.deploy_walk_accounts', 'select')) as accounts
         from unnest(array['anon', 'authenticated']) r,
              unnest(array['public.deploy_walk_accounts()', 'public.deploy_walk_enroll(uuid, uuid)',
                           'public.deploy_walk_reset()']) f`,
    ),
    { functions: false, accounts: false },
  );

  await db.exec(`
    insert into chapters (id, name, university) values
      ('${REAL}', 'Real chapter 7640', 'U'),
      ('${OTHER_CHAPTER}', 'Another real chapter 7640', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${REAL_USER}', '${REAL_AUTH}', 'real-7640@example.com', 'R');
    insert into chat_channels (id, chapter_id, name, type) values
      ('${REAL_CHANNEL}', '${REAL}', 'general', 'PUBLIC');
    insert into chat_messages (channel_id, sender_id, author_name, content, kind, client_message_id) values
      ('${REAL_CHANNEL}', '${REAL_USER}', 'R', 'a real message', 'text', 'f7e7aaaa-0000-4000-8000-000000007640');
    insert into push_tokens (user_id, token) values ('${REAL_USER}', 'ExponentPushToken[real7640]');
  `);

  check(
    "enroll refuses an account that holds someone else's profile",
    await refusal(
      `select public.deploy_walk_enroll('${REAL_AUTH}', '${AUTH_MEMBER}')`,
      /belongs to someone else/,
    ),
    "refused",
  );
  check(
    "enroll refuses one account in both slots",
    await refusal(
      `select public.deploy_walk_enroll('${AUTH_MEMBER}', '${AUTH_MEMBER}')`,
      /two distinct accounts/,
    ),
    "refused",
  );

  const ids = (
    await one(`select public.deploy_walk_enroll($1, $2) as ids`, [
      AUTH_OFFICER,
      AUTH_MEMBER,
    ])
  ).ids;
  check("enroll records both walk accounts", ids, {
    member: AUTH_MEMBER,
    officer: AUTH_OFFICER,
  });

  // A membership elsewhere (a bug, or a hand edit) is dropped by the next enroll.
  await db.exec(
    `insert into members (user_id, chapter_id) values (${walkUser(AUTH_MEMBER)}, '${OTHER_CHAPTER}');`,
  );
  await db.query(`select public.deploy_walk_enroll($1, $2)`, [
    AUTH_OFFICER,
    AUTH_MEMBER,
  ]);
  check(
    "each walk account holds one membership, the walk chapter's, and the officer the officer role",
    (
      await db.query(
        `select u.email, m.chapter_id::text, 'd0e9a1c0-0000-4000-8000-000000000003' = any (m.role_ids) as officer
           from members m join users u on u.id = m.user_id
          where u.supabase_auth_id in ($1, $2) order by u.email`,
        [AUTH_OFFICER, AUTH_MEMBER],
      )
    ).rows,
    [
      {
        email: "deploy-walk-member@frapp.invalid",
        chapter_id: WALK,
        officer: false,
      },
      {
        email: "deploy-walk-officer@frapp.invalid",
        chapter_id: WALK,
        officer: true,
      },
    ],
  );

  // What a walk writes, what a bug in a build could leave, and a walk
  // account's message in a real chapter, which isn't the walk's to delete.
  await db.exec(`
    insert into chat_messages (channel_id, sender_id, author_name, content, kind, client_message_id) values
      ('${WALK_CHANNEL}', ${walkUser(AUTH_MEMBER)}, 'Walk Member', 'walk message', 'text', 'f7e7bbbb-0000-4000-8000-000000007640'),
      ('${OFFICERS_CHANNEL}', ${walkUser(AUTH_OFFICER)}, 'Walk Officer', 'officer message', 'text', 'f7e7cccc-0000-4000-8000-000000007640'),
      ('${REAL_CHANNEL}', ${walkUser(AUTH_MEMBER)}, 'Walk Member', 'stray', 'text', 'f7e7dddd-0000-4000-8000-000000007640');
    insert into chat_channels (id, chapter_id, name, type, member_ids)
      select '${WALK_DM}', '${WALK}', 'dm', 'DM', array_agg(u.id order by u.id)
        from users u where u.supabase_auth_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}');
    insert into push_tokens (user_id, token) values (${walkUser(AUTH_MEMBER)}, 'ExponentPushToken[walk7640]');
  `);

  const reset = (await one(`select public.deploy_walk_reset() as r`)).r;
  check("reset refuses nothing", reset.refused, []);

  check(
    "after reset the walk chapter holds no messages, no extra channel, and its people no push token",
    await one(
      `select
         (select count(*)::int from chat_messages m join chat_channels c on c.id = m.channel_id where c.chapter_id = $1) as messages,
         (select count(*)::int from chat_channels where chapter_id = $1) as channels,
         (select count(*)::int from push_tokens p join users u on u.id = p.user_id
           where u.supabase_auth_id in ($2, $3)) as push_tokens`,
      [WALK, AUTH_OFFICER, AUTH_MEMBER],
    ),
    { messages: 0, channels: 2, push_tokens: 0 },
  );

  check(
    "after reset the fixture is whole: chapter, two roles, two members, two accounts",
    await one(
      `select (select count(*)::int from chapters where id = $1 and synthetic) as chapter,
              (select count(*)::int from roles where chapter_id = $1) as roles,
              (select count(*)::int from members where chapter_id = $1) as members,
              (select count(*)::int from deploy_walk_accounts) as accounts`,
      [WALK],
    ),
    { chapter: 1, roles: 2, members: 2, accounts: 2 },
  );

  check(
    "reset leaves a real chapter's channel, both its messages (one a walk account's) and a real push token",
    await one(
      `select (select count(*)::int from chat_channels where id = $1) as channel,
              (select count(*)::int from chat_messages where channel_id = $1) as messages,
              (select count(*)::int from push_tokens where user_id = $2) as push_tokens`,
      [REAL_CHANNEL, REAL_USER],
    ),
    { channel: 1, messages: 2, push_tokens: 1 },
  );
} catch (e) {
  miss();
  console.log(
    `MISS  the deploy walk's chapter (#7640)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
} finally {
  for (const s of scenarios) {
    if (s.got === s.want) {
      console.log(`OK    ${s.name} (#7640)`);
    } else {
      miss();
      console.log(
        `MISS  ${s.name} (#7640)\n        ↳ expected ${s.want}, got ${s.got}`,
      );
    }
  }
  try {
    await db.exec(`
      delete from chapters where id in ('${REAL}', '${OTHER_CHAPTER}');
      delete from members where user_id in (select id from users where supabase_auth_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}'));
      delete from users where supabase_auth_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}');
      delete from users where id = '${REAL_USER}';
      delete from deploy_walk_accounts;
    `);
  } catch (e) {
    miss();
    console.log(
      `MISS  the deploy walk tier's cleanup (#7640)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
    );
  }
}
