import { db, miss } from "../harness.mjs";

// ─── Functional: an album read a page at a time (20261225205807) ────────────
//
// `photo_album_page` is how an album past 500 photos is read at all. A kept
// album reads newest first, as its channel does, and one filled by hand in the
// order it was filled. The cursor is the last photo's time and id together,
// because photos can share a time, and a time alone would skip or repeat them
// where a page ends. This tier reads the same photos both ways, in pages that
// end inside a run of shared times, and pins the page size's limits.
//
// Times are compared as text: a JS date drops the microseconds they carry.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: an album read a page at a time (20261225205807) ===",
);
{
  const id = (n) => `c2250300-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const [U1, U2] = [id(2), id(3)];
  const [KEPT_CH, PRIV] = [id(4), id(5)];
  const [M1, A1] = [id(6), id(7)];
  const [KEPT, BY_HAND, BIG, MIXED] = [id(11), id(12), id(13), id(14)];
  const at = (time) => `2026-12-01 10:00:${time}+00`;
  // One album's nine photos: four share a time, two are a microsecond apart,
  // and they are written out of order, so neither their ids nor the order they
  // lie in the table gives the answer away.
  const TIMES = [
    "03.000001",
    "02",
    "01",
    "02",
    "04",
    "02",
    "03.000002",
    "02",
    "04",
  ];
  const photos = (from) =>
    TIMES.map((time, i) => ({ id: id(from + i), time: at(time) }));
  const kept = photos(100);
  const byHand = photos(200);
  const oldestFirst = (list) =>
    [...list]
      .sort((a, b) => (a.time + a.id < b.time + b.id ? -1 : 1))
      .map((p) => p.id);
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const page = async (
    album,
    { after = null, limit = 500, hidden = [], readable = [] } = {},
  ) =>
    (
      await db.query(
        `select id, created_at::text as time
           from photo_album_page($1, $2, $3::uuid[], $4::uuid[], $5::timestamptz, $6, $7)`,
        [
          CH,
          album,
          hidden,
          readable,
          after?.time ?? null,
          after?.id ?? null,
          limit,
        ],
      )
    ).rows;
  // The whole album by its cursor, `size` at a time.
  const walk = async (album, size) => {
    const seen = [];
    let after = null;
    for (let i = 0; i < 20; i++) {
      const rows = await page(album, { after, limit: size });
      seen.push(...rows.map((r) => r.id));
      if (rows.length < size) break;
      after = rows[rows.length - 1];
    }
    return seen;
  };
  const rowsFor = (album, list) =>
    list
      .map(
        (p) =>
          `('${p.id}', '${album}', '${CH}', '${U1}', 'chapters/${CH}/photos/${p.id}/a.jpg', '${p.time}')`,
      )
      .join(", ");

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C22503', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c22503a@x.test'),
        ('${U2}', gen_random_uuid(), 'c22503b@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${KEPT_CH}', '${CH}', 'flicks', 'PUBLIC', '{}'::uuid[]),
        ('${PRIV}', '${CH}', 'inner circle', 'PRIVATE', array['${U1}']::uuid[]);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M1}', '${PRIV}', '${U1}', 'priv', 'text');
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type) values
        ('${A1}', '${M1}', '${PRIV}', 'chat', 'priv.jpg', 'f', 'image/jpeg');
      insert into photo_albums (id, chapter_id, title, created_by, channel_id) values
        ('${KEPT}', '${CH}', 'flicks', '${U1}', '${KEPT_CH}'),
        ('${BY_HAND}', '${CH}', 'Formal', '${U1}', null),
        ('${BIG}', '${CH}', 'Big', '${U1}', null),
        ('${MIXED}', '${CH}', 'Mixed', '${U1}', null);
      insert into photo_album_photos (id, album_id, chapter_id, added_by, storage_path, created_at) values
        ${rowsFor(KEPT, kept)}, ${rowsFor(BY_HAND, byHand)};
      insert into photo_album_photos (album_id, chapter_id, storage_path)
      select '${BIG}', '${CH}', 'chapters/${CH}/photos/big/' || g || '.jpg'
        from generate_series(1, 501) g;
      insert into photo_album_photos (id, album_id, chapter_id, added_by, storage_path, chat_attachment_id, created_at) values
        ('${id(301)}', '${MIXED}', '${CH}', '${U1}', 'chapters/${CH}/photos/m1/a.jpg', null, '${at("01")}'),
        ('${id(302)}', '${MIXED}', '${CH}', '${U2}', 'chapters/${CH}/photos/m2/a.jpg', null, '${at("02")}'),
        ('${id(303)}', '${MIXED}', '${CH}', '${U1}', null, '${A1}', '${at("03")}'),
        ('${id(304)}', '${MIXED}', '${CH}', '${U1}', 'chapters/${CH}/photos/m4/a.jpg', null, '${at("04")}');
    `);

    const keptWhole = (await page(KEPT)).map((r) => r.id);
    check(
      "an album a channel keeps reads newest first",
      same(keptWhole, oldestFirst(kept).reverse()),
      keptWhole,
    );
    const byHandWhole = (await page(BY_HAND)).map((r) => r.id);
    check(
      "an album filled by hand reads in the order it was filled",
      same(byHandWhole, oldestFirst(byHand)),
      byHandWhole,
    );

    const walks = [];
    for (const size of [1, 2, 3, 4]) {
      walks.push({
        size,
        kept: same(await walk(KEPT, size), keptWhole),
        byHand: same(await walk(BY_HAND, size), byHandWhole),
      });
    }
    check(
      "read in pages of any size, either album gives every photo once and in order, though four share a time",
      walks.every((w) => w.kept && w.byHand),
      walks,
    );

    const [first, last] = await page(BY_HAND, { limit: 2 });
    await db.query(`delete from photo_album_photos where id = $1`, [last.id]);
    const afterGone = (await page(BY_HAND, { after: last })).map((r) => r.id);
    check(
      "the next page still follows on when the photo the last one ended at was taken out",
      same([first.id, last.id, ...afterGone], byHandWhole),
      afterGone,
    );

    const seen = {
      stranger: await page(MIXED, { hidden: [U2], limit: 2 }),
      reader: await page(MIXED, { readable: [PRIV] }),
    };
    check(
      "a page is filled with photos the reader sees: a blocked member's and a locked channel's take no place in it",
      same(
        seen.stranger.map((r) => r.id),
        [id(301), id(304)],
      ) && seen.reader.length === 4,
      seen,
    );

    const sizes = [];
    for (const limit of [500, 1000, null, 0, -5]) {
      sizes.push((await page(BIG, { limit })).length);
    }
    check(
      "a page holds 1 to 500 photos whatever is asked for, and 500 when nothing is",
      same(sizes, [500, 500, 500, 1, 1]),
      sizes,
    );
    const rest = await walk(BIG, 500);
    check(
      "an album past 500 photos is read whole in two pages",
      new Set(rest).size === 501 && rest.length === 501,
      rest.length,
    );
  } catch (e) {
    check(
      "album pages scenario ran",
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
