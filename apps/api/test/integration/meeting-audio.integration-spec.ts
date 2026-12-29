// Meeting audio against a real database (#5418).
//
// Posting minutes keeps the recording's transcript. Two triggers on
// `meetings` run when minutes are posted: the BEFORE trigger
// `meetings_keep_transcript_on_post` copies a ready recording's transcript
// onto the meeting (20261229042556_readers_transcript.sql), and the
// AFTER trigger `meetings_drop_recording_on_post` then deletes the recording's
// row (20261112210000_meeting_recordings.sql). The order is all that keeps the
// transcript. CI guards it in the PGlite tier
// `scripts/pglite/tiers/meeting-transcript-on-post.mjs`; this spec asks the
// same of a full local stack.
//
// The audio sweep asks `pathsStillNamed` about a whole chapter's files at
// once. A storage path is three ids long, so many of them outgrow a request
// line (414); only real PostgREST says so.
//
// Deleting minutes and undoing it go through the repository here, so the two
// functions' names, arguments and grants are the real ones. What comes back is
// `scripts/pglite/tiers/minutes-delete-undo.mjs`'s to prove.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). CI runs it on every API change
// (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { SupabaseMeetingRecordingRepository } from '../../src/infrastructure/supabase/repositories/supabase-meeting-recording.repository';
import { SupabaseMeetingRepository } from '../../src/infrastructure/supabase/repositories/supabase-meeting.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration('Meeting audio: posting and the sweep (#5418)', () => {
  let supabase: FrappSupabaseClient;

  const chapterId = randomUUID();
  const secretaryId = randomUUID();
  const TRANSCRIPT = 'Speaker 1: Call to order.\nSpeaker 2: Second.';

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };

  async function addDraft(name: string): Promise<string> {
    const id = randomUUID();
    assertOk(
      'meetings',
      (
        await supabase.from('meetings').insert({
          id,
          chapter_id: chapterId,
          event_id: null,
          event_name: name,
          event_start_time: new Date('2026-11-01T00:00:00.000Z').toISOString(),
          meeting_type: 'chapter',
          status: 'draft',
          created_by: secretaryId,
        } as never)
      ).error,
    );
    return id;
  }

  async function addRecording(
    meetingId: string,
    status: 'ready' | 'failed',
  ): Promise<string> {
    const storagePath = `${chapterId}/${meetingId}/${randomUUID()}.m4a`;
    assertOk(
      'meeting_recordings',
      (
        await supabase.from('meeting_recordings').insert({
          meeting_id: meetingId,
          chapter_id: chapterId,
          upload_id: randomUUID(),
          uploaded_by: secretaryId,
          storage_path: storagePath,
          file_name: 'meeting.m4a',
          mime_type: 'audio/mp4',
          size_bytes: 1024,
          duration_seconds: 60,
          notice_confirmed_at: new Date().toISOString(),
          status,
          failure_code: status === 'failed' ? 'failed' : null,
          transcript: status === 'ready' ? TRANSCRIPT : null,
        } as never)
      ).error,
    );
    return storagePath;
  }

  async function post(meetingId: string): Promise<void> {
    assertOk(
      'post',
      (
        await supabase
          .from('meetings')
          .update({
            status: 'posted',
            posted_at: new Date().toISOString(),
            posted_by: secretaryId,
          } as never)
          .eq('id', meetingId)
      ).error,
    );
  }

  const transcriptOf = async (meetingId: string) => {
    const { data, error } = await supabase
      .from('meetings')
      .select('whole_transcript')
      .eq('id', meetingId)
      .single();
    if (error) throw error;
    return data.whole_transcript;
  };

  const recordingOf = async (meetingId: string) => {
    const { data, error } = await supabase
      .from('meeting_recordings')
      .select('meeting_id')
      .eq('meeting_id', meetingId)
      .maybeSingle();
    if (error) throw error;
    return data;
  };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert({
          id: chapterId,
          name: `transcript-post-${chapterId.slice(0, 8)}`,
          university: 'Integration Test University',
        } as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert({
          id: secretaryId,
          supabase_auth_id: randomUUID(),
          email: `transcript-post-${secretaryId}@example.test`,
          display_name: 'Secretary',
        } as never)
      ).error,
    );
  });

  afterAll(async () => {
    if (!supabase) return;
    await supabase
      .from('meeting_recordings')
      .delete()
      .eq('chapter_id', chapterId);
    await supabase
      .from('chapter_documents')
      .delete()
      .eq('chapter_id', chapterId);
    await supabase
      .from('chapter_document_folders')
      .delete()
      .eq('chapter_id', chapterId);
    await supabase.from('meetings').delete().eq('chapter_id', chapterId);
    await supabase.from('users').delete().eq('id', secretaryId);
    await supabase.from('chapters').delete().eq('id', chapterId);
  });

  it("copies a ready recording's transcript onto the minutes, then drops the recording", async () => {
    const meetingId = await addDraft('Chapter meeting');
    await addRecording(meetingId, 'ready');

    await post(meetingId);

    expect(await transcriptOf(meetingId)).toBe(TRANSCRIPT);
    expect(await recordingOf(meetingId)).toBeNull();
  });

  it('asks once for what readers see of a transcript, and keeps it as they get it (#9375)', async () => {
    const minutes = new SupabaseMeetingRepository(supabase);
    const meetingId = await addDraft('Chapter meeting');
    await addRecording(meetingId, 'ready');
    await post(meetingId);
    const posted = (await minutes.findById(chapterId, meetingId))!;
    expect(posted).toMatchObject({
      transcript: '',
      whole_transcript: TRANSCRIPT,
    });
    const [summary] = await minutes.findPostedSummaries(chapterId, [meetingId]);
    expect(summary).toMatchObject({ has_transcript: true });
    const now = Date.now();
    const isDue = async (triedBefore: number) =>
      (
        await minutes.findReadersTranscriptsDue(
          new Date(triedBefore).toISOString(),
          1000,
        )
      ).some(({ id }) => id === meetingId);
    expect(await isDue(now)).toBe(true);

    await minutes.markReadersTranscriptsTried(
      [meetingId],
      new Date(now).toISOString(),
    );
    expect(await isDue(now - 60_000)).toBe(false);
    expect(await isDue(now + 60_000)).toBe(true);

    const save = (text: string) =>
      minutes.saveReadersTranscript(
        chapterId,
        meetingId,
        posted.posted_at!,
        text,
      );
    expect(await save('Speaker 1: One member seconds.')).toBe(true);
    expect(await save('Speaker 1: Again.')).toBe(false);
    expect(await isDue(now + 60_000)).toBe(false);
    expect(await minutes.findById(chapterId, meetingId)).toMatchObject({
      transcript: 'Speaker 1: One member seconds.',
      whole_transcript: TRANSCRIPT,
      updated_at: posted.updated_at,
    });
  });

  it('posts with no transcript when the recording never became ready', async () => {
    const meetingId = await addDraft('Exec meeting');
    await addRecording(meetingId, 'failed');

    await post(meetingId);

    expect(await transcriptOf(meetingId)).toBeNull();
    expect(await recordingOf(meetingId)).toBeNull();
  });

  it('posts with no transcript when there was no recording', async () => {
    const meetingId = await addDraft('Committee meeting');

    await post(meetingId);

    expect(await transcriptOf(meetingId)).toBeNull();
  });

  it("names a chapter's audio past one request line's worth of paths", async () => {
    const repo = new SupabaseMeetingRecordingRepository(supabase);
    const live: string[] = [];
    for (let n = 0; n < 3; n += 1) {
      live.push(await addRecording(await addDraft(`Live ${n}`), 'ready'));
    }
    const gone = Array.from(
      { length: 250 },
      () => `${chapterId}/${randomUUID()}/${randomUUID()}.m4a`,
    );
    const paths = [
      live[0],
      ...gone.slice(0, 125),
      live[1],
      ...gone.slice(125),
      live[2],
    ];

    const named = await repo.pathsStillNamed(paths);

    expect([...named].sort()).toEqual([...live].sort());
  });

  it('keeps deleted minutes and their audio until Undo has passed', async () => {
    const recordings = new SupabaseMeetingRecordingRepository(supabase);
    const minutes = new SupabaseMeetingRepository(supabase);
    const meetingId = await addDraft('Chapter meeting');
    const path = await addRecording(meetingId, 'ready');
    const before = await minutes.findById(chapterId, meetingId);
    const since = () => new Date(Date.now() - 60_000).toISOString();

    await minutes.delete(chapterId, meetingId, secretaryId);
    expect(await minutes.findById(chapterId, meetingId)).toBeNull();
    expect(await recordings.pathsStillNamed([path])).toEqual([path]);

    await expect(
      minutes.restoreDeleted(chapterId, meetingId, secretaryId, since()),
    ).resolves.toBe('restored');
    expect(await minutes.findById(chapterId, meetingId)).toEqual(before);
    expect(await recordingOf(meetingId)).not.toBeNull();

    await minutes.delete(chapterId, meetingId, secretaryId);
    const { data } = await supabase
      .from('deleted_minutes')
      .select('deleted_at')
      .eq('meeting_id', meetingId)
      .single();
    await expect(
      minutes.settleDeletedBefore(data!.deleted_at),
    ).resolves.toContainEqual({ chapter_id: chapterId, meeting_id: meetingId });
    expect(await recordings.pathsStillNamed([path])).toEqual([]);
    await expect(
      minutes.restoreDeleted(chapterId, meetingId, secretaryId, since()),
    ).resolves.toBe('gone');
    await minutes.dropDeleted(chapterId, meetingId);
  });
});
