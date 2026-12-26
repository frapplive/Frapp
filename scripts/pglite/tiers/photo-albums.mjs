import { db, miss } from "../harness.mjs";

// ─── Functional: Photos' album reads and the deleted-message trigger (20261129223009)
//
// 20261129223009 (#6263) adds chapter photo albums. Replay only proves the
// SQL compiles; this tier drives what the API leans on:
//
//   - `visible_photo_album_photos`, to a reader of no locked channel, shows an
//     upload and a photo pulled from an open channel, and leaves out one whose
//     channel is private, one whose channel has a who-can-see list, and one by
//     an author the reader hid (what a locked channel's own readers see is in
//     photo-albums-private-channel.mjs);
//   - a channel that closes after its photo was pulled stops showing it, with
//     no write to the album;
//   - `photo_album_summaries` counts what shows and covers with the chosen
//     photo while it shows, else the first added;
//   - `channel_photo_attachments` pages by (time, id), so photos sharing a
//     time are all reached, and still lists a channel that closed, since
//     20261226003208 (the API checks that the member reads it);
//   - soft-deleting a message takes its photos out of every album, an edit
//     takes nothing, and a hard delete cascades.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: Photos' album reads and deleted-message trigger (20261129223009) ===",
);
{
  const id = (n) => `c6263000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const U1 = id(2);
  const U2 = id(3);
  const OPEN = id(4);
  const PRIV = id(5);
  const GATED = id(6);
  const ALBUM = id(7);
  const [M1, M2, M3, M4, M5] = [id(11), id(12), id(13), id(14), id(15)];
  const [A1, A2, A3, A4, A5, A6] = [id(21), id(22), id(23), id(24), id(25), id(26)];
  const UPLOAD = id(31);
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const visible = async (hidden = []) =>
    (
      await db.query(
        `select id from visible_photo_album_photos($1, $2, $3::uuid[]) order by created_at, id`,
        [CH, ALBUM, hidden],
      )
    ).rows.map((r) => r.id);
  const pulledId = async (attachment) =>
    (
      await db.query(
        `select id from photo_album_photos where chat_attachment_id = $1`,
        [attachment],
      )
    ).rows[0]?.id;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C6263', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c6263a@x.test'),
        ('${U2}', gen_random_uuid(), 'c6263b@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${OPEN}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]),
        ('${PRIV}', '${CH}', 'exec', 'PRIVATE', array['${U1}']::uuid[]);
      insert into chat_channels (id, chapter_id, name, type, member_ids, who_can_see) values
        ('${GATED}', '${CH}', 'officers', 'ROLE_GATED', '{}'::uuid[], array['role:c6263000-0000-4000-8000-000000000040']);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M1}', '${OPEN}', '${U1}', 'formal', 'text'),
        ('${M2}', '${OPEN}', '${U2}', 'retreat', 'text'),
        ('${M3}', '${PRIV}', '${U1}', 'secret', 'text'),
        ('${M4}', '${GATED}', '${U1}', 'officers', 'text'),
        ('${M5}', '${OPEN}', '${U1}', 'three at once', 'text');
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type) values
        ('${A1}', '${M1}', '${OPEN}', 'chat', 'p/1.jpg', '1.jpg', 'image/jpeg'),
        ('${A2}', '${M2}', '${OPEN}', 'chat', 'p/2.jpg', '2.jpg', 'image/jpeg'),
        ('${A3}', '${M3}', '${PRIV}', 'chat', 'p/3.jpg', '3.jpg', 'image/jpeg'),
        ('${A4}', '${M4}', '${GATED}', 'chat', 'p/4.jpg', '4.jpg', 'image/jpeg');
      -- One message, three photos sharing one created_at.
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type, created_at) values
        ('${A5}', '${M5}', '${OPEN}', 'chat', 'p/5.jpg', '5.jpg', 'image/jpeg', now()),
        ('${A6}', '${M5}', '${OPEN}', 'chat', 'p/6.jpg', '6.jpg', 'image/jpeg', now()),
        ('${id(27)}', '${M5}', '${OPEN}', 'chat', 'p/7.jpg', '7.jpg', 'image/jpeg', now());
      insert into photo_albums (id, chapter_id, title, created_by) values
        ('${ALBUM}', '${CH}', 'Formal', '${U1}');
      insert into photo_album_photos (id, album_id, chapter_id, storage_path, added_by) values
        ('${UPLOAD}', '${ALBUM}', '${CH}', 'chapters/${CH}/photos/u/a.jpg', '${U1}');
      insert into photo_album_photos (album_id, chapter_id, chat_attachment_id, added_by) values
        ('${ALBUM}', '${CH}', '${A1}', '${U1}'),
        ('${ALBUM}', '${CH}', '${A2}', '${U1}'),
        ('${ALBUM}', '${CH}', '${A3}', '${U1}'),
        ('${ALBUM}', '${CH}', '${A4}', '${U1}');
    `);

    const p1 = await pulledId(A1);
    const p2 = await pulledId(A2);
    const shown = await visible();
    check(
      "an upload and open-channel photos show; private and role-gated channels' don't",
      JSON.stringify([...shown].sort()) === JSON.stringify([UPLOAD, p1, p2].sort()),
      shown,
    );

    const hiddenU2 = await visible([U2]);
    check(
      "a photo by an author the reader hid doesn't show",
      JSON.stringify([...hiddenU2].sort()) === JSON.stringify([UPLOAD, p1].sort()),
      hiddenU2,
    );

    await db.exec(`update photo_albums set cover_photo_id = '${p2}' where id = '${ALBUM}';`);
    const summary = (
      await db.query(
        `select photo_count, cover_id from photo_album_summaries($1, '{}'::uuid[])`,
        [CH],
      )
    ).rows[0];
    check(
      "the summary counts what shows and covers with the chosen photo",
      summary?.photo_count === 3 && summary?.cover_id === p2,
      summary,
    );

    await db.exec(
      `update chat_channels set type = 'ROLE_GATED', who_can_see = array['role:c6263000-0000-4000-8000-000000000040'] where id = '${OPEN}';`,
    );
    const closed = await visible();
    const closedSummary = (
      await db.query(
        `select photo_count, cover_id from photo_album_summaries($1, '{}'::uuid[])`,
        [CH],
      )
    ).rows[0];
    check(
      "a channel closed after its photos were pulled stops showing them, and the cover falls back",
      JSON.stringify(closed) === JSON.stringify([UPLOAD]) &&
        closedSummary?.photo_count === 1 &&
        closedSummary?.cover_id === UPLOAD,
      { closed, closedSummary },
    );
    const closedChannel = await db.query(
      `select id from channel_photo_attachments($1, $2)`,
      [CH, OPEN],
    );
    check(
      "a channel limited to a role still lists its photos to pull, for a member the API found reads it",
      closedChannel.rows.length === 5,
      closedChannel.rows,
    );
    await db.exec(
      `update chat_channels set type = 'PUBLIC', who_can_see = null where id = '${OPEN}';`,
    );

    // Page through the open channel two at a time with the API's cursor.
    const seen = [];
    let cursor = null;
    for (let page = 0; page < 5; page++) {
      const rows = (
        await db.query(
          `select id, created_at from channel_photo_attachments($1, $2, $3, $4, 2, '{}'::uuid[])`,
          [CH, OPEN, cursor?.created_at ?? null, cursor?.id ?? null],
        )
      ).rows;
      seen.push(...rows.map((r) => r.id));
      if (rows.length < 2) break;
      cursor = rows[rows.length - 1];
    }
    check(
      "paging by (time, id) reaches every photo, including three that share a time",
      seen.length === 5 && new Set(seen).size === 5,
      seen,
    );

    await db.exec(`update chat_messages set content = 'edited' where id = '${M1}';`);
    check("an edit takes no photo out", (await pulledId(A1)) === p1, null);

    await db.exec(
      `update chat_messages set content = '[message deleted]', is_deleted = true where id = '${M1}';`,
    );
    check(
      "a soft-deleted message's photo leaves the album, and only that one",
      (await pulledId(A1)) === undefined && (await pulledId(A2)) === p2,
      await visible(),
    );

    await db.exec(`delete from chat_messages where id = '${M2}';`);
    check(
      "a hard delete of the message cascades to its album photo",
      (await pulledId(A2)) === undefined,
      null,
    );
    const cover = (
      await db.query(`select cover_photo_id from photo_albums where id = $1`, [ALBUM])
    ).rows[0];
    check(
      "a deleted cover photo clears the album's chosen cover",
      cover?.cover_photo_id === null,
      cover,
    );
  } catch (e) {
    check(
      "photo albums scenario ran",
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
