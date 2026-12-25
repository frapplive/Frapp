import { db, miss } from "../harness.mjs";

// ─── Functional: a channel that keeps a photo album (20261201193755)
//
// 20261201193755 (#6438) links an album to a channel. This tier drives what
// the API and chat lean on:
//
//   - `set_channel_photo_album` on makes the album once, adds the channel's
//     standing photos (images only, not a deleted message's, not a Discord
//     link), each dated when it was posted;
//   - a photo posted while it is on joins the album through the trigger, and
//     a file that isn't an image doesn't;
//   - a message deleted in chat takes its photo out (#6263's trigger);
//   - off stops adding and keeps the album; on again reuses it and catches up;
//   - on while already on changes nothing, so a removed photo stays out;
//   - it holds every photo of its channel, past the 500 an album filled by
//     hand stops at (since 20261225205807), however they reach it;
//   - deleting a followed open channel succeeds and leaves its album unlinked;
//   - a channel with a who-can-see list links, and one limited after it was
//     linked keeps adding (both since 20261201193846, #6439 A).
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: a channel that keeps a photo album (20261201193755) ===",
);
{
  const id = (n) => `c6438000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const U1 = id(2);
  const OPEN = id(3);
  const GATED = id(4);
  const CAP = id(5);
  const M6 = id(16);
  const [M1, M2, M3, M4, M5] = [id(11), id(12), id(13), id(14), id(15)];
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const held = async (album) =>
    (
      await db.query(
        `select a.storage_path from photo_album_photos p
           join chat_message_attachments a on a.id = p.chat_attachment_id
          where p.album_id = $1 order by p.created_at, p.id`,
        [album],
      )
    ).rows.map((r) => r.storage_path);
  const setAlbum = async (channel, follow, title = "flicks") =>
    (
      await db.query(
        `select set_channel_photo_album($1, $2, $3, $4, $5) as id`,
        [CH, channel, follow, title, U1],
      )
    ).rows[0].id;
  const attach = (message, channel, path, type = "image/jpeg") =>
    db.exec(`
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type)
      values ('${message}', '${channel}', 'chat', '${path}', 'f', '${type}');
    `);

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C6438', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c6438a@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${OPEN}', '${CH}', 'flicks', 'PUBLIC', '{}'::uuid[]);
      insert into chat_channels (id, chapter_id, name, type, member_ids, who_can_see) values
        ('${GATED}', '${CH}', 'officers', 'ROLE_GATED', '{}'::uuid[], array['role:c6438000-0000-4000-8000-000000000040']);
      insert into chat_messages (id, channel_id, sender_id, content, kind, created_at) values
        ('${M1}', '${OPEN}', '${U1}', 'old', 'text', now() - interval '2 days'),
        ('${M2}', '${OPEN}', '${U1}', 'gone', 'text', now() - interval '1 day'),
        ('${M3}', '${GATED}', '${U1}', 'officers', 'text', now());
    `);
    await db.exec(`
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type, created_at) values
        ('${M1}', '${OPEN}', 'chat', 'old.jpg', 'f', 'image/jpeg', now() - interval '2 days'),
        ('${M1}', '${OPEN}', 'chat', 'old.pdf', 'f', 'application/pdf', now() - interval '2 days'),
        ('${M2}', '${OPEN}', 'chat', 'gone.jpg', 'f', 'image/jpeg', now() - interval '1 day');
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type, external_url) values
        ('${M1}', '${OPEN}', 'chat', 'discord.jpg', 'f', 'image/jpeg', 'https://cdn.example/x.jpg');
      update chat_messages set is_deleted = true where id = '${M2}';
    `);

    const album = await setAlbum(OPEN, true);
    const row = (
      await db.query(
        `select title, channel_id, follows_channel, created_by from photo_albums where id = $1`,
        [album],
      )
    ).rows[0];
    check(
      "on makes one album for the channel, titled and credited",
      row?.title === "flicks" &&
        row.channel_id === OPEN &&
        row.follows_channel === true &&
        row.created_by === U1,
      row,
    );
    check(
      "on adds the channel's standing images only: no PDF, no deleted message's, no Discord link",
      JSON.stringify(await held(album)) === JSON.stringify(["old.jpg"]),
      await held(album),
    );
    const dated = (
      await db.query(
        `select p.created_at = a.created_at as same from photo_album_photos p
           join chat_message_attachments a on a.id = p.chat_attachment_id
          where p.album_id = $1`,
        [album],
      )
    ).rows[0];
    check(
      "a caught-up photo is dated when it was posted",
      dated?.same === true,
      dated,
    );

    await db.exec(`
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M4}', '${OPEN}', '${U1}', 'new', 'text');
    `);
    await attach(M4, OPEN, "new.png", "image/png");
    await attach(M4, OPEN, "new.txt", "text/plain");
    check(
      "a photo posted while on joins the album; a text file doesn't",
      JSON.stringify(await held(album)) ===
        JSON.stringify(["old.jpg", "new.png"]),
      await held(album),
    );

    await db.exec(
      `update chat_messages set is_deleted = true where id = '${M4}';`,
    );
    check(
      "deleting the message in chat takes its photo out",
      JSON.stringify(await held(album)) === JSON.stringify(["old.jpg"]),
      await held(album),
    );

    const off = await setAlbum(OPEN, false);
    await db.exec(`
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M5}', '${OPEN}', '${U1}', 'while off', 'text');
    `);
    await attach(M5, OPEN, "off.jpg");
    const kept = (
      await db.query(`select follows_channel from photo_albums where id = $1`, [
        album,
      ])
    ).rows[0];
    check(
      "off keeps the album and its photos, and adds nothing new",
      off === album &&
        kept?.follows_channel === false &&
        JSON.stringify(await held(album)) === JSON.stringify(["old.jpg"]),
      { off, kept, held: await held(album) },
    );

    const again = await setAlbum(OPEN, true, "renamed");
    const albums = (
      await db.query(
        `select count(*)::int as n from photo_albums where channel_id = $1`,
        [OPEN],
      )
    ).rows[0].n;
    check(
      "on again reuses the album and catches up what was posted while off",
      again === album &&
        albums === 1 &&
        JSON.stringify(await held(album)) ===
          JSON.stringify(["old.jpg", "off.jpg"]),
      { again, albums, held: await held(album) },
    );

    // A photo removed by hand, then a repeated or stale "on": nothing returns.
    await db.exec(`
      delete from photo_album_photos p using chat_message_attachments a
       where p.chat_attachment_id = a.id and a.storage_path = 'old.jpg';
    `);
    const repeat = await setAlbum(OPEN, true);
    check(
      "on while already on changes nothing: a photo removed by hand stays out",
      repeat === album &&
        JSON.stringify(await held(album)) === JSON.stringify(["off.jpg"]),
      { repeat, held: await held(album) },
    );

    // The cap (ALBUM_PHOTOS_MAX, 500) is for albums filled by hand: the
    // catch-up and the posting trigger both go past it.
    await db.exec(`
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${CAP}', '${CH}', 'busy', 'PUBLIC', '{}'::uuid[]);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M6}', '${CAP}', '${U1}', 'a lot of them', 'text');
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type)
      select '${M6}', '${CAP}', 'chat', 'busy/' || g || '.jpg', 'f', 'image/jpeg'
        from generate_series(1, 501) g;
    `);
    const capAlbum = await setAlbum(CAP, true, "busy");
    const caughtUp = await held(capAlbum);
    check(
      "turning it on for a channel with more than 500 photos adds every one of them",
      new Set(caughtUp).size === 501,
      caughtUp.length,
    );
    await attach(M6, CAP, "over.jpg");
    const capHeld = await held(capAlbum);
    check(
      "a photo posted in a channel whose album is past 500 joins it",
      capHeld.length === 502 && capHeld.includes("over.jpg"),
      capHeld.length,
    );

    // Deleting a channel whose switch is on unlinks it; the album stays.
    await db.exec(`delete from chat_channels where id = '${CAP}';`);
    const unlinked = (
      await db.query(`select channel_id from photo_albums where id = $1`, [
        capAlbum,
      ])
    ).rows[0];
    check(
      "deleting a channel whose album is on succeeds and keeps the album, unlinked",
      unlinked !== undefined && unlinked.channel_id === null,
      unlinked,
    );

    // 20261201193846 (#6439 A) lets a channel with a who-can-see list keep
    // an album whose readers are the channel's; the read side of that is in
    // photo-albums-private-channel.mjs.
    const gated = await setAlbum(GATED, true, "officers");
    check(
      "a channel with a who-can-see list can be linked since 20261201193846",
      typeof gated === "string",
      gated,
    );

    // Linked while open, then limited to a role: the trigger keeps adding,
    // since the album now shows only to the channel's readers.
    await db.exec(`
      update chat_channels set type = 'ROLE_GATED', who_can_see = array['role:c6438000-0000-4000-8000-000000000040'] where id = '${OPEN}';
    `);
    await attach(M1, OPEN, "closed.jpg");
    check(
      "a channel limited to a role after it was linked keeps adding (its album follows its readers)",
      (await held(album)).includes("closed.jpg"),
      await held(album),
    );
  } catch (e) {
    check(
      "channel album scenario ran",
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
