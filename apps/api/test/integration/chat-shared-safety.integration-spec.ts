// Reporting, removing, stopping and blocking between chapters, on the real
// repositories: which council a report's message belongs to comes back through
// a PostgREST embed, and Frapp's page through SQL functions, so a mock could
// only return what it was told.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one).

import { randomUUID } from 'node:crypto';
import { ChannelAccessService } from '../../src/application/services/channel-access.service';
import { ChatAttachmentService } from '../../src/application/services/chat-attachment.service';
import { ChatEditService } from '../../src/application/services/chat-edit.service';
import { ChatReportService } from '../../src/application/services/chat-report.service';
import { PersonBlockService } from '../../src/application/services/person-block.service';
import { TeamReportService } from '../../src/application/services/team-report.service';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { SupabaseChatChannelRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMemberBlockRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-member-block.repository';
import { SupabaseChatMessageAttachmentRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message-attachment.repository';
import { SupabaseChatMessageReportRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message-report.repository';
import { SupabaseChatMessageRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseSharedConversationRepository } from '../../src/infrastructure/supabase/repositories/supabase-shared-conversation.repository';
import { SupabaseStorageService } from '../../src/infrastructure/storage/supabase-storage.service';
import { createServiceRoleClient, describeIntegration } from './stack';

const BUCKET = 'chat';

describeIntegration('Safety between chapters against live PostgREST', () => {
  let supabase: FrappSupabaseClient;
  let storage: SupabaseStorageService;
  let messages: SupabaseChatMessageRepository;
  let shared: SupabaseSharedConversationRepository;
  let reportRepo: SupabaseChatMessageReportRepository;
  let reports: ChatReportService;
  let team: TeamReportService;
  let blocks: PersonBlockService;
  let channelId: string;

  const council = randomUUID();
  const school = randomUUID();
  const [alpha, beta] = [randomUUID(), randomUUID()];
  const [writer, reporter, outsider, reviewer] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  const path = (name: string) =>
    `chapters/${council}/chat/${channelId}/${name}.png`;

  const ok = <T>(
    label: string,
    { data, error }: { data: T; error: { message: string } | null },
  ): T => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
    return data;
  };
  const add = async (table: string, rows: object | object[]) =>
    ok(table, await supabase.from(table as never).insert(rows as never));

  /** A message from Alpha's president, with a photo of its own. */
  async function say(): Promise<{ id: string; file: string }> {
    const id = randomUUID();
    const file = path(id);
    const uploaded = await supabase.storage
      .from(BUCKET)
      .upload(file, Buffer.from('photo'), { contentType: 'image/png' });
    if (uploaded.error) throw uploaded.error;
    await add('chat_messages', {
      id,
      channel_id: channelId,
      sender_id: writer,
      content: 'go away',
      from_chapter_id: alpha,
    });
    await add('chat_message_attachments', {
      message_id: id,
      channel_id: channelId,
      bucket: BUCKET,
      storage_path: file,
      filename: 'photo.png',
      content_type: 'image/png',
      byte_size: 5,
    });
    return { id, file };
  }
  const report = (messageId: string) =>
    reports.fileReport(beta, reporter, {
      message_id: messageId,
      reason: 'harassment',
      details: 'Again',
    });
  const kept = async (file: string) =>
    !(await supabase.storage.from(BUCKET).download(file)).error;

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    storage = new SupabaseStorageService(supabase);
    messages = new SupabaseChatMessageRepository(supabase);
    shared = new SupabaseSharedConversationRepository(supabase);
    const channels = new SupabaseChatChannelRepository(supabase);
    reportRepo = new SupabaseChatMessageReportRepository(supabase);
    const unused = {} as never;
    const access = new ChannelAccessService(
      channels,
      messages,
      unused,
      unused,
      unused,
      shared,
    );
    const files = new ChatAttachmentService(
      new SupabaseChatMessageAttachmentRepository(supabase),
      messages,
      storage,
      reportRepo,
      access,
      unused,
      { findPathsInUse: async () => [] } as never,
      unused,
    );
    reports = new ChatReportService(
      reportRepo,
      access,
      new ChatEditService(
        channels,
        messages,
        access,
        files,
        unused,
        unused,
        unused,
        unused,
      ),
      files,
      unused,
      unused,
      { sendNew: async () => undefined } as never,
      shared,
    );
    team = new TeamReportService(reportRepo, shared, reports, {
      trackForChapter: async () => undefined,
    } as never);
    blocks = new PersonBlockService(
      new SupabaseChatMemberBlockRepository(supabase),
      shared,
      access,
      { signRows: async (rows: unknown) => rows } as never,
    );

    const mark = council.slice(0, 8);
    await add('schools', {
      id: school,
      name: `cs-${mark}`,
      short_name: mark,
      status: 'verified',
    });
    await add('chapters', [
      { id: alpha, name: `a-${mark}`, university: `cs-${mark}` },
      { id: beta, name: `b-${mark}`, university: `cs-${mark}` },
    ]);
    await add('chapters', {
      id: council,
      name: `c-${mark}`,
      university: `cs-${mark}`,
      kind: 'council',
      council_type: 'ifc',
      recruitment_model: 'open_bidding',
      council_school_id: school,
      org_archetype: 'council',
    });
    ok(
      'approve',
      await supabase
        .from('chapters')
        .update({ council_verified_at: new Date().toISOString() })
        .eq('id', council),
    );
    await add(
      'users',
      [writer, reporter, outsider, reviewer].map((id, n) => ({
        id,
        supabase_auth_id: randomUUID(),
        email: `cs-${id}@example.test`,
        display_name: ['Writer', 'Reporter', 'Outsider', 'Reviewer'][n],
      })),
    );
    await add(
      'user_release_rings',
      [writer, reporter, outsider].map((user_id) => ({
        user_id,
        ring: 'beta',
      })),
    );
    const role = async (
      chapter_id: string,
      name: string,
      system_key: string | null,
    ) => {
      const saved = ok(
        'roles',
        await supabase
          .from('roles')
          .upsert(
            {
              chapter_id,
              name,
              system_key,
              permissions: ['members:view'],
            } as never,
            { onConflict: 'chapter_id,name' },
          )
          .select('id')
          .single(),
      );
      return (saved as { id: string }).id;
    };
    for (const [user_id, chapter_id, name, key] of [
      [writer, alpha, 'Head', 'PRESIDENT'],
      [reporter, beta, 'Head', 'PRESIDENT'],
      [outsider, beta, 'Brother', null],
    ] as const) {
      await add('members', {
        user_id,
        chapter_id,
        role_ids: [await role(chapter_id, name, key)],
      });
    }
    await add(
      'council_chapters',
      [alpha, beta].map((chapter_id) => ({
        council_id: council,
        chapter_id,
        status: 'accepted',
        proposed_by_side: 'council',
        chat_since: '2026-01-01T00:00:00Z',
      })),
    );
    // A request shows only while its chapter is checked at a school it is in.
    await add(
      'school_chapters',
      [alpha, beta].map((chapter_id) => ({
        school_id: school,
        chapter_id,
        status: 'active',
      })),
    );
    channelId = ok(
      'channel',
      await supabase
        .from('chat_channels')
        .select('id')
        .eq('chapter_id', council)
        .eq('council_job' as never, 'president')
        .single(),
    )!.id;
  });

  afterAll(async () => {
    if (!supabase) return;
    const people = [writer, reporter, outsider, reviewer];
    const { data: left } = await supabase.storage
      .from(BUCKET)
      .list(`chapters/${council}/chat/${channelId}`);
    if (left?.length) {
      await supabase.storage
        .from(BUCKET)
        .remove(
          left.map(
            ({ name }) => `chapters/${council}/chat/${channelId}/${name}`,
          ),
        );
    }
    await supabase
      .from('chat_message_reports')
      .delete()
      .in('reporter_user_id', people);
    await supabase.from('chat_messages').delete().in('sender_id', people);
    await supabase.from('chapters').delete().in('id', [council, alpha, beta]);
    await supabase.from('users').delete().in('id', people);
    await supabase.from('schools').delete().eq('id', school);
  });

  it("keeps a reported photo through its writer's delete, and drops it once Frapp closes the report", async () => {
    const { id, file } = await say();
    const filed = await report(id);
    expect(filed).toMatchObject({
      to: 'frapp',
      chapter_id: beta,
      status: 'open',
    });

    // The delete the writer makes, with its purge under the council's id.
    await messages.update(id, {
      content: '[message deleted]',
      is_deleted: true,
    });
    await (
      reports as unknown as { attachments: ChatAttachmentService }
    ).attachments.purgeRemovedMessageAttachments(id, council);
    await expect(kept(file)).resolves.toBe(true);

    const [listed] = (
      await team.list(reviewer, { view: 'open', before: null })
    ).reports.filter((one) => one.id === filed.id);
    expect(listed).toMatchObject({
      words: 'go away',
      note: 'Again',
      message_gone: true,
      closed_at: null,
      where: { job: 'President' },
      person: { name: 'Writer' },
      reported_by: { name: 'Reporter' },
    });
    const [photo] = await team.attachments(reviewer, filed.id);
    expect(photo.filename).toBe('photo.png');

    await expect(team.close(reviewer, filed.id)).resolves.toMatchObject({
      status: 'reviewed',
      closed_at: expect.any(String),
    });
    await expect(kept(file)).resolves.toBe(false);
  });

  it('removes the message and its photo for everyone', async () => {
    const { id, file } = await say();
    const filed = await report(id);
    await expect(team.removeMessage(reviewer, filed.id)).resolves.toMatchObject(
      { status: 'actioned', message_gone: true },
    );
    await expect(messages.findById(id)).resolves.toMatchObject({
      is_deleted: true,
      content: '[message deleted]',
    });
    await expect(kept(file)).resolves.toBe(false);
  });

  it("shows nothing to the person it's about, the person who sent it, or a chapter's officers", async () => {
    const filed = await report((await say()).id);
    for (const someone of [writer, reporter]) {
      const { reports: seen } = await team.list(someone, {
        view: 'open',
        before: null,
      });
      expect(seen.map(({ id }) => id)).not.toContain(filed.id);
      await expect(team.close(someone, filed.id)).rejects.toThrow(
        'Report not found',
      );
    }
    for (const chapter of [council, alpha, beta]) {
      await expect(
        reports.resolveReport(filed.id, chapter, 'dismissed', reviewer),
      ).rejects.toThrow('Report not found');
      await expect(
        reports.removeReportedMessage(filed.id, chapter, reviewer),
      ).rejects.toThrow('Report not found');
    }
  });

  it('refuses a stopped person until the stop is lifted', async () => {
    const filed = await report((await say()).id);
    await expect(team.stop(reviewer, filed.id, 'week')).resolves.toMatchObject({
      stop: { until: expect.any(String) },
    });
    // Stopped twice is the later answer, not a second row.
    await expect(
      team.stop(reviewer, filed.id, 'until_lifted'),
    ).resolves.toMatchObject({ status: 'open', stop: { until: null } });
    await expect(shared.findStop(writer)).resolves.toEqual({ until: null });

    await team.liftStop(reviewer, filed.id);
    await expect(shared.findStop(writer)).resolves.toBeNull();
  });

  it('takes a report of a request, which declines it, and has mail to send about it', async () => {
    const id = randomUUID();
    await add('chat_message_requests', {
      id,
      from_user_id: writer,
      from_chapter_id: alpha,
      to_user_id: outsider,
      to_chapter_id: beta,
      words: 'Send me your number',
      client_message_id: randomUUID(),
    });
    const words = { request_id: id, reason: 'spam' } as const;
    const waits = async () =>
      (await shared.findRequestsReceived(beta, outsider)).map((one) => one.id);
    await expect(waits()).resolves.toEqual([id]);
    const [unanswered] = await shared.findRequestsSent(alpha, writer, id);

    // Nobody else's, and not from the wrong chapter.
    for (const [chapter, someone] of [
      [alpha, writer],
      [beta, reporter],
      [alpha, outsider],
    ]) {
      await expect(
        reports.reportRequest(chapter, someone, words),
      ).rejects.toThrow('Request not found');
    }
    await expect(reports.reportRequest(beta, outsider, words)).resolves.toEqual(
      { already_reported: false },
    );
    await expect(reports.reportRequest(beta, outsider, words)).resolves.toEqual(
      { already_reported: true },
    );
    await expect(waits()).resolves.toEqual([]);
    await expect(shared.findRequestsSent(alpha, writer, id)).resolves.toEqual([
      unanswered,
    ]);

    const [listed] = (
      await team.list(reviewer, { view: 'open', before: null })
    ).reports.filter((one) => one.kind === 'request');
    expect(listed).toMatchObject({
      words: 'Send me your number',
      message_gone: true,
      where: { council_name: null, job: null, direct: false },
      person: { name: 'Writer' },
      reported_by: { name: 'Outsider' },
    });
    await expect(team.removeMessage(reviewer, listed.id)).rejects.toThrow(
      'This report has no message to remove',
    );
    await expect(reportRepo.claimMail(1, listed.id)).resolves.toEqual([
      expect.objectContaining({ id: listed.id, about: 'request' }),
    ]);
  });

  it('blocks someone in the conversation for good, and nobody outside it', async () => {
    await say();
    const target = { userId: writer, channelId };
    const first = await blocks.block(beta, reporter, target);
    expect(first).toMatchObject({ user_id: writer, name: 'Writer' });
    await expect(blocks.block(beta, reporter, target)).resolves.toEqual(first);

    await expect(
      blocks.block(beta, reporter, { userId: outsider, channelId }),
    ).rejects.toThrow('Member not found');
    await expect(blocks.block(beta, outsider, target)).rejects.toThrow(
      'Channel not found',
    );

    await blocks.unblock(reporter, writer);
    await expect(blocks.list(reporter)).resolves.toEqual([]);
  });
});
