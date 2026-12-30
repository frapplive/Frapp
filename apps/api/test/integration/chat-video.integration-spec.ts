// Video in chat against a real storage-api and a real database (#3478).
//
// The unit suites prove what `ChatAttachmentService` decides. What only a live
// stack answers is whether Storage agrees: that the `chat` bucket takes a
// video and still refuses what it should, that the token a signed upload link
// carries opens Storage's resumable route for a chat object (the route a
// meeting's recording uses, on another bucket), that a signed forced-download
// URL serves a byte range, which is what a `<video>` element asks for, and
// that Storage reports the size of one object, and its absence, the way the
// stored-file check reads them, and that a signed upload URL cannot replace
// an object once it is there.
//
// The last is the one the bucket change made necessary. The bucket allows
// 100 MB so it can hold a video, so it now stores a 26 MB photo; the spec
// stores one and shows the claim refusing it.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). CI runs it on every API change
// (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { MAX_UPLOAD_BYTES, MAX_VIDEO_UPLOAD_BYTES } from '@repo/validation';
import { ChatAttachmentService } from '../../src/application/services/chat-attachment.service';
import { SupabaseChatMessageAttachmentRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message-attachment.repository';
import { SupabaseChatMessageRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseStorageService } from '../../src/infrastructure/storage/supabase-storage.service';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import {
  createServiceRoleClient,
  describeIntegration,
  readCredentials,
} from './stack';
import { InvalidInputError } from '#domain/errors/domain-error';

const BUCKET = 'chat';

describeIntegration('Chat video against live storage (#3478)', () => {
  let supabase: FrappSupabaseClient;
  let storage: SupabaseStorageService;
  let chat: ChatAttachmentService;
  let supabaseUrl: string;

  const chapterId = randomUUID();
  const authorId = randomUUID();
  const channelId = randomUUID();
  const messageId = randomUUID();
  const stored: string[] = [];

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };

  const base64 = (value: string) => Buffer.from(value).toString('base64');

  /** One resumable upload, whole, as `@repo/hooks`' `uploadResumable` sends it. */
  async function uploadResumable(
    target: { bucket: string; path: string; token: string },
    contentType: string,
    body: Uint8Array<ArrayBuffer>,
    declaredLength = body.length,
  ): Promise<{ created: number; finished?: number }> {
    const headers = { 'Tus-Resumable': '1.0.0', 'x-signature': target.token };
    const created = await fetch(
      `${supabaseUrl}/storage/v1/upload/resumable/sign`,
      {
        method: 'POST',
        headers: {
          ...headers,
          'Upload-Length': String(declaredLength),
          'Upload-Metadata': [
            `bucketName ${base64(target.bucket)}`,
            `objectName ${base64(target.path)}`,
            `contentType ${base64(contentType)}`,
            `cacheControl ${base64('3600')}`,
          ].join(','),
        },
      },
    );
    const location = created.headers.get('Location');
    if (created.status !== 201 || !location) return { created: created.status };
    const finished = await fetch(
      new URL(location, `${supabaseUrl}/storage/v1/upload/resumable/sign`),
      {
        method: 'PATCH',
        headers: {
          ...headers,
          'Upload-Offset': '0',
          'Content-Type': 'application/offset+octet-stream',
        },
        body,
      },
    );
    return { created: created.status, finished: finished.status };
  }

  const mintVideo = (filename: string, contentType: string) =>
    chat.requestChatUploadUrl(
      channelId,
      chapterId,
      authorId,
      filename,
      contentType,
      4096,
      true,
      false,
      42,
    );

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    supabaseUrl = readCredentials()!.url.replace(/\/$/, '');
    storage = new SupabaseStorageService(supabase);
    const unused = {} as never;
    chat = new ChatAttachmentService(
      new SupabaseChatMessageAttachmentRepository(supabase),
      new SupabaseChatMessageRepository(supabase),
      storage,
      unused,
      // The mint authorizes as a post; who may post is the unit suites' to prove.
      {
        assertChannelAccess: async () => ({
          id: channelId,
          chapter_id: chapterId,
        }),
      } as never,
      unused,
      unused,
      unused,
    );

    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert({
          id: chapterId,
          name: `video-${chapterId.slice(0, 8)}`,
          university: 'Integration Test University',
        } as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert({
          id: authorId,
          supabase_auth_id: randomUUID(),
          email: `video-${authorId}@example.test`,
          display_name: 'Video',
        } as never)
      ).error,
    );
    assertOk(
      'chat_channels',
      (
        await supabase.from('chat_channels').insert({
          id: channelId,
          chapter_id: chapterId,
          name: 'video',
          type: 'PUBLIC',
        } as never)
      ).error,
    );
    assertOk(
      'chat_messages',
      (
        await supabase.from('chat_messages').insert({
          id: messageId,
          channel_id: channelId,
          sender_id: authorId,
          content: '',
          type: 'TEXT',
          is_deleted: false,
        } as never)
      ).error,
    );
  });

  afterAll(async () => {
    if (!supabase) return;
    await storage.deleteFiles(BUCKET, stored).catch(() => undefined);
    await supabase.from('chat_messages').delete().eq('id', messageId);
    await supabase.from('chat_channels').delete().eq('id', channelId);
    await supabase.from('users').delete().eq('id', authorId);
    await supabase.from('chapters').delete().eq('id', chapterId);
  });

  it('keeps the bucket private, at 100 MB, with the three video types', async () => {
    const { data, error } = await supabase.storage.getBucket(BUCKET);
    if (error) throw error;

    expect(data.public).toBe(false);
    expect(data.file_size_limit).toBe(MAX_VIDEO_UPLOAD_BYTES);
    expect(data.allowed_mime_types).toEqual(
      expect.arrayContaining(['video/mp4', 'video/quicktime', 'video/webm']),
    );
    expect(data.allowed_mime_types).toHaveLength(16);
  });

  it.each([
    ['clip.mp4', 'video/mp4'],
    ['clip.mov', 'video/quicktime'],
    ['clip.webm', 'video/webm'],
  ])(
    'uploads %s over the resumable route, then serves a byte range of it',
    async (filename, contentType) => {
      const body = new Uint8Array(4096).map((_, i) => i % 251);
      const ticket = await mintVideo(filename, contentType);
      stored.push(ticket.storagePath);

      expect(
        await uploadResumable(ticket.resumable!, contentType, body),
      ).toEqual({ created: 201, finished: 204 });

      // What the stored-file check reads, and what it reads for a path
      // nothing was uploaded to.
      expect(await storage.statObject(BUCKET, ticket.storagePath)).toEqual({
        sizeBytes: 4096,
      });
      expect(
        await storage.statObject(BUCKET, `${ticket.storagePath}.missing`),
      ).toBeNull();

      // What a reader is handed: a forced download, which a media element
      // plays anyway, asking for ranges as it seeks.
      const urls = await storage.getSignedDownloadUrls(
        BUCKET,
        [ticket.storagePath],
        60,
        true,
      );
      const ranged = await fetch(urls[ticket.storagePath], {
        headers: { Range: 'bytes=100-199' },
      });
      expect(ranged.status).toBe(206);
      expect(ranged.headers.get('content-type')).toBe(contentType);
      expect(ranged.headers.get('content-disposition')).toContain('attachment');
      expect(new Uint8Array(await ranged.arrayBuffer())).toEqual(
        body.slice(100, 200),
      );
    },
  );

  it('takes the first-frame image beside the video, on the plain signed upload', async () => {
    const ticket = await mintVideo('framed.mp4', 'video/mp4');
    const previewUrl =
      'previewSignedUrl' in ticket ? ticket.previewSignedUrl : undefined;
    const previewPath =
      'previewStoragePath' in ticket ? ticket.previewStoragePath : undefined;
    if (!previewUrl || !previewPath) throw new Error('no preview minted');
    stored.push(previewPath);

    const put = await fetch(previewUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    });

    expect(put.ok).toBe(true);
    const [kept] = await chat.checkStoredFiles(
      chat.validateAttachmentInputs(
        [
          {
            storage_path: ticket.storagePath,
            filename: 'framed.mp4',
            content_type: 'video/mp4',
            preview_storage_path: previewPath,
          },
        ],
        { id: channelId, chapter_id: chapterId },
      ),
    );
    expect(kept.preview_storage_path).toBe(previewPath);
  });

  it('still refuses, at the bucket, a type chat does not take and a file over 100 MB', async () => {
    const ticket = await mintVideo('refused.mp4', 'video/mp4');
    stored.push(ticket.storagePath);
    const body = new Uint8Array(16);

    const wrongType = await uploadResumable(
      ticket.resumable!,
      'video/x-matroska',
      body,
    );
    const tooLarge = await uploadResumable(
      ticket.resumable!,
      'video/mp4',
      body,
      MAX_VIDEO_UPLOAD_BYTES + 1,
    );

    expect(wrongType.finished ?? wrongType.created).not.toBe(204);
    expect(tooLarge.created).toBe(413);
    expect(await storage.downloadFile(BUCKET, ticket.storagePath)).toBeNull();
  });

  it('stores a 26 MB photo, which the bucket now allows, and refuses to send it', async () => {
    const path = `chapters/${chapterId}/chat/${channelId}/${randomUUID()}/huge.png`;
    stored.push(path);
    const signedUrl = await storage.getSignedUploadUrl(
      BUCKET,
      path,
      'image/png',
    );
    const put = await fetch(signedUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: new Uint8Array(MAX_UPLOAD_BYTES + 1024 * 1024),
    });
    expect(put.ok).toBe(true);

    const claim = {
      storage_path: path,
      filename: 'huge.png',
      content_type: 'image/png',
    };
    const [checked] = chat.validateAttachmentInputs([claim], {
      id: channelId,
      chapter_id: chapterId,
    });
    await expect(chat.checkStoredFiles([checked])).rejects.toEqual(
      new InvalidInputError('File exceeds the 25 MB upload limit'),
    );

    // Nor can it be sent before it is uploaded, to be uploaded after.
    const [early] = chat.validateAttachmentInputs(
      [{ ...claim, storage_path: path.replace('huge.png', 'later.png') }],
      { id: channelId, chapter_id: chapterId },
    );
    await expect(chat.checkStoredFiles([early])).rejects.toEqual(
      new InvalidInputError('Attachment has not been uploaded'),
    );
    // And what is there cannot be replaced through the same signed URL.
    const again = await fetch(signedUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: new Uint8Array(8),
    });
    expect(again.ok).toBe(false);

    // Calling it a video does not lift the limit: its key says what it is.
    expect(() =>
      chat.validateAttachmentInputs([{ ...claim, content_type: 'video/mp4' }], {
        id: channelId,
        chapter_id: chapterId,
      }),
    ).toThrow('Attachment is not a video');
  }, 60_000);

  it('stores a video’s length with its row, and the table refuses a length that is not positive', async () => {
    const path = `chapters/${chapterId}/chat/${channelId}/${randomUUID()}/clip.mp4`;
    await chat.persistAttachments(
      messageId,
      channelId,
      chat.validateAttachmentInputs(
        [
          {
            storage_path: path,
            filename: 'clip.mp4',
            content_type: 'video/mp4',
            byte_size: 4096,
            width: 1280,
            height: 720,
            duration_seconds: 42,
          },
        ],
        { id: channelId, chapter_id: chapterId },
      ),
    );

    const { data, error } = await supabase
      .from('chat_message_attachments')
      .select('content_type, width, height, duration_seconds')
      .eq('message_id', messageId);
    if (error) throw error;
    expect(data).toEqual([
      {
        content_type: 'video/mp4',
        width: 1280,
        height: 720,
        duration_seconds: 42,
      },
    ]);

    const refused = await supabase.from('chat_message_attachments').insert({
      message_id: messageId,
      channel_id: channelId,
      bucket: BUCKET,
      storage_path: `${path}.zero`,
      filename: 'zero.mp4',
      content_type: 'video/mp4',
      duration_seconds: 0,
    } as never);
    expect(refused.error?.message).toContain(
      'chat_message_attachments_duration_positive',
    );
  });
});
