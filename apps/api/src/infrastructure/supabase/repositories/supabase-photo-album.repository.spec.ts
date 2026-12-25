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
/** Filled by hand: no channel keeps it. */
const HAND_FILLED_A = '0a000000-0000-4000-8000-000000000636';
const HAND_FILLED_B = '0b000000-0000-4000-8000-000000000636';
const UPLOAD_A = '0a000000-0000-4000-8000-000000000631';
const UPLOAD_B = '0b000000-0000-4000-8000-000000000631';
const PULLED_A = '0a000000-0000-4000-8000-000000000632';
const PULLED_B = '0b000000-0000-4000-8000-000000000632';
const ATTACHMENT_A = '0a000000-0000-4000-8000-000000000633';
const ATTACHMENT_B = '0b000000-0000-4000-8000-000000000633';
const CHANNEL_A = '0a000000-0000-4000-8000-000000000634';
const CHANNEL_B = '0b000000-0000-4000-8000-000000000634';
const LINKED_CHANNEL = '0c000000-0000-4000-8000-000000000635';

const album = (
  id: string,
  // Twins name the same channel, so only the chapter filter tells them apart.
  channelId: string | null = LINKED_CHANNEL,
) => ({
  id,
  title: 'Formal',
  cover_photo_id: null,
  created_by: USER_SHARED,
  channel_id: channelId,
  follows_channel: channelId !== null,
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
    id: channelId,
    name: 'general',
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
  photo_albums: [
    inA(album(ALBUM_A)),
    inB(album(ALBUM_B)),
    inA(album(HAND_FILLED_A, null)),
    inB(album(HAND_FILLED_B, null)),
  ],
  photo_album_photos: [
    inA(upload(UPLOAD_A, ALBUM_B)),
    inB(upload(UPLOAD_B, ALBUM_B)),
    inA(pulled(PULLED_A, ALBUM_B, ATTACHMENT_B)),
    inB(pulled(PULLED_B, ALBUM_B, ATTACHMENT_B)),
  ],
  chat_channels: [
    inA(channel(CHANNEL_A)),
    inB(channel(CHANNEL_B)),
    // Locked channels, which the pick lists for the service to check, and
    // direct conversations, which it never does.
    ...[
      { id: 'gated', type: 'ROLE_GATED', who_can_see: ['role:r1'] },
      { id: 'exec', name: 'exec', type: 'PRIVATE' },
      { id: 'dm', name: 'dm', type: 'DM' },
      { id: 'group-dm', name: 'group', type: 'GROUP_DM' },
    ].flatMap((other) =>
      [inA, inB].map((inChapter, i) =>
        inChapter({
          ...channel(`${other.id}-${i}`),
          ...other,
          id: `${other.id}-${i}`,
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
    expect(harness.rows('photo_albums').map((r) => r.id)).toEqual([
      ALBUM_A,
      HAND_FILLED_A,
      HAND_FILLED_B,
    ]);
  });

  it('delete names every upload of an album longer than one read returns', async () => {
    const paths = ['a', 'b', 'c', 'd', 'e'].map((name) => `photos/${name}.jpg`);
    const long = (id: string, albumId: string) =>
      paths.map((path, i) => ({
        ...upload(`${id.slice(0, -1)}${i}`, albumId),
        storage_path: path,
      }));
    harness = createTenantHarness({
      tables: {
        ...seed(),
        photo_album_photos: [
          ...long(UPLOAD_A, ALBUM_B).map(inA),
          ...long(UPLOAD_B, ALBUM_B).map(inB),
        ],
      },
      untenantedTables: ['chat_message_attachments'],
      parentTenant: {
        chat_message_attachments: {
          column: 'channel_id',
          table: 'chat_channels',
        },
      },
      maxRows: 2,
    });
    repo = new SupabasePhotoAlbumRepository(harness.client);

    const uploads = await repo.delete(ALBUM_B, CHAPTER_B);

    expect(uploads.map((row) => row.storage_path)).toEqual(paths);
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

  it('addPhotos passes the chapter, the photos in order and what the member was told, and hands back what came of it', async () => {
    build({ add_photo_album_photos: { data: 'changed' } });
    const photos = [
      {
        storage_path: 'photos/new.jpg',
        preview_storage_path: null,
        width: 4,
        height: 3,
        thumbhash: null,
      },
      { chat_attachment_id: ATTACHMENT_B },
    ];

    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.addPhotos(CHAPTER_B, ALBUM_B, USER_SHARED, photos, {
          max: 500,
          lockedChannelId: CHANNEL_B,
          toldChannelId: null,
        }),
      ),
    ).resolves.toBe('changed');
    expect(harness.rpcCalls[0].args).toEqual({
      p_chapter_id: CHAPTER_B,
      p_album_id: ALBUM_B,
      p_user_id: USER_SHARED,
      p_photos: photos,
      p_max: 500,
      p_locked_channel_id: CHANNEL_B,
      p_told: true,
      p_told_channel_id: null,
    });
  });

  it('addPhotos reads a photo already filed as a duplicate, and throws anything else', async () => {
    const add = () =>
      repo.addPhotos(
        CHAPTER_B,
        ALBUM_B,
        USER_SHARED,
        [{ chat_attachment_id: ATTACHMENT_B }],
        { max: 500, lockedChannelId: null, toldChannelId: undefined },
      );

    build({
      add_photo_album_photos: {
        error: { code: '23505', message: 'already filed' },
      },
    });
    await expect(add()).resolves.toBe('duplicate');
    // An app that said nothing of who sees the album isn't held to it.
    expect(harness.rpcCalls.at(-1)!.args).toMatchObject({ p_told: false });

    build({
      add_photo_album_photos: { error: { code: '57014', message: 'timeout' } },
    });
    await expect(add()).rejects.toThrow();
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

    // With the channel it is in, whose readers may pull it.
    expect(rows).toEqual([
      {
        id: ATTACHMENT_B,
        content_type: 'image/jpeg',
        external_url: null,
        channel: channel(CHANNEL_B),
        message_is_deleted: false,
      },
    ]);
    expect(
      harness.ops[0].filters.map((f) => [f.column, f.value]),
    ).toContainEqual(['chat_channels.chapter_id', CHAPTER_B]);
  });

  it("findSourceChannels lists only the caller chapter's channels, by name, without its direct conversations", async () => {
    const channels = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findSourceChannels(CHAPTER_B),
    );

    // The locked ones are there: the service keeps those the member reads.
    expect(channels.map((c) => c.id)).toEqual(['exec-1', CHANNEL_B, 'gated-1']);
  });

  it('the visibility reads pass the chapter to their RPCs, with whom the reader blocked and what they read', async () => {
    build({
      photo_album_summaries: { data: [] },
      photo_album_page: { data: [] },
      visible_photo_album_photos: { data: [] },
      channel_photo_attachments: { data: [] },
    });
    const reader = {
      p_chapter_id: CHAPTER_B,
      p_hidden_user_ids: [USER_SHARED],
      p_readable_channel_ids: [CHANNEL_B],
    };
    const cursor = { created_at: '2026-11-01T00:00:00.000Z', id: ATTACHMENT_B };

    await harness.expectTenantScoped(CHAPTER_B, async () => {
      await repo.listSummaries(CHAPTER_B, [USER_SHARED], [CHANNEL_B]);
      await repo.listSummaries(CHAPTER_B, [USER_SHARED], [CHANNEL_B], ALBUM_B);
      await repo.findPhotoPage(
        CHAPTER_B,
        ALBUM_B,
        [USER_SHARED],
        [CHANNEL_B],
        null,
        90,
      );
      await repo.findPhotoPage(
        CHAPTER_B,
        ALBUM_B,
        [USER_SHARED],
        [CHANNEL_B],
        cursor,
        90,
      );
      await repo.showsPhoto(
        CHAPTER_B,
        ALBUM_B,
        UPLOAD_B,
        [USER_SHARED],
        [CHANNEL_B],
      );
      await repo.findChannelPhotos(CHAPTER_B, CHANNEL_B, cursor, 60, [
        USER_SHARED,
      ]);
    });

    expect(harness.rpcCalls).toEqual([
      { fn: 'photo_album_summaries', args: { ...reader, p_album_id: null } },
      { fn: 'photo_album_summaries', args: { ...reader, p_album_id: ALBUM_B } },
      {
        fn: 'photo_album_page',
        args: {
          ...reader,
          p_album_id: ALBUM_B,
          p_after: null,
          p_after_id: null,
          p_limit: 90,
        },
      },
      {
        fn: 'photo_album_page',
        args: {
          ...reader,
          p_album_id: ALBUM_B,
          p_after: cursor.created_at,
          p_after_id: cursor.id,
          p_limit: 90,
        },
      },
      {
        fn: 'visible_photo_album_photos',
        args: { ...reader, p_album_id: ALBUM_B },
      },
      {
        fn: 'channel_photo_attachments',
        args: {
          p_chapter_id: CHAPTER_B,
          p_channel_id: CHANNEL_B,
          p_before: cursor.created_at,
          p_before_id: cursor.id,
          p_limit: 60,
          p_hidden_user_ids: [USER_SHARED],
        },
      },
    ]);
  });

  it('showsPhoto says yes only for a photo among those the reader sees', async () => {
    build({
      visible_photo_album_photos: {
        data: [{ id: UPLOAD_B }, { id: PULLED_B }],
      },
    });
    const shows = (photoId: string) =>
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.showsPhoto(CHAPTER_B, ALBUM_B, photoId, [], []),
      );

    await expect(shows(PULLED_B)).resolves.toBe(true);
    await expect(shows(PULLED_A)).resolves.toBe(false);
  });

  it("findAlbumChannelIds asks for the caller chapter's albums, or for one of them", async () => {
    build({ photo_album_channel_ids: { data: [CHANNEL_B] } });

    await harness.expectTenantScoped(CHAPTER_B, async () => {
      await expect(repo.findAlbumChannelIds(CHAPTER_B)).resolves.toEqual([
        CHANNEL_B,
      ]);
      await repo.findAlbumChannelIds(CHAPTER_B, ALBUM_B);
    });

    expect(harness.rpcCalls.map((call) => call.args)).toEqual([
      { p_chapter_id: CHAPTER_B, p_album_id: null },
      { p_chapter_id: CHAPTER_B, p_album_id: ALBUM_B },
    ]);
  });

  it("findChannelAlbum reads only the caller chapter's album for the channel (#6438)", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannelAlbum(CHAPTER_B, LINKED_CHANNEL),
    );
    expect(found?.id).toBe(ALBUM_B);
  });

  it("findChannelAlbumIds names only the caller chapter's kept albums (#6438)", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findChannelAlbumIds(CHAPTER_B),
    );
    // Not the one filled by hand, which no channel keeps.
    expect(found).toEqual([{ id: ALBUM_B, channel_id: LINKED_CHANNEL }]);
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
