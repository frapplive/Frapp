import { db, miss } from "../harness.mjs";

// ─── Chat link preview cards: the triggers and functions (#4806) ────────────
//
// `20261130215144_chat_link_previews.sql` keeps `chat_messages.link_preview`
// and `chat_link_previews` by triggers and two functions the Jest suites only
// stub. What each scenario pins:
// - the first link outside code, with no port, user name or Frapp host;
// - a send queues one row; a message with no link, a GIF, or an imported row
//   queues none;
// - a read's card is stored, and a stale read (its URL edited away) is not;
// - an edit that keeps the link keeps the card; one that changes it clears
//   the card in the same write and queues the new link;
// - the sender's remove clears the card, marks the row gone, and an edit that
//   keeps the link brings no card back;
// - a delete clears the card and marks the row gone;
// - the trigger functions aren't callable by a signed-in client.
try {
  const CH = "f8f8f8f8-0000-4000-8000-000000004806";
  const U = "f9f9f9f9-0000-4000-8000-000000004806";
  const C = "fafafafa-0000-4000-8000-000000004806";
  const M1 = "fbfbfbfb-0000-4000-8000-000000004801";
  const M2 = "fbfbfbfb-0000-4000-8000-000000004802";
  const M3 = "fbfbfbfb-0000-4000-8000-000000004803";
  const M4 = "fbfbfbfb-0000-4000-8000-000000004804";
  const one = async (sql, params = []) =>
    String(Object.values((await db.query(sql, params)).rows[0] ?? {})[0]);
  const url = (body) =>
    one(`select coalesce(chat_message_link_preview_url($1), '∅') as u`, [body]);
  const row = (id) =>
    one(
      `select coalesce((select state || ' ' || url from chat_link_previews where message_id = $1), '∅') as r`,
      [id],
    );
  const card = (id) =>
    one(
      `select coalesce(link_preview ->> 'title', '∅') as t from chat_messages where id = $1`,
      [id],
    );
  const finish = (id, link, attempts, title) =>
    one(
      `select (chat_link_preview_finish($1, $2, $3::smallint,
         jsonb_build_object('url', $2::text, 'title', $4::text, 'has_image', false), null)).stored as s`,
      [id, link, attempts, title],
    );

  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'Previews', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${U}', gen_random_uuid(), 'lp-u@example.com', 'Lee');
    insert into chat_channels (id, chapter_id, name, type, member_ids) values
      ('${C}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]);
    insert into chat_messages (id, channel_id, sender_id, content) values
      ('${M1}', '${C}', '${U}', 'see https://a.example/one.'),
      ('${M2}', '${C}', '${U}', 'no link here'),
      ('${M3}', '${C}', '${U}', 'gif https://g.example/x');
    update chat_messages set metadata = '{"gif": {"id": "1"}}' where id = '${M3}';
    delete from chat_link_previews where message_id = '${M3}';
    insert into chat_messages (id, channel_id, sender_id, content, metadata) values
      ('${M4}', '${C}', '${U}', 'gif https://g.example/y', '{"gif": {"id": "2"}}');
  `);

  const SCENARIOS = [];
  const check = (name, got, want) => SCENARIOS.push({ name, got, want });

  check(
    "the first link outside code wins",
    await url("run `curl https://code.example/x` then https://b.example/y"),
    "https://b.example/y",
  );
  check(
    "a fenced block's link is skipped",
    await url("```\nhttps://code.example/x\n```\nsee https://b.example/"),
    "https://b.example/",
  );
  check(
    "a port, a user name and a Frapp link are never the preview",
    await url(
      "https://a.example:8443/ https://u:p@b.example/ https://app.frapp.live/x https://ok.example/",
    ),
    "https://ok.example/",
  );
  check(
    "trailing punctuation is not part of it",
    await url("x https://a.example/one."),
    "https://a.example/one",
  );
  check(
    "a send with a link queues its row",
    await row(M1),
    "pending https://a.example/one",
  );
  check("a send with no link queues nothing", await row(M2), "∅");
  check("a GIF queues nothing", await row(M4), "∅");

  check(
    "a read stores its card",
    await finish(M1, "https://a.example/one", 0, "One"),
    "true",
  );
  check("the card is on the message", await card(M1), "One");

  await db.exec(
    `update chat_messages set content = 'see https://a.example/one. (typo fixed)' where id = '${M1}'`,
  );
  check("an edit that keeps the link keeps the card", await card(M1), "One");
  check(
    "…and leaves the row done",
    await row(M1),
    "done https://a.example/one",
  );

  // The video a read of the old link reached (#7098), so the edit below must
  // clear it with the attempts.
  await db.exec(
    `update chat_link_previews set video_url = 'https://www.tiktok.com/@a/video/1' where message_id = '${M1}'`,
  );
  await db.exec(
    `update chat_messages set content = 'now https://b.example/two' where id = '${M1}'`,
  );
  check(
    "an edit to another link clears the card in the same write",
    await card(M1),
    "∅",
  );
  check(
    "…and queues the new link",
    await row(M1),
    "pending https://b.example/two",
  );
  check(
    "…and forgets the video the old link reached",
    await one(
      `select coalesce(video_url, '∅') as v from chat_link_previews where message_id = '${M1}'`,
    ),
    "∅",
  );
  check(
    "a stale read of the old link stores nothing",
    await finish(M1, "https://a.example/one", 0, "Stale"),
    "false",
  );
  check("…so no stale card", await card(M1), "∅");

  await finish(M1, "https://b.example/two", 0, "Two");
  check(
    "the sender's remove clears the card",
    await one(`select chat_link_preview_remove('${CH}', '${M1}')::text as r`),
    "true",
  );
  check("…and marks the row gone", await row(M1), "gone https://b.example/two");
  await db.exec(
    `update chat_messages set content = 'now https://b.example/two !' where id = '${M1}'`,
  );
  check(
    "an edit that keeps a removed link brings no card back",
    await card(M1),
    "∅",
  );
  check(
    "remove is held to its chapter",
    await one(
      `select chat_link_preview_remove(gen_random_uuid(), '${M1}')::text as r`,
    ),
    "false",
  );

  await db.exec(`delete from chat_link_previews where message_id = '${M1}';
    update chat_messages set content = 'again https://c.example/' where id = '${M1}'`);
  await finish(M1, "https://c.example/", 0, "Three");
  await db.exec(
    `update chat_messages set is_deleted = true where id = '${M1}'`,
  );
  check("a delete clears the card", await card(M1), "∅");
  check("…and marks the row gone", await row(M1), "gone https://c.example/");

  check(
    "the trigger functions aren't callable by a signed-in client",
    await one(
      `select bool_or(has_function_privilege('authenticated', p.oid, 'execute'))::text as g
         from pg_proc p
        where p.proname in ('chat_messages_clear_link_preview', 'chat_messages_queue_link_preview',
                            'chat_link_preview_finish', 'chat_link_preview_remove')`,
    ),
    "false",
  );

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
    delete from chapters where id = '${CH}';
    delete from users where id = '${U}';
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  chat link previews\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
