import { db, miss } from "../harness.mjs";

// ─── Functional: adding photos to an album by hand (20261226003208) ─────────
//
// `add_photo_album_photos` checks the cap and the limit and writes the photos
// in one call, and answers what it did. The API turns each answer into what
// the member reads, so this tier pins every one, and that an answer other than
// 'added' wrote nothing, the limit included:
//
//   - 'added': the photos, in the order they were sent, with what each carried,
//     and the limit when they are its maker's first and from a locked channel;
//   - 'changed': who would see the album isn't who the member was told. If the
//     photos went in anyway, they would land in front of people the member
//     wasn't told about, or where the chapter can't see them. An app that says
//     nothing of who sees it isn't checked;
//   - 'full': past `p_max`, for an album filled by hand and never for one a
//     channel keeps;
//   - 'gone': no such album in the chapter, or its channel was deleted;
//   - a photo already filed raises 23505.
//
// The lock two adds at once meet on needs two connections, which PGlite
// doesn't have.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: adding photos to an album by hand (20261226003208) ===",
);
{
  const id = (n) => `c2250200-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [CH, OTHER] = [id(1), id(2)];
  const [U1, U2] = [id(3), id(4)];
  const [PRIV, OPEN, DM, AUDIT, ELSEWHERE, KEPT_CH, DOOMED] = [
    id(5),
    id(6),
    id(7),
    id(8),
    id(9),
    id(10),
    id(11),
  ];
  const M1 = id(12);
  const SECOND = id(13);
  const [A1, A2] = [id(21), id(22)];
  const [FRESH, HELD, THEIRS, KEPT, LIMITED, HIDDEN, SMALL, DUPLICATE, OPENED] =
    [id(31), id(32), id(33), id(34), id(35), id(36), id(37), id(38), id(39)];
  const path = (name) => `chapters/${CH}/photos/${name}/a.jpg`;
  const uploads = (...names) => names.map((n) => ({ storage_path: path(n) }));
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const add = async (
    album,
    photos,
    { locked = null, told, max = 500, chapter = CH } = {},
  ) =>
    (
      await db.query(
        `select add_photo_album_photos($1, $2, $3, $4::jsonb, $5, $6, $7, $8) as outcome`,
        [
          chapter,
          album,
          U1,
          JSON.stringify(photos),
          max,
          locked,
          told !== undefined,
          told ?? null,
        ],
      )
    ).rows[0].outcome;
  const stored = async (album) =>
    (
      await db.query(
        `select limited_to_channel_id as "limitedTo",
                (select count(*)::int from photo_album_photos p
                  where p.album_id = al.id) as photos
           from photo_albums al where al.id = $1`,
        [album],
      )
    ).rows[0];
  // One add that should write nothing: its answer, and whether the album is
  // as it was.
  const refused = async (album, photos, options) => {
    const before = await stored(album);
    const outcome = await add(album, photos, options);
    const after = await stored(album);
    return { outcome, untouched: same(before, after), after };
  };

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values
        ('${CH}', 'C22502', 'U'), ('${OTHER}', 'C22502B', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c22502a@x.test'),
        ('${U2}', gen_random_uuid(), 'c22502b@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${PRIV}', '${CH}', 'inner circle', 'PRIVATE', array['${U1}']::uuid[]),
        ('${SECOND}', '${CH}', 'officers', 'PRIVATE', array['${U1}']::uuid[]),
        ('${DOOMED}', '${CH}', 'short-lived', 'PRIVATE', array['${U1}']::uuid[]),
        ('${OPEN}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]),
        ('${KEPT_CH}', '${CH}', 'flicks', 'PUBLIC', '{}'::uuid[]),
        ('${DM}', '${CH}', 'dm-x', 'DM', array['${U1}', '${U2}']::uuid[]),
        ('${ELSEWHERE}', '${OTHER}', 'theirs', 'PRIVATE', array['${U1}']::uuid[]);
      insert into chat_channels (id, chapter_id, name, type, member_ids, is_audit_log) values
        ('${AUDIT}', '${CH}', 'chapter-audit', 'PUBLIC', '{}'::uuid[], true);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M1}', '${PRIV}', '${U1}', 'two photos', 'text');
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type) values
        ('${A1}', '${M1}', '${PRIV}', 'chat', 'one.jpg', 'f', 'image/jpeg'),
        ('${A2}', '${M1}', '${PRIV}', 'chat', 'two.jpg', 'f', 'image/jpeg');
      insert into photo_albums (id, chapter_id, title, created_by, channel_id, limited_to_channel_id) values
        ('${FRESH}', '${CH}', 'Fresh', '${U1}', null, null),
        ('${HELD}', '${CH}', 'Held', '${U1}', null, null),
        ('${THEIRS}', '${CH}', 'Theirs', '${U2}', null, null),
        ('${KEPT}', '${CH}', 'flicks', '${U1}', '${KEPT_CH}', null),
        ('${LIMITED}', '${CH}', 'Limited', '${U1}', null, '${PRIV}'),
        ('${HIDDEN}', '${CH}', 'Hidden', '${U1}', null, '${DOOMED}'),
        ('${OPENED}', '${CH}', 'Opened', '${U1}', null, '${OPEN}'),
        ('${SMALL}', '${CH}', 'Small', '${U1}', null, null),
        ('${DUPLICATE}', '${CH}', 'Duplicate', '${U1}', null, null);
      insert into photo_album_photos (album_id, chapter_id, added_by, storage_path) values
        ('${HELD}', '${CH}', '${U2}', '${path("held")}');
      delete from chat_channels where id = '${DOOMED}';
    `);

    // 'changed'. First the maker's own photos from a locked channel, told it
    // would be that channel's: an album in each state that says otherwise
    // against a channel that would do, then a channel in each state against an
    // album that would do.
    for (const [why, album, locked, told = locked] of [
      ["that already holds a photo", HELD, PRIV],
      ["someone else made", THEIRS, PRIV],
      ["a channel keeps", KEPT, PRIV],
      ["that is limited to another channel", LIMITED, SECOND],
      ["from a channel the whole chapter reads by now", FRESH, OPEN],
      ["from a DM", FRESH, DM],
      ["from the audit log", FRESH, AUDIT],
      ["from another chapter's channel", FRESH, ELSEWHERE],
      ["from a channel that is gone", FRESH, DOOMED],
      // Then a member who was told something else, or nothing of a lock.
      [
        "whose first photos would limit it, told of no limit",
        FRESH,
        PRIV,
        null,
      ],
      ["someone just limited, told of no limit", LIMITED, null, null],
      ["limited to one channel, told another", LIMITED, null, SECOND],
      ["everyone sees, told it is a channel's", HELD, null, PRIV],
      ["whose channel opened, told it is that channel's", OPENED, null, OPEN],
    ]) {
      const got = await refused(album, uploads("changed"), { locked, told });
      check(
        `adding to an album ${why} answers 'changed' and writes nothing`,
        got.outcome === "changed" && got.untouched,
        got,
      );
    }
    // The same adds, told right, or by an app that says nothing.
    const agreed = [];
    await db.exec("savepoint agreed;");
    for (const [album, options] of [
      [LIMITED, { told: PRIV }],
      [LIMITED, { locked: SECOND, told: PRIV }],
      [LIMITED, {}],
      [HELD, { locked: PRIV, told: null }],
      [HELD, { locked: PRIV }],
      [THEIRS, { locked: PRIV, told: null }],
      [OPENED, { told: null }],
      [KEPT, { told: null }],
    ]) {
      const before = await stored(album);
      const outcome = await add(
        album,
        uploads(`agreed-${agreed.length}`),
        options,
      );
      const after = await stored(album);
      agreed.push(
        outcome === "added" &&
          after.photos === before.photos + 1 &&
          after.limitedTo === before.limitedTo,
      );
    }
    await db.exec("rollback to savepoint agreed;");
    check(
      "an add told who sees the album goes in, as does one that says nothing, and neither changes who does",
      agreed.every(Boolean),
      agreed,
    );

    // 'gone'.
    const gone = [
      await add(id(97), uploads("gone")),
      await add(FRESH, uploads("gone"), { chapter: OTHER }),
    ];
    check(
      "adding to an album that isn't there, or is another chapter's, answers 'gone'",
      gone.every((outcome) => outcome === "gone"),
      gone,
    );
    const hidden = [
      await refused(HIDDEN, uploads("gone")),
      await refused(HIDDEN, uploads("gone"), { locked: PRIV, told: PRIV }),
    ];
    check(
      "adding to an album hidden with its deleted channel answers 'gone' and writes nothing",
      hidden.every((got) => got.outcome === "gone" && got.untouched),
      hidden,
    );

    // 'added'. The rows' own order (`ctid`) is asked for beside their times:
    // PGlite's clock moves in milliseconds, so photos written in one call can
    // share a time here that Postgres keeps microseconds apart.
    const sent = [
      {
        storage_path: path("z"),
        preview_storage_path: path("z/preview"),
        width: 1200,
        height: 800,
        thumbhash: "hash-z",
      },
      { chat_attachment_id: A2 },
      { storage_path: path("a"), width: null },
      { chat_attachment_id: A1 },
      ...uploads("m"),
    ];
    const outcome = await add(FRESH, sent, { locked: PRIV, told: PRIV });
    const written = (
      await db.query(
        `select storage_path, preview_storage_path, chat_attachment_id, width,
                height, thumbhash, added_by, chapter_id
           from photo_album_photos where album_id = $1 order by created_at, ctid`,
        [FRESH],
      )
    ).rows;
    const NOTHING = {
      storage_path: null,
      preview_storage_path: null,
      chat_attachment_id: null,
      width: null,
      height: null,
      thumbhash: null,
    };
    check(
      "photos are added in the order they were sent, each with what it carried and who added it",
      outcome === "added" &&
        same(
          written,
          sent.map((photo) => ({
            ...NOTHING,
            ...photo,
            added_by: U1,
            chapter_id: CH,
          })),
        ),
      { outcome, written },
    );
    const limited = await stored(FRESH);
    check(
      "the limit is set in the same call as the first photos",
      limited.limitedTo === PRIV && limited.photos === 5,
      limited,
    );
    const next = await add(FRESH, uploads("next"));
    const nextRow = await stored(FRESH);
    check(
      "a later add without a limit leaves the one the album has",
      next === "added" && nextRow.limitedTo === PRIV && nextRow.photos === 6,
      { next, nextRow },
    );

    // 'full'.
    const tooMany = await refused(SMALL, uploads("1", "2", "3", "4"), {
      max: 3,
      locked: PRIV,
    });
    check(
      "first photos past the most an album holds answer 'full' and leave it empty and unlimited",
      tooMany.outcome === "full" &&
        same(tooMany.after, { limitedTo: null, photos: 0 }),
      tooMany,
    );
    const filling = [
      await add(SMALL, uploads("1", "2"), { max: 3 }),
      await add(SMALL, uploads("3", "4"), { max: 3 }),
      await add(SMALL, uploads("3"), { max: 3 }),
      await add(SMALL, uploads("4"), { max: 3 }),
    ];
    const filled = await stored(SMALL);
    check(
      "an album filled by hand takes photos up to its most, and past it answers 'full' and takes none of them",
      same(filling, ["added", "full", "added", "full"]) && filled.photos === 3,
      { filling, filled },
    );
    const kept = [
      await add(KEPT, uploads("k1", "k2"), { max: 1 }),
      await add(KEPT, uploads("k3"), { max: 1 }),
    ];
    const keptRow = await stored(KEPT);
    check(
      "an album a channel keeps never answers 'full'",
      same(kept, ["added", "added"]) && keptRow.photos === 3,
      { kept, keptRow },
    );

    // 23505, with the photo already filed second, after one that is fine.
    const raised = [];
    for (const photos of [
      [{ chat_attachment_id: A1 }, { chat_attachment_id: A1 }],
      uploads("fine", "held"),
    ]) {
      await db.exec("savepoint duplicate;");
      try {
        raised.push(await add(DUPLICATE, photos, { locked: PRIV }));
      } catch (e) {
        raised.push(e?.code ?? String(e));
      }
      await db.exec("rollback to savepoint duplicate;");
    }
    const spared = await stored(DUPLICATE);
    check(
      "a chat photo sent twice, or an upload another album files, raises 23505 and writes nothing, the limit included",
      same(raised, ["23505", "23505"]) &&
        same(spared, { limitedTo: null, photos: 0 }),
      { raised, spared },
    );
  } catch (e) {
    check(
      "adding to an album scenario ran",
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
