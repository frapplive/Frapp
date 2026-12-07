// Posting minutes keeps the recording's transcript (#5418), against a real
// database.
//
// Two triggers on `meetings` run when minutes are posted: the BEFORE trigger
// `meetings_keep_transcript_on_post` copies a ready recording's transcript
// onto the meeting (20261117195822_meetings_keep_transcript.sql), and the
// AFTER trigger `meetings_drop_recording_on_post` then deletes the recording's
// row (20261112210000_meeting_recordings.sql). The order is all that keeps the
// transcript: a later migration that reordered or rewrote either would post
// every meeting with `transcript = null`, and the transcript would be gone for
// good. Only a live database runs triggers, so only this spec catches that.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). Not run by CI today (#1568), like the other
// integration suites.

import { randomUUID } from 'node:crypto';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration('Posting minutes keeps the transcript (#5418)', () => {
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
  ): Promise<void> {
    assertOk(
      'meeting_recordings',
      (
        await supabase.from('meeting_recordings').insert({
          meeting_id: meetingId,
          chapter_id: chapterId,
          upload_id: randomUUID(),
          uploaded_by: secretaryId,
          storage_path: `${chapterId}/${meetingId}/${randomUUID()}.m4a`,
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
      .select('transcript')
      .eq('id', meetingId)
      .single();
    if (error) throw error;
    return data.transcript;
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
});
