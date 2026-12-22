import { SupabaseChatLinkPreviewRepository } from './supabase-chat-link-preview.repository';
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
 * Tenant scope for `chat_link_previews` (#4806), which carries its own
 * `chapter_id`. The A/B twins agree on everything but their message, channel
 * and chapter, so a read or write that drops the chapter predicate reaches the
 * other chapter's twin. The sweep's reads and claim walk every chapter by
 * design, and are pinned to what they return instead.
 */

const MESSAGE_A = '0a000000-0000-4000-8000-000000004806';
const MESSAGE_B = '0b000000-0000-4000-8000-000000004806';
const CHANNEL_A = '0a000000-0000-4000-8000-000000004807';
const CHANNEL_B = '0b000000-0000-4000-8000-000000004807';

const NO_CARD = '0c000000-0000-4000-8000-000000004806';
const CARD = {
  url: 'https://example.com/a',
  title: 'A page',
  site_name: null,
  description: null,
  has_image: false,
};

const row = (
  message: string,
  channel: string,
  overrides: Record<string, unknown> = {},
) => ({
  // The harness tells rows apart by `id`; the table's key is `message_id`.
  id: message,
  message_id: message,
  channel_id: channel,
  url: 'https://example.com/a',
  state: 'done',
  attempts: 1,
  checked_at: '2026-11-30T12:00:00.000Z',
  image_path: 'chapters/x/chat/y/link-previews/z',
  video_url: null,
  created_at: '2026-11-30T12:00:00.000Z',
  // The message embed `findImages` reads; the twins share a sender.
  chat_messages: { sender_id: USER_SHARED, is_deleted: false },
  ...overrides,
});

const seed = () => ({
  chat_link_previews: [
    inA(row(MESSAGE_A, CHANNEL_A)),
    inB(row(MESSAGE_B, CHANNEL_B)),
  ],
});

describe('SupabaseChatLinkPreviewRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChatLinkPreviewRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      collisionExempt: {
        chat_link_previews: ['message_id', 'channel_id'],
      },
      rpc: {
        chat_link_preview_remove: { data: true },
        chat_link_preview_finish: {
          data: [{ stored: true, replaced_image_path: null }],
        },
      },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
  });

  it('findImages stays in the chapter even when asked for the other’s message', async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findImages(CHAPTER_A, CHANNEL_A, [MESSAGE_A, MESSAGE_B]),
    );
    expect(rows).toEqual([
      {
        message_id: MESSAGE_A,
        image_path: 'chapters/x/chat/y/link-previews/z',
        sender_id: USER_SHARED,
      },
    ]);
  });

  it('findImages reads nothing for no messages', async () => {
    await expect(repo.findImages(CHAPTER_A, CHANNEL_A, [])).resolves.toEqual(
      [],
    );
    expect(harness.ops).toHaveLength(0);
  });

  it('findCards reads the cards of the chapter’s own messages (#8555)', async () => {
    const message = (id: string, chapterId: string, over = {}) => ({
      id,
      is_deleted: false,
      link_preview: CARD,
      // How PostgREST projects the `chat_channels` embed onto the row.
      chat_channels: { chapter_id: chapterId },
      ...over,
    });
    harness = createTenantHarness({
      tables: {
        chat_messages: [
          inA(message(MESSAGE_A, CHAPTER_A)),
          inB(message(MESSAGE_B, CHAPTER_B)),
          inA(message(NO_CARD, CHAPTER_A, { link_preview: null })),
          inB(
            message(NO_CARD.replace(/^0a/, '0b'), CHAPTER_B, {
              link_preview: null,
            }),
          ),
        ],
      },
      collisionExempt: { chat_messages: ['chat_channels'] },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
    const cards = await repo.findCards(CHAPTER_A, [
      MESSAGE_A,
      MESSAGE_B,
      NO_CARD,
    ]);
    expect([...cards]).toEqual([[MESSAGE_A, CARD]]);
  });

  it('findCards reads nothing for no messages', async () => {
    await expect(repo.findCards(CHAPTER_A, [])).resolves.toEqual(new Map());
    expect(harness.ops).toHaveLength(0);
  });

  it('deleteGone deletes only the chapter’s own gone row', async () => {
    harness = createTenantHarness({
      tables: {
        chat_link_previews: [
          inA(row(MESSAGE_A, CHANNEL_A, { state: 'gone' })),
          inB(row(MESSAGE_B, CHANNEL_B, { state: 'gone' })),
        ],
      },
      collisionExempt: { chat_link_previews: ['message_id', 'channel_id'] },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.deleteGone(CHAPTER_A, MESSAGE_B),
    );
    expect(harness.rows('chat_link_previews')).toHaveLength(2);
    await repo.deleteGone(CHAPTER_A, MESSAGE_A);
    expect(harness.rows('chat_link_previews').map((r) => r.chapter_id)).toEqual(
      [CHAPTER_B],
    );
  });

  it('remove names the chapter to the function', async () => {
    await expect(repo.remove(CHAPTER_A, MESSAGE_A)).resolves.toBe(true);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'chat_link_preview_remove',
        args: { p_chapter_id: CHAPTER_A, p_message_id: MESSAGE_A },
      },
    ]);
  });

  it('claim is a compare-and-set on the attempts and the URL', async () => {
    harness = createTenantHarness({
      tables: {
        chat_link_previews: [
          inA(row(MESSAGE_A, CHANNEL_A, { state: 'pending', attempts: 0 })),
          inB(row(MESSAGE_B, CHANNEL_B, { state: 'pending', attempts: 0 })),
        ],
      },
      collisionExempt: { chat_link_previews: ['message_id', 'channel_id'] },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
    const candidate = {
      message_id: MESSAGE_A,
      chapter_id: CHAPTER_A,
      channel_id: CHANNEL_A,
      url: 'https://example.com/a',
      attempts: 0,
      video_url: null,
    };
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () => repo.claim(candidate)),
    ).resolves.toBe(true);
    // The count moved, so the same claim loses the second time.
    await expect(repo.claim(candidate)).resolves.toBe(false);
    await expect(
      repo.claim({ ...candidate, attempts: 1, url: 'https://other.com/' }),
    ).resolves.toBe(false);
  });

  it('noteVideo writes only the chapter’s own row, and only under its claim (#7098)', async () => {
    harness = createTenantHarness({
      tables: {
        chat_link_previews: [
          inA(row(MESSAGE_A, CHANNEL_A, { state: 'pending', attempts: 1 })),
          inB(row(MESSAGE_B, CHANNEL_B, { state: 'pending', attempts: 1 })),
        ],
      },
      collisionExempt: { chat_link_previews: ['message_id', 'channel_id'] },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
    const claimed = {
      message_id: MESSAGE_A,
      chapter_id: CHAPTER_A,
      channel_id: CHANNEL_A,
      url: 'https://example.com/a',
      attempts: 1,
      video_url: null,
    };
    const VIDEO = 'https://www.tiktok.com/@frapp/video/7412345678901234567';
    // A later claim, or an edit to another link, leaves the row alone.
    await repo.noteVideo({ ...claimed, attempts: 2 }, VIDEO);
    await repo.noteVideo({ ...claimed, url: 'https://other.com/' }, VIDEO);
    expect(harness.rows('chat_link_previews').map((r) => r.video_url)).toEqual([
      null,
      null,
    ]);
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.noteVideo(claimed, VIDEO),
    );
    expect(
      harness
        .rows('chat_link_previews')
        .map((r) => [r.chapter_id, r.video_url]),
    ).toEqual([
      [CHAPTER_A, VIDEO],
      [CHAPTER_B, null],
    ]);
  });

  it('findPending skips a row past its tries', async () => {
    harness = createTenantHarness({
      tables: {
        chat_link_previews: [
          inA(
            row(MESSAGE_A, CHANNEL_A, {
              state: 'pending',
              attempts: 0,
              checked_at: null,
            }),
          ),
          inB(
            row(MESSAGE_B, CHANNEL_B, {
              state: 'pending',
              attempts: 4,
              checked_at: null,
            }),
          ),
        ],
      },
      collisionExempt: {
        chat_link_previews: ['message_id', 'channel_id', 'attempts'],
      },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
    const rows = await repo.findPending({
      since: '2026-11-29T00:00:00.000Z',
      retryBefore: '2026-11-30T11:00:00.000Z',
      limit: 10,
    });
    expect(rows.map((r) => r.message_id)).toEqual([MESSAGE_A]);
  });

  it('findPending waits out the retry gap and the day window', async () => {
    // Each A row has a B twin past its tries, which is never handed back.
    const pendingRow = (id: string, overrides: Record<string, unknown>) => [
      inA(row(id, CHANNEL_A, { state: 'pending', attempts: 1, ...overrides })),
      inB(
        row(id.replace(/^0a/, '0b'), CHANNEL_B, {
          state: 'pending',
          ...overrides,
          attempts: 4,
        }),
      ),
    ];
    harness = createTenantHarness({
      tables: {
        chat_link_previews: [
          ...pendingRow('0a000000-0000-4000-8000-000000004811', {
            checked_at: '2026-11-30T11:59:30.000Z',
          }),
          ...pendingRow('0a000000-0000-4000-8000-000000004812', {
            checked_at: '2026-11-30T11:00:00.000Z',
          }),
          ...pendingRow('0a000000-0000-4000-8000-000000004813', {
            checked_at: null,
            created_at: '2026-11-28T12:00:00.000Z',
          }),
          ...pendingRow('0a000000-0000-4000-8000-000000004814', {
            attempts: 3,
            checked_at: '2026-11-30T11:00:00.000Z',
          }),
        ],
      },
      collisionExempt: {
        chat_link_previews: ['message_id', 'channel_id', 'attempts'],
      },
    });
    repo = new SupabaseChatLinkPreviewRepository(harness.client);
    const rows = await repo.findPending({
      since: '2026-11-29T12:00:00.000Z',
      retryBefore: '2026-11-30T11:58:00.000Z',
      limit: 10,
    });
    // Tried 30s ago: waits. Too old: never. At the limit: handed back to end.
    expect(rows.map((r) => r.message_id).sort()).toEqual([
      '0a000000-0000-4000-8000-000000004812',
      '0a000000-0000-4000-8000-000000004814',
    ]);
  });
});
