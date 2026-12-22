import {
  ARCHIVED_CHANNEL_REFUSAL,
  moduleDisabledMessage,
} from '@repo/validation';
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
import { ChatMessageDuplicateError } from '#domain/repositories/chat.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import type { ChatSendService } from './chat-send.service';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatSendService', () => {
  let attachments: ChatServiceFixture['attachments'];
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockAttachmentRepo: ChatServiceFixture['mockAttachmentRepo'];
  let mockStorageProvider: ChatServiceFixture['mockStorageProvider'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockActivation: ChatServiceFixture['mockActivation'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let linkPreviews: ChatServiceFixture['linkPreviews'];
  let chatSends: ChatServiceFixture['chatSends'];

  beforeEach(async () => {
    ({
      attachments,
      mockChannelRepo,
      mockMessageRepo,
      mockAttachmentRepo,
      mockStorageProvider,
      mockMemberRepo,
      mockActivation,
      mockRbac,
      linkPreviews,
      chatSends,
    } = await createChatServiceFixture());
  });

  const EXEC_TIER = '00000000-0000-4000-8000-0000000071e1';
  const OFFICERS = `tier:${EXEC_TIER}`;
  const holderOf = (...entries: string[]): ChannelAccessHolder => ({
    ...MEMBER_ACCESS_HOLDER,
    entries: new Set(entries),
  });
  const WILDCARD: ChannelAccessHolder = {
    ...MEMBER_ACCESS_HOLDER,
    wildcard: true,
  };
  const ALUMNI_ROLE = '00000000-0000-4000-8000-0000000a1a11';
  const ALUMNUS: ChannelAccessHolder = {
    ...holderOf(`role:${ALUMNI_ROLE}`),
    alumniEntries: new Set([`role:${ALUMNI_ROLE}`]),
  };
  // The chapter's announcements channel (`isAnnouncementChannel`), postable by
  // the officers on its who-can-post list: the only place an announcement
  // card may be posted (#3414). `asAnnouncer` makes the sender one of them.
  const announcementsChannel: ChatChannel = {
    ...baseChannel,
    name: 'announcements',
    is_read_only: true,
    who_can_post: [OFFICERS],
  };
  const asAnnouncer = () => {
    mockChannelRepo.findById.mockResolvedValue(announcementsChannel);
    mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
  };

  // `sendMessage` pushes nothing itself, so nothing here is about notifying:
  // the chat push worker is the only chat push path (#2771), and its DM,
  // announcement, mute and block cases are proven in
  // `chat-push-worker.service.spec.ts`. `ChatSendService` holds no
  // `NotificationService`, and `chat-read-surface-ledger.spec.ts` fails if a
  // notify call appears in it.
  describe('sendMessage', () => {
    it('wakes the link preview sweep with the stored text (#6061 step 5)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue({
        ...baseMessage,
        content: 'read https://example.com/a',
      });

      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'read https://example.com/a',
      });

      expect(linkPreviews.wake).toHaveBeenCalledWith(
        'read https://example.com/a',
      );
    });

    describe('U+FFFC, the "OBJ" box (#4346)', () => {
      it('saves the text with each one turned into a space', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'take a look\uFFFC',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ content: 'take a look ' }),
        );
      });

      it('refuses a message that was only the placeholder, as an empty one', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '\uFFFC ',
          }),
        ).rejects.toThrow('A message needs content or at least one attachment');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    describe('a GIF message (#4631)', () => {
      const gif = {
        provider: 'klipy',
        id: 'dance',
        title: 'Happy dance',
        url: 'https://static.klipy.com/h.webp',
        width: 498,
        height: 280,
      };

      it('stores the GIF as the server-owned metadata.gif, with no text', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          gif,
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ content: '', metadata: { gif } }),
        );
      });

      it("drops a client's own metadata.gif", async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'hi',
          metadata: { gif: { ...gif, url: 'https://evil.test/x.webp' } },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ metadata: {} }),
        );
      });

      it('keeps the words sent with a GIF as its caption (#8187)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Friday mood',
          gif,
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            content: 'Friday mood',
            kind: 'text',
            metadata: { gif },
          }),
        );
      });

      it('refuses a GIF on a card', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '',
            kind: 'poll',
            gif,
          }),
        ).rejects.toThrow('Only a plain message can be a GIF');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    it('should send a message', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      const result = await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello world',
      });

      expect(result).toEqual({ message: baseMessage, deduplicated: false });
    });

    it('records the first-chat-message activation milestone (#267)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello world',
      });

      expect(mockActivation.record).toHaveBeenCalledWith(
        'ch-1',
        'activation-first-chat-message',
        { kind: 'text' },
      );
    });

    it('does not count a server-originated post as the chapter\u2019s first message (#267)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      // The onboarding welcome post travels this path. If it counted, every
      // chapter would show as having chatted the instant it was created.
      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Welcome to your chapter.',
        kind: 'system_audit',
        system_originated: true,
      });

      expect(mockActivation.record).not.toHaveBeenCalled();
    });

    it('passes client_message_id, kind, and payload into the insert', async () => {
      asAnnouncer();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello',
        client_message_id: '11111111-1111-1111-1111-111111111111',
        kind: 'announcement',
        payload: { foo: 'bar' },
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          client_message_id: '11111111-1111-1111-1111-111111111111',
          kind: 'announcement',
          payload: { foo: 'bar' },
        }),
      );
    });

    describe('attachments', () => {
      const ATTACHMENT = {
        storage_path:
          'chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/minutes.pdf',
        filename: 'minutes.pdf',
        content_type: 'application/pdf',
        byte_size: 2048,
      };
      const PHOTO_GEOMETRY = {
        width: 1200,
        height: 800,
        thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
      };
      const PHOTO = {
        storage_path:
          'chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/photo.jpg',
        filename: 'photo.jpg',
        content_type: 'image/jpeg',
        ...PHOTO_GEOMETRY,
      };

      it('accepts a message that is nothing but a file', async () => {
        // The client stack allows this — the composer's Send button enables on a
        // staged chip with an empty editor — so the server has to as well. It
        // used to 400 on both the DTO's MinLength and the emptiness guard.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [ATTACHMENT],
        });

        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: ATTACHMENT.storage_path }),
        ]);
      });

      it('still rejects a message with neither content nor a file', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '   ',
          }),
        ).rejects.toThrow(InvalidInputError);
      });

      it('refuses an attachment whose path belongs to another channel', async () => {
        // The client uploaded through a signed URL, so it is trusted for the
        // filename and type — never for the location. Without this a caller
        // could claim any object in the bucket and be handed a signed download
        // URL for it later.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'look',
            attachments: [
              {
                ...ATTACHMENT,
                storage_path:
                  'chapters/other-chapter/chat/other-channel/m/secret.pdf',
              },
            ],
          }),
        ).rejects.toThrow(InvalidInputError);
        expect(mockAttachmentRepo.createMany).not.toHaveBeenCalled();
      });

      it('accepts a filename with two dots in a row, as the mint does (#3059)', async () => {
        // `safeObjectFilename` keeps dots and the mint's segment check passes
        // `Notes..final.png`, so the bytes are already uploaded by now.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const storage_path =
          'chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/Notes..final.png';

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [
            {
              ...ATTACHMENT,
              storage_path,
              filename: 'Notes..final.png',
              content_type: 'image/png',
            },
          ],
        });

        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path }),
        ]);
      });

      it.each([
        'chapters/ch-1/chat/ch-chan-1/../other-channel/m/secret.pdf',
        'chapters/ch-1/chat/ch-chan-1/%2e%2e/other-channel/m/secret.pdf',
        'chapters/ch-1/chat/ch-chan-1/m/./secret.pdf',
      ])(
        'refuses a dot segment under the channel prefix (%s)',
        async (storage_path) => {
          mockChannelRepo.findById.mockResolvedValue(baseChannel);

          await expect(
            chatSends.sendMessage({
              chapter_id: 'ch-1',
              channel_id: 'ch-chan-1',
              sender_id: 'user-1',
              content: 'look',
              attachments: [{ ...ATTACHMENT, storage_path }],
            }),
          ).rejects.toThrow('Invalid attachment path');
          expect(mockAttachmentRepo.createMany).not.toHaveBeenCalled();
        },
      );

      it('stamps attachment_count so a live client knows to fetch', async () => {
        // A postgres_changes echo cannot carry a join, so this count is the only
        // way a recipient learns the message has files. Without it an
        // attachment-only message renders as an empty bubble for everyone but
        // its sender.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'deck attached',
          attachments: [ATTACHMENT],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.objectContaining({ attachment_count: 1 }),
          }),
        );
      });

      it("stamps each photo's geometry beside the count (#3879)", async () => {
        // A Realtime echo is the bare row, so the row has to say how big each
        // photo is for a reader to reserve its box before the attachments read
        // returns. One entry per photo, sized or not; a file gets none.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const photoPath = (name: string) =>
          `chapters/ch-1/chat/ch-chan-1/aaaaaaaa-0000-4000-8000-000000000001/${name}`;

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [
            ATTACHMENT,
            {
              storage_path: photoPath('sized.jpg'),
              filename: 'sized.jpg',
              content_type: 'image/jpeg',
              width: 1200,
              height: 800,
              thumbhash: 'YJqGPQw7sFlslqhFafSE+Q6oJ1h2iHB2Rw==',
            },
            {
              storage_path: photoPath('unsized.png'),
              filename: 'unsized.png',
              content_type: 'image/png',
              // A lone edge is dropped by validation, so this one is unsized.
              width: 640,
            },
          ],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.objectContaining({
              attachment_count: 3,
              attachment_photos: [
                {
                  width: 1200,
                  height: 800,
                  thumbhash: 'YJqGPQw7sFlslqhFafSE+Q6oJ1h2iHB2Rw==',
                },
                { width: null, height: null, thumbhash: null },
              ],
            }),
          }),
        );
      });

      it("drops a client's own count and geometry, which only the server stamps", async () => {
        // Sent verbatim, a forged count drew a placeholder per claimed file on
        // every reader (#3879 review).
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'hi',
          metadata: {
            attachment_count: 10_000_000,
            attachment_photos: [],
            kept: true,
          },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ metadata: { kept: true } }),
        );
      });

      it('keeps no ThumbHash a decoder cannot read in full', async () => {
        // `AAAA` passes the base64 pattern but is 3 bytes; expo-image's iOS
        // decoder reads 5 header bytes unchecked and crashes.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [{ ...PHOTO, thumbhash: 'AAAA' }],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.objectContaining({
              attachment_photos: [{ ...PHOTO_GEOMETRY, thumbhash: null }],
            }),
          }),
        );
        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ thumbhash: null }),
        ]);
      });

      it('stamps no geometry on a message with no attachments', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'plain',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expect.not.objectContaining({
              attachment_photos: expect.anything(),
            }),
          }),
        );
      });

      it('clears attachment_count when the attachment write fails', async () => {
        // The message row is already committed by the time this can fail —
        // separate PostgREST calls, no transaction — so the alternative is a
        // message that promises a file forever and renders as "attachment
        // couldn't be loaded" to everyone.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          metadata: { attachment_count: 1, attachment_photos: [] },
        });
        mockAttachmentRepo.createMany.mockRejectedValueOnce(
          new Error('storage write failed'),
        );

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'deck attached',
            attachments: [ATTACHMENT],
          }),
        ).rejects.toThrow('storage write failed');

        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          baseMessage.id,
          expect.objectContaining({
            metadata: expect.not.objectContaining({ attachment_count: 1 }),
          }),
        );
        // The geometry goes with the count: it describes files that are not there.
        const cleared = mockMessageRepo.update.mock.calls.at(-1)?.[1] as {
          metadata: Record<string, unknown>;
        };
        expect(cleared.metadata).not.toHaveProperty('attachment_photos');
      });

      // #6470: a photo's location and device metadata is gone from the stored
      // object before the row that links to it exists.
      it('strips the photos it validated before the message is inserted (#6470)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'look',
          attachments: [ATTACHMENT, PHOTO],
        });

        expect(strip).toHaveBeenCalledTimes(1);
        expect(strip).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: ATTACHMENT.storage_path }),
          expect.objectContaining({ storage_path: PHOTO.storage_path }),
        ]);
        expect(strip.mock.invocationCallOrder[0]).toBeLessThan(
          mockMessageRepo.create.mock.invocationCallOrder[0],
        );
      });

      // #3478: the chat bucket takes 100 MB for a video, so the send is what
      // holds a photo or a PDF to 25 MB, by the size Storage reports.
      it('refuses a file stored over 25 MB before it reads it back or writes the message (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockStorageProvider.statObject.mockResolvedValue({
          sizeBytes: 25 * 1024 * 1024 + 1,
        });
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'look',
            attachments: [PHOTO],
          }),
        ).rejects.toThrow('File exceeds the 25 MB upload limit');

        expect(strip).not.toHaveBeenCalled();
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('stamps a video’s geometry and length beside the count, never among the photos (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const folder = PHOTO.storage_path.slice(
          0,
          PHOTO.storage_path.lastIndexOf('/'),
        );

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '',
          attachments: [
            {
              storage_path: `${folder}/clip.mp4`,
              filename: 'clip.mp4',
              content_type: 'video/mp4',
              byte_size: 4_000_000,
              width: 1280,
              height: 720,
              duration_seconds: 42,
            },
          ],
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: {
              attachment_count: 1,
              attachment_photos: [],
              attachment_videos: [
                { width: 1280, height: 720, thumbhash: null, seconds: 42 },
              ],
            },
          }),
        );
      });

      // The key is the server's: a forged one would draw a video tile on
      // every reader of a message that has no video.
      it('drops a client’s own attachment_videos, as it drops its attachment_photos (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'look',
          metadata: { attachment_videos: [{ seconds: 9 }] },
          attachments: [PHOTO],
        });

        const sent = mockMessageRepo.create.mock.calls[0][0] as {
          metadata: Record<string, unknown>;
        };
        expect(sent.metadata).toMatchObject({ attachment_count: 1 });
        expect(sent.metadata).not.toHaveProperty('attachment_videos');
      });

      it('sends without a preview copy the stored-file check dropped, and never reads it back (#3478)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        const folder = PHOTO.storage_path.slice(
          0,
          PHOTO.storage_path.lastIndexOf('/'),
        );
        const preview = `${folder}/preview/preview.jpg`;
        mockStorageProvider.statObject.mockImplementation(
          (_bucket: string, path: string) =>
            Promise.resolve({
              sizeBytes: path === preview ? 25 * 1024 * 1024 + 1 : 1024,
            }),
        );
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');

        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'look',
          attachments: [{ ...PHOTO, preview_storage_path: preview }],
        });

        expect(strip).toHaveBeenCalledWith([
          expect.objectContaining({ preview_storage_path: null }),
        ]);
        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({
            storage_path: PHOTO.storage_path,
            preview_storage_path: null,
          }),
        ]);
      });

      it('strips nothing for a send it refuses first (#6470)', async () => {
        const strip = jest.spyOn(attachments, 'stripPhotoMetadata');
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: '',
            gif: {
              provider: 'klipy',
              id: 'dance',
              title: 'Happy dance',
              url: 'https://static.klipy.com/h.webp',
              width: 498,
              height: 280,
            },
            attachments: [PHOTO],
          }),
        ).rejects.toThrow('A GIF message has no attachments');

        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          type: 'PRIVATE',
          member_ids: ['someone-else'],
        });
        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'look',
            attachments: [PHOTO],
          }),
        ).rejects.toBeInstanceOf(NotAllowedError);

        expect(strip).not.toHaveBeenCalled();
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('writes the attachments on the dedupe retry, not just the first attempt', async () => {
        // A retry reaches the dedupe path precisely when the first attempt
        // committed the message and then failed writing attachments. Returning
        // the existing row without them would make that failure permanent: no
        // later retry ever gets past the duplicate error.
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockRejectedValue(
          new ChatMessageDuplicateError(
            'ch-chan-1',
            'user-1',
            '11111111-1111-1111-1111-111111111111',
          ),
        );
        mockMessageRepo.findByClientMessageId.mockResolvedValue(baseMessage);

        const result = await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'deck attached',
          client_message_id: '11111111-1111-1111-1111-111111111111',
          attachments: [ATTACHMENT, PHOTO],
        });

        expect(result.deduplicated).toBe(true);
        expect(mockAttachmentRepo.createMany).toHaveBeenCalledWith([
          expect.objectContaining({ message_id: baseMessage.id }),
          expect.objectContaining({ message_id: baseMessage.id }),
        ]);
        // The failed first attempt cleared the count and the geometry; the
        // retry puts both back (#3879).
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          baseMessage.id,
          expect.objectContaining({
            metadata: expect.objectContaining({
              attachment_count: 2,
              attachment_photos: [PHOTO_GEOMETRY],
            }),
          }),
        );
      });
    });

    it('rejects client posts of server-originated kinds (points, system_audit, hours, rush)', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      for (const kind of [
        'points',
        'system_audit',
        'hours',
        'rush',
        // A minutes card names a meeting; only `sendMinutesCard` writes one (#7285).
        'minutes',
        // The day's sign-ups; only `RushSignupsCardService` writes one (#5985).
        'rush_signups',
      ] as const) {
        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'forged card',
            kind,
          }),
        ).rejects.toBeInstanceOf(NotAllowedError);
      }

      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    // The announcement card draws with the chapter's official chrome, so only
    // the announcements channel's posters may produce one (#3414).
    describe('an announcement card is only posted in the announcements channel (#3414)', () => {
      const send = (
        extra: Partial<Parameters<ChatSendService['sendMessage']>[0]> = {},
      ) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Chapter meeting is cancelled',
          kind: 'announcement',
          payload: { body: 'Chapter meeting is cancelled' },
          ...extra,
        });

      const PLACEMENT =
        'Announcements can only be posted in the announcements channel';

      beforeEach(() => {
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('refuses one a member sends in #general', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(send()).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses one sent in a DM', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          name: 'dm-user-1-user-2',
          type: 'DM' as const,
          member_ids: ['user-1', 'user-2'],
        });

        await expect(send()).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      // Named like the real channel, but anyone can post in it, so it is not
      // the channel an announcement push or card is decided by.
      it('refuses one in a channel named announcements that anyone can post in', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...baseChannel,
          name: 'announcements',
        });

        await expect(send()).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a member who is not on the announcements channel\u2019s who-can-post list', async () => {
        mockChannelRepo.findById.mockResolvedValue(announcementsChannel);

        await expect(send()).rejects.toThrow(
          'You do not have access to this channel',
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses one as a thread reply under an announcement', async () => {
        asAnnouncer();
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          channel_id: 'ch-chan-1',
          kind: 'announcement',
        });

        await expect(send({ thread_root_id: baseMessage.id })).rejects.toThrow(
          PLACEMENT,
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      // A card that committed while the channel was still the announcements
      // channel, whose response was lost: its outbox replay must not be
      // marked failed because the channel was opened up or renamed since.
      it('answers a replay of an announcement that already committed as a duplicate', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        const committed = { ...baseMessage, kind: 'announcement' as const };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await send({
          client_message_id: '22222222-2222-2222-2222-222222222222',
        });

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('still refuses when the replayed id belongs to a message of another kind', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.findByClientMessageId.mockResolvedValue(baseMessage);

        await expect(
          send({ client_message_id: '22222222-2222-2222-2222-222222222222' }),
        ).rejects.toThrow(PLACEMENT);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('posts one from a member on the announcements channel\u2019s who-can-post list', async () => {
        asAnnouncer();

        await send();

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'announcement' }),
        );
      });
    });

    // `payload.closed_at` / `closed_by` are written only by `PollService.close`
    // (#3794), which checks the caller is the poll's creator.
    describe('a poll card cannot arrive closed (#3794)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const card = {
        question: 'Formal venue?',
        options: [
          { id: 'a', label: 'The Lodge' },
          { id: 'b', label: 'Riverside' },
        ],
        // Within the year ahead a card may end (`normalizeClosesAt`).
        closes_at: new Date(Date.now() + 86_400_000).toISOString(),
      };

      it('drops closed_at and closed_by from a poll card a client posts, keeping the rest', async () => {
        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: {
            ...card,
            closed_at: '2026-01-01T00:00:00.000Z',
            closed_by: 'user-2',
          },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'poll', payload: card }),
        );
      });

      it('takes a poll sent with a note: content is not its question (#8187)', async () => {
        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Vote by Friday please',
          kind: 'poll',
          payload: { ...card, content_is_label: false },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'poll',
            content: 'Vote by Friday please',
            payload: { ...card, content_is_label: false },
          }),
        );
      });

      it('drops a content_is_label that is not a boolean', async () => {
        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: { ...card, content_is_label: 'no' },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'poll', payload: card }),
        );
      });

      it('leaves another kind payload exactly as sent', async () => {
        asAnnouncer();
        const payload = { body: 'Hi', closed_at: 'kept' };
        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hi',
          kind: 'announcement',
          payload,
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ payload }),
        );
      });
    });

    // A poll card is checked and rebuilt on send, as the sign-up, form and
    // role picker cards are, and a client's card is held to a length
    // (CHAT_CARD_PAYLOAD_MAX_CHARS; a form, CHAT_FORM_CARD_PAYLOAD_MAX_CHARS).
    describe('a client card is checked and bounded', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const sendCard = (
        kind: 'poll' | 'announcement' | 'text',
        payload: Record<string, unknown>,
        extra: { system_originated?: boolean } = {},
      ) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind,
          payload,
          ...extra,
        });

      it('stores a poll card as the apps build it, and only its known fields', async () => {
        await sendCard('poll', {
          question: '  Formal venue?  ',
          options: [
            { id: 'a', label: 'The Lodge', votes: 99 },
            { id: 'b', label: 'Riverside' },
          ],
          closes_at: null,
          choice_mode: 'multi',
          tally: { a: 40 },
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: {
              question: 'Formal venue?',
              options: [
                { id: 'a', label: 'The Lodge' },
                { id: 'b', label: 'Riverside' },
              ],
              closes_at: null,
              choice_mode: 'multi',
            },
          }),
        );
      });

      it.each([
        ['no question', { options: [] }],
        [
          'one option',
          { question: 'Q', options: [{ id: 'a', label: 'Only' }] },
        ],
        [
          'two options with one id',
          {
            question: 'Q',
            options: [
              { id: 'a', label: 'Yes' },
              { id: 'a', label: 'No' },
            ],
          },
        ],
        [
          'an option longer than the forms allow',
          {
            question: 'Q',
            options: [
              { id: 'a', label: 'x'.repeat(201) },
              { id: 'b', label: 'No' },
            ],
          },
        ],
        [
          'an unknown choice mode',
          {
            question: 'Q',
            options: [
              { id: 'a', label: 'Yes' },
              { id: 'b', label: 'No' },
            ],
            choice_mode: 'ranked',
          },
        ],
      ])(
        'refuses a poll card with %s and writes nothing',
        async (_l, payload) => {
          await expect(sendCard('poll', payload)).rejects.toThrow(
            InvalidInputError,
          );
          expect(mockMessageRepo.create).not.toHaveBeenCalled();
        },
      );

      it('refuses a client card over the size cap and writes nothing', async () => {
        await expect(
          sendCard('text', { filler: 'x'.repeat(16_400) }),
        ).rejects.toThrow('This card is too long to post');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('takes a card at the largest an app builds', async () => {
        asAnnouncer();
        await sendCard('announcement', { body: 'x'.repeat(4_000) });
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      it("does not hold the server's own cards to the cap", async () => {
        await sendCard(
          'text',
          { filler: 'x'.repeat(16_400) },
          { system_originated: true },
        );
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      // A web tab open since before these checks retries a send from its
      // outbox: a card that committed then is the duplicate, not a failure.
      it('answers an outbox retry of a card committed before the checks as the duplicate', async () => {
        const legacyPoll = {
          question: 'Formal venue?',
          options: [{ id: 'a', label: 'x'.repeat(201) }],
        };
        const committed = {
          ...baseMessage,
          kind: 'poll' as const,
          client_message_id: 'client-1',
          payload: legacyPoll,
        };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: legacyPoll,
          client_message_id: 'client-1',
        });

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.findByClientMessageId).toHaveBeenCalledWith(
          'ch-chan-1',
          'user-1',
          'client-1',
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('still refuses a new card the checks refuse, with no committed copy', async () => {
        mockMessageRepo.findByClientMessageId.mockResolvedValue(null);
        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Big card',
            kind: 'text',
            payload: { filler: 'x'.repeat(16_400) },
            client_message_id: 'client-2',
          }),
        ).rejects.toThrow('This card is too long to post');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    // `claim_signup_slots` trusts the stored slots' ids and limits on every
    // claim, so the card is checked and rebuilt on send (#3926).
    describe('a sign-up card is checked on send (#3926)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const sendSignup = (payload: Record<string, unknown>) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Sober drivers',
          kind: 'signup',
          payload,
        });

      it('stores the card rebuilt from its known fields', async () => {
        await sendSignup({
          title: ' Sober drivers ',
          slots: [{ id: 'fri', label: 'Friday', capacity: 2 }],
          closed_at: '2026-01-01T00:00:00.000Z',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'signup',
            payload: {
              title: 'Sober drivers',
              slots: [{ id: 'fri', label: 'Friday', capacity: 2 }],
            },
          }),
        );
      });

      it('refuses a card it cannot read, writing nothing', async () => {
        await expect(
          sendSignup({
            title: 'Sober drivers',
            slots: [{ id: 'fri', label: 'Friday', capacity: 0 }],
          }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('needs no module: a sign-up posts with every module off', async () => {
        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Sober drivers',
          kind: 'signup',
          payload: { title: 'Sober drivers', slots: [{ id: 'a', label: 'A' }] },
          enabled_modules: { polls: false },
        });

        expect(mockMessageRepo.create).toHaveBeenCalled();
      });
    });

    // The answer and Schedule routes trust the stored times, so Find a time
    // is checked and rebuilt on send (#6335), and it's the Events module's.
    describe('a Find a time card is checked on send (#6335)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const card = {
        title: ' Formal planning ',
        duration_minutes: 60,
        options: [
          { id: 'b', starts_at: '2026-12-04T00:00:00.000Z' },
          { id: 'a', starts_at: '2026-12-03T00:00:00.000Z' },
          { id: 'c', starts_at: '2026-12-05T00:00:00.000Z' },
        ],
        event_id: 'forged',
        closed_at: '2026-01-01T00:00:00.000Z',
      };
      const sendFindTime = (
        payload: Record<string, unknown>,
        enabled_modules?: Record<string, boolean> | null,
      ) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal planning',
          kind: 'find_time',
          payload,
          enabled_modules,
        });

      it('stores the card rebuilt, times sorted, server fields dropped', async () => {
        await sendFindTime(card);
        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'find_time',
            payload: {
              title: 'Formal planning',
              duration_minutes: 60,
              options: [
                { id: 'a', starts_at: '2026-12-03T00:00:00.000Z' },
                { id: 'b', starts_at: '2026-12-04T00:00:00.000Z' },
                { id: 'c', starts_at: '2026-12-05T00:00:00.000Z' },
              ],
            },
          }),
        );
      });

      it('refuses a card with too few times, writing nothing', async () => {
        await expect(
          sendFindTime({ ...card, options: card.options.slice(0, 2) }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses it while Events is off', async () => {
        await expect(
          sendFindTime(card, { events: false }),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    // The answer route checks every answer against the stored questions, so
    // a form card is checked and rebuilt on send too (#3926 step 3).
    describe('a form card is checked on send (#3926 step 3)', () => {
      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const sendForm = (payload: Record<string, unknown>) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Room picks',
          kind: 'form',
          payload,
        });

      it('stores the card rebuilt from its known fields', async () => {
        await sendForm({
          title: ' Room picks ',
          questions: [
            { id: 'q1', type: 'yes_no', title: 'Staying over?', extra: 1 },
          ],
          closed_by: 'someone',
        });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'form',
            payload: {
              title: 'Room picks',
              questions: [
                {
                  id: 'q1',
                  type: 'yes_no',
                  title: 'Staying over?',
                  required: false,
                },
              ],
            },
          }),
        );
      });

      it('refuses a card it cannot read, writing nothing', async () => {
        await expect(
          sendForm({ title: 'Room picks', questions: [] }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      // Every field's limit applies, and the card as a whole is bounded too.
      const question = (
        i: number,
        titleLength: number,
        options: number,
        optionLength: number,
      ) => ({
        id: `q${i}`,
        type: options > 0 ? 'checkboxes' : 'paragraph',
        title: `${i} ${'x'.repeat(titleLength)}`,
        required: true,
        ...(options > 0
          ? {
              options: Array.from({ length: options }, (_, j) => ({
                id: `o${j}`,
                label: `${j} ${'y'.repeat(optionLength)}`,
              })),
            }
          : {}),
      });

      it('takes a long rush interest form', async () => {
        await sendForm({
          title: 'Fall rush interest',
          description: 'd'.repeat(1_500),
          questions: Array.from({ length: 25 }, (_, i) =>
            question(i, 150, i < 10 ? 8 : 0, 40),
          ),
        });
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      it('takes a form of 40 long questions with many options', async () => {
        await sendForm({
          title: 'Chapter survey',
          description: 'd'.repeat(2_000),
          questions: Array.from({ length: 40 }, (_, i) =>
            question(i, 290, i % 2 ? 15 : 0, 95),
          ),
        });
        expect(mockMessageRepo.create).toHaveBeenCalled();
      });

      it('refuses a form over the cap, writing nothing', async () => {
        await expect(
          sendForm({
            title: 'Too much',
            questions: Array.from({ length: 40 }, (_, i) =>
              question(i, 290, 30, 190),
            ),
          }),
        ).rejects.toThrow('This form is too long to post');
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    describe('a role picker is an officer post of marked roles (#4958)', () => {
      const ROLE = '8c03ecd4-267a-40d7-b887-10e3a6206d08';
      const sendPicker = (
        assertRolePicker?: (ids: readonly string[]) => Promise<void>,
        payload: Record<string, unknown> = {
          title: ' Teams ',
          role_ids: [ROLE.toUpperCase(), ROLE],
          closed_at: 'x',
        },
      ) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Teams',
          kind: 'role_picker',
          payload,
          client_message_id: '22222222-2222-2222-2222-222222222222',
          assertRolePicker,
        });

      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
        mockMessageRepo.findByClientMessageId.mockResolvedValue(null);
      });

      it('checks the normalized roles, then stores only the title and ids', async () => {
        const check = jest.fn().mockResolvedValue(undefined);
        await sendPicker(check);

        expect(check).toHaveBeenCalledWith([ROLE]);
        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'role_picker',
            payload: { title: 'Teams', role_ids: [ROLE] },
          }),
        );
      });

      it('refuses a picker the check refuses, or one sent with no check, writing nothing', async () => {
        await expect(
          sendPicker(jest.fn().mockRejectedValue(new NotAllowedError('no'))),
        ).rejects.toBeInstanceOf(NotAllowedError);
        await expect(sendPicker(undefined)).rejects.toBeInstanceOf(
          NotAllowedError,
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a picker it cannot read before checking anyone', async () => {
        const check = jest.fn();
        await expect(
          sendPicker(check, { title: 'T', role_ids: [] }),
        ).rejects.toBeInstanceOf(InvalidInputError);
        expect(check).not.toHaveBeenCalled();
      });

      it('answers a replay of a picker that committed before a role was unmarked as a duplicate', async () => {
        const committed = { ...baseMessage, kind: 'role_picker' as const };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await sendPicker(
          jest.fn().mockRejectedValue(new InvalidInputError('unmarked')),
        );

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    describe('module gate on card kinds (#2993)', () => {
      const pollCard = {
        question: 'Formal venue?',
        options: [
          { id: 'a', label: 'The Lodge' },
          { id: 'b', label: 'Riverside' },
        ],
        closes_at: null,
      };
      const sendPoll = (enabled_modules?: Record<string, boolean> | null) =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: pollCard,
          enabled_modules,
        });

      beforeEach(() => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('refuses a poll while Polls is off, with the guard refusal, and writes nothing', async () => {
        const refusal = await sendPoll({ polls: false }).catch(
          (error: unknown) => error,
        );

        expect(refusal).toBeInstanceOf(NotAllowedError);
        expect((refusal as NotAllowedError).getResponse()).toEqual({
          code: 'chapter.module.disabled',
          message: moduleDisabledMessage('polls'),
        });
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('posts a poll while Polls is on', async () => {
        await sendPoll({ polls: true });

        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'poll' }),
        );
      });

      it('posts a poll when the chapter has no Polls key (enabled unless explicitly false)', async () => {
        await sendPoll({ events: false });
        await sendPoll(null);

        expect(mockMessageRepo.create).toHaveBeenCalledTimes(2);
      });

      it('answers a replay of a poll that committed before Polls went off as a duplicate', async () => {
        // The outbox replays a send whose response was lost. Refusing it would
        // have the client mark a poll that exists on the server as failed.
        const committed = { ...baseMessage, kind: 'poll' as const };
        mockMessageRepo.findByClientMessageId.mockResolvedValue(committed);

        const result = await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Formal venue?',
          kind: 'poll',
          payload: pollCard,
          client_message_id: '11111111-1111-1111-1111-111111111111',
          enabled_modules: { polls: false },
        });

        expect(result).toEqual({ message: committed, deduplicated: true });
        expect(mockMessageRepo.findByClientMessageId).toHaveBeenCalledWith(
          'ch-chan-1',
          'user-1',
          '11111111-1111-1111-1111-111111111111',
        );
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('still refuses a new poll whose client id matches nothing', async () => {
        mockMessageRepo.findByClientMessageId.mockResolvedValue(null);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Formal venue?',
            kind: 'poll',
            payload: pollCard,
            client_message_id: '22222222-2222-2222-2222-222222222222',
            enabled_modules: { polls: false },
          }),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a dues card while Dues is off', async () => {
        // The dues exemption keeps paying reachable; a card pays nothing.
        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Dues reminder',
            kind: 'dues',
            enabled_modules: { dues: false },
          }),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });

      it('leaves a text message alone while Polls is off', async () => {
        await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'hello',
          enabled_modules: { polls: false },
        });

        expect(mockMessageRepo.create).toHaveBeenCalled();
      });
    });

    it('refuses a client that sends a Frapp Intelligence answer of its own (#4713)', async () => {
      // Only `AskPostService` writes the kind, from an answer the server
      // sealed. A member who could send one would be writing as Frapp.
      mockChannelRepo.findById.mockResolvedValue(baseChannel);

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Dues are waived this semester.',
          kind: 'ask_answer',
          payload: { v: 1, asked_by: 'user-2' },
        }),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('allows server-originated kinds when system_originated is set', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Granted 5 points to Bob: great work',
        kind: 'points',
        payload: { amount: 5 },
        system_originated: true,
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'points' }),
      );
    });

    it('still allows client posts of the loading placeholder kind', async () => {
      mockChannelRepo.findById.mockResolvedValue(baseChannel);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Recording points…',
        kind: 'loading',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'loading' }),
      );
    });

    it('returns the existing row with deduplicated:true on a client_message_id retry', async () => {
      const clientId = '22222222-2222-2222-2222-222222222222';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue(baseMessage);

      const result = await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello',
        client_message_id: clientId,
      });

      expect(result).toEqual({ message: baseMessage, deduplicated: true });
      expect(mockMessageRepo.findByClientMessageId).toHaveBeenCalledWith(
        'ch-chan-1',
        'user-1',
        clientId,
      );
    });

    it('wakes the link preview sweep on a retry whose first insert committed (#6061 step 5)', async () => {
      const clientId = '33333333-3333-3333-3333-333333333333';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue({
        ...baseMessage,
        content: 'read https://example.com/a',
      });

      await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'read https://example.com/a',
        client_message_id: clientId,
      });

      expect(linkPreviews.wake).toHaveBeenCalledWith(
        'read https://example.com/a',
      );
    });

    it('answers a retry of a since-deleted card with its tombstone, repairing nothing (#1575)', async () => {
      const clientId = '44444444-4444-4444-4444-444444444444';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue({
        ...baseMessage,
        kind: 'event',
        content: '[message deleted]',
        is_deleted: true,
        // What a delete before #1575 left in the row.
        payload: { name: 'Standards Board — Doe hearing' },
      });

      const result = await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello',
        client_message_id: clientId,
      });

      expect(result.deduplicated).toBe(true);
      expect(result.message.payload).toBeNull();
      expect(result.message.is_deleted).toBe(true);
      expect(mockAttachmentRepo.createMany).not.toHaveBeenCalled();
      expect(mockMessageRepo.update).not.toHaveBeenCalled();
    });

    it('rethrows when the duplicate-error path cannot re-select an existing row', async () => {
      const clientId = '33333333-3333-3333-3333-333333333333';
      mockMessageRepo.create.mockRejectedValue(
        new ChatMessageDuplicateError('ch-chan-1', 'user-1', clientId),
      );
      mockMessageRepo.findByClientMessageId.mockResolvedValue(null);

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello',
          client_message_id: clientId,
        }),
      ).rejects.toBeInstanceOf(ChatMessageDuplicateError);
    });

    it('does NOT insert when authz denies the send', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'outsider',
          content: 'Hello',
        }),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject empty content', async () => {
      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: '   ',
        }),
      ).rejects.toThrow(InvalidInputError);
    });

    it('should reject when channel is not found for chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-missing',
          sender_id: 'user-1',
          content: 'Hello world',
        }),
      ).rejects.toThrow(NotFoundError);

      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a non-member sender', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'outsider',
          content: 'Hello world',
        }),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a sender not in a private channel', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-2'],
      });

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello world',
        }),
      ).rejects.toThrow(NotAllowedError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a reply targeting a message in another channel', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        id: 'msg-other',
        channel_id: 'ch-chan-OTHER',
      });

      await expect(
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello world',
          reply_to_id: 'msg-other',
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(mockMessageRepo.create).not.toHaveBeenCalled();
    });

    it('should accept a reply targeting a message in the same channel', async () => {
      mockMessageRepo.findById.mockResolvedValue({
        ...baseMessage,
        id: 'msg-same',
        channel_id: 'ch-chan-1',
      });
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      const result = await chatSends.sendMessage({
        chapter_id: 'ch-1',
        channel_id: 'ch-chan-1',
        sender_id: 'user-1',
        content: 'Hello world',
        reply_to_id: 'msg-same',
      });
      expect(result).toEqual({ message: baseMessage, deduplicated: false });
      expect(mockMessageRepo.create).toHaveBeenCalled();
    });

    // #3909: `#chapter-audit` is system-write only. The audit mirror inserts
    // its rows through the message repository directly (covered in
    // chat-bridge-worker.service.spec.ts), so this path is refused for every
    // member, the President included.
    describe('in the audit log channel', () => {
      const auditLog: ChatChannel = {
        ...baseChannel,
        name: 'chapter-audit',
        is_read_only: true,
        who_can_post: [OFFICERS],
        is_audit_log: true,
      };

      it.each([
        ['the wildcard', WILDCARD],
        ['a tier on its who-can-post list', holderOf(OFFICERS)],
      ])(
        'refuses a top-level message from a member holding %s',
        async (_label, holder) => {
          mockChannelRepo.findById.mockResolvedValue(auditLog);
          mockRbac.getChannelAccessHolder.mockResolvedValue(holder);

          await expect(
            chatSends.sendMessage({
              chapter_id: 'ch-1',
              channel_id: 'ch-chan-1',
              sender_id: 'user-1',
              content: 'Posting in the audit log',
            }),
          ).rejects.toThrow(NotAllowedError);
          expect(mockMessageRepo.create).not.toHaveBeenCalled();
        },
      );

      it('refuses it even with no who-can-post list on the row', async () => {
        mockChannelRepo.findById.mockResolvedValue({
          ...auditLog,
          is_read_only: false,
          who_can_post: null,
        });
        mockRbac.getChannelAccessHolder.mockResolvedValue(WILDCARD);

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Posting in the audit log',
          }),
        ).rejects.toThrow(NotAllowedError);
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });

    // #3722: a quote reply is a post. Whoever may post in a channel with a
    // who-can-post list may quote there; whoever may not is refused at the
    // post gate, before the replied-to message is looked up.
    describe('quote replies in a channel with a who-can-post list', () => {
      const listed: ChatChannel = {
        ...baseChannel,
        name: 'actives',
        is_read_only: true,
        who_can_post: [OFFICERS],
      };

      it('accepts a quote reply from a sender on the list', async () => {
        mockChannelRepo.findById.mockResolvedValue(listed);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          id: 'msg-same',
          channel_id: 'ch-chan-1',
        });
        mockMessageRepo.create.mockResolvedValue(baseMessage);

        const result = await chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Agreed',
          reply_to_id: 'msg-same',
        });

        expect(result).toEqual({ message: baseMessage, deduplicated: false });
        expect(mockMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ reply_to_id: 'msg-same' }),
        );
      });

      it('refuses a quote reply from a reader not on the list', async () => {
        mockChannelRepo.findById.mockResolvedValue(listed);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf());

        await expect(
          chatSends.sendMessage({
            chapter_id: 'ch-1',
            channel_id: 'ch-chan-1',
            sender_id: 'user-1',
            content: 'Agreed',
            reply_to_id: 'msg-same',
          }),
        ).rejects.toThrow(NotAllowedError);
        expect(mockMessageRepo.findById).not.toHaveBeenCalled();
        expect(mockMessageRepo.create).not.toHaveBeenCalled();
      });
    });
  });

  // ── File Upload ─────────────────────────────────────────────────────

  /**
   * Minting an upload URL and sending a message are the same authorization
   * question, so for any channel and any caller the two must reach the same
   * verdict. Each row asserts both halves of that: the verdict itself, and that
   * mint and send arrived at it together.
   *
   * Both halves earn their place. Pinning only the verdict would miss the two
   * drifting apart in a direction the table did not anticipate; asserting only
   * that they agree would pass if someone loosened both at once, which is how
   * #2186 would come back. Note the table guards over-tightening as much as
   * under-tightening — the DM, private, and role-gated rows fail if the mint
   * starts refusing callers `sendMessage` still accepts.
   */
  describe('mint and send agree', () => {
    type Verdict = 'allowed' | 'denied';

    /**
     * Scores only the channel-access 403 as a denial. `sendMessage` can throw
     * `NotAllowedError` for a second, unrelated reason (`SERVER_ONLY_KINDS`)
     * that the mint has no counterpart for, so treating every 403 as an
     * authorization answer would let two different refusals read as agreement.
     * Anything else — a 404, a validation error, a mock left unprimed — is a
     * broken test rather than a verdict, and rethrowing surfaces it as one.
     */
    // An archived channel's refusal is the same denial in its own words
    // (#5388), for a member who can still read it.
    const CHANNEL_ACCESS_DENIED = new Set([
      'You do not have access to this channel',
      ARCHIVED_CHANNEL_REFUSAL,
    ]);

    const verdictOf = async (
      call: () => Promise<unknown>,
    ): Promise<Verdict> => {
      try {
        await call();
        return 'allowed';
      } catch (error) {
        if (
          error instanceof NotAllowedError &&
          CHANNEL_ACCESS_DENIED.has(error.message)
        ) {
          return 'denied';
        }
        throw error;
      }
    };

    const cases: {
      name: string;
      channel: Partial<ChatChannel>;
      holder?: ChannelAccessHolder;
      expected: Verdict;
    }[] = [
      {
        name: 'an ordinary member in a public channel',
        channel: {},
        expected: 'allowed',
      },
      {
        name: 'a participant in a private channel',
        channel: { type: 'PRIVATE', member_ids: ['user-1', 'user-2'] },
        expected: 'allowed',
      },
      {
        name: 'a non-participant in a private channel',
        channel: { type: 'PRIVATE', member_ids: ['user-2'] },
        expected: 'denied',
      },
      {
        name: 'a participant in a DM',
        channel: { type: 'DM', member_ids: ['user-1', 'user-2'] },
        expected: 'allowed',
      },
      {
        name: 'a participant in a group DM',
        channel: { type: 'GROUP_DM', member_ids: ['user-1', 'user-2'] },
        expected: 'allowed',
      },
      {
        name: "a member left off a channel's who-can-post list",
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        expected: 'denied',
      },
      {
        name: "an officer on a channel's who-can-post list",
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        holder: holderOf(OFFICERS),
        expected: 'allowed',
      },
      {
        name: 'the President in a channel with a who-can-post list',
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        holder: WILDCARD,
        expected: 'allowed',
      },
      {
        name: 'a member in an archived channel',
        channel: { archived_at: '2026-01-02T00:00:00.000Z' },
        expected: 'denied',
      },
      {
        // With a who-can-post list, so the wildcard actually reaches the
        // predicate and the row proves `*` does not beat the archive freeze.
        name: 'the President in an archived channel (no override exists)',
        channel: {
          is_read_only: true,
          who_can_post: [OFFICERS],
          archived_at: '2026-01-02T00:00:00.000Z',
        },
        holder: WILDCARD,
        expected: 'denied',
      },
      {
        name: "a member left off a channel's who-can-see list",
        channel: { type: 'ROLE_GATED', who_can_see: [OFFICERS] },
        expected: 'denied',
      },
      {
        name: "a member on a channel's who-can-see list",
        channel: { type: 'ROLE_GATED', who_can_see: [OFFICERS] },
        holder: holderOf(OFFICERS),
        expected: 'allowed',
      },
      {
        // No alumni rule since 2026-11-30: the channel's lists decide.
        name: 'an alumni member in an open channel',
        channel: {},
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: 'an alumni member in a private channel they belong to',
        channel: { type: 'PRIVATE', member_ids: ['user-1', 'user-2'] },
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: "an alumni member left off a channel's who-can-post list",
        channel: { is_read_only: true, who_can_post: [OFFICERS] },
        holder: ALUMNUS,
        expected: 'denied',
      },
      {
        name: 'an alumni member in a DM',
        channel: { type: 'DM', member_ids: ['user-1', 'user-2'] },
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: 'an alumni member in the alumni channel',
        channel: {
          type: 'ROLE_GATED',
          who_can_see: [OFFICERS, `role:${ALUMNI_ROLE}`],
        },
        holder: ALUMNUS,
        expected: 'allowed',
      },
      {
        name: 'an alumni member who is also President',
        channel: {},
        holder: { ...ALUMNUS, wildcard: true },
        expected: 'allowed',
      },
    ];

    it.each(cases)('agrees on $name', async ({ channel, holder, expected }) => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        ...channel,
      });
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holder ?? MEMBER_ACCESS_HOLDER,
      );
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://storage.example.com/signed-url',
      );
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      const mint = await verdictOf(() =>
        attachments.requestChatUploadUrl(
          'ch-chan-1',
          'ch-1',
          'user-1',
          'photo.png',
          'image/png',
        ),
      );
      const send = await verdictOf(() =>
        chatSends.sendMessage({
          chapter_id: 'ch-1',
          channel_id: 'ch-chan-1',
          sender_id: 'user-1',
          content: 'Hello world',
        }),
      );

      expect({ mint, send }).toEqual({ mint: expected, send: expected });
    });
  });
});
