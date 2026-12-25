import { db, miss } from "../harness.mjs";
import { ANON_KEY, probeAs, signedIn } from "../probe.mjs";

// ─── Functional + black-box: a private channel's album (20261201193846)
//
// 20261201193846 (#6438, #6439 option A) lets a channel that isn't open keep
// an album whose readers are exactly the channel's readers. The API decides
// who reads the channel (chat's own predicate) and passes the linked channels
// the reader may read as `p_readable_channel_ids`. This tier drives what the
// database owes that rule:
//
//   - a private channel can be linked, catches up its photos, and the trigger
//     adds what is posted after; a DM, a group DM or the audit log can't be
//     linked (42501);
//   - without the channel in `p_readable_channel_ids` (a non-member, or an
//     API on the previous revision passing nothing) the album is absent from
//     `photo_album_summaries` and `visible_photo_album_photos` returns none of
//     its photos, uploads included; with it, all of them;
//   - a private channel's photo pulled into another album shows there to the
//     channel's readers and to nobody else, who learn nothing of it from the
//     album's count, cover or contributors either (since 20261225205807; it
//     used to show in the channel's own album alone);
//   - an album linked to an open channel still shows with nothing passed, and
//     narrows to the channel's readers the moment the channel goes private;
//   - deleting a private channel, or one limited to a role, hides its album
//     from everyone (channel_deleted_at) and deletes nothing, so nothing it
//     held turns chapter-wide when the link clears; an open one's album
//     stays listed;
//   - directly, a member's own token (in the channel or not) and the anon key
//     read no album or album photo row (who may call the functions is in
//     photo-albums-who-can-call.mjs).
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional + black-box: a private channel's album (20261201193846) ===",
);
{
  const id = (n) => `c6438100-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const [U_IN, U_OUT] = [id(2), id(3)];
  const [AUTH_IN, AUTH_OUT] = [id(4), id(5)];
  const PRIV = id(6);
  const OPEN = id(7);
  const DM = id(8);
  const GDM = id(9);
  const DOOMED = id(10);
  const GATED = id(15);
  const AUDIT = id(16);
  const [M1, M2, M3, M4] = [id(11), id(12), id(13), id(14)];
  const PLAIN = id(20);
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const setAlbum = async (channel, follow, title = "inner circle") =>
    (
      await db.query(
        `select set_channel_photo_album($1, $2, $3, $4, $5) as id`,
        [CH, channel, follow, title, U_IN],
      )
    ).rows[0].id;
  const attach = (message, channel, path) =>
    db.exec(`
      insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type)
      values ('${message}', '${channel}', 'chat', '${path}', 'f', 'image/jpeg');
    `);
  // What `visible_photo_album_photos` shows of one album, as storage paths.
  const visible = async (album, readable) =>
    (
      await db.query(
        `select storage_path from visible_photo_album_photos($1, $2, '{}', $3::uuid[])
          order by storage_path`,
        [CH, album, readable],
      )
    ).rows.map((r) => r.storage_path);
  const summaries = async (readable) =>
    (
      await db.query(
        `select id, photo_count, cover_storage_path, contributor_ids, contributor_count
           from photo_album_summaries($1, '{}', $2::uuid[])`,
        [CH, readable],
      )
    ).rows;
  const refusedCode = async (fn) => {
    let code = null;
    await db.exec("savepoint refused;");
    try {
      await fn();
    } catch (e) {
      code = e?.code ?? String(e);
    }
    await db.exec("rollback to savepoint refused;");
    return code;
  };

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C6438P', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U_IN}', '${AUTH_IN}', 'c6438p-in@x.test'),
        ('${U_OUT}', '${AUTH_OUT}', 'c6438p-out@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${PRIV}', '${CH}', 'inner circle', 'PRIVATE', array['${U_IN}']::uuid[]),
        ('${OPEN}', '${CH}', 'flicks', 'PUBLIC', '{}'::uuid[]),
        ('${DM}', '${CH}', 'dm-x', 'DM', array['${U_IN}', '${U_OUT}']::uuid[]),
        ('${GDM}', '${CH}', 'gdm-x', 'GROUP_DM', array['${U_IN}', '${U_OUT}']::uuid[]),
        ('${DOOMED}', '${CH}', 'short-lived', 'PRIVATE', array['${U_IN}']::uuid[]);
      insert into chat_channels (id, chapter_id, name, type, member_ids, who_can_see) values
        ('${GATED}', '${CH}', 'officers', 'ROLE_GATED', '{}'::uuid[], array['role:c6438100-0000-4000-8000-000000000099']);
      insert into chat_channels (id, chapter_id, name, type, member_ids, is_audit_log) values
        ('${AUDIT}', '${CH}', 'chapter-audit', 'PUBLIC', '{}'::uuid[], true);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M1}', '${PRIV}', '${U_IN}', 'before', 'text'),
        ('${M2}', '${PRIV}', '${U_IN}', 'after', 'text'),
        ('${M3}', '${OPEN}', '${U_IN}', 'open', 'text'),
        ('${M4}', '${DOOMED}', '${U_IN}', 'doomed', 'text');
    `);
    await attach(M1, PRIV, "priv-before.jpg");
    await attach(M3, OPEN, "open.jpg");
    await attach(M4, DOOMED, "doomed.jpg");

    // Linking a private channel.
    const album = await setAlbum(PRIV, true);
    await attach(M2, PRIV, "priv-after.jpg");
    await db.exec(`
      insert into photo_album_photos (album_id, chapter_id, added_by, storage_path)
      values ('${album}', '${CH}', '${U_IN}', 'chapters/${CH}/photos/u1/priv-upload.jpg');
    `);
    const members = await visible(album, [PRIV]);
    check(
      "a private channel links, catches up its photos, and adds what is posted after",
      JSON.stringify(members) ===
        JSON.stringify([
          "chapters/" + CH + "/photos/u1/priv-upload.jpg",
          "priv-after.jpg",
          "priv-before.jpg",
        ]),
      members,
    );

    const refusals = [
      await refusedCode(() => setAlbum(DM, true)),
      await refusedCode(() => setAlbum(GDM, true)),
      await refusedCode(() => setAlbum(AUDIT, true)),
    ];
    check(
      "a DM, a group DM or the audit log can't keep an album (42501)",
      refusals.every((code) => code === "42501"),
      refusals,
    );

    // A reader who isn't in the channel: the API passes nothing for it.
    const outsider = await visible(album, []);
    const outsiderList = await summaries([]);
    check(
      "without the channel passed as readable, none of the album's photos show, uploads included",
      outsider.length === 0,
      outsider,
    );
    check(
      "without the channel passed as readable, the album isn't listed at all",
      !outsiderList.some((row) => row.id === album),
      outsiderList,
    );
    const insiderList = await summaries([PRIV]);
    check(
      "with it, the album is listed with every photo counted",
      insiderList.some((row) => row.id === album && row.photo_count === 3),
      insiderList,
    );
    const everyAlbum = (
      await db.query(
        `select storage_path from visible_photo_album_photos($1, null, '{}', '{}')`,
        [CH],
      )
    ).rows.map((r) => r.storage_path);
    check(
      "the chapter-wide read (no album) shows none of it either without the channel",
      !everyAlbum.some((path) => path?.includes("priv")),
      everyAlbum,
    );

    // A private photo pulled into another album, first and as its cover: its
    // channel's readers see it there, and nobody else learns of it.
    await db.exec(`
      insert into photo_albums (id, chapter_id, title, created_by) values
        ('${PLAIN}', '${CH}', 'Formal', '${U_IN}');
      insert into photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id, created_at)
      select '${PLAIN}', '${CH}', '${U_IN}', a.id, now() - interval '1 hour'
        from chat_message_attachments a where a.storage_path = 'priv-before.jpg';
      insert into photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id)
      select '${PLAIN}', '${CH}', '${U_OUT}', a.id
        from chat_message_attachments a where a.storage_path = 'open.jpg';
      update photo_albums set cover_photo_id = (
        select id from photo_album_photos
         where album_id = '${PLAIN}' and added_by = '${U_IN}')
       where id = '${PLAIN}';
    `);
    const plainTo = async (readable) => {
      const row = (await summaries(readable)).find((r) => r.id === PLAIN);
      return {
        photos: await visible(PLAIN, readable),
        count: row?.photo_count,
        cover: row?.cover_storage_path,
        contributors: row?.contributor_ids,
        contributorCount: row?.contributor_count,
      };
    };
    const plainIn = await plainTo([PRIV]);
    check(
      "a private channel's photo shows in another album to the channel's readers",
      JSON.stringify(plainIn) ===
        JSON.stringify({
          photos: ["open.jpg", "priv-before.jpg"],
          count: 2,
          cover: "priv-before.jpg",
          contributors: [U_IN, U_OUT],
          contributorCount: 2,
        }),
      plainIn,
    );
    // Nothing passed, then only a different locked channel's reader.
    const plainOut = [await plainTo([]), await plainTo([DOOMED])];
    check(
      "to anyone else it is in neither the photos, the count, the cover nor the contributors",
      plainOut.every(
        (seen) =>
          JSON.stringify(seen) ===
          JSON.stringify({
            photos: ["open.jpg"],
            count: 1,
            cover: "open.jpg",
            contributors: [U_OUT],
            contributorCount: 1,
          }),
      ),
      plainOut,
    );

    // An open channel's album: shows with nothing passed, narrows on close.
    const openAlbum = await setAlbum(OPEN, true, "flicks");
    const openBefore = await visible(openAlbum, []);
    await db.exec(`
      update chat_channels set type = 'PRIVATE', member_ids = array['${U_IN}']::uuid[]
       where id = '${OPEN}';
    `);
    const openAfter = await visible(openAlbum, []);
    const openAfterList = await summaries([]);
    check(
      "an open channel's album shows with nothing passed, and narrows to its members once it goes private",
      JSON.stringify(openBefore) === JSON.stringify(["open.jpg"]) &&
        openAfter.length === 0 &&
        !openAfterList.some((row) => row.id === openAlbum),
      { openBefore, openAfter },
    );

    // Deleting a channel that isn't open hides its album, deleting nothing.
    const doomedAlbum = await setAlbum(DOOMED, true, "short-lived");
    const gatedAlbum = await setAlbum(GATED, true, "officers");
    await db.exec(`
      insert into photo_album_photos (album_id, chapter_id, added_by, storage_path) values
        ('${doomedAlbum}', '${CH}', '${U_IN}', 'chapters/${CH}/photos/u2/doomed-upload.jpg'),
        ('${gatedAlbum}', '${CH}', '${U_IN}', 'chapters/${CH}/photos/u3/gated-upload.jpg');
      delete from chat_channels where id in ('${DOOMED}', '${GATED}');
    `);
    const left = (
      await db.query(
        `select al.id, al.channel_id, al.channel_deleted_at is not null as hidden,
                al.follows_channel,
                (select count(*)::int from photo_album_photos p
                  where p.album_id = al.id and p.storage_path is not null) as uploads
           from photo_albums al where al.id = any($1::uuid[]) order by al.title`,
        [[doomedAlbum, gatedAlbum]],
      )
    ).rows;
    const shownAfter = await summaries([]);
    const photosAfter = (
      await db.query(
        `select storage_path from visible_photo_album_photos($1, null, '{}', '{}')`,
        [CH],
      )
    ).rows.map((r) => r.storage_path);
    check(
      "deleting a private or role-limited channel hides its album from everyone and keeps its rows",
      left.length === 2 &&
        left.every(
          (r) =>
            r.channel_id === null &&
            r.hidden === true &&
            r.follows_channel === false &&
            r.uploads === 1,
        ) &&
        !shownAfter.some((r) => r.id === doomedAlbum || r.id === gatedAlbum) &&
        !photosAfter.some(
          (path) => path?.includes("doomed") || path?.includes("gated"),
        ),
      { left, shownAfter, photosAfter },
    );
    const reclaim = await refusedCode(() =>
      db.exec(`
        insert into photo_album_photos (album_id, chapter_id, added_by, storage_path)
        values ('${PLAIN}', '${CH}', '${U_OUT}', 'chapters/${CH}/photos/u2/doomed-upload.jpg');
      `),
    );
    check(
      "a hidden album's upload can't be claimed into a chapter-wide album (23505)",
      reclaim === "23505",
      reclaim,
    );

    // Directly, with a member's own token: nothing. The probe roles get a
    // SELECT grant so "reads nothing" is RLS, not a missing privilege.
    await db.exec(`
      create role rls_probe nologin;
      grant authenticated to rls_probe;
      grant usage on schema public to rls_probe;
      grant select on public.photo_albums, public.photo_album_photos to rls_probe;
      create role rls_probe_anon nologin;
      grant anon to rls_probe_anon;
      grant usage on schema public to rls_probe_anon;
      grant select on public.photo_albums, public.photo_album_photos to rls_probe_anon;
    `);
    const direct = [];
    for (const [label, who] of [
      ["channel member", signedIn(AUTH_IN)],
      ["non-member", signedIn(AUTH_OUT)],
      ["anon key", ANON_KEY],
    ]) {
      for (const table of ["photo_albums", "photo_album_photos"]) {
        const probe = await probeAs(who, `select id from public.${table}`);
        direct.push({ label, table, ...probe });
      }
    }
    check(
      "a member's own token (in the channel or not) and the anon key read no album or album photo row",
      direct.every((p) => p.failure === null && p.rows.length === 0),
      direct.map(({ label, table, rows, failure }) => ({
        label,
        table,
        rows: rows?.length,
        failure,
      })),
    );
  } catch (e) {
    check(
      "private channel album scenario ran",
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
