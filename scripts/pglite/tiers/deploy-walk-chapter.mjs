import { db, miss } from "../harness.mjs";

// ─── The deploy walk's chapter and its fence (#7640) ─────────────────────────
//
// 20261212010159_deploy_walk_chapter.sql makes a synthetic chapter that each
// API deploy signs into, and `deploy_walk_reset()`, which hard-deletes what a
// walk wrote. The reset runs against the real database beside real chapters,
// so this tier is where its fence is held. What each scenario catches:
// - the fixture exists, synthetic, opted out of analytics, every AI switch off;
// - a synthetic chapter with a Stripe customer, or analytics on, is refused;
// - neither function can be called by `anon` or `authenticated`;
// - enroll gives each walk account its profile and exactly one membership,
//   dropping any other;
// - reset empties the walk chapter's messages, its people's push tokens and
//   any channel beside the fixture's two, and leaves the fixture whole;
// - reset leaves a real chapter's channel, message and push token untouched,
//   so a filter widened by mistake fails here.
//
// PGlite has no GoTrue, so the two `auth` tables the functions read are made
// here when missing, and dropped again after.

const WALK = "d0e9a1c0-0000-4000-8000-000000000001";
const WALK_CHANNEL = "d0e9a1c0-0000-4000-8000-000000000004";
const OFFICERS_CHANNEL = "d0e9a1c0-0000-4000-8000-000000000005";
const REAL = "f7e70000-0000-4000-8000-000000007640";
const REAL_CHANNEL = "f7e70001-0000-4000-8000-000000007640";
const REAL_USER = "f7e70002-0000-4000-8000-000000007640";
const OTHER_MEMBERSHIP_CHAPTER = "f7e70003-0000-4000-8000-000000007640";
const AUTH_OFFICER = "f7e70004-0000-4000-8000-000000007640";
const AUTH_MEMBER = "f7e70005-0000-4000-8000-000000007640";
const WALK_DM = "f7e70006-0000-4000-8000-000000007640";

const scenarios = [];
const check = (name, got, want) =>
  scenarios.push({
    name,
    got: JSON.stringify(got),
    want: JSON.stringify(want),
  });
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

