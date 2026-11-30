import { db, miss } from "../harness.mjs";

// ─── The caller's own Activity rows in one read (#6061 step 2) ──────────────
//
// `activity_member_reads` is called only through a faked repository in the
// Jest suites, so this is the one place CI runs its rules. What each scenario
// pins, and the edit it catches:
// - due and waiting reminders are each capped at `p_reminder_limit` on their
//   own, due latest first and then waiting soonest first, so old due ones
//   can't crowd a new one off the list;
// - reminders, snoozes and the unread start are the caller's alone, inside
//   the chapter;
// - a reminder's message comes in a bookmark's columns plus `metadata`, with
//   the GIF under `gif`, and a deleted message still lists (the member can
//   clear it);
// - a snooze that ended before `p_snoozes_ended_after` is left out;
// - no unread start reads as null;
// - only the service role may run it, and it runs as its caller
//   (`security invoker`), so it never reads past the caller's own grants.
try {
  const CH = "b6b6b6b6-0000-4000-8000-000000006061";
  const CH_OTHER = "b6b6b6b6-0000-4000-8000-000000016061";
  const ME = "b7b7b7b7-0000-4000-8000-00000000000a";
  const OTHER = "b7b7b7b7-0000-4000-8000-00000000000b";
  const C = "b8b8b8b8-0000-4000-8000-000000000001";
  const C_OTHER = "b8b8b8b8-0000-4000-8000-000000000002";
  const id = (n) => `b9b9b9b9-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const M = {
    dueOld: id(1),
    dueMid: id(2),
    dueNew: id(3),
    waitSoon: id(4),
    waitMid: id(5),
    waitLate: id(6),
    elsewhere: id(7),
    theirs: id(8),
  };
  const LABEL = Object.fromEntries(Object.entries(M).map(([k, v]) => [v, k]));
  const NOW = "2026-11-12T12:00:00Z";
  const at = (minutes) =>
    `'${NOW}'::timestamptz + interval '${minutes} minutes'`;
  const msg = (key, channel, deleted = false) =>
    `('${M[key]}', '${channel}', '${OTHER}', 'Other', 'text of ${key}', 'TEXT', '{"gif":{"id":"g1"},"x":1}', ${deleted}, ${at(-600)})`;
  const reminder = (key, user, chapter, minutes) =>
    `('${user}', '${M[key]}', '${chapter}', ${at(minutes)})`;
  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH}', 'Activity member', 'U'), ('${CH_OTHER}', 'Activity member other', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${ME}', gen_random_uuid(), 'member-reads-me@example.com', 'Me'),
      ('${OTHER}', gen_random_uuid(), 'member-reads-other@example.com', 'Other');
    insert into members (user_id, chapter_id) values
      ('${ME}', '${CH}'), ('${OTHER}', '${CH}'), ('${ME}', '${CH_OTHER}');
    insert into chat_channels (id, chapter_id, name, type, member_ids) values
      ('${C}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]),
      ('${C_OTHER}', '${CH_OTHER}', 'general', 'PUBLIC', '{}'::uuid[]);
    insert into chat_messages (id, channel_id, sender_id, author_name, content, type, metadata, is_deleted, created_at) values
      ${msg("dueOld", C)},
      ${msg("dueMid", C, true)},
      ${msg("dueNew", C)},
      ${msg("waitSoon", C)},
      ${msg("waitMid", C)},
      ${msg("waitLate", C)},
      ${msg("elsewhere", C_OTHER)},
      ${msg("theirs", C)};
    insert into chat_message_reminders (user_id, message_id, chapter_id, remind_at) values
      ${reminder("dueOld", ME, CH, -300)},
      ${reminder("dueMid", ME, CH, -200)},
      ${reminder("dueNew", ME, CH, -100)},
      ${reminder("waitSoon", ME, CH, 100)},
      ${reminder("waitMid", ME, CH, 200)},
      ${reminder("waitLate", ME, CH, 300)},
      ${reminder("elsewhere", ME, CH_OTHER, -50)},
      ${reminder("theirs", OTHER, CH, -50)};
    insert into activity_item_snoozes (user_id, chapter_id, kind, item_id, until) values
      ('${ME}', '${CH}', 'task', '${id(101)}', ${at(60)}),
      ('${ME}', '${CH}', 'poll', '${id(102)}', ${at(-60)}),
      ('${ME}', '${CH}', 'event', '${id(103)}', ${at(-60 * 24 * 40)}),
      ('${ME}', '${CH_OTHER}', 'task', '${id(104)}', ${at(60)}),
      ('${OTHER}', '${CH}', 'task', '${id(105)}', ${at(60)});
    insert into activity_unread_starts (user_id, chapter_id, started_at) values
      ('${ME}', '${CH}', ${at(-1000)}),
      ('${OTHER}', '${CH}', ${at(-10)}),
      ('${ME}', '${CH_OTHER}', ${at(-20)});
  `);

  const read = async (user, chapter, limit) =>
    (
      await db.query(
        `select public.activity_member_reads($1, $2, $3::timestamptz, $3::timestamptz - interval '30 days', $4) as r`,
        [chapter, user, NOW, limit],
      )
    ).rows[0].r;
  const names = (rows) =>
    rows.map((r) => LABEL[r.message_id] ?? r.message_id).join(",");

  const all = await read(ME, CH, 50);
  const two = await read(ME, CH, 2);
  const nobody = await read(id(999), CH, 50);
  const first = all.reminders[0];
  const deleted = all.reminders.find((r) => r.message_id === M.dueMid);
  const roles = (
    await db.query(
      `select rolname from pg_roles where rolname in ('authenticated', 'service_role')`,
    )
  ).rows.map((r) => r.rolname);
  const grants = (
    await db.query(
      `select r as role, has_function_privilege(r, 'public.activity_member_reads(uuid,uuid,timestamptz,timestamptz,integer)', 'execute') as ok
         from unnest($1::text[]) r order by r`,
      [roles],
    )
  ).rows
    .map((r) => `${r.role}=${r.ok}`)
    .join(" ");
  const definer = (
    await db.query(
      `select prosecdef from pg_proc where oid = 'public.activity_member_reads(uuid,uuid,timestamptz,timestamptz,integer)'::regprocedure`,
    )
  ).rows[0].prosecdef;
  const wantGrants = roles
    .sort()
    .map((r) => `${r}=${r === "service_role"}`)
    .join(" ");

  const SCENARIOS = [
    {
      name: "due reminders latest first, then waiting soonest first, the caller's in the chapter",
      got: names(all.reminders),
      want: "dueNew,dueMid,dueOld,waitSoon,waitMid,waitLate",
    },
    {
      name: "due and waiting are each capped on their own",
      got: names(two.reminders),
      want: "dueNew,dueMid,waitSoon,waitMid",
    },
    {
      name: "a reminder's message has a bookmark's columns plus metadata, the GIF under gif",
      got: `${Object.keys(first.message).sort().join(",")} | ${JSON.stringify(first.message.gif)} | ${first.message.content}`,
      want: 'author_avatar_path,author_external_id,author_name,channel_id,content,created_at,forwarded_from,gif,id,is_deleted,metadata,sender_id,thread_root_id | {"id":"g1"} | text of dueNew',
    },
    {
      name: "a reminder on a deleted message still lists",
      got: String(deleted?.message.is_deleted),
      want: "true",
    },
    {
      name: "snoozes are the caller's in the chapter, less those ended before the cut",
      got: all.snoozes
        .map((s) => s.kind)
        .sort()
        .join(","),
      want: "poll,task",
    },
    {
      name: "the unread start is the caller's in the chapter, and null when none",
      got: `${new Date(all.unread_since).toISOString()} | ${nobody.unread_since} | ${nobody.reminders.length}/${nobody.snoozes.length}`,
      want: "2026-11-11T19:20:00.000Z | null | 0/0",
    },
    {
      name: "only the service role may run it",
      got: grants,
      want: wantGrants,
    },
    {
      name: "it runs as its caller (security invoker), not as its owner",
      got: String(definer),
      want: "false",
    },
  ];
  for (const s of SCENARIOS) {
    if (s.got === s.want) {
      console.log(`OK    ${s.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${s.name}\n        ↳ expected ${s.want}, got ${s.got}`,
      );
    }
  }

  await db.exec(`
    delete from chapters where id in ('${CH}', '${CH_OTHER}');
    delete from users where id in ('${ME}', '${OTHER}');
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  activity member reads\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
