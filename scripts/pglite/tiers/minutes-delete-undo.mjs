import { db, miss } from "../harness.mjs";

console.log("\n=== Functional: deleting minutes can be undone, whole ===");
{
  // `delete_minutes` holds the minutes and everything that goes with them, and
  // `restore_minutes` puts it all back (20261229031225_minutes_delete_undo.sql).
  // Both read the tables from the foreign keys, so what this proves is the
  // whole of it: the database after Undo is the database before the delete.
  // A new table that goes with minutes fails the coverage check below until the
  // fixture has a row in it.
  const id = (n) => `d3130000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [CHAPTER, OTHER, OFFICER, TAKER] = [1, 2, 3, 4].map(id);
  const [EVENT, NEXT, TASK, CHANNEL, MESSAGE] = [11, 12, 13, 14, 15].map(id);
  const [MINUTES, REPLACEMENT, UPLOAD] = [21, 22, 23].map(id);
  const [FOLDER, DOCUMENT, SUGGESTED, ROOT, REMADE, SIBLING, SIBLING_FILE] = [
    31, 32, 33, 34, 35, 36, 37,
  ].map(id);
  // Folder lists name roles and groups; these are only told apart here.
  const [EXEC, CHAIR, EDITOR] = [41, 42, 43].map((n) => `role:${id(n)}`);
  const KEY = "a".repeat(32);
  const AUDIO = `${CHAPTER}/${MINUTES}/a.m4a`;
  const LOOSE = `${CHAPTER}/${id(99)}/b.m4a`;

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];

  const FIXTURE = `
    insert into chapters (id, name, university) values
      ('${CHAPTER}', 'C', 'U'), ('${OTHER}', 'O', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${OFFICER}', gen_random_uuid(), 'd313a@example.test', 'Officer'),
      ('${TAKER}', gen_random_uuid(), 'd313b@example.test', 'Note taker');
    insert into events (id, chapter_id, name, start_time, end_time) values
      ('${EVENT}', '${CHAPTER}', 'Chapter', now() - interval '3 hours', now() - interval '2 hours'),
      ('${NEXT}', '${CHAPTER}', 'Chapter', now() + interval '7 days', now() + interval '8 days');
    insert into tasks (id, chapter_id, title, assignee_id, created_by, due_date) values
      ('${TASK}', '${CHAPTER}', 'Book the room', '${TAKER}', '${OFFICER}', current_date);
    insert into chat_channels (id, chapter_id, name, type) values
      ('${CHANNEL}', '${CHAPTER}', 'general', 'PUBLIC');
    insert into chat_messages (id, channel_id, sender_id, content) values
      ('${MESSAGE}', '${CHANNEL}', '${OFFICER}', 'From the minutes');

    insert into meetings (id, chapter_id, event_id, event_name, event_start_time,
                          meeting_type, status, created_by, posted_by, posted_at,
                          content, transcript, readers_added, updated_at)
      values ('${MINUTES}', '${CHAPTER}', '${EVENT}', 'Chapter',
              now() - interval '3 hours', 'chapter', 'posted', '${OFFICER}',
              '${OFFICER}', now() - interval '1 hour',
              '{"summary": "We met."}', 'Speaker 1: Call to order.',
              array['role:${OTHER}'], now() - interval '1 hour');
    insert into ai_suggestions (id, chapter_id, batch_id, ordinal, kind, source_type,
                                source_id, payload, required_permission, expires_at)
      values ('${SUGGESTED}', '${CHAPTER}', gen_random_uuid(), 0, 'task', 'meeting',
              '${MINUTES}', '{"title": "Book the room"}', 'tasks:manage',
              now() + interval '7 days');
    insert into ai_suggestion_changes (suggestion_id, chapter_id, kind, source_type,
                                       decision, decided_at, expires_at)
      values ('${SUGGESTED}', '${CHAPTER}', 'task', 'meeting', 'expired', now(),
              now() + interval '30 days');
    insert into chapter_document_folders (id, chapter_id, name, minutes_series_key,
                                          who_can_see, can_edit)
      values ('${ROOT}', '${CHAPTER}', 'Minutes', 'root',
              array['${EXEC}', '${CHAIR}', '${EDITOR}'], array['${EDITOR}']);
    insert into chapter_document_folders (id, chapter_id, name, minutes_series_key,
                                          who_can_see, pinned_at)
      values ('${FOLDER}', '${CHAPTER}', 'Chapter minutes', 'chapter',
              array['${EXEC}', '${CHAIR}'], now());
    update chapter_document_folders set can_edit = '{}' where id = '${FOLDER}';
    insert into chapter_documents (id, chapter_id, title, folder, meeting_id)
      values ('${DOCUMENT}', '${CHAPTER}', 'Chapter', 'Chapter minutes', '${MINUTES}');
    insert into chapter_document_stars (user_id, chapter_id, document_id, folder_id) values
      ('${TAKER}', '${CHAPTER}', '${DOCUMENT}', null),
      ('${OFFICER}', '${CHAPTER}', null, '${FOLDER}');
    insert into chapter_drive_links (chapter_id, document_id, file_id, linked_by)
      values ('${CHAPTER}', '${DOCUMENT}', 'drive-file', '${OFFICER}');
    insert into meeting_drafts (meeting_id, chapter_id, request_id, notes, meeting_date,
                                base_updated_at, requested_by, source_user_ids)
      values ('${MINUTES}', '${CHAPTER}', gen_random_uuid(), 'n', current_date, now(),
              '${OFFICER}', array['${TAKER}']::uuid[]);
    insert into meeting_recordings (meeting_id, chapter_id, upload_id, uploaded_by,
                                    storage_path, file_name, mime_type, size_bytes,
                                    duration_seconds, notice_confirmed_at, status, transcript)
      values ('${MINUTES}', '${CHAPTER}', '${UPLOAD}', '${OFFICER}', '${AUDIO}',
              'a.m4a', 'audio/mp4', 1024, 60, now(), 'ready', 'Speaker 1: hello');
    insert into meeting_notes (meeting_id, chapter_id, user_id, added_by, notes)
      values ('${MINUTES}', '${CHAPTER}', '${TAKER}', '${OFFICER}', 'my notes');
    insert into event_agenda_suggestions (chapter_id, event_id, kind, text, dedupe_key,
                                          audience_key, source_meeting_id)
      values ('${CHAPTER}', '${NEXT}', 'minutes', 'Formal', 'k', 'a', '${MINUTES}');
    insert into meeting_minutes_requests (meeting_id, chapter_id, user_id)
      values ('${MINUTES}', '${CHAPTER}', '${TAKER}');
    insert into meeting_minutes_request_pings (meeting_id, chapter_id, pinged_at)
      values ('${MINUTES}', '${CHAPTER}', now());
    insert into meeting_date_reminders (user_id, chapter_id, meeting_id, day, text, remind_at)
      values ('${TAKER}', '${CHAPTER}', '${MINUTES}', current_date + 3, 'Dues are due', now() + interval '2 days');
    insert into meeting_next_agenda_items (chapter_id, meeting_id, text, state,
                                           agenda_item_id, event_id, ai_suggestion_id, created_by)
      values ('${CHAPTER}', '${MINUTES}', 'Formal', 'placed', 'i1', '${NEXT}', '${SUGGESTED}', '${OFFICER}');
    insert into meeting_live_recordings (meeting_id, chapter_id, user_id)
      values ('${MINUTES}', '${CHAPTER}', '${OFFICER}');
    insert into meeting_action_item_tasks (meeting_id, item_key, chapter_id, task_id, created_by)
      values ('${MINUTES}', '${KEY}', '${CHAPTER}', '${TASK}', '${OFFICER}');
    insert into meeting_action_item_messages (meeting_id, item_key, chapter_id, message_id, channel_id, sent_by)
      values ('${MINUTES}', '${KEY}', '${CHAPTER}', '${MESSAGE}', '${CHANNEL}', '${OFFICER}');
    insert into meeting_minutes_files (meeting_id, chapter_id, upload_id, storage_path,
                                       file_name, mime_type, size_bytes, uploaded_by)
      values ('${MINUTES}', '${CHAPTER}', '${UPLOAD}', 'p', 'f.pdf', 'application/pdf', 10, '${OFFICER}');
  `;

  // The search index is rebuilt by its own sweep once the minutes are back, and
  // the held copy is what's being tested.
  const LEFT_OUT = /^(corpus_|deleted_minutes$)/;
  const { rows: tables } = await db.query(
    `select c.relname as name from pg_class c
      where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
      order by 1`,
  );
  const everyRow = async () => {
    const state = {};
    for (const { name } of tables) {
      if (LEFT_OUT.test(name)) continue;
      const { held } = await one(
        `select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') as held from public."${name}" t`,
      );
      if (held.length > 0) state[name] = held;
    }
    return state;
  };
  const differing = (a, b) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
      (name) => JSON.stringify(a[name]) !== JSON.stringify(b[name]),
    );
  const remove = (by = OFFICER, chapter = CHAPTER) =>
    one(`select delete_minutes($1, $2, $3) as ok`, [chapter, MINUTES, by]);
  // The folder goes by a deferred trigger, at commit in real use.
  const settle = () =>
    db.exec("set constraints all immediate; set constraints all deferred;");
  const restore = (by = OFFICER, since = "2 minutes", chapter = CHAPTER) =>
    one(`select restore_minutes($1, $2, $3, now() - $4::interval) as answer`, [
      chapter,
      MINUTES,
      by,
      since,
    ]);
  const there = async () =>
    (
      await one(`select count(*)::int as n from meetings where id = $1`, [
        MINUTES,
      ])
    ).n === 1;

  const scenario = async (name, run) => {
    try {
      await db.exec("begin;");
      await db.exec(FIXTURE);
      await run();
    } catch (e) {
      check(`${name}: ran`, false, String(e?.message ?? e).split("\n")[0]);
    } finally {
      await db.exec("rollback;").catch(() => {});
    }
  };

  await scenario("whole", async () => {
    // Every table a delete reaches through a foreign key, however deep.
    const { rows: reached } = await db.query(`
      with recursive goes as (
        select 'public.meetings'::regclass::oid as rel
        union
        select 'public.ai_suggestions'::regclass::oid
        union
        select 'public.chapter_document_folders'::regclass::oid
        union
        select c.conrelid from pg_constraint c join goes g on c.confrelid = g.rel
         where c.contype = 'f' and c.confdeltype = 'c'
      )
      select rel::regclass::text as name from goes order by 1`);
    const before = await everyRow();
    const empty = reached.map((r) => r.name).filter((name) => !before[name]);
    check(
      "the fixture has a row in every table that goes with minutes (a new one needs a row in this file)",
      empty.length === 0,
      empty,
    );

    const { ok } = await remove();
    await settle();
    const gone = await everyRow();
    // The chapter's own Minutes folder stays, whatever leaves it.
    const left = reached
      .map((r) => r.name)
      .filter((name) => gone[name]?.some((row) => row.id !== ROOT));
    check(
      "deleting minutes takes everything that goes with them",
      ok === true && left.length === 0,
      { ok, left },
    );
    check(
      "and nothing else",
      differing(before, gone).every((name) =>
        reached.some((r) => r.name === name),
      ),
      differing(before, gone),
    );

    const { named } = await one(
      `select meeting_audio_still_named($1) as named`,
      [[AUDIO, LOOSE]],
    );
    check(
      "the audio sweep leaves a recording Undo could bring back",
      named.length === 1 && named[0] === AUDIO,
      named,
    );

    check(
      "someone else can't undo it",
      (await restore(TAKER)).answer === "gone" && !(await there()),
    );
    check(
      "nor another chapter",
      (await restore(OFFICER, "2 minutes", OTHER)).answer === "gone" &&
        !(await there()),
    );
    check(
      "nor once it is too late",
      (await restore(OFFICER, "0 minutes")).answer === "gone" &&
        !(await there()),
    );

    const { answer } = await restore();
    await settle();
    const after = await everyRow();
    check(
      "undoing it leaves every row of every table as it was",
      answer === "restored" && differing(before, after).length === 0,
      { answer, differing: differing(before, after) },
    );
    check(
      "undoing twice does nothing",
      (await restore()).answer === "gone" && (await there()),
    );

    await remove();
    check(
      "deleting them again can be undone again",
      (await restore()).answer === "restored" && (await there()),
    );

    // What the API's sweep does once Undo has passed, before it clears the
    // stored files.
    await remove();
    await db.exec(`update deleted_minutes set held = null;`);
    const settled = await one(`select meeting_audio_still_named($1) as named`, [
      [AUDIO],
    ]);
    check(
      "once settled they can't come back, and the audio sweep takes the recording",
      (await restore()).answer === "gone" && settled.named.length === 0,
      settled,
    );
  });

  await scenario("what they pointed at went too", async () => {
    await remove();
    await settle();
    await db.exec(
      `delete from tasks where id = '${TASK}'; delete from events where id in ('${EVENT}', '${NEXT}');`,
    );
    const { answer } = await restore();
    const row = await one(
      `select m.event_id, m.event_name,
              (select t.task_id from meeting_action_item_tasks t where t.meeting_id = m.id) as task_id,
              (select count(*)::int from meeting_action_item_tasks t where t.meeting_id = m.id) as marks,
              (select count(*)::int from event_agenda_suggestions s where s.source_meeting_id = m.id) as offers,
              (select count(*)::int from meeting_notes n where n.meeting_id = m.id) as notes
         from meetings m where m.id = $1`,
      [MINUTES],
    );
    check(
      "minutes come back though their event and a task made from them were deleted since",
      answer === "restored" &&
        row?.event_id === null &&
        row.event_name === "Chapter" &&
        row.marks === 1 &&
        row.task_id === null &&
        row.offers === 0 &&
        row.notes === 1,
      { answer, row },
    );
  });

  await scenario("new minutes since", async () => {
    await remove();
    await db.exec(`insert into meetings (id, chapter_id, event_id, event_name, event_start_time, meeting_type)
      values ('${REPLACEMENT}', '${CHAPTER}', '${EVENT}', 'Chapter', now(), 'chapter');`);
    const refused = await restore();
    const kept = await one(
      `select held is not null as held from deleted_minutes where meeting_id = $1`,
      [MINUTES],
    );
    const notes = await one(`select count(*)::int as n from meeting_notes`);
    check(
      "new minutes for the meeting keep the old ones out, and nothing of them comes back alone",
      refused.answer === "event_taken" &&
        !(await there()) &&
        kept?.held === true &&
        notes.n === 0,
      { refused, kept, notes },
    );
    await db.exec(`delete from meetings where id = '${REPLACEMENT}';`);
    check(
      "once those are gone they can come back",
      (await restore()).answer === "restored" && (await there()),
    );
  });

  // Where the minutes are filed after Undo, and who their lists let in.
  const filed = () =>
    one(
      `select d.folder, d.who_can_see, f.id as folder_id,
              f.who_can_see as folder_list, f.can_edit
         from chapter_documents d
         left join chapter_document_folders f
           on f.chapter_id = d.chapter_id and f.name = d.folder
        where d.meeting_id = $1`,
      [MINUTES],
    );
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Other minutes in the same folder, so deleting these leaves it.
  const SIBLINGS = `
    insert into meetings (id, chapter_id, event_name, event_start_time, meeting_type)
      values ('${SIBLING}', '${CHAPTER}', 'Chapter', now(), 'chapter');
    insert into chapter_documents (id, chapter_id, title, folder, meeting_id)
      values ('${SIBLING_FILE}', '${CHAPTER}', 'Chapter', 'Chapter minutes', '${SIBLING}');`;

  await scenario("folder renamed since", async () => {
    await db.exec(SIBLINGS);
    await remove();
    await settle();
    await db.query(`select rename_document_folder($1, $2, 'Weekly')`, [
      CHAPTER,
      FOLDER,
    ]);
    await db.exec(
      `delete from chapter_document_stars where folder_id = '${FOLDER}';`,
    );
    const { answer } = await restore();
    await settle();
    const row = await filed();
    const stars = await one(
      `select count(*)::int as n from chapter_document_stars where folder_id = $1`,
      [FOLDER],
    );
    check(
      "minutes come back to their folder under its new name, still closed by its list",
      answer === "restored" &&
        row.folder === "Weekly" &&
        row.folder_id === FOLDER &&
        row.who_can_see === null &&
        same(row.folder_list, [EXEC, CHAIR]),
      { answer, row },
    );
    check(
      "and a folder that stayed keeps the stars it has now",
      stars.n === 0,
      stars,
    );
  });

  await scenario("folder deleted since", async () => {
    await db.exec(`
      update chapter_document_folders set minutes_series_key = null where id = '${FOLDER}';
      update chapter_documents set who_can_see = array['${CHAIR}', '${EDITOR}'] where id = '${DOCUMENT}';`);
    await remove();
    await settle();
    await db.query(`select delete_document_folder($1, $2)`, [CHAPTER, FOLDER]);
    const { answer } = await restore();
    const row = await filed();
    check(
      "with their folder deleted they come back in none, open to nobody it kept out",
      answer === "restored" &&
        row.folder === null &&
        same(row.who_can_see, [CHAIR]),
      { answer, row },
    );
  });

  await scenario("series folder made again since", async () => {
    await remove();
    await settle();
    await db.exec(`
      insert into chapter_document_folders (id, chapter_id, name, minutes_series_key, who_can_see)
        values ('${REMADE}', '${CHAPTER}', 'Minutes / Chapter', 'chapter', null);
      ${SIBLINGS.replace("'Chapter minutes'", "'Minutes / Chapter'")}`);
    const { answer } = await restore();
    await settle();
    const row = await filed();
    check(
      "they join the series folder made since, keep their old folder's list, and leave its own alone",
      answer === "restored" &&
        row.folder_id === REMADE &&
        row.folder_list === null &&
        same(row.who_can_see, [EXEC, CHAIR]),
      { answer, row },
    );
  });

  await scenario("folder's name taken since", async () => {
    await remove();
    await settle();
    await db.exec(
      `insert into chapter_document_folders (id, chapter_id, name) values ('${REMADE}', '${CHAPTER}', 'Chapter minutes');`,
    );
    const { answer } = await restore();
    await settle();
    const row = await filed();
    check(
      "a folder that took the name doesn't take the minutes",
      answer === "restored" &&
        row.folder_id === FOLDER &&
        row.folder === "Chapter minutes (2)" &&
        same(row.folder_list, [EXEC, CHAIR]) &&
        same(row.can_edit, []),
      { answer, row },
    );
  });

  await scenario("two in one folder", async () => {
    await db.exec(SIBLINGS);
    await remove();
    await settle();
    // The other minutes go too, and the folder with them.
    await db.query(`select delete_minutes($1, $2, $3)`, [
      CHAPTER,
      SIBLING,
      OFFICER,
    ]);
    await settle();
    const { answer } = await restore();
    await db.query(
      `select restore_minutes($1, $2, $3, now() - interval '2 minutes')`,
      [CHAPTER, SIBLING, OFFICER],
    );
    await settle();
    const row = await filed();
    const both = await one(
      `select count(*)::int as n from chapter_documents where folder = 'Chapter minutes'`,
    );
    const stars = await one(
      `select count(*)::int as n from chapter_document_stars where folder_id = $1`,
      [FOLDER],
    );
    check(
      "two deletes that emptied a series folder, both undone, put both back in it with its stars",
      answer === "restored" &&
        row.folder_id === FOLDER &&
        both.n === 2 &&
        stars.n === 1,
      { answer, row, both, stars },
    );
  });

  await scenario("account deleted as they were deleted", async () => {
    await db.exec(`update users set deleted_at = now() where id = '${TAKER}';`);
    await remove();
    // What the account's deletion ends with.
    await db.query(`select anonymize_user($1, true)`, [TAKER]);
    const row = await one(
      `select held from deleted_minutes where meeting_id = $1`,
      [MINUTES],
    );
    check(
      "the last step of deleting an account empties minutes held while it ran",
      row !== undefined && row.held === null,
      row,
    );
  });

  await scenario("account deleted since", async () => {
    await remove();
    await db.exec(`update users set deleted_at = now() where id = '${TAKER}';`);
    const row = await one(
      `select held from deleted_minutes where meeting_id = $1`,
      [MINUTES],
    );
    check(
      "deleting an account empties the held minutes that name the person, and the row stays for the file sweep",
      row !== undefined &&
        row.held === null &&
        (await restore()).answer === "gone",
      row,
    );
  });

  await scenario("not theirs", async () => {
    const { ok } = await remove(OFFICER, OTHER);
    check(
      "another chapter's minutes are never deleted",
      ok === false && (await there()),
    );
  });

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 400)}`,
      );
    }
  }
}
