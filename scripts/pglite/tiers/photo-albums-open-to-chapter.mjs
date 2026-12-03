import { db, miss } from "../harness.mjs";

// ─── Functional: "open to the whole chapter" across the album functions (20261203105420)
//
// 20261203105420 (#6465) puts the rule "a PUBLIC channel with no who-can-see
// list, and not the audit log" in one helper, `chat_channel_open_to_chapter`,
// and has the four album functions that tested it inline call it instead.
// The other photo-albums tiers already pin the private and role-limited
// cases. This tier pins what they left out, so a change to the rule is caught
// at every site:
//
//   - the helper: true only for an open PUBLIC channel; false for the audit
//     log, ROLE_GATED, PRIVATE, DM, GROUP_DM and a missing channel (a null
//     row, never null);
//   - `visible_photo_album_photos`: an album linked to the audit log shows
//     nothing unless passed as readable, and a photo pulled from the audit log
//     shows in no album, not even the audit log's own with it passed;
//   - `photo_album_summaries`: an album linked to the audit log isn't listed
//     unless the API passes it as readable;
//   - `channel_photo_attachments`: an open channel lists its photos; the audit
//     log and a private channel list none;
//   - `hide_closed_channel_photo_album`: deleting an open channel leaves its
//     album listed (unlinked, not hidden); deleting the audit log hides one;
//   - no client role may call the helper.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  '\n=== Functional: "open to the whole chapter" across the album functions (20261203105420) ===',
);
{
  const id = (n) => `c6465000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const CH = id(1);
  const U1 = id(2);
  const U2 = id(9);
  const [OPEN, AUDIT, PRIV, GATED, DM, GDM] = [
    id(3),
    id(4),
    id(5),
    id(6),
    id(7),
    id(8),
  ];
  const [M_OPEN, M_AUDIT, M_PRIV] = [id(11), id(12), id(13)];
  const [A_OPEN, A_AUDIT, A_PRIV] = [id(21), id(22), id(23)];
  const [PLAIN, AUDIT_ALBUM, OPEN_ALBUM] = [id(31), id(32), id(33)];
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const visible = async (album, readable) =>
    (
      await db.query(
        `select storage_path from visible_photo_album_photos($1, $2, '{}', $3::uuid[])
          order by storage_path`,
        [CH, album, readable],
      )
    ).rows.map((r) => r.storage_path);
  const listed = async (readable) =>
    (
      await db.query(
        `select id from photo_album_summaries($1, '{}', $2::uuid[])`,
        [CH, readable],
      )
    ).rows.map((r) => r.id);
  const pullable = async (channel) =>
    (
      await db.query(`select id from channel_photo_attachments($1, $2)`, [
        CH,
        channel,
      ])
    ).rows.map((r) => r.id);

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'C6465', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U1}', gen_random_uuid(), 'c6465@x.test'),
        ('${U2}', gen_random_uuid(), 'c6465b@x.test');
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${OPEN}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]),
        ('${PRIV}', '${CH}', 'exec', 'PRIVATE', array['${U1}']::uuid[]),
        ('${DM}', '${CH}', 'dm-x', 'DM', array['${U1}', '${U2}']::uuid[]),
        ('${GDM}', '${CH}', 'gdm-x', 'GROUP_DM', array['${U1}', '${U2}']::uuid[]);
      insert into chat_channels (id, chapter_id, name, type, member_ids, is_audit_log) values
        ('${AUDIT}', '${CH}', 'chapter-audit', 'PUBLIC', '{}'::uuid[], true);
      insert into chat_channels (id, chapter_id, name, type, member_ids, who_can_see) values
        ('${GATED}', '${CH}', 'officers', 'ROLE_GATED', '{}'::uuid[], array['role:c6465000-0000-4000-8000-000000000099']);
      insert into chat_messages (id, channel_id, sender_id, content, kind) values
        ('${M_OPEN}', '${OPEN}', '${U1}', 'open', 'text'),
        ('${M_AUDIT}', '${AUDIT}', '${U1}', 'audit', 'text'),
        ('${M_PRIV}', '${PRIV}', '${U1}', 'priv', 'text');
      insert into chat_message_attachments (id, message_id, channel_id, bucket, storage_path, filename, content_type) values
        ('${A_OPEN}', '${M_OPEN}', '${OPEN}', 'chat', 'open.jpg', 'f', 'image/jpeg'),
        ('${A_AUDIT}', '${M_AUDIT}', '${AUDIT}', 'chat', 'audit.jpg', 'f', 'image/jpeg'),
        ('${A_PRIV}', '${M_PRIV}', '${PRIV}', 'chat', 'priv.jpg', 'f', 'image/jpeg');
      -- The audit log can't be linked through set_channel_photo_album (the
      -- private-channel tier pins that); a row written directly stands in for
      -- one that got there some other way.
      insert into photo_albums (id, chapter_id, title, created_by, channel_id) values
        ('${PLAIN}', '${CH}', 'Formal', '${U1}', null),
        ('${AUDIT_ALBUM}', '${CH}', 'audit', '${U1}', '${AUDIT}'),
        ('${OPEN_ALBUM}', '${CH}', 'general', '${U1}', '${OPEN}');
      insert into photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id) values
        ('${PLAIN}', '${CH}', '${U1}', '${A_OPEN}'),
        ('${PLAIN}', '${CH}', '${U1}', '${A_AUDIT}'),
        ('${AUDIT_ALBUM}', '${CH}', '${U1}', '${A_AUDIT}');
      insert into photo_album_photos (album_id, chapter_id, added_by, storage_path) values
        ('${AUDIT_ALBUM}', '${CH}', '${U1}', 'chapters/${CH}/photos/u/audit-upload.jpg');
    `);

    // The helper itself.
    const truth = (
      await db.query(
        `select c.id, public.chat_channel_open_to_chapter(c) as open
           from chat_channels c where c.chapter_id = $1
         union all
         select null, public.chat_channel_open_to_chapter(c)
           from (select 1) x left join chat_channels c on false`,
        [CH],
      )
    ).rows;
    const openOf = Object.fromEntries(truth.map((r) => [r.id, r.open]));
    check(
      "the helper is true for an open PUBLIC channel only, and false (not null) for the rest and for no channel",
      openOf[OPEN] === true &&
        [AUDIT, PRIV, GATED, DM, GDM, null].every((k) => openOf[k] === false),
      truth,
    );

    // visible_photo_album_photos.
    const plain = await visible(PLAIN, [AUDIT]);
    const auditOwn = await visible(AUDIT_ALBUM, [AUDIT]);
    check(
      "a photo pulled from the audit log shows in no album, not even its own with it passed as readable",
      JSON.stringify(plain) === JSON.stringify(["open.jpg"]) &&
        JSON.stringify(auditOwn) ===
          JSON.stringify([`chapters/${CH}/photos/u/audit-upload.jpg`]),
      { plain, auditOwn },
    );
    const auditUnpassed = await visible(AUDIT_ALBUM, []);
    check(
      "an album linked to the audit log shows none of its photos, uploads included, unless passed as readable",
      auditUnpassed.length === 0,
      auditUnpassed,
    );

    // photo_album_summaries.
    const without = await listed([]);
    const withAudit = await listed([AUDIT]);
    check(
      "an album linked to the audit log isn't listed unless passed as readable; an open channel's is",
      !without.includes(AUDIT_ALBUM) &&
        without.includes(OPEN_ALBUM) &&
        withAudit.includes(AUDIT_ALBUM),
      { without, withAudit },
    );

    // channel_photo_attachments.
    const pulls = {
      open: await pullable(OPEN),
      audit: await pullable(AUDIT),
      priv: await pullable(PRIV),
    };
    check(
      "an open channel lists its photos to pull; the audit log and a private channel list none",
      JSON.stringify(pulls.open) === JSON.stringify([A_OPEN]) &&
        pulls.audit.length === 0 &&
        pulls.priv.length === 0,
      pulls,
    );

    // hide_closed_channel_photo_album.
    await db.exec(
      `delete from chat_channels where id in ('${OPEN}', '${AUDIT}');`,
    );
    const after = (
      await db.query(
        `select id, channel_id, channel_deleted_at is not null as hidden
           from photo_albums where id = any($1::uuid[])`,
        [[OPEN_ALBUM, AUDIT_ALBUM]],
      )
    ).rows;
    const byId = Object.fromEntries(after.map((r) => [r.id, r]));
    const listedAfter = await listed([]);
    check(
      "deleting an open channel leaves its album listed and unhidden; deleting the audit log hides its album",
      byId[OPEN_ALBUM]?.channel_id === null &&
        byId[OPEN_ALBUM]?.hidden === false &&
        listedAfter.includes(OPEN_ALBUM) &&
        byId[AUDIT_ALBUM]?.hidden === true &&
        !listedAfter.includes(AUDIT_ALBUM),
      { after, listedAfter },
    );

    // Grants.
    const callable = [];
    for (const role of ["anon", "authenticated"]) {
      const ok = (
        await db.query(
          `select has_function_privilege($1, 'public.chat_channel_open_to_chapter(public.chat_channels)', 'execute') as ok`,
          [role],
        )
      ).rows[0].ok;
      if (ok) callable.push(role);
    }
    check(
      "no client role may call the helper",
      callable.length === 0,
      callable,
    );
  } catch (e) {
    check(
      "open-to-chapter scenario ran",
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
