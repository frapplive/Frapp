import { db, miss } from "../harness.mjs";

console.log("\n=== Functional: posting minutes keeps the recording's transcript (#5418) ===");
{
  // Two triggers run when minutes are posted: the BEFORE trigger
  // `meetings_keep_transcript_on_post` copies a ready recording's transcript
  // onto the meeting (20261117195822_meetings_keep_transcript.sql), then the
  // AFTER trigger `meetings_drop_recording_on_post` deletes the recording's
  // row (20261112210000_meeting_recordings.sql). Only their order keeps the
  // transcript: a migration that reordered or rewrote either would post every
  // meeting with `transcript = null`, and the transcript would be gone for
  // good. Every unit suite mocks the database, so this tier is what CI runs;
  // `apps/api/test/integration/meeting-audio.integration-spec.ts`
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
        `select m.transcript,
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
      ready?.transcript === TRANSCRIPT && ready?.has_recording === false,
      ready,
    );
    const failed = await meeting(FAILED);
    check(
      "a recording that never became ready leaves no transcript, and still goes",
      failed?.transcript === null && failed?.has_recording === false,
      failed,
    );
    const none = await meeting(NONE);
    check("minutes with no recording post with no transcript", none?.transcript === null, none);
  } catch (e) {
    check("meeting-transcript-on-post scenario ran", false, String(e?.message ?? e).split("\n")[0]);
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`);
    }
  }
}
