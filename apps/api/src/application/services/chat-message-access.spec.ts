import {
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import type { ChatChannel, ChatMessage } from '#domain/entities/chat.entity';
import { ReportedMessageGrant } from './channel-access.service';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import { NotFoundError } from '#domain/errors/domain-error';

describe('Which messages a member or officer may change', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let chatEdits: ChatServiceFixture['chatEdits'];
  let chatMarks: ChatServiceFixture['chatMarks'];

  beforeEach(async () => {
    ({ mockChannelRepo, mockMessageRepo, mockRbac, chatEdits, chatMarks } =
      await createChatServiceFixture());
  });

  const WILDCARD: ChannelAccessHolder = {
    ...MEMBER_ACCESS_HOLDER,
    wildcard: true,
  };

  // #3909: `#chapter-audit` is the chapter's record of officer changes. Its
  // entries can't be altered or erased: none is deleted, and nothing there
  // takes a new pin or flag. A pin or flag from before the channel became
  // read-only can still come off, and a member's post there from then can
  // still be deleted, as anywhere else.
  describe('a line in the audit log', () => {
    const auditLog: ChatChannel = {
      ...baseChannel,
      name: 'chapter-audit',
      is_read_only: true,
      who_can_post: [],
      is_audit_log: true,
    };
    const auditLine: ChatMessage = {
      ...baseMessage,
      sender_id: SYSTEM_SENDER_ID,
      kind: 'system_audit',
      content: 'Role updated',
      client_message_id: 'audit:row-1',
    };
    // Posted before #3909 made the channel read-only.
    const memberPost: ChatMessage = {
      ...baseMessage,
      sender_id: 'user-1',
      kind: 'text',
      content: 'posting in the audit log',
    };
    const refusal = 'The audit log is read-only';
    const reportOn = (sender: string) =>
      ReportedMessageGrant.fromOpenReport(
        {
          id: 'report-1',
          chapter_id: 'ch-1',
          message_id: 'msg-1',
          channel_id: 'ch-chan-1',
          reported_content: 'Role updated',
          reported_sender_id: sender,
          reported_author_name: null,
          reason: 'harassment',
          details: null,
          status: 'open',
          to: 'officers',
          created_at: '2026-01-01T12:05:00.000Z',
          resolved_at: null,
          resolved_by: null,
          reported_attachments: [],
        },
        'ch-1',
      );

    beforeEach(() => {
      mockChannelRepo.findById.mockResolvedValue(auditLog);
      mockMessageRepo.findById.mockResolvedValue(auditLine);
      mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);
    });

    describe("one of Frapp's entries", () => {
      it('refuses a delete from a channels:manage holder and writes nothing', async () => {
        await expect(
          chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', true),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('refuses an officer removing it through a report', async () => {
        await expect(
          chatEdits.deleteReportedMessage(
            reportOn(SYSTEM_SENDER_ID),
            'ch-1',
            'user-officer',
          ),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('refuses a new flag and a new pin', async () => {
        await expect(
          chatMarks.setMessageFlag(
            'msg-1',
            'ch-1',
            'user-2',
            true,
            'important',
          ),
        ).rejects.toThrow(refusal);
        await expect(
          chatMarks.pinMessage('msg-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('refuses replacing a flag it already carries', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...auditLine,
          flag: 'funny',
          flagged_by: 'user-2',
        });
        await expect(
          chatMarks.setMessageFlag(
            'msg-1',
            'ch-1',
            'user-2',
            true,
            'important',
          ),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
      });

      it('lets a flag from before come off', async () => {
        const flagged = {
          ...auditLine,
          flag: 'important' as const,
          flagged_by: 'user-2',
        };
        mockMessageRepo.findById.mockResolvedValue(flagged);
        mockMessageRepo.compareAndSetFlag.mockResolvedValue({
          ...flagged,
          flag: null,
          flagged_by: null,
        });
        await chatMarks.clearMessageFlag('msg-1', 'ch-1', 'user-2', true);
        expect(mockMessageRepo.compareAndSetFlag).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ flag: 'important' }),
          { flag: null, flagged_by: null, flagged_at: null },
        );
      });

      it('lets a pin from before come off', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...auditLine,
          is_pinned: true,
        });
        mockMessageRepo.update.mockResolvedValue({
          ...auditLine,
          is_pinned: false,
        });
        await chatMarks.unpinMessage('msg-1', 'ch-1', 'user-2');
        expect(mockMessageRepo.update).toHaveBeenCalledWith('msg-1', {
          is_pinned: false,
          pinned_at: null,
          pinned_by: null,
        });
      });
    });

    describe("a member's post from before it was read-only", () => {
      beforeEach(() => {
        mockMessageRepo.findById.mockResolvedValue(memberPost);
        mockMessageRepo.update.mockResolvedValue({
          ...memberPost,
          is_deleted: true,
        });
      });

      it('lets its author delete it', async () => {
        mockRbac.getChannelAccessHolder.mockResolvedValue(MEMBER_ACCESS_HOLDER);
        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ is_deleted: true }),
        );
      });

      it('lets a channels:manage holder delete it', async () => {
        await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', true);
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ is_deleted: true }),
        );
      });

      it('still keeps it to its author or channels:manage', async () => {
        await expect(
          chatEdits.deleteMessage('msg-1', 'ch-1', 'user-2', false),
        ).rejects.toThrow(
          'You can only delete your own messages unless you have channels:manage permission',
        );
        expect(mockMessageRepo.update).not.toHaveBeenCalled();
      });

      it('lets an officer remove it through an open report', async () => {
        const removal = await chatEdits.deleteReportedMessage(
          reportOn('user-1'),
          'ch-1',
          'user-officer',
        );
        expect(removal).toEqual({
          alreadyDeleted: false,
          channelId: memberPost.channel_id,
        });
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ is_deleted: true }),
        );
      });

      it('still refuses a new flag or pin on it', async () => {
        await expect(
          chatMarks.setMessageFlag('msg-1', 'ch-1', 'user-1', false, 'funny'),
        ).rejects.toThrow(refusal);
        await expect(
          chatMarks.pinMessage('msg-1', 'ch-1', 'user-2'),
        ).rejects.toThrow(refusal);
        expect(mockMessageRepo.compareAndSetFlag).not.toHaveBeenCalled();
      });
    });

    it('still lets a member delete their own message in an archived group DM', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'GROUP_DM',
        member_ids: ['user-1', 'user-2'],
        archived_at: '2026-01-01T00:00:00Z',
      });
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockMessageRepo.update.mockResolvedValue({
        ...baseMessage,
        is_deleted: true,
      });
      await chatEdits.deleteMessage('msg-1', 'ch-1', 'user-1', false);
      expect(mockMessageRepo.update).toHaveBeenCalled();
    });
  });

  // spec/behavior/multi-tenancy.md treats cross-chapter access as a critical
  // security bug, and spec/behavior/chat/README.md requires every message
  // surface to authorize through the channel → chapter → membership lookup.
  // These paths previously mutated straight off a message UUID.
  describe('cross-chapter message mutations', () => {
    // The message resolves, but its channel does not exist in the caller's
    // active chapter — assertMessageAccess normalizes that to a 404 so a
    // caller cannot probe for message ids in other chapters.
    const messageInAnotherChapter = () => {
      mockMessageRepo.findById.mockResolvedValue(baseMessage);
      mockChannelRepo.findById.mockResolvedValue(null);
    };

    it('refuses to edit a message from another chapter', async () => {
      messageInAnotherChapter();

      await expect(
        chatEdits.editMessage('msg-1', 'ch-other', 'user-1', 'Hacked'),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses to delete a message from another chapter', async () => {
      messageInAnotherChapter();

      await expect(
        chatEdits.deleteMessage('msg-1', 'ch-other', 'user-1', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses to pin a message from another chapter', async () => {
      messageInAnotherChapter();

      await expect(
        chatMarks.pinMessage('msg-1', 'ch-other', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('refuses to unpin a message from another chapter', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        is_pinned: true,
      });
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatMarks.unpinMessage('msg-1', 'ch-other', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });
  });
});
