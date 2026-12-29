import { MEMBER_ACCESS_HOLDER } from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMember,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import type {
  ChatChannel,
  ChatMessage,
  SharedChannelRow,
} from '#domain/entities/chat.entity';
import { ReportedMessageGrant } from './channel-access.service';
import type { ChatMessageReportView } from '#domain/entities/chat-moderation.entity';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatEditService', () => {
  let attachments: ChatServiceFixture['attachments'];
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockAttachmentRepo: ChatServiceFixture['mockAttachmentRepo'];
  let mockStorageProvider: ChatServiceFixture['mockStorageProvider'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockReportRepo: ChatServiceFixture['mockReportRepo'];
  let mockNotificationService: ChatServiceFixture['mockNotificationService'];
  let linkPreviews: ChatServiceFixture['linkPreviews'];
  let chatMessageReads: ChatServiceFixture['chatMessageReads'];
  let chatEdits: ChatServiceFixture['chatEdits'];

  beforeEach(async () => {
    ({
      attachments,
      mockChannelRepo,
      mockMessageRepo,
      mockAttachmentRepo,
      mockStorageProvider,
      mockMemberRepo,
      mockRbac,
      mockReportRepo,
      mockNotificationService,
      linkPreviews,
      chatMessageReads,
      chatEdits,
    } = await createChatServiceFixture());
  });

  const EXEC_TIER = '00000000-0000-4000-8000-0000000071e1';
  const OFFICERS = `tier:${EXEC_TIER}`;

  describe('editMessage', () => {
    it('refuses to edit a GIF message, even its own sender (#4631)', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        content: '',
        metadata: {
          gif: {
            provider: 'klipy',
            id: 'dance',
            title: '',
            url: 'https://static.klipy.com/h.webp',
            width: 498,
            height: 280,
          },
        },
      });
      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'now with text'),
      ).rejects.toThrow('A GIF cannot be edited');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('wakes the link preview sweep with the edited text (#6061 step 5)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'now https://example.com/b',
      });

      await chatEdits.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'now https://example.com/b',
      );

      expect(linkPreviews.wake).toHaveBeenCalledWith(
        'now https://example.com/b',
      );
    });

    it('costs no wake when an edit keeps the links as they were', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        content: 'see https://example.com/b',
      });
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'look at https://example.com/b',
      });

      await chatEdits.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'look at https://example.com/b',
      );

      expect(linkPreviews.wake).not.toHaveBeenCalled();
    });

    it('saves an edit with U+FFFC turned into a space, and refuses one left blank (#4346)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'fixed\uFFFCit');
      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ content: 'fixed it' }),
      );

      mockMessageRepo.update.mockClear();
      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-1', '\uFFFC\n'),
      ).rejects.toThrow('An edited message needs some text');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('should edit own message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'Updated',
        edited_at: '2026-01-01T13:00:00.000Z',
      });

      const result = await chatEdits.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'Updated',
      );
      expect(result.content).toBe('Updated');
      expect(result.edited_at).toBeTruthy();
    });

    it('rewrites the in-app notifications that quote the edited message, for current readers only (#4418)', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockRbac.getChapterMemberAccess.mockResolvedValue([
        {
          user_id: 'user-2',
          channel_access: MEMBER_ACCESS_HOLDER,
          top_role_rank: 0,
          top_tier: null,
          top_role: null,
        },
      ]);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: '  Updated  ',
        edited_at: '2026-01-01T13:00:00.000Z',
      });

      await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', '  Updated  ');

      expect(
        mockNotificationService.rewriteChatMessagePreview,
      ).toHaveBeenCalledWith('ch-1', 'msg-1', 'Updated', ['user-2']);
    });

    it('leaves the notifications when the readers cannot be resolved', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: 'Updated',
      });
      mockRbac.getChapterMemberAccess.mockRejectedValue(new Error('db down'));

      const result = await chatEdits.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'Updated',
      );

      expect(result.content).toBe('Updated');
      expect(
        mockNotificationService.rewriteChatMessagePreview,
      ).not.toHaveBeenCalled();
    });

    it('rewrites no notification when the edit is refused', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-2', 'Hacked'),
      ).rejects.toThrow(NotAllowedError);
      expect(
        mockNotificationService.rewriteChatMessagePreview,
      ).not.toHaveBeenCalled();
    });

    it("should reject editing another user's message", async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-2', 'Hacked'),
      ).rejects.toThrow(NotAllowedError);
    });

    // #2878: a member who linked their Discord account is the sender of their
    // imported messages. They may delete them, never rewrite them: an archive
    // records what was said then. The clients hide Edit; this is the rule.
    it('refuses to edit an imported message, even for its linked sender', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        kind: 'imported',
        author_name: 'jkslayer',
        author_external_id: '3000000000000000001',
      });

      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'Rewritten'),
      ).rejects.toThrow('Imported messages cannot be edited');
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    // #3926: a card's `content` is the line a push and the channel preview
    // read for it; editing it would leave the card saying something else.
    it.each(['form', 'signup', 'poll', 'announcement'] as const)(
      'refuses to edit a %s card, even its sender',
      async (kind) => {
        mockMessageRepo.findById.mockResolvedValue({ ...baseMessage, kind });

        await expect(
          chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'Rewritten'),
        ).rejects.toThrow('A card cannot be edited');
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      },
    );

    it('lets the linked sender delete their imported message, keeping it purgeable with its import', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        kind: 'imported',
        author_name: 'jkslayer',
        metadata: { discord_import_id: 'imp-1', attachment_count: 2 },
      });

      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        kind: 'imported',
        content: '[message deleted]',
        is_deleted: true,
      });

      const result = await chatEdits.deleteMessage(
        'msg-1',
        'ch-1',
        'user-1',
        false,
      );
      expect(result.is_deleted).toBe(true);
      // The import purge selects on `metadata->>discord_import_id`; wiping it
      // would strand the tombstone when the import is deleted.
      expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-1', {
        content: '[message deleted]',
        is_deleted: true,
        metadata: { discord_import_id: 'imp-1' },
        // No `author_username` on this fixture's payload, so only the source.
        payload: { source: 'discord' },
        flag: null,
        flagged_by: null,
        flagged_at: null,
        forwarded_from: null,
      });
    });

    it('should reject editing deleted message', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'Updated'),
      ).rejects.toThrow(InvalidInputError);
    });

    // An edit writes new member-authored content into the channel, so it must
    // clear the same post-side gates as sending. Otherwise the read-only gate
    // is bypassable by editing an older message instead of sending a new one.
    it('blocks rewriting a message in a channel whose who-can-post list leaves the sender out', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        is_read_only: true,
        who_can_post: [OFFICERS],
      });

      await expect(
        chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'Rewritten'),
      ).rejects.toThrow(NotAllowedError);

      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });
  });

  // #5154: the phone's foreground check on the pushes left in its tray.
  describe('findDeletedMessageIds', () => {
    const dmTheirs: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm-theirs',
      name: 'dm-user-2-user-3',
      type: 'DM',
      member_ids: ['user-2', 'user-3'],
    };
    const archivedGroup: ChatChannel = {
      ...baseChannel,
      id: 'ch-group-archived',
      name: 'group',
      type: 'GROUP_DM',
      member_ids: ['user-1'],
      archived_at: '2026-02-01T00:00:00.000Z',
    };

    it('answers only deleted messages in channels the caller reads, an archived group DM included', async () => {
      mockMessageRepo.findDeletedAmong.mockResolvedValue([
        { id: 'm-public', channel_id: baseChannel.id },
        { id: 'm-theirs', channel_id: dmTheirs.id },
        { id: 'm-archived', channel_id: archivedGroup.id },
        // In another chapter: `findByIds` is scoped to the active one.
        { id: 'm-elsewhere', channel_id: 'ch-other-chapter' },
      ]);
      mockChannelRepo.findByIds.mockResolvedValue([
        baseChannel,
        dmTheirs,
        archivedGroup,
      ]);

      const ids = await chatEdits.findDeletedMessageIds('ch-1', 'user-1', [
        'm-public',
        'm-theirs',
        'm-archived',
        'm-elsewhere',
        'm-live',
      ]);

      expect(ids.sort()).toEqual(['m-archived', 'm-public']);
      expect(mockChannelRepo.findByIds).toHaveBeenCalledWith('ch-1', [
        baseChannel.id,
        dmTheirs.id,
        archivedGroup.id,
        'ch-other-chapter',
      ]);
    });

    it('asks about each id once and reads no channel when nothing was deleted', async () => {
      mockMessageRepo.findDeletedAmong.mockResolvedValue([]);

      const ids = await chatEdits.findDeletedMessageIds('ch-1', 'user-1', [
        'm-1',
        'm-1',
        'm-2',
      ]);

      expect(ids).toEqual([]);
      expect(mockMessageRepo.findDeletedAmong).toHaveBeenCalledWith([
        'm-1',
        'm-2',
      ]);
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
    });

    it('answers nothing to a caller outside the chapter', async () => {
      mockMessageRepo.findDeletedAmong.mockResolvedValue([
        { id: 'm-public', channel_id: baseChannel.id },
      ]);
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        chatEdits.findDeletedMessageIds('ch-1', 'user-1', ['m-public']),
      ).resolves.toEqual([]);
    });
  });

  describe('deleteMessage', () => {
    it('should soft-delete own message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        content: '[message deleted]',
        is_deleted: true,
      });

      const result = await chatEdits.deleteMessage(
        'msg-1',
        'ch-1',
        'user-1',
        false,
      );
      expect(result.is_deleted).toBe(true);
      expect(result.content).toBe('[message deleted]');
    });

    it.each(['event', 'poll', 'task', 'points', 'hours', 'rush'] as const)(
      "clears a %s card's payload, so a delete removes the card and not only its words (#1575)",
      async (kind) => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          kind,
          payload: { name: 'Standards Board — Doe hearing' },
          metadata: { attachment_count: 1 },
        });
        // A repository that hands back what it stored. Cleared on the write,
        // so the answer and the Realtime UPDATE echo carry no payload either.
        mockMessageRepo.update.mockImplementation(
          async (_id: string, patch: Record<string, unknown>) => ({
            ...baseMessage,
            kind,
            ...patch,
          }),
        );

        const result = await chatEdits.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ payload: null, metadata: {} }),
        );
        expect(result.payload).toBeNull();
        expect(JSON.stringify(result)).not.toContain('Doe hearing');
      },
    );

    it('should allow admin to delete any message', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });

      await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', true);
      expect(mockMessageRepo.update).toHaveBeenCalled();
    });

    it('should reject non-owner without permission', async () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);

      await expect(
        chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', false),
      ).rejects.toThrow(NotAllowedError);
    });

    describe('a Frapp Intelligence answer posted to the channel (#4713)', () => {
      const posted = {
        ...baseMessage,
        sender_id: '00000000-0000-0000-0000-000000000000',
        kind: 'ask_answer' as const,
        payload: { v: 1, asked_by: 'user-2' },
      };

      it('can be taken back by the member who posted it', async () => {
        mockMessageRepo.findById.mockResolvedValue(posted);
        mockMessageRepo.update.mockResolvedValue({
          ...posted,
          is_deleted: true,
        });

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', false);
        expect(mockMessageRepo.update).toHaveBeenCalled();
      });

      it('cannot be deleted by another member', async () => {
        mockMessageRepo.findById.mockResolvedValue(posted);

        await expect(
          chatEdits.deleteMessage('msg-1', 'ch-1', 'user-3', false),
        ).rejects.toThrow(NotAllowedError);
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('gives no one a Frapp row of another kind by naming them in its payload', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...posted,
          kind: 'system_audit' as const,
        });

        await expect(
          chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', false),
        ).rejects.toThrow(NotAllowedError);
      });
    });

    // #514: the spec says "Attachments for deleted messages are removed from
    // Storage". Soft-delete alone left the objects behind, still billable and
    // still reachable by any signed URL issued before the delete.
    describe('attachment purge (#514)', () => {
      const attachment = {
        id: 'att-1',
        message_id: 'msg-1',
        channel_id: 'ch-chan-1',
        bucket: 'chat',
        storage_path: 'chapters/ch-1/chat/ch-chan-1/msg-1/minutes.pdf',
        filename: 'minutes.pdf',
        content_type: 'application/pdf',
        byte_size: 2048,
        width: null,
        height: null,
        thumbhash: null,
        preview_storage_path: null,
        duration_seconds: null,
        external_url: null,
        created_at: '2026-01-01T00:00:00.000Z',
      };
      const uploaded = attachment;

      beforeEach(() => {
        mockMessageRepo.findById.mockResolvedValue(baseMessage);
        mockMessageRepo.update.mockResolvedValue({
          ...baseMessage,
          is_deleted: true,
        });
      });

      it('deletes the message objects from Storage', async () => {
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
      });

      it('keeps an object another message still references', async () => {
        // The Discord importer maps every reference to a deduplicated export
        // file onto one object, and the table's unique key is per message — so
        // purging blind would delete the surviving message's bytes.
        const shared = {
          ...attachment,
          id: 'att-shared',
          bucket: 'chat-archive',
          storage_path: 'chapters/ch-1/chat-archive/ch-chan-1/shared.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded, shared]);
        mockAttachmentRepo.findSharedObjects.mockResolvedValue([
          { bucket: shared.bucket, storage_path: shared.storage_path },
        ]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockAttachmentRepo.findSharedObjects).toHaveBeenCalledWith(
          [
            { bucket: 'chat', storage_path: uploaded.storage_path },
            { bucket: 'chat-archive', storage_path: shared.storage_path },
          ],
          'msg-1',
        );
        // Only the unshared one goes, and the shared bucket is never called.
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledTimes(1);
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
      });

      it('groups the delete per bucket', async () => {
        const archived = {
          ...attachment,
          id: 'att-2',
          bucket: 'chat-archive',
          storage_path: 'chapters/ch-1/chat-archive/ch-chan-1/old.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([
          uploaded,
          archived,
        ]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
          'chat-archive',
          [archived.storage_path],
        );
      });

      it('still soft-deletes when Storage fails', async () => {
        // The row is the source of truth; an outage must not roll back a
        // delete the member asked for, or 500 them.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockStorageProvider.deleteFiles.mockRejectedValue(
          new Error('storage down'),
        );

        const result = await chatEdits.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
        expect(mockMessageRepo.update).toHaveBeenCalled();
      });

      it('keeps every object when the shared-object check fails', async () => {
        // Fail closed: an unanswerable "is this shared?" must not read as
        // "no". Keeping an orphan costs storage; guessing wrong destroys a
        // live message's file.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockAttachmentRepo.findSharedObjects.mockRejectedValue(
          new Error('postgrest down'),
        );

        const result = await chatEdits.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('still soft-deletes when the attachment lookup fails', async () => {
        // This read used to sit outside the try/catch, so a transient
        // PostgREST error turned a delete that was previously a single row
        // update into a 500 with the message still visible.
        mockAttachmentRepo.findByMessage.mockRejectedValue(
          new Error('postgrest down'),
        );

        const result = await chatEdits.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
      });

      it('still purges the second bucket when the first fails', async () => {
        const archived = {
          ...attachment,
          id: 'att-2',
          bucket: 'chat-archive',
          storage_path: 'chapters/ch-1/chat-archive/ch-chan-1/old.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([
          uploaded,
          archived,
        ]);
        mockStorageProvider.deleteFiles.mockImplementation(
          async (bucket: string) => {
            if (bucket === 'chat') throw new Error('chat bucket down');
          },
        );

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
          'chat-archive',
          [archived.storage_path],
        );
      });

      it('touches Storage not at all for a message with no attachments', async () => {
        mockAttachmentRepo.findByMessage.mockResolvedValue([]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockAttachmentRepo.findSharedObjects).not.toHaveBeenCalled();
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      // An open report holds what it snapshotted (#2481): the sender's own
      // delete must not destroy the evidence the report exists for.
      it('keeps an object an open report holds, and still purges the rest', async () => {
        const photo = {
          ...attachment,
          id: 'att-photo',
          storage_path: 'chapters/ch-1/chat/ch-chan-1/u/photo.png',
          filename: 'photo.png',
        };
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded, photo]);
        mockReportRepo.findHeldObjects.mockResolvedValue([
          {
            bucket: 'chat',
            storage_path: photo.storage_path,
            heldOpen: true,
            pendingSince: null,
          },
          // A path the message never had: ignored.
          {
            bucket: 'chat',
            storage_path: 'chapters/ch-1/chat/other.png',
            heldOpen: true,
            pendingSince: null,
          },
        ]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockReportRepo.findHeldObjects).toHaveBeenCalledWith('ch-1');
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledTimes(1);
        expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith('chat', [
          uploaded.storage_path,
        ]);
      });

      it('keeps an object a claimed report holds while its removal is in flight', async () => {
        // A removal moves its report to `actioned` before it deletes the
        // message, and may withdraw the claim. A sender delete landing in
        // between must not purge the evidence of a report that reopens: the
        // hold lasts until the release, not until the status changes.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockReportRepo.findHeldObjects.mockResolvedValue([
          {
            bucket: 'chat',
            storage_path: uploaded.storage_path,
            heldOpen: false,
            pendingSince: '2026-09-30T11:59:00.000Z',
          },
        ]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockReportRepo.findHeldObjects).toHaveBeenCalledWith('ch-1');
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('keeps an object held by a report on another message that reaches it', async () => {
        // #1622: two messages can point at one object. The hold is asked by
        // object, so a report on the *other* message keeps it here too.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockReportRepo.findHeldObjects.mockResolvedValue([
          {
            bucket: 'chat',
            storage_path: uploaded.storage_path,
            heldOpen: true,
          },
        ]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('keeps every object when the report hold cannot be read', async () => {
        // Fail closed, like the shared check: an orphan costs storage, a wrong
        // "nothing is held" destroys a report's evidence.
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockReportRepo.findHeldObjects.mockRejectedValue(
          new Error('postgrest down'),
        );

        const result = await chatEdits.deleteMessage(
          'msg-1',
          'ch-1',
          'user-1',
          false,
        );

        expect(result.is_deleted).toBe(true);
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('does not ask for report holds when every object is shared', async () => {
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockAttachmentRepo.findSharedObjects.mockResolvedValue([
          { bucket: 'chat', storage_path: uploaded.storage_path },
        ]);

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(mockReportRepo.findHeldObjects).not.toHaveBeenCalled();
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      it('purges only after the message is flagged deleted', async () => {
        // Ordering is load-bearing: `listMessageAttachments` 404s an
        // `is_deleted` message, so once the flag lands the files are
        // unreachable whatever Storage does next. Purging first and then
        // failing the update would leave a visible message with dead
        // downloads.
        const order: string[] = [];
        mockAttachmentRepo.findByMessage.mockResolvedValue([uploaded]);
        mockMessageRepo.update.mockImplementation(async () => {
          order.push('update');
          return { ...baseMessage, is_deleted: true };
        });
        mockStorageProvider.deleteFiles.mockImplementation(async () => {
          order.push('deleteFiles');
        });

        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);

        expect(order).toEqual(['update', 'deleteFiles']);
      });
    });
  });

  // #2311, option 1 (owner decision 2026-09-22): an OPEN report lets a
  // `channels:manage` holder remove exactly the message it names — including
  // one in a DM they are not in — and nothing else. Run over the REAL
  // ChannelAccessService wired above, so the DM predicate is the one that ships.
  describe('deleteReportedMessage (report-scoped removal)', () => {
    const OFFICER = 'user-officer';
    const dmChannel: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm',
      name: 'dm-user-1-user-2',
      type: 'DM',
      member_ids: ['user-1', 'user-2'],
    };
    const reportedMessage: ChatMessage = {
      ...baseMessage,
      id: 'msg-reported',
      channel_id: 'ch-dm',
      sender_id: 'user-2',
      content: 'you are worthless',
    };
    const siblingMessage: ChatMessage = {
      ...reportedMessage,
      id: 'msg-sibling',
      content: 'a message nobody reported',
    };
    const openReport: ChatMessageReportView = {
      id: 'report-1',
      chapter_id: 'ch-1',
      message_id: 'msg-reported',
      channel_id: 'chan-1',
      reported_content: 'you are worthless',
      reported_sender_id: 'user-2',
      reported_author_name: null,
      reason: 'harassment',
      details: null,
      status: 'open',
      to: 'officers',
      created_at: '2026-01-01T12:05:00.000Z',
      resolved_at: null,
      resolved_by: null,
      reported_attachments: [],
    };
    const grantFor = (report: ChatMessageReportView = openReport) =>
      ReportedMessageGrant.fromOpenReport(report, 'ch-1');

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(dmChannel);
      mockMessageRepo.findById.mockImplementation((id: string) =>
        Promise.resolve(
          id === reportedMessage.id
            ? reportedMessage
            : id === siblingMessage.id
              ? siblingMessage
              : null,
        ),
      );
      mockMemberRepo.findByUserAndChapter.mockResolvedValue({
        ...baseMember,
        user_id: OFFICER,
      });
      // The officer is a President: the wildcard is exactly the permission the
      // DM predicate refuses to honour, which is what makes this the hard case.
      mockRbac.getEffectivePermissions.mockResolvedValue(['*']);
      mockMessageRepo.update.mockResolvedValue({
        ...reportedMessage,
        content: '[message deleted]',
        is_deleted: true,
      });
    });

    it('removes the reported DM message through the ordinary soft delete', async () => {
      await chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER);

      expect(mockChannelRepo.findById).toHaveBeenCalledWith('ch-dm', 'ch-1');
      expect(mockMessageRepo.update).toHaveBeenCalledTimes(1);
      expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-reported', {
        content: '[message deleted]',
        is_deleted: true,
        metadata: {},
        payload: null,
        flag: null,
        flagged_by: null,
        flagged_at: null,
        forwarded_from: null,
      });
      // Same tail as `deleteMessage`: the attachment purge runs, scoped to the
      // chapter.
      expect(mockAttachmentRepo.findByMessage).toHaveBeenCalledWith(
        'msg-reported',
        'ch-1',
      );
    });

    it('returns nothing from the DM to the officer but the channel id', async () => {
      // Whether it removed anything, and the channel's id so the client can
      // blank that one cached timeline — no content, no channel row, no
      // message row.
      await expect(
        chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).resolves.toEqual({ alreadyDeleted: false, channelId: 'ch-dm' });
    });

    it('does not open the thread: the officer still cannot read the DM', async () => {
      // "A report about a DM does not open the DM to officers." Only the
      // delete path accepts a grant; every read goes through the unchanged
      // predicate.
      await expect(
        chatMessageReads.getMessages('ch-dm', 'ch-1', OFFICER),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.findByChannel).not.toHaveBeenCalled();
    });

    it('does not open the sibling messages to the ordinary delete route', async () => {
      // `DELETE /v1/channels/messages/:id` for any other message in the DM is
      // still the 403 it was, wildcard or not.
      await expect(
        chatEdits.deleteMessage('msg-sibling', 'ch-1', OFFICER, true),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('answers an already-deleted message as such, writing nothing', async () => {
      // Its sender, an ordinary delete, a sibling report's removal or an
      // earlier half-finished attempt got there first. Not an error — the
      // report still has to close — but nothing is removed now, and the caller
      // is told so it does not claim a removal it did not make.
      mockMessageRepo.findById.mockResolvedValue({
        ...reportedMessage,
        content: '[message deleted]',
        is_deleted: true,
      });

      await expect(
        chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).resolves.toEqual({ alreadyDeleted: true, channelId: 'ch-dm' });
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
      expect(mockAttachmentRepo.findByMessage).not.toHaveBeenCalled();
    });

    it('404s a message that no longer exists', async () => {
      mockMessageRepo.findById.mockResolvedValue(null);

      await expect(
        chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a grant minted in another chapter', async () => {
      // The caller's active chapter and the report's chapter are sourced
      // independently; a mismatch grants nothing.
      const foreign = grantFor({ ...openReport, chapter_id: 'ch-other' });

      await expect(
        chatEdits.deleteReportedMessage(foreign, 'ch-1', OFFICER),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('404s when the message channel is not in the caller chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses a caller who is not a member of the chapter', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('also removes a reported message in a channel (non-DM) the officer is not in', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        id: 'ch-dm',
        type: 'PRIVATE',
        member_ids: ['user-1', 'user-2'],
      });

      await chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER);

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-reported',
        expect.objectContaining({ is_deleted: true }),
      );
    });

    it('also removes a reported message in a PUBLIC channel', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        id: 'ch-dm',
      });

      await chatEdits.deleteReportedMessage(grantFor(), 'ch-1', OFFICER);

      expect(mockMessageRepo.update).toHaveBeenCalledTimes(1);
    });

    describe('reportedMessageState', () => {
      it('says whether the message is still there, and its channel, with no content', async () => {
        await expect(
          chatEdits.reportedMessageState('msg-reported', 'ch-1'),
        ).resolves.toEqual({ channelId: 'ch-dm', isDeleted: false });
        // Chapter-scoped like every message path: the channel must resolve in
        // the chapter asked about.
        expect(mockChannelRepo.findById).toHaveBeenCalledWith('ch-dm', 'ch-1');
      });

      it('reports a soft-deleted message as deleted', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...reportedMessage,
          is_deleted: true,
        });

        await expect(
          chatEdits.reportedMessageState('msg-reported', 'ch-1'),
        ).resolves.toEqual({ channelId: 'ch-dm', isDeleted: true });
      });

      it('is null for a message that no longer exists', async () => {
        mockMessageRepo.findById.mockResolvedValue(null);

        await expect(
          chatEdits.reportedMessageState('msg-reported', 'ch-1'),
        ).resolves.toBeNull();
      });

      it('is null for a message whose channel is not in the chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          chatEdits.reportedMessageState('msg-reported', 'ch-other'),
        ).resolves.toBeNull();
      });

      it("finds one between chapters under the council's id, and no other", async () => {
        mockChannelRepo.findById.mockResolvedValue(null);
        mockChannelRepo.findSharedById.mockResolvedValue({
          id: 'ch-dm',
          chapter_id: 'council-1',
        } as SharedChannelRow);

        await expect(
          chatEdits.reportedMessageState('msg-reported', 'council-1'),
        ).resolves.toEqual({ channelId: 'ch-dm', isDeleted: false });
        await expect(
          chatEdits.reportedMessageState('msg-reported', 'council-2'),
        ).resolves.toBeNull();
      });

      it('writes nothing', async () => {
        await chatEdits.reportedMessageState('msg-reported', 'ch-1');
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });
    });
  });
});
