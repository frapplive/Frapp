import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT, db, miss } from "../harness.mjs";

// ─── Functional: the photos the 500 cap left out of kept albums (20261225205807)
//
// A kept album used to stop at 500 photos: turning it on took the newest 500,
// and what was posted once it was full never joined. 20261225205807 lifts the
// cap and adds what it left out, once, for an album that reached 500. During
// replay that statement runs on empty tables and proves nothing, so this tier
// runs its text again, read from the migration, against an album the cap cut
// short at both ends:
//
//   - the photos older than those it took and those posted after it filled up
//     join it, dated and credited as chat has them;
//   - one taken out by hand, from between them, stays out;
//   - what an album never takes stays out: a deleted message's photo, a file
//     that isn't an image, a Discord link;
//   - an album under 500, or one that is switched off, is left as it was.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: the photos the 500 cap left out of kept albums (20261225205807) ===",
);
{
  const id = (n) => `c2250500-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const [U1, U2] = [id(2), id(3)];
  const [BUSY, QUIET] = [id(4), id(5)];
  const [M_BUSY, M_GONE, M_QUIET] = [id(11), id(12), id(13)];
  const [FULL, SHORT] = [id(21), id(22)];
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const names = async (album) =>
    (
      await db.query(
        `select a.filename from photo_album_photos p
           join chat_message_attachments a on a.id = p.chat_attachment_id
          where p.album_id = $1 order by a.created_at, a.filename`,
        [album],
      )
    ).rows.map((r) => r.filename);

  try {
    const backfill = readFileSync(
      join(
        REPO_ROOT,
        "supabase/migrations/20261225205807_photo_album_access_and_covers.sql",
      ),
      "utf8",
    )
      .match(/^insert into public\.photo_album_photos$[\s\S]*?;$/gm)
      .find((statement) => statement.includes("full_album"));

    // BUSY's photos are numbered in the order they were posted, a minute
    // apart. Its album was turned on at 503 and took the newest 500 (4 to
    // 503); 300 was taken out by hand, which made room for 504, and 505 and
    // 506 found it full. The three that are no photo of the channel's come
    // before them all, where the missing ones are looked for.
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C22505', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c22505a@x.test'),
        ('${U2}', gen_random_uuid(), 'c22505b@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${BUSY}', '${CH}', 'flicks', 'PUBLIC', '{}'::uuid[]),
        ('${QUIET}', '${CH}', 'quiet', 'PUBLIC', '{}'::uuid[]);
      insert into chat_messages (id, channel_id, sender_id, content, kind, is_deleted) values
        ('${M_BUSY}', '${BUSY}', '${U2}', 'photos', 'text', false),
        ('${M_GONE}', '${BUSY}', '${U2}', 'gone', 'text', true),
        ('${M_QUIET}', '${QUIET}', '${U2}', 'photos', 'text', false);
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type, created_at)
      select '${M_BUSY}', '${BUSY}', 'chat', 'busy/' || g, g::text, 'image/jpeg',
             '2026-11-01 00:00+00'::timestamptz + g * interval '1 minute'
        from generate_series(1, 506) g;
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type, external_url, created_at) values
        ('${M_GONE}', '${BUSY}', 'chat', 'busy/gone', 'gone', 'image/jpeg', null, '2026-10-01 00:00+00'),
        ('${M_BUSY}', '${BUSY}', 'chat', 'busy/pdf', 'pdf', 'application/pdf', null, '2026-10-01 00:00+00'),
        ('${M_BUSY}', '${BUSY}', 'chat', 'busy/link', 'link', 'image/jpeg', 'https://cdn.example/x.jpg', '2026-10-01 00:00+00');
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type, created_at)
      select '${M_QUIET}', '${QUIET}', 'chat', 'quiet/' || g, g::text, 'image/jpeg',
             '2026-11-01 00:00+00'::timestamptz + g * interval '1 minute'
        from generate_series(1, 3) g;
      insert into photo_albums (id, chapter_id, title, created_by, channel_id, follows_channel) values
        ('${FULL}', '${CH}', 'flicks', '${U1}', '${BUSY}', false),
        ('${SHORT}', '${CH}', 'quiet', '${U1}', '${QUIET}', true);
      insert into photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id, created_at)
      select '${FULL}', '${CH}', '${U2}', a.id, a.created_at
        from chat_message_attachments a
       where a.channel_id = '${BUSY}'
         and a.created_at between '2026-11-01 00:04+00' and '2026-11-01 08:24+00'
         and a.filename <> '300';
      insert into photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id, created_at)
      select '${SHORT}', '${CH}', '${U2}', a.id, a.created_at
        from chat_message_attachments a
       where a.channel_id = '${QUIET}' and a.filename = '2';
    `);
    const before = await names(FULL);

    await db.exec(backfill);
    const off = await names(FULL);
    check(
      "a full album that was switched off is left as it was",
      before.length === 500 && same(off, before),
      { before: before.length, off: off.length },
    );

    await db.exec(
      `update photo_albums set follows_channel = true where id = '${FULL}';`,
    );
    await db.exec(backfill);
    const after = await names(FULL);
    const added = after.filter((name) => !before.includes(name));
    check(
      "a full album gains the photos older than those it took and those posted once it was full, and nothing that is no photo of the channel's",
      same(added, ["1", "2", "3", "505", "506"]) &&
        after.length === 505 &&
        before.every((name) => after.includes(name)),
      { added, total: after.length },
    );
    check(
      "a photo taken out of it by hand in between isn't brought back",
      !after.includes("300"),
      after.length,
    );
    const asInChat = (
      await db.query(
        `select count(*)::int as n from photo_album_photos p
           join chat_message_attachments a on a.id = p.chat_attachment_id
          where p.album_id = $1 and a.filename = any($2)
            and p.created_at = a.created_at and p.added_by = $3`,
        [FULL, added, U2],
      )
    ).rows[0].n;
    check(
      "each is dated when it was posted and credited to who posted it",
      asInChat === 5,
      asInChat,
    );
    const short = await names(SHORT);
    check(
      "an album that never reached 500 is left as it was",
      same(short, ["2"]),
      short,
    );
    await db.exec(backfill);
    const again = await names(FULL);
    check("run again, it changes nothing", same(again, after), again.length);
  } catch (e) {
    check(
      "cap backfill scenario ran",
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
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
