import { readFileSync } from "node:fs";
import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: posting minutes keeps the recording's transcript (#5418) ===",
);
{
  // Two triggers run when minutes are posted: the BEFORE trigger
  // `meetings_keep_transcript_on_post` copies a ready recording's transcript
  // onto the meeting (20261229042556_readers_transcript.sql), then the
  // AFTER trigger `meetings_drop_recording_on_post` deletes the recording's
  // row (20261112210000_meeting_recordings.sql). Only their order keeps the
  // transcript: a migration that reordered or rewrote either would post every
  // meeting with `whole_transcript = null`, and the transcript would be gone
  // for good. Every unit suite mocks the database, so this tier is what CI
  // runs; `apps/api/test/integration/meeting-audio.integration-spec.ts`
  // asks the same against a local stack.
  const CHAPTER = "a5418000-0000-4000-8000-00000000000c";
  const AUTHOR = "a5418000-0000-4000-8000-0000000000a0";
  const [READY, FAILED, NONE] = [1, 2, 3].map(
    (n) => `a5418000-0000-4000-8000-0000000000f${n}`,
  );
  const TRANSCRIPT = "Speaker 1: Call to order.";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const meeting = async (id) =>
    (
      await db.query(
        `select m.whole_transcript, m.transcript,
                exists (select 1 from meeting_recordings r where r.meeting_id = m.id) as has_recording
           from meetings m where m.id = $1`,
        [id],
      )
    ).rows[0];
  const recording = (id, status) => `
    insert into meeting_recordings
      (meeting_id, chapter_id, upload_id, uploaded_by, storage_path, file_name,
       mime_type, size_bytes, duration_seconds, notice_confirmed_at, status,
       failure_code, transcript)
    values
      ('${id}', '${CHAPTER}', gen_random_uuid(), '${AUTHOR}',
       '${CHAPTER}/${id}/a.m4a', 'a.m4a', 'audio/mp4', 1024, 60, now(), '${status}',
       ${status === "failed" ? "'failed'" : "null"},
       ${status === "ready" ? `'${TRANSCRIPT}'` : "null"});`;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${AUTHOR}', gen_random_uuid(), 'a5418a@example.test', 'Secretary');
      insert into meetings (id, chapter_id, event_id, event_name, event_start_time, meeting_type, status, created_by)
        select id, '${CHAPTER}', null, 'Chapter', now() - interval '2 hours', 'chapter', 'draft', '${AUTHOR}'
          from unnest(array['${READY}', '${FAILED}', '${NONE}']::uuid[]) as id;
      ${recording(READY, "ready")}
      ${recording(FAILED, "failed")}
      update meetings set status = 'posted', posted_at = now(), posted_by = '${AUTHOR}'
        where id in ('${READY}', '${FAILED}', '${NONE}');
    `);

    const ready = await meeting(READY);
    check(
      "posting copies a ready recording's transcript onto the minutes, then drops the recording",
      ready?.whole_transcript === TRANSCRIPT && ready?.has_recording === false,
      ready,
    );
    check(
      "readers have none until it is made for them",
      ready?.transcript === "",
      ready,
    );
    const failed = await meeting(FAILED);
    check(
      "a recording that never became ready leaves no transcript, and still goes",
      failed?.whole_transcript === null && failed?.has_recording === false,
      failed,
    );
    const none = await meeting(NONE);
    check(
      "minutes with no recording post with no transcript",
      none?.whole_transcript === null,
      none,
    );

    // What readers see (#9375, 20261229042556_readers_transcript.sql). The
    // clock is stopped inside a transaction, so an old time is put there first,
    // past the trigger that would replace it.
    const EDITED_AT = "2026-12-01T00:00:00.000Z";
    const backdate = () =>
      db.exec(`
        set local session_replication_role = replica;
        update meetings set updated_at = '${EDITED_AT}' where id = '${READY}';
        set local session_replication_role = origin;`);
    const backdated = (row) =>
      new Date(row?.updated_at).toISOString() === EDITED_AT;
    await backdate();
    await db.exec(`
      delete from corpus_sources where source_id = '${READY}';
      update meetings set transcript_tried_at = now() where id = '${READY}';
    `);
    const kept = async () =>
      (
        await db.query(
          `select m.whole_transcript, m.transcript, m.transcript_tried_at, m.updated_at,
                  (select count(*)::int from corpus_sources s where s.source_id = m.id) as noted
             from meetings m where m.id = $1`,
          [READY],
        )
      ).rows[0];
    const asked = await kept();
    check(
      "asking for the readers' transcript tells Ask's index nothing",
      asked?.noted === 0,
      asked,
    );
    await db.exec(
      `update meetings set transcript = 'Speaker 1: Call to order.' where id = '${READY}';`,
    );
    const made = await kept();
    check(
      "the readers' transcript is indexed once it is there",
      made?.noted === 1,
      made,
    );
    check(
      "making it is not an edit, so an officer's next save is not refused",
      backdated(made),
      made,
    );
    await db.exec(
      `update meetings set content = '{"summary":"Edited."}' where id = '${READY}';`,
    );
    const edited = await kept();
    check(
      "an edit keeps it, and is dated",
      edited?.transcript !== null && !backdated(edited),
      edited,
    );
    await db.exec(`
      update meetings set status = 'draft', posted_at = null, posted_by = null where id = '${READY}';
      ${recording(READY, "ready").replace(TRANSCRIPT, "Speaker 1: Another recording.")}`);
    await backdate();
    await db.exec(
      `update meetings set status = 'posted', posted_at = now(), posted_by = '${AUTHOR}' where id = '${READY}';`,
    );
    const again = await kept();
    check(
      "another recording drops the one made from the last, and posting it is dated",
      again?.whole_transcript === "Speaker 1: Another recording." &&
        again?.transcript === "" &&
        again?.transcript_tried_at === null &&
        !backdated(again),
      again,
    );

    // The migration's data step, run again over minutes as they stood before
    // it: the replay runs it on an empty database, where it moves nothing.
    const dataStep = readFileSync(
      new URL(
        "../../../supabase/migrations/20261229042556_readers_transcript.sql",
        import.meta.url,
      ),
      "utf8",
    ).split("-- ─── Transcripts kept so far are whole ones")[1];
    const OLD = "Speaker 1: Sam owes $90.";
    await db.exec(`
      set local session_replication_role = replica;
      update meetings set whole_transcript = null, transcript = '${OLD}', updated_at = '${EDITED_AT}'
        where id = '${READY}';
      set local session_replication_role = origin;
      update corpus_sources set status = 'indexed', indexed_revision = revision, chunk_count = 1
        where source_id = '${READY}';
      insert into corpus_chunks (chapter_id, corpus_source_id, chunk_index, heading, content, embedding, embedding_model)
        select chapter_id, id, 0, 'Transcript', '${OLD}', array_fill(0.1, array[1536])::extensions.vector, 'test'
          from corpus_sources where source_id = '${READY}';
    `);
    const passages = async () =>
      (
        await db.query(
          `select s.status, (select count(*)::int from corpus_chunks c where c.corpus_source_id = s.id) as chunks
             from corpus_sources s where s.source_id = $1`,
          [READY],
        )
      ).rows[0];
    const before = await passages();
    const move = () => db.exec(dataStep.slice(dataStep.indexOf("\n")));
    await move();
    const moved = { ...(await kept()), before, after: await passages() };
    check(
      "a transcript kept before this moves out of readers' sight, word for word",
      moved.whole_transcript === OLD &&
        moved.transcript === "" &&
        backdated(moved),
      moved,
    );
    check(
      "and what Ask's index cut from it goes, and the minutes wait to be read again",
      before?.chunks === 1 &&
        moved.after?.chunks === 0 &&
        moved.after?.status === "pending",
      moved,
    );
    // Deleted just before it, and brought back just after.
    await db.exec(`
      set local session_replication_role = replica;
      update meetings set whole_transcript = null, transcript = '${OLD}' where id = '${READY}';
      set local session_replication_role = origin;
      select delete_minutes('${CHAPTER}', '${READY}', '${AUTHOR}');
    `);
    await move();
    await db.exec(
      `select restore_minutes('${CHAPTER}', '${READY}', '${AUTHOR}', now() - interval '1 minute');`,
    );
    const undone = await kept();
    check(
      "and so does one in minutes Undo brings back",
      undone?.whole_transcript === OLD && undone?.transcript === "",
      undone,
    );
  } catch (e) {
    check(
      "meeting-transcript-on-post scenario ran",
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
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`,
      );
    }
  }
}
