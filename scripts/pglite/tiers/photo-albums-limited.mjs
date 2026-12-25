import { db, miss } from "../harness.mjs";

// ─── Functional: an album limited to a locked channel's readers (20261225205807)
//
// An album whose maker's first photos come from a locked channel is limited to
// that channel (`limited_to_channel_id`), so what is added later stays with
// the same people. When it may be limited is in photo-albums-adding.mjs; this
// tier drives what the limit does from then on:
//
//   - only the channel's readers are told the album exists, and that holds for
//     an upload added to it afterwards and for one page of it;
//   - a photo in it from a second locked channel needs that channel too;
//   - `photo_album_channel_ids` names every channel the API has to check: the
//     one an album keeps or is limited to, and those its photos came from;
//   - the limit follows the channel: when it opens to the chapter so does the
//     album, and `limited_to_id` (the lock beside the title) goes;
//   - deleting the channel while it is locked hides the album and keeps its
//     rows; deleting it once open leaves the album to the chapter.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: an album limited to a locked channel's readers (20261225205807) ===",
);
{
  const id = (n) => `c2250100-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const U1 = id(2);
  const [PRIV, GATED, SPARE, KEPT_CH] = [id(3), id(4), id(5), id(6)];
  const [M_PRIV, M_GATED, M_SPARE] = [id(11), id(12), id(13)];
  const [A_PRIV, A_GATED, A_SPARE] = [id(21), id(22), id(23)];
  const [LIMITED, OPENING, UPLOADS] = [id(31), id(32), id(33)];
  const upload = (name) => ({
    storage_path: `chapters/${CH}/photos/${name}/a.jpg`,
  });
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const add = async (album, photos, limitTo = null) =>
    (
      await db.query(
        `select add_photo_album_photos($1, $2, $3, $4::jsonb, 500, $5) as outcome`,
        [CH, album, U1, JSON.stringify(photos), limitTo],
      )
    ).rows[0].outcome;
  // The album as a reader of `readable` finds it: its row in the list (null
  // when it isn't there), and its photos through both reads.
  const seenBy = async (album, readable) => {
    const row = (
      await db.query(
        `select id, photo_count, limited_to_id, limited_to_name
           from photo_album_summaries($1, '{}', $2::uuid[])`,
        [CH, readable],
      )
    ).rows.find((r) => r.id === album);
    const counts = (
      await db.query(
        `select (select count(*)::int from visible_photo_album_photos($1, $2, '{}', $3::uuid[])) as visible,
                (select count(*)::int from photo_album_page($1, $2, '{}', $3::uuid[])) as page`,
        [CH, album, readable],
      )
    ).rows[0];
    return {
      listed: row?.photo_count ?? null,
      limitedTo: row?.limited_to_id ?? null,
      name: row?.limited_to_name ?? null,
      ...counts,
    };
  };
  const UNSEEN = {
    listed: null,
    limitedTo: null,
    name: null,
    visible: 0,
    page: 0,
  };
  const channelIds = async (album, chapter = CH) =>
    (
      await db.query(
        `select x.id from photo_album_channel_ids($1, $2) as x(id) order by 1`,
        [chapter, album],
      )
    ).rows.map((r) => r.id);
  const stored = async (album) =>
    (
      await db.query(
        `select limited_to_channel_id, channel_deleted_at is not null as hidden,
                (select count(*)::int from photo_album_photos p
                  where p.album_id = al.id and p.storage_path is not null) as uploads
           from photo_albums al where al.id = $1`,
        [album],
      )
    ).rows[0];

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C22501', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c22501@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${PRIV}', '${CH}', 'inner circle', 'PRIVATE', array['${U1}']::uuid[]),
        ('${SPARE}', '${CH}', 'spare', 'PRIVATE', array['${U1}']::uuid[]),
        ('${KEPT_CH}', '${CH}', 'flicks', 'PUBLIC', '{}'::uuid[]);
      insert into chat_channels (id, chapter_id, name, type, member_ids, who_can_see) values
        ('${GATED}', '${CH}', 'officers', 'ROLE_GATED', '{}'::uuid[], array['role:c2250100-0000-4000-8000-000000000099']);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M_PRIV}', '${PRIV}', '${U1}', 'priv', 'text'),
        ('${M_GATED}', '${GATED}', '${U1}', 'gated', 'text'),
        ('${M_SPARE}', '${SPARE}', '${U1}', 'spare', 'text');
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type) values
        ('${A_PRIV}', '${M_PRIV}', '${PRIV}', 'chat', 'priv.jpg', 'f', 'image/jpeg'),
        ('${A_GATED}', '${M_GATED}', '${GATED}', 'chat', 'gated.jpg', 'f', 'image/jpeg'),
        ('${A_SPARE}', '${M_SPARE}', '${SPARE}', 'chat', 'spare.jpg', 'f', 'image/jpeg');
      insert into photo_albums (id, chapter_id, title, created_by) values
        ('${LIMITED}', '${CH}', 'Retreat', '${U1}'),
        ('${OPENING}', '${CH}', 'Rush', '${U1}'),
        ('${UPLOADS}', '${CH}', 'Uploads', '${U1}');
      insert into photo_albums (chapter_id, title, created_by, channel_id) values
        ('${CH}', 'flicks', '${U1}', '${KEPT_CH}');
    `);

    // Its maker's first photos: one of the channel's, and an upload with it.
    const outcome = await add(
      LIMITED,
      [upload("first"), { chat_attachment_id: A_PRIV }],
      PRIV,
    );
    const toReader = await seenBy(LIMITED, [PRIV]);
    check(
      "an album limited to a locked channel is listed to its readers, naming the channel",
      outcome === "added" &&
        same(toReader, {
          listed: 2,
          limitedTo: PRIV,
          name: "inner circle",
          visible: 2,
          page: 2,
        }),
      { outcome, toReader },
    );
    const toOthers = [
      await seenBy(LIMITED, []),
      await seenBy(LIMITED, [GATED, SPARE]),
    ];
    check(
      "nobody else is told it exists, a reader of other locked channels included",
      toOthers.every((seen) => same(seen, UNSEEN)),
      toOthers,
    );

    const later = await add(LIMITED, [upload("later")]);
    const laterIn = await seenBy(LIMITED, [PRIV]);
    const laterOut = await seenBy(LIMITED, []);
    check(
      "an upload added to it later shows to the channel's readers and to nobody else",
      later === "added" && laterIn.visible === 3 && same(laterOut, UNSEEN),
      { later, laterIn, laterOut },
    );

    await add(LIMITED, [{ chat_attachment_id: A_SPARE }]);
    const second = [
      await seenBy(LIMITED, [PRIV]),
      await seenBy(LIMITED, [PRIV, SPARE]),
      await seenBy(LIMITED, [SPARE]),
    ];
    check(
      "a photo in it from a second locked channel shows only to someone who reads both",
      second[0].visible === 3 &&
        second[1].visible === 4 &&
        same(second[2], UNSEEN),
      second,
    );

    // The channels the API has to check a reader against.
    await add(OPENING, [{ chat_attachment_id: A_GATED }], GATED);
    await add(UPLOADS, [upload("open")]);
    const named = {
      limited: await channelIds(LIMITED),
      uploads: await channelIds(UPLOADS),
      chapter: await channelIds(null),
      elsewhere: await channelIds(null, id(98)),
      crossed: await channelIds(LIMITED, id(98)),
    };
    check(
      "the channels that decide an album are the one it is limited to and those its photos came from, each once",
      same(named.limited, [PRIV, SPARE]) && same(named.uploads, []),
      named,
    );
    check(
      "the channels that decide a chapter's albums include one an album keeps, and none for another chapter",
      same(named.chapter, [PRIV, GATED, SPARE, KEPT_CH]) &&
        named.elsewhere.length === 0 &&
        named.crossed.length === 0,
      named,
    );

    // The limit follows the channel.
    const beforeOpening = await seenBy(OPENING, []);
    await db.exec(
      `update chat_channels set type = 'PUBLIC', who_can_see = null where id = '${GATED}';`,
    );
    const opened = await seenBy(OPENING, []);
    const openedRow = await stored(OPENING);
    check(
      "when its channel opens to the chapter the album does too, and its lock goes",
      same(beforeOpening, UNSEEN) &&
        same(opened, {
          listed: 1,
          limitedTo: null,
          name: null,
          visible: 1,
          page: 1,
        }) &&
        openedRow.limited_to_channel_id === GATED,
      { beforeOpening, opened, openedRow },
    );
    await db.exec(
      `update chat_channels set type = 'ROLE_GATED', who_can_see = array['role:c2250100-0000-4000-8000-000000000099'] where id = '${GATED}';`,
    );
    const closedAgain = await seenBy(OPENING, []);
    check(
      "when that channel closes again, so does the album",
      same(closedAgain, UNSEEN),
      closedAgain,
    );
    await db.exec(
      `update chat_channels set type = 'PUBLIC', who_can_see = null where id = '${GATED}';`,
    );

    // Deleting the channel: locked hides the album, open leaves it.
    await add(OPENING, [upload("stays")]);
    await db.exec(
      `delete from chat_channels where id in ('${PRIV}', '${GATED}');`,
    );
    const hiddenRow = await stored(LIMITED);
    const hidden = [
      await seenBy(LIMITED, []),
      await seenBy(LIMITED, [PRIV, SPARE]),
    ];
    check(
      "deleting a locked channel hides an album limited to it from everyone and keeps its rows",
      same(hiddenRow, {
        limited_to_channel_id: null,
        hidden: true,
        uploads: 2,
      }) && hidden.every((seen) => same(seen, UNSEEN)),
      { hiddenRow, hidden },
    );
    const leftRow = await stored(OPENING);
    const left = await seenBy(OPENING, []);
    check(
      "deleting a channel that had opened leaves the album limited to it with the whole chapter",
      same(leftRow, {
        limited_to_channel_id: null,
        hidden: false,
        uploads: 1,
      }) && same(left, { ...UNSEEN, listed: 1, visible: 1, page: 1 }),
      { leftRow, left },
    );
  } catch (e) {
    check(
      "limited album scenario ran",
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
