import { SupabasePhotoAlbumRepository } from './supabase-photo-album.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `photo_albums` and `photo_album_photos` (#6263). Both
 * chapters have an album called "Formal", and twin photo rows that name the
 * same album id, path and attachment, so only a chapter filter tells them
 * apart. The reads that decide what a member sees are RPCs; their
 * visibility rule is SQL, driven against seeded rows by the PGlite tier
 * `scripts/pglite/tiers/photo-albums.mjs`, and here only their chapter
 * argument is.
 */

const ALBUM_A = '0a000000-0000-4000-8000-000000000630';
const ALBUM_B = '0b000000-0000-4000-8000-000000000630';
const UPLOAD_A = '0a000000-0000-4000-8000-000000000631';
const UPLOAD_B = '0b000000-0000-4000-8000-000000000631';
const PULLED_A = '0a000000-0000-4000-8000-000000000632';
const PULLED_B = '0b000000-0000-4000-8000-000000000632';
const ATTACHMENT_A = '0a000000-0000-4000-8000-000000000633';
const ATTACHMENT_B = '0b000000-0000-4000-8000-000000000633';
const CHANNEL_A = '0a000000-0000-4000-8000-000000000634';
const CHANNEL_B = '0b000000-0000-4000-8000-000000000634';
const LINKED_CHANNEL = '0c000000-0000-4000-8000-000000000635';

const album = (id: string) => ({
  id,
  title: 'Formal',
  cover_photo_id: null,
  created_by: USER_SHARED,
  // Twins name the same channel, so only the chapter filter tells them apart.
  channel_id: LINKED_CHANNEL,
  follows_channel: true,
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
});

const upload = (id: string, albumId: string) => ({
  id,
  album_id: albumId,
  added_by: USER_SHARED,
  storage_path: 'photos/formal.jpg',
  preview_storage_path: null,
  chat_attachment_id: null,
  width: null,
  height: null,
  thumbhash: null,
  created_at: '2026-11-01T00:00:00.000Z',
});

const pulled = (id: string, albumId: string, attachmentId: string) => ({
  ...upload(id, albumId),
  storage_path: null,
  chat_attachment_id: attachmentId,
});

const attachment = (id: string, channelId: string, chapterId: string) => ({
  id,
  message_id: `${id}-message`,
  channel_id: channelId,
  content_type: 'image/jpeg',
  external_url: null,
  chat_channels: {
    chapter_id: chapterId,
    type: 'PUBLIC',
    who_can_see: null,
    is_audit_log: false,
  },
  chat_messages: { is_deleted: false },
});

const channel = (id: string) => ({
  id,
  name: 'general',
  type: 'PUBLIC',
  who_can_see: null,
  is_audit_log: false,
});

const seed = () => ({
  photo_albums: [inA(album(ALBUM_A)), inB(album(ALBUM_B))],
  photo_album_photos: [
    inA(upload(UPLOAD_A, ALBUM_B)),
    inB(upload(UPLOAD_B, ALBUM_B)),
    inA(pulled(PULLED_A, ALBUM_B, ATTACHMENT_B)),
    inB(pulled(PULLED_B, ALBUM_B, ATTACHMENT_B)),
  ],
  chat_channels: [
    inA(channel(CHANNEL_A)),
    inB(channel(CHANNEL_B)),
    // Channels not open to the whole chapter, which "From a channel" must
    // never list: a private one, one limited to a role, and the audit log.
    ...[
      { id: 'private', type: 'PRIVATE' },
      { id: 'gated', type: 'ROLE_GATED', who_can_see: ['role:r1'] },
      { id: 'audit', is_audit_log: true },
    ].flatMap((closed) =>
      [inA, inB].map((inChapter, i) =>
        inChapter({
          ...channel(`${closed.id}-${i}`),
          ...closed,
          id: `${closed.id}-${i}`,
        }),
      ),
    ),
  ],
  chat_message_attachments: [
    attachment(ATTACHMENT_A, CHANNEL_A, CHAPTER_A),
    attachment(ATTACHMENT_B, CHANNEL_B, CHAPTER_B),
  ],
});

describe('SupabasePhotoAlbumRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabasePhotoAlbumRepository;

  const build = (rpc?: Record<string, { data?: unknown; error?: unknown }>) => {
    harness = createTenantHarness({
      tables: seed(),
      untenantedTables: ['chat_message_attachments'],
      parentTenant: {
        chat_message_attachments: {
          column: 'channel_id',
          table: 'chat_channels',
        },
      },
      rpc,
    });
    repo = new SupabasePhotoAlbumRepository(harness.client);
  };

  beforeEach(() => build());

  it("findById misses another chapter's album", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(ALBUM_A, CHAPTER_B),
    );

    expect(found).toBeNull();
  });

  it('create writes the album into the caller chapter', async () => {
    const created = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.create({
        chapter_id: CHAPTER_B,
        title: 'Spring retreat',
        created_by: USER_SHARED,
      }),
    );

    expect(created.chapter_id).toBe(CHAPTER_B);
  });

  it("update leaves another chapter's album alone", async () => {
    const updated = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.update(ALBUM_A, CHAPTER_B, { title: 'Renamed' }),
    );

    expect(updated).toBeNull();
    expect(
      harness.rows('photo_albums').find((r) => r.id === ALBUM_A)?.title,
    ).toBe('Formal');
  });

  it("delete leaves another chapter's album alone and names only the caller's uploads", async () => {
    const uploads = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.delete(ALBUM_B, CHAPTER_B),
    );

    expect(uploads).toEqual([
      { storage_path: 'photos/formal.jpg', preview_storage_path: null },
    ]);
    expect(harness.rows('photo_albums').map((r) => r.id)).toEqual([ALBUM_A]);
  });

  it("countPhotos counts only the caller chapter's rows", async () => {
    const count = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.countPhotos(CHAPTER_B, ALBUM_B),
    );

    expect(count).toBe(2);
  });

  it("findPulledAttachmentIds reads only the caller chapter's album", async () => {
    const ids = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findPulledAttachmentIds(CHAPTER_B, ALBUM_B, [ATTACHMENT_B]),
    );

    expect(ids).toEqual([ATTACHMENT_B]);
  });

  it('insertPhotos writes rows into the caller chapter', async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.insertPhotos(CHAPTER_B, ALBUM_B, USER_SHARED, [
        {
          storage_path: 'photos/new.jpg',
          preview_storage_path: null,
          width: 4,
          height: 3,
          thumbhash: null,
        },
      ]),
    );

    expect(rows).not.toBe('duplicate');
    expect(
      harness
        .rows('photo_album_photos')
        .filter((r) => r.storage_path === 'photos/new.jpg')
        .map((r) => r.chapter_id),
    ).toEqual([CHAPTER_B]);
  });

  it("deletePhoto leaves another chapter's photo alone", async () => {
    const removed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.deletePhoto(CHAPTER_B, ALBUM_B, UPLOAD_A),
    );

    expect(removed).toBeNull();
    expect(harness.rows('photo_album_photos').map((r) => r.id)).toContain(
      UPLOAD_A,
    );
  });

  it("findPullableAttachments returns only the caller chapter's attachments", async () => {
    const rows = await repo.findPullableAttachments(CHAPTER_B, [
      ATTACHMENT_A,
      ATTACHMENT_B,
    ]);

    expect(rows.map((r) => r.id)).toEqual([ATTACHMENT_B]);
    expect(
      harness.ops[0].filters.map((f) => [f.column, f.value]),
    ).toContainEqual(['chat_channels.chapter_id', CHAPTER_B]);
  });

  it("findOpenChannels lists only the caller chapter's channels", async () => {
    const channels = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findOpenChannels(CHAPTER_B),
    );

    // Only the open one: a private, role-gated or audit-log channel is left out.
    expect(channels.map((c) => c.id)).toEqual([CHANNEL_B]);
  });

  it("findChannel misses another chapter's channel", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannel(CHAPTER_B, CHANNEL_A),
    );

    expect(found).toBeNull();
  });

  it('the visibility reads pass the chapter to their RPCs', async () => {
    build({
      photo_album_summaries: { data: [] },
      visible_photo_album_photos: { data: [] },
      channel_photo_attachments: { data: [] },
    });

    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.listSummaries(CHAPTER_B, [USER_SHARED], [CHANNEL_B]),
    );
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findVisiblePhotos(CHAPTER_B, ALBUM_B, [], [CHANNEL_B]),
    );
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannelPhotos(
        CHAPTER_B,
        CHANNEL_B,
        { created_at: '2026-11-01T00:00:00.000Z', id: ATTACHMENT_B },
        60,
        [],
      ),
    );

    expect(harness.rpcCalls.map((call) => call.args.p_chapter_id)).toEqual([
      CHAPTER_B,
      CHAPTER_B,
      CHAPTER_B,
    ]);
    expect(harness.rpcCalls[0].args.p_hidden_user_ids).toEqual([USER_SHARED]);
    // The linked channels the reader may read (#6438, #6439 A).
    expect(harness.rpcCalls[0].args.p_readable_channel_ids).toEqual([
      CHANNEL_B,
    ]);
    expect(harness.rpcCalls[1].args.p_readable_channel_ids).toEqual([
      CHANNEL_B,
    ]);
    expect(harness.rpcCalls[2].args).toMatchObject({
      p_before: '2026-11-01T00:00:00.000Z',
      p_before_id: ATTACHMENT_B,
    });
  });

  it("findChannelAlbum reads only the caller chapter's album for the channel (#6438)", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannelAlbum(CHAPTER_B, LINKED_CHANNEL),
    );
    expect(found?.id).toBe(ALBUM_B);
  });

  it("findLinkedChannelIds reads only the caller chapter's linked channels (#6438)", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findLinkedChannelIds(CHAPTER_B),
    );
    // One album in B links LINKED_CHANNEL; A's twin would make it two.
    expect(found).toEqual([LINKED_CHANNEL]);
  });

  it('setChannelAlbum passes the chapter, and reads a refusal as closed (#6438)', async () => {
    build({ set_channel_photo_album: { data: ALBUM_B } });
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.setChannelAlbum(
          CHAPTER_B,
          CHANNEL_B,
          true,
          'general',
          USER_SHARED,
        ),
      ),
    ).resolves.toBe('set');
    expect(harness.rpcCalls[0].args).toEqual({
      p_chapter_id: CHAPTER_B,
      p_channel_id: CHANNEL_B,
      p_follow: true,
      p_title: 'general',
      p_user_id: USER_SHARED,
    });

    build({
      set_channel_photo_album: {
        error: { code: '42501', message: 'not open' },
      },
    });
    await expect(
      repo.setChannelAlbum(CHAPTER_B, CHANNEL_B, true, 'general', USER_SHARED),
    ).resolves.toBe('closed');

    build({
      set_channel_photo_album: {
        error: { code: '57014', message: 'timeout' },
      },
    });
    await expect(
      repo.setChannelAlbum(CHAPTER_B, CHANNEL_B, true, 'general', USER_SHARED),
    ).rejects.toThrow();
  });
});
