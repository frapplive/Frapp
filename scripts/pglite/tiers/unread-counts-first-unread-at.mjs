import { db, miss } from "../harness.mjs";

// ─── Unread counts say when the first unread was sent (#6660) ────────────────
//
// `get_channel_unread_counts` returns `first_unread_at`, the time of the first
// message its count counts, so a thread can place its "New messages" line on
// a loaded row without paging back through imported history. What it pins,
// and the edit it catches:
// - the time skips what the count skips: an imported message and the member's
//   own message after the cursor come before it, so a `min` over every row
//   after the cursor fails here;
// - a message at or before the cursor is not unread;
// - a channel with nothing unread answers null;
// - asked for one channel (#6081), it answers that channel's row alone.
try {
  const CH = "e0e0e0e0-0000-4000-8000-0000000a6660";
  const U = "e1e1e1e1-0000-4000-8000-0000000a6660";
  const OTHER = "e3e3e3e3-0000-4000-8000-0000000a6660";
  const BUSY = "e2e2e2e2-0000-4000-8000-0000000a6660";
  const QUIET = "e4e4e4e4-0000-4000-8000-0000000a6660";
  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'First unread', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${U}', gen_random_uuid(), 'first-unread@example.com', 'A'),
      ('${OTHER}', gen_random_uuid(), 'first-unread-other@example.com', 'B');
    insert into chat_channels (id, chapter_id, name, type, member_ids) values
      ('${BUSY}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]),
      ('${QUIET}', '${CH}', 'quiet', 'PUBLIC', '{}'::uuid[]);
    insert into channel_read_receipts (channel_id, user_id, last_read_at) values
      ('${BUSY}', '${U}', '2026-12-01T10:00:00Z'),
      ('${QUIET}', '${U}', '2026-12-01T10:00:00Z');
    insert into chat_messages (channel_id, sender_id, author_name, content, kind, client_message_id, created_at) values
      ('${BUSY}', '${OTHER}', 'B', 'read already', 'text', 'c0ffee00-0000-4000-8000-000000006601', '2026-12-01T09:00:00Z'),
      ('${BUSY}', null, 'Imported', 'from the archive', 'imported', 'c0ffee00-0000-4000-8000-000000006602', '2026-12-01T10:01:00Z'),
      ('${BUSY}', '${U}', 'A', 'my own', 'text', 'c0ffee00-0000-4000-8000-000000006603', '2026-12-01T10:02:00Z'),
      ('${BUSY}', '${OTHER}', 'B', 'the first new one', 'text', 'c0ffee00-0000-4000-8000-000000006604', '2026-12-01T10:03:00Z'),
      ('${BUSY}', '${OTHER}', 'B', 'another', 'text', 'c0ffee00-0000-4000-8000-000000006605', '2026-12-01T10:04:00Z'),
      ('${QUIET}', '${OTHER}', 'B', 'read already', 'text', 'c0ffee00-0000-4000-8000-000000006606', '2026-12-01T09:00:00Z');
  `);
  const { rows } = await db.query(
    `select c.name, u.unread_count::int as u,
            to_char(u.first_unread_at at time zone 'UTC', 'HH24:MI') as f
       from public.get_channel_unread_counts($1, $2) u
       join chat_channels c on c.id = u.channel_id
      order by c.name`,
    [CH, U],
  );
  // One channel (#6081): the stamp that opens a channel reads only its own.
  const { rows: one } = await db.query(
    `select c.name, u.unread_count::int as u,
            to_char(u.first_unread_at at time zone 'UTC', 'HH24:MI') as f
       from public.get_channel_unread_counts($1, $2, $3) u
       join chat_channels c on c.id = u.channel_id`,
    [CH, U, BUSY],
  );
  const got = [...rows, ...one]
    .map((r) => `${r.name}:${r.u}@${r.f ?? "null"}`)
    .join(" ");
  const scenario = {
    name: "unread counts say when the first counted unread was sent (#6660)",
    got,
    want: "general:2@10:03 quiet:0@null general:2@10:03",
  };
  if (scenario.got === scenario.want) {
    console.log(`OK    ${scenario.name}`);
  } else {
    miss();
    console.log(
      `MISS  ${scenario.name}\n        ↳ expected ${scenario.want}, got ${scenario.got}`,
    );
  }
  await db.exec(`
    delete from chapters where id = '${CH}';
    delete from users where id in ('${U}', '${OTHER}');
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  unread counts say when the first unread was sent\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
