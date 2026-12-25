import { db, miss } from "../harness.mjs";

// ─── Functional: what an album's summary says of it (20261225205807) ────────
//
// `photo_album_summaries` draws an album's card and the cover it opens on.
// Beside the count and the cover the older tiers pin, this one drives:
//
//   - the point of the cover to hold in view (`cover_focus_x/y`): kept within
//     0 to 100, and given back only with the cover it was chosen for, never
//     with the photo that stands in for it;
//   - whether the cover is the first photo as the album reads (`cover_first`):
//     the oldest in one filled by hand, the newest in one a channel keeps;
//   - the days its photos are from: when a chat photo was posted, not when it
//     was pulled, and when an upload was added;
//   - who added them: at most six, most photos first, out of everyone but
//     those the reader blocked;
//   - all of it over what the reader sees, so a locked channel's photo or a
//     blocked member's is in none of it;
//   - one album asked for alone reads as it does in the list.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: what an album's summary says of it (20261225205807) ===",
);
{
  const id = (n) => `c2250400-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const [PRIV, OPEN] = [id(2), id(3)];
  const U = Array.from({ length: 7 }, (_, i) => id(10 + i));
  const [M_PRIV, M_OPEN] = [id(21), id(22)];
  const [A_PRIV, A_OPEN] = [id(31), id(32)];
  const [ALBUM, EMPTY, CROWD, PULLED, KEPT] = [41, 42, 43, 44, 45].map(id);
  const [UPLOAD, P_PRIV, P_OPEN, OLDER, NEWER] = [51, 52, 53, 54, 55].map(id);
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const summaries = async ({ readable = [], hidden = [], album = null } = {}) =>
    (
      await db.query(
        `select *, to_char(first_posted_at at time zone 'UTC', 'YYYY-MM-DD') as first_day,
                to_char(last_posted_at at time zone 'UTC', 'YYYY-MM-DD') as last_day
           from photo_album_summaries($1, $2::uuid[], $3::uuid[], $4)`,
        [CH, hidden, readable, album],
      )
    ).rows;
  const summary = async (album, reader = {}) =>
    (await summaries(reader)).find((r) => r.id === album);
  const cover = (row) => ({
    id: row.cover_id,
    chosen: row.cover_chosen,
    first: row.cover_first,
    x: row.cover_focus_x,
    y: row.cover_focus_y,
  });
  const focusCode = async (x, y) => {
    let code = null;
    await db.exec("savepoint focus;");
    try {
      await db.query(
        `update photo_albums set cover_focus_x = $2, cover_focus_y = $3 where id = $1`,
        [ALBUM, x, y],
      );
    } catch (e) {
      code = e?.code ?? String(e);
    }
    await db.exec("rollback to savepoint focus;");
    return code;
  };

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C22504', 'U');
      insert into users (id, supabase_auth_id, email) values
        ${U.map((u, i) => `('${u}', gen_random_uuid(), 'c22504-${i}@x.test')`).join(", ")};
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${PRIV}', '${CH}', 'inner circle', 'PRIVATE', array['${U[0]}']::uuid[]),
        ('${OPEN}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M_PRIV}', '${PRIV}', '${U[0]}', 'priv', 'text'),
        ('${M_OPEN}', '${OPEN}', '${U[1]}', 'open', 'text');
      -- Posted in September and in October, and pulled in December.
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type, created_at) values
        ('${A_PRIV}', '${M_PRIV}', '${PRIV}', 'chat', 'priv.jpg', 'f', 'image/jpeg', '2026-09-01 12:00+00'),
        ('${A_OPEN}', '${M_OPEN}', '${OPEN}', 'chat', 'open.jpg', 'f', 'image/jpeg', '2026-10-01 12:00+00');
      insert into photo_albums (id, chapter_id, title, created_by) values
        ('${ALBUM}', '${CH}', 'Formal', '${U[0]}'),
        ('${EMPTY}', '${CH}', 'Empty', '${U[0]}'),
        ('${CROWD}', '${CH}', 'Crowd', '${U[0]}'),
        ('${PULLED}', '${CH}', 'Pulled', '${U[3]}');
      insert into photo_album_photos (id, album_id, chapter_id, added_by, storage_path, chat_attachment_id, created_at) values
        ('${P_OPEN}', '${ALBUM}', '${CH}', '${U[1]}', null, '${A_OPEN}', '2026-12-01 12:00+00'),
        ('${UPLOAD}', '${ALBUM}', '${CH}', '${U[2]}', 'chapters/${CH}/photos/u/a.jpg', null, '2026-12-02 12:00+00'),
        ('${P_PRIV}', '${ALBUM}', '${CH}', '${U[0]}', null, '${A_PRIV}', '2026-12-03 12:00+00');
      insert into photo_albums (id, chapter_id, title, created_by, channel_id, follows_channel) values
        ('${KEPT}', '${CH}', 'Kept', '${U[0]}', '${OPEN}', true);
      insert into photo_album_photos (id, album_id, chapter_id, added_by, storage_path, created_at) values
        ('${OLDER}', '${KEPT}', '${CH}', '${U[0]}', 'chapters/${CH}/photos/k/1.jpg', '2026-12-04 12:00+00'),
        ('${NEWER}', '${KEPT}', '${CH}', '${U[0]}', 'chapters/${CH}/photos/k/2.jpg', '2026-12-05 12:00+00');
      -- One member's photo, pulled from chat by another.
      insert into photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id) values
        ('${PULLED}', '${CH}', '${U[3]}', '${A_OPEN}');
      -- Seven people: the first added one photo, the seventh added seven. And
      -- one photo whose uploader deleted their account.
      insert into photo_album_photos (album_id, chapter_id, added_by, storage_path)
      select '${CROWD}', '${CH}', who.id, 'chapters/${CH}/photos/crowd/' || who.place || '-' || g || '.jpg'
        from unnest(array[${U.map((u) => `'${u}'`).join(", ")}]::uuid[]) with ordinality as who(id, place),
             generate_series(1, who.place) g;
      insert into photo_album_photos (album_id, chapter_id, added_by, storage_path) values
        ('${CROWD}', '${CH}', null, 'chapters/${CH}/photos/crowd/gone.jpg');
    `);

    // The focus.
    const allowed = [
      await focusCode(0, 0),
      await focusCode(100, 100),
      await focusCode(null, null),
    ];
    const refused = [
      await focusCode(101, 50),
      await focusCode(50, 101),
      await focusCode(-1, 50),
      await focusCode(50, -1),
      await focusCode(50, null),
      await focusCode(null, 50),
    ];
    check(
      "a cover's focus is 0 to 100 each way or nothing, and any other is refused (23514)",
      allowed.every((code) => code === null) &&
        refused.every((code) => code === "23514"),
      { allowed, refused },
    );

    await db.exec(
      `update photo_albums set cover_photo_id = '${UPLOAD}', cover_focus_x = 20, cover_focus_y = 75 where id = '${ALBUM}';`,
    );
    const chosen = cover(await summary(ALBUM));
    check(
      "the chosen cover comes back with the point of it to hold in view",
      same(chosen, { id: UPLOAD, chosen: true, first: false, x: 20, y: 75 }),
      chosen,
    );
    await db.exec(
      `update photo_albums set cover_photo_id = '${P_PRIV}' where id = '${ALBUM}';`,
    );
    const lockedCover = [
      cover(await summary(ALBUM, { readable: [PRIV] })),
      cover(await summary(ALBUM)),
    ];
    check(
      "a reader who can't see the chosen cover gets the first photo added, not marked chosen and without its focus",
      same(lockedCover, [
        { id: P_PRIV, chosen: true, first: false, x: 20, y: 75 },
        { id: P_OPEN, chosen: false, first: true, x: null, y: null },
      ]),
      lockedCover,
    );
    await db.exec(`delete from photo_album_photos where id = '${P_PRIV}';`);
    const unchosen = cover(await summary(ALBUM, { readable: [PRIV] }));
    check(
      "once the chosen cover is taken out its focus is not given to the next one",
      same(unchosen, {
        id: P_OPEN,
        chosen: false,
        first: true,
        x: null,
        y: null,
      }),
      unchosen,
    );
    await db.exec(`
      insert into photo_album_photos (id, album_id, chapter_id, added_by, chat_attachment_id, created_at) values
        ('${P_PRIV}', '${ALBUM}', '${CH}', '${U[0]}', '${A_PRIV}', '2026-12-03 12:00+00');
    `);

    const kept = [cover(await summary(KEPT))];
    await db.exec(
      `update photo_albums set cover_photo_id = '${NEWER}' where id = '${KEPT}';`,
    );
    kept.push(cover(await summary(KEPT)));
    check(
      "an album a channel keeps reads newest first, so its cover is its first photo only when it is the newest",
      same(
        kept.map(({ id: photo, first }) => [photo, first]),
        [
          [OLDER, false],
          [NEWER, true],
        ],
      ),
      kept,
    );

    // The days its photos are from.
    const days = (row) => [row.first_day, row.last_day];
    const dated = {
      reader: days(await summary(ALBUM, { readable: [PRIV] })),
      others: days(await summary(ALBUM)),
      noUpload: days(await summary(ALBUM, { hidden: [U[2]] })),
    };
    check(
      "an album is dated from when its chat photos were posted and its uploads added, not when photos were pulled",
      same(dated.reader, ["2026-09-01", "2026-12-02"]) &&
        same(dated.noUpload, ["2026-10-01", "2026-10-01"]),
      dated,
    );
    check(
      "a locked channel's photo doesn't date the album to someone who can't see it",
      same(dated.others, ["2026-10-01", "2026-12-02"]),
      dated,
    );

    // Who added them.
    const crowd = await summary(CROWD);
    check(
      "the contributors are the six who added the most, most first, out of everyone who added one",
      same(crowd.contributor_ids, [U[6], U[5], U[4], U[3], U[2], U[1]]) &&
        crowd.contributor_count === 7 &&
        crowd.photo_count === 29,
      crowd,
    );
    const blocking = await summary(CROWD, { hidden: [U[6], U[0]] });
    check(
      "a blocked member whose uploads are hidden is neither named nor counted among them",
      same(blocking.contributor_ids, [U[5], U[4], U[3], U[2], U[1]]) &&
        blocking.contributor_count === 5,
      blocking,
    );
    const pulled = await summary(PULLED, { hidden: [U[3]] });
    check(
      "a blocked member who pulled someone else's photo from chat isn't named, and the photo still shows",
      pulled.photo_count === 1 &&
        same(pulled.contributor_ids, []) &&
        pulled.contributor_count === 0,
      pulled,
    );
    const tied = [
      (await summary(ALBUM, { readable: [PRIV] })).contributor_ids,
      (await summary(ALBUM)).contributor_ids,
    ];
    check(
      "whoever added only photos the reader can't see isn't named, and equals keep one order",
      same(tied, [
        [U[0], U[1], U[2]],
        [U[1], U[2]],
      ]),
      tied,
    );

    const empty = await summary(EMPTY);
    check(
      "an album with no photos is listed with no cover, days or contributors",
      empty?.photo_count === 0 &&
        same(cover(empty), {
          id: null,
          chosen: false,
          first: false,
          x: null,
          y: null,
        }) &&
        same(days(empty), [null, null]) &&
        same(empty.contributor_ids, []) &&
        empty.contributor_count === 0,
      empty,
    );

    const alone = await summaries({ readable: [PRIV], album: ALBUM });
    check(
      "one album asked for alone reads exactly as it does in the list",
      alone.length === 1 &&
        same(alone[0], await summary(ALBUM, { readable: [PRIV] })),
      alone,
    );
  } catch (e) {
    check(
      "album summary scenario ran",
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