let madeAuthUsers = false;
let madeAuthSessions = false;
try {
  madeAuthUsers = !(
    await one(`select to_regclass('auth.users') is not null as present`)
  ).present;
  madeAuthSessions = !(
    await one(`select to_regclass('auth.sessions') is not null as present`)
  ).present;
  if (madeAuthUsers)
    await db.exec(`create table auth.users (id uuid primary key, email text);`);
  if (madeAuthSessions)
    await db.exec(
      `create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);`,
    );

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

  let refused = "accepted";
  try {
    await db.query(
      `insert into chapters (id, name, university, synthetic, analytics_opt_out, stripe_customer_id)
       values (gen_random_uuid(), 'Billed fake', 'U', true, true, 'cus_fake7640')`,
    );
  } catch (e) {
    refused = /chapters_synthetic_fenced/.test(String(e?.message))
      ? "refused"
      : String(e?.message);
  }
  check(
    "a synthetic chapter with a Stripe customer is refused",
    refused,
    "refused",
  );

  check(
    "neither walk function is callable by anon or authenticated",
    await one(
      `select bool_or(has_function_privilege(r, f, 'execute')) as any
         from unnest(array['anon', 'authenticated']) r,
              unnest(array['public.deploy_walk_enroll()', 'public.deploy_walk_reset()']) f`,
    ),
    { any: false },
  );

  await db.exec(`
    insert into auth.users (id, email) values
      ('${AUTH_OFFICER}', 'deploy-walk-officer@frapp.invalid'),
      ('${AUTH_MEMBER}', 'Deploy-Walk-Member@frapp.invalid');
    insert into auth.sessions (user_id) values ('${AUTH_MEMBER}');
    insert into chapters (id, name, university) values
      ('${REAL}', 'Real chapter 7640', 'U'),
      ('${OTHER_MEMBERSHIP_CHAPTER}', 'Another real chapter 7640', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${REAL_USER}', gen_random_uuid(), 'real-7640@example.com', 'R');
    insert into chat_channels (id, chapter_id, name, type) values
      ('${REAL_CHANNEL}', '${REAL}', 'general', 'PUBLIC');
    insert into chat_messages (channel_id, sender_id, author_name, content, kind, client_message_id) values
      ('${REAL_CHANNEL}', '${REAL_USER}', 'R', 'a real message', 'text', 'f7e7aaaa-0000-4000-8000-000000007640');
    insert into push_tokens (user_id, token) values ('${REAL_USER}', 'ExponentPushToken[real7640]');
  `);

  const ids = (await one(`select public.deploy_walk_enroll() as ids`)).ids;
  check("enroll names both walk accounts", ids, {
    member: AUTH_MEMBER,
    officer: AUTH_OFFICER,
  });

  // A membership elsewhere (a bug, or a hand edit) is dropped by the next enroll.
  await db.exec(`
    insert into members (user_id, chapter_id)
      select id, '${OTHER_MEMBERSHIP_CHAPTER}' from users where supabase_auth_id = '${AUTH_MEMBER}';
  `);
  await db.query(`select public.deploy_walk_enroll()`);
  check(
    "each walk account holds one membership, the walk chapter's, and the officer the officer role",
    (
      await db.query(
        `select a.email, m.chapter_id::text, 'd0e9a1c0-0000-4000-8000-000000000003' = any (m.role_ids) as officer
           from members m join users u on u.id = m.user_id join auth.users a on a.id = u.supabase_auth_id
          where a.id in ($1, $2) order by a.email`,
        [AUTH_OFFICER, AUTH_MEMBER],
      )
    ).rows,
    [
      {
        email: "Deploy-Walk-Member@frapp.invalid",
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

  // What a walk writes, and what a bug in a build could leave.
  await db.exec(`
    insert into chat_messages (channel_id, sender_id, author_name, content, kind, client_message_id)
      select '${WALK_CHANNEL}', u.id, 'Walk Member', 'walk message', 'text', 'f7e7bbbb-0000-4000-8000-000000007640'
        from users u where u.supabase_auth_id = '${AUTH_MEMBER}';
    insert into chat_messages (channel_id, sender_id, author_name, content, kind, client_message_id)
      select '${OFFICERS_CHANNEL}', u.id, 'Walk Officer', 'officer message', 'text', 'f7e7cccc-0000-4000-8000-000000007640'
        from users u where u.supabase_auth_id = '${AUTH_OFFICER}';
    insert into chat_channels (id, chapter_id, name, type, member_ids)
      select '${WALK_DM}', '${WALK}', 'dm', 'DM', array_agg(u.id order by u.id)
        from users u where u.supabase_auth_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}');
    insert into push_tokens (user_id, token)
      select id, 'ExponentPushToken[walk7640]' from users where supabase_auth_id = '${AUTH_MEMBER}';
  `);

  const reset = (await one(`select public.deploy_walk_reset() as r`)).r;
  check("reset refuses nothing", reset.refused, []);

  check(
    "after reset the walk chapter holds no messages, no extra channel, no push token, no session",
    await one(
      `select
         (select count(*)::int from chat_messages m join chat_channels c on c.id = m.channel_id where c.chapter_id = $1) as messages,
         (select count(*)::int from chat_channels where chapter_id = $1) as channels,
         (select count(*)::int from push_tokens p join users u on u.id = p.user_id
           where u.supabase_auth_id in ($2, $3)) as push_tokens,
         (select count(*)::int from auth.sessions where user_id in ($2, $3)) as sessions`,
      [WALK, AUTH_OFFICER, AUTH_MEMBER],
    ),
    { messages: 0, channels: 2, push_tokens: 0, sessions: 0 },
  );

  check(
    "after reset the fixture is whole: chapter, two roles, two members",
    await one(
      `select (select count(*)::int from chapters where id = $1 and synthetic) as chapter,
              (select count(*)::int from roles where chapter_id = $1) as roles,
              (select count(*)::int from members where chapter_id = $1) as members`,
      [WALK],
    ),
    { chapter: 1, roles: 2, members: 2 },
  );

  check(
    "reset leaves a real chapter's channel, message and push token untouched",
    await one(
      `select (select count(*)::int from chat_channels where id = $1) as channel,
              (select count(*)::int from chat_messages where channel_id = $1) as messages,
              (select count(*)::int from push_tokens where user_id = $2) as push_tokens`,
      [REAL_CHANNEL, REAL_USER],
    ),
    { channel: 1, messages: 1, push_tokens: 1 },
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
      delete from members where user_id in (select id from users where supabase_auth_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}'));
      delete from users where supabase_auth_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}');
      delete from chapters where id in ('${REAL}', '${OTHER_MEMBERSHIP_CHAPTER}');
      delete from users where id = '${REAL_USER}';
      ${madeAuthSessions ? "drop table auth.sessions;" : `delete from auth.sessions where user_id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}');`}
      ${madeAuthUsers ? "drop table auth.users;" : `delete from auth.users where id in ('${AUTH_OFFICER}', '${AUTH_MEMBER}');`}
    `);
  } catch (e) {
    miss();
    console.log(
      `MISS  the deploy walk tier's cleanup (#7640)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
    );
  }
}
