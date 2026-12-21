import { Logger } from '@nestjs/common';
import {
  LINK_PREVIEW_GONE_BATCH,
  LINK_PREVIEW_MAX_PASSES,
  LinkPreviewSweepService,
  fairShare,
} from './link-preview-sweep.service';
import type { LinkPreviewCandidate } from '#domain/repositories/chat-link-preview.repository.interface';
import type {
  LinkPreviewImageResult,
  LinkPreviewResult,
} from '#domain/adapters/link-preview.interface';

const NOW = Date.parse('2026-11-30T12:00:00.000Z');

const row = (
  message_id = 'm1',
  attempts = 0,
  url = 'https://example.com/a',
  video_url: string | null = null,
): LinkPreviewCandidate => ({
  message_id,
  chapter_id: 'chapter-a',
  channel_id: 'channel-a',
  url,
  attempts,
  video_url,
});

const PAGE: LinkPreviewResult = {
  outcome: 'preview',
  preview: {
    title: 'A good read',
    site_name: 'Example',
    description: null,
    image_url: 'https://cdn.example.com/a.png',
  },
  addresses: ['https://example.com/a'],
};

function build() {
  const previews = {
    findPending: jest.fn().mockResolvedValue([]),
    claim: jest.fn().mockResolvedValue(true),
    noteVideo: jest.fn().mockResolvedValue(undefined),
    finish: jest
      .fn()
      .mockResolvedValue({ stored: true, replacedImagePath: null }),
    findGone: jest.fn().mockResolvedValue([]),
    deleteGone: jest.fn().mockResolvedValue(undefined),
    findCards: jest.fn(),
    findImages: jest.fn(),
    remove: jest.fn(),
  };
  const fetcher = {
    fetchPreview: jest
      .fn<Promise<LinkPreviewResult>, [string]>()
      .mockResolvedValue(PAGE),
    fetchImage: jest
      .fn<Promise<LinkPreviewImageResult>, [string]>()
      .mockResolvedValue({
        outcome: 'image',
        bytes: new Uint8Array([1]),
        contentType: 'image/png',
      }),
  };
  const storage = {
    uploadFile: jest.fn().mockResolvedValue(undefined),
    deleteFiles: jest.fn().mockResolvedValue(undefined),
  };
  const service = new LinkPreviewSweepService(
    previews,
    fetcher,
    storage as never,
  );
  return { service, previews, fetcher, storage };
}

describe('LinkPreviewSweepService (#4806)', () => {
  it('reads a claimed page, copies its image and stores the card', async () => {
    const { service, previews, fetcher, storage } = build();
    previews.findPending.mockResolvedValue([row()]);

    await expect(service.sweep(NOW)).resolves.toEqual({
      read: 1,
      carded: 1,
      failed: 0,
      more: false,
    });
    expect(fetcher.fetchPreview).toHaveBeenCalledWith('https://example.com/a');
    expect(fetcher.fetchImage).toHaveBeenCalledWith(
      'https://cdn.example.com/a.png',
    );
    const [bucket, path, , type] = storage.uploadFile.mock.calls[0];
    expect(bucket).toBe('chat');
    expect(path).toMatch(
      /^chapters\/chapter-a\/link-previews\/channel-a\/m1-[0-9a-f-]{36}$/,
    );
    expect(type).toBe('image/png');
    expect(previews.finish).toHaveBeenCalledWith(
      row('m1', 1),
      {
        url: 'https://example.com/a',
        title: 'A good read',
        site_name: 'Example',
        description: null,
        has_image: true,
      },
      path,
    );
  });

  it('reads nothing a parallel sweep already claimed', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row()]);
    previews.claim.mockResolvedValue(false);

    await service.sweep(NOW);
    expect(fetcher.fetchPreview).not.toHaveBeenCalled();
    expect(previews.finish).not.toHaveBeenCalled();
  });

  it('stores a card with no image when the image is refused', async () => {
    const { service, previews, fetcher, storage } = build();
    previews.findPending.mockResolvedValue([row()]);
    fetcher.fetchImage.mockResolvedValue({ outcome: 'none' });

    await service.sweep(NOW);
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      has_image: false,
    });
    expect(previews.finish.mock.calls[0][2]).toBeNull();
  });

  it('takes Drive’s own thumbnail for a Drive file, whose page names no picture', async () => {
    const { service, previews, fetcher } = build();
    const link =
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing';
    previews.findPending.mockResolvedValue([row('m1', 0, link)]);
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'preview',
      preview: {
        title: 'Budget.pdf',
        site_name: 'Google Docs',
        description: null,
        image_url: null,
      },
      addresses: [link],
    });

    await service.sweep(NOW);
    expect(fetcher.fetchImage).toHaveBeenCalledTimes(1);
    expect(fetcher.fetchImage).toHaveBeenCalledWith(
      'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUv&sz=w1200-h630-p-rj',
    );
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      title: 'Budget.pdf',
      has_image: true,
    });
  });

  it('ends a page with nothing to show as the plain link', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row()]);
    fetcher.fetchPreview.mockResolvedValue({ outcome: 'none', addresses: [] });

    await service.sweep(NOW);
    expect(previews.finish).toHaveBeenCalledWith(row('m1', 1), null, null);
  });

  it('leaves a failed read for a retry, and gives up on the third', async () => {
    const { service, previews, fetcher } = build();
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'failed',
      reason: 'timeout',
      addresses: [],
    });
    previews.findPending.mockResolvedValue([row('m1', 0)]);
    await expect(service.sweep(NOW)).resolves.toMatchObject({ failed: 1 });
    expect(previews.finish).not.toHaveBeenCalled();

    previews.findPending.mockResolvedValue([row('m1', 2)]);
    await service.sweep(NOW);
    expect(previews.finish).toHaveBeenCalledWith(row('m1', 3), null, null);
  });

  it('deletes its copy when the message moved on mid-read', async () => {
    const { service, previews, storage } = build();
    previews.findPending.mockResolvedValue([row()]);
    previews.finish.mockResolvedValue({
      stored: false,
      replacedImagePath: null,
    });

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 0 });
    const uploaded = storage.uploadFile.mock.calls[0][1];
    expect(storage.deleteFiles).toHaveBeenCalledWith('chat', [uploaded]);
  });

  it('deletes the image an earlier read stored when a new one replaces it', async () => {
    const { service, previews, storage } = build();
    previews.findPending.mockResolvedValue([row()]);
    previews.finish.mockResolvedValue({
      stored: true,
      replacedImagePath: 'old/path',
    });

    await service.sweep(NOW);
    expect(storage.deleteFiles).toHaveBeenCalledWith('chat', ['old/path']);
  });

  it('asks only for rows inside the day, past the retry wait', async () => {
    const { service, previews } = build();
    await service.sweep(NOW);
    expect(previews.findPending).toHaveBeenCalledWith({
      since: '2026-11-29T12:00:00.000Z',
      retryBefore: '2026-11-30T11:58:00.000Z',
      limit: 50,
    });
  });

  it('reaps a gone row’s image, then the row; a failed delete keeps the row', async () => {
    const { service, previews, storage } = build();
    previews.findGone.mockResolvedValue([
      { message_id: 'm1', chapter_id: 'chapter-a', image_path: 'p1' },
      { message_id: 'm2', chapter_id: 'chapter-a', image_path: null },
    ]);
    await expect(service.reapGone()).resolves.toBe(2);
    expect(storage.deleteFiles).toHaveBeenCalledWith('chat', ['p1']);
    expect(previews.deleteGone).toHaveBeenCalledTimes(2);

    previews.deleteGone.mockClear();
    storage.deleteFiles.mockRejectedValue(new Error('storage down'));
    await expect(service.reapGone()).resolves.toBe(1);
    expect(previews.deleteGone).toHaveBeenCalledWith('chapter-a', 'm2');
  });

  it('ends a row whose last try never finished as the plain link, without a read', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 3)]);

    await service.sweep(NOW);
    expect(fetcher.fetchPreview).not.toHaveBeenCalled();
    expect(previews.finish).toHaveBeenCalledWith(row('m1', 4), null, null);
  });

  it('deletes its copied image when the write fails', async () => {
    const { service, previews, storage } = build();
    previews.findPending.mockResolvedValue([row()]);
    previews.finish.mockRejectedValue(new Error('db down'));

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 0 });
    const uploaded = storage.uploadFile.mock.calls[0][1];
    expect(storage.deleteFiles).toHaveBeenCalledWith('chat', [uploaded]);
  });

  it('sends the card without its image when the upload fails', async () => {
    const { service, previews, storage } = build();
    previews.findPending.mockResolvedValue([row()]);
    storage.uploadFile.mockRejectedValue(new Error('storage down'));

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      has_image: false,
    });
    expect(previews.finish.mock.calls[0][2]).toBeNull();
  });

  it('shares a tick out across chapters', async () => {
    const { service, previews } = build();
    const busy = Array.from({ length: 10 }, (_, i) => ({
      ...row(`busy-${i}`),
      chapter_id: 'chapter-busy',
    }));
    previews.findPending.mockResolvedValue([
      ...busy,
      { ...row('quiet'), chapter_id: 'chapter-quiet' },
    ]);

    await service.sweep(NOW);
    const claimed = previews.claim.mock.calls.map(([r]) => r.message_id);
    expect(claimed).toHaveLength(5);
    expect(claimed).toContain('quiet');
  });
});

describe('fairShare', () => {
  it('takes one row per chapter in turn, newest chapter first', () => {
    const r = (id: string, chapter: string) => ({
      ...row(id),
      chapter_id: chapter,
    });
    expect(
      fairShare(
        [r('a1', 'A'), r('a2', 'A'), r('a3', 'A'), r('b1', 'B'), r('c1', 'C')],
        4,
      ).map((x) => x.message_id),
    ).toEqual(['a1', 'b1', 'c1', 'a2']);
  });
});

describe('LinkPreviewSweepService video links (#6410)', () => {
  const REEL = 'https://www.instagram.com/reel/C9xYz_AbC-1/';
  const VIDEO = 'https://youtu.be/dQw4w9WgXcQ';

  it('marks a video page’s card with its provider and id', async () => {
    const { service, previews } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, VIDEO)]);

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 1 });
    expect(previews.finish.mock.calls[0][1]).toEqual({
      url: VIDEO,
      title: 'A good read',
      site_name: 'Example',
      description: null,
      has_image: true,
      embed: { provider: 'youtube', id: 'dQw4w9WgXcQ' },
    });
  });

  it('gives a page that is not a video no embed', async () => {
    const { service, previews } = build();
    previews.findPending.mockResolvedValue([row()]);

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).not.toHaveProperty('embed');
  });

  it('stores the bare video card when the provider shows a sign-in page', async () => {
    const { service, previews, fetcher, storage } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, REEL)]);
    fetcher.fetchPreview.mockResolvedValue({ outcome: 'none', addresses: [] });

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 1 });
    expect(fetcher.fetchImage).not.toHaveBeenCalled();
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(previews.finish).toHaveBeenCalledWith(
      row('m1', 1, REEL),
      {
        url: REEL,
        title: null,
        site_name: 'Instagram',
        description: null,
        has_image: false,
        embed: { provider: 'instagram', id: 'C9xYz_AbC-1' },
      },
      null,
    );
  });

  it('stores the bare video card once a video link’s reads run out', async () => {
    const { service, previews, fetcher } = build();
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'failed',
      reason: 'timeout',
      addresses: [],
    });
    previews.findPending.mockResolvedValue([row('m1', 2, REEL)]);

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      title: null,
      embed: { provider: 'instagram', id: 'C9xYz_AbC-1' },
    });
  });

  it('ends a video link whose last try never finished as the bare card, without a read', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 3, REEL)]);

    await service.sweep(NOW);
    expect(fetcher.fetchPreview).not.toHaveBeenCalled();
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      title: null,
      site_name: 'Instagram',
      embed: { provider: 'instagram', id: 'C9xYz_AbC-1' },
    });
  });

  it('falls back to YouTube’s own thumbnail when the page gives none', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, VIDEO)]);
    fetcher.fetchPreview.mockResolvedValue({ outcome: 'none', addresses: [] });

    await service.sweep(NOW);
    expect(fetcher.fetchImage).toHaveBeenCalledWith(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    );
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      title: null,
      site_name: 'YouTube',
      has_image: true,
    });
  });

  it('tries YouTube’s thumbnail after a page image that won’t read', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, VIDEO)]);
    fetcher.fetchImage
      .mockResolvedValueOnce({ outcome: 'none' })
      .mockResolvedValueOnce({
        outcome: 'image',
        bytes: new Uint8Array([1]),
        contentType: 'image/jpeg',
      });

    await service.sweep(NOW);
    expect(fetcher.fetchImage.mock.calls.map(([url]) => url)).toEqual([
      'https://cdn.example.com/a.png',
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    ]);
    expect(previews.finish.mock.calls[0][1]).toMatchObject({ has_image: true });
  });
});

describe('LinkPreviewSweepService TikTok short links (#6474)', () => {
  const SHORT = 'https://vm.tiktok.com/ZMabc123/';
  const LANDED =
    'https://www.tiktok.com/@frapp/video/7412345678901234567?_r=1&_t=xyz';
  const TIKTOK = { provider: 'tiktok', id: '7412345678901234567' };

  it('plays a short link whose redirect lands on a video', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, SHORT)]);
    fetcher.fetchPreview.mockResolvedValue({
      ...PAGE,
      addresses: [SHORT, LANDED],
    });

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 1 });
    expect(previews.finish.mock.calls[0][1]).toEqual({
      url: SHORT,
      title: 'A good read',
      site_name: 'Example',
      description: null,
      has_image: true,
      embed: TIKTOK,
    });
  });

  it('stores the bare TikTok card when the video page redirects on to a sign-in page', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, SHORT)]);
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'none',
      addresses: [SHORT, LANDED, 'https://www.tiktok.com/login'],
    });

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 1 });
    expect(previews.finish).toHaveBeenCalledWith(
      row('m1', 1, SHORT),
      {
        url: SHORT,
        title: null,
        site_name: 'TikTok',
        description: null,
        has_image: false,
        embed: TIKTOK,
      },
      null,
    );
  });

  it('gives a short link that lands anywhere else no embed', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 0, SHORT)]);
    fetcher.fetchPreview.mockResolvedValue({
      ...PAGE,
      addresses: [SHORT, 'https://www.tiktok.com/explore'],
    });

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).not.toHaveProperty('embed');
  });

  it('stores the bare card once reads of a video a short link reached run out', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 2, SHORT)]);
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'failed',
      reason: 'server-error',
      addresses: [SHORT, LANDED],
    });

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      site_name: 'TikTok',
      embed: TIKTOK,
    });
  });

  it('ends a short link whose reads run out short of a video as the plain link', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 2, SHORT)]);
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'failed',
      reason: 'timeout',
      addresses: [SHORT],
    });

    await service.sweep(NOW);
    expect(previews.finish).toHaveBeenCalledWith(
      row('m1', 3, SHORT),
      null,
      null,
    );
  });

  it('notes the video a short link reached on its claimed row (#7098)', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 2, SHORT)]);
    fetcher.fetchPreview.mockResolvedValue({
      ...PAGE,
      addresses: [SHORT, LANDED],
    });

    await service.sweep(NOW);
    expect(previews.noteVideo).toHaveBeenCalledWith(
      row('m1', 3, SHORT),
      LANDED,
    );
    expect(previews.noteVideo.mock.invocationCallOrder[0]).toBeLessThan(
      previews.finish.mock.invocationCallOrder[0],
    );
  });

  it('notes nothing for a link that is a video by its own address, or reaches none', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([
      row('m1', 0, LANDED),
      row('m2', 0, SHORT),
    ]);
    fetcher.fetchPreview.mockResolvedValue({ ...PAGE, addresses: [SHORT] });

    await service.sweep(NOW);
    expect(previews.noteVideo).not.toHaveBeenCalled();
  });

  it('ends a short link whose last try’s write failed as its video on the next tick, without a read (#7098)', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 3, SHORT, LANDED)]);

    await expect(service.sweep(NOW)).resolves.toMatchObject({ read: 0 });
    expect(fetcher.fetchPreview).not.toHaveBeenCalled();
    expect(previews.finish).toHaveBeenCalledWith(
      row('m1', 4, SHORT, LANDED),
      {
        url: SHORT,
        title: null,
        site_name: 'TikTok',
        description: null,
        has_image: false,
        embed: TIKTOK,
      },
      null,
    );
  });

  it('cards the video an earlier try reached when the last read breaks before the redirect', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row('m1', 2, SHORT, LANDED)]);
    fetcher.fetchPreview.mockResolvedValue({
      outcome: 'failed',
      reason: 'timeout',
      addresses: [SHORT],
    });

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).toMatchObject({ embed: TIKTOK });
  });

  it('never cards a stored address the allowlist refuses', async () => {
    const { service, previews } = build();
    previews.findPending.mockResolvedValue([
      row('m1', 3, SHORT, 'https://www.tiktok.com/explore'),
    ]);

    await service.sweep(NOW);
    expect(previews.finish.mock.calls[0][1]).toBeNull();
  });

  it('still stores the card when the video note fails', async () => {
    const { service, previews, fetcher } = build();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    previews.findPending.mockResolvedValue([row('m1', 0, SHORT)]);
    previews.noteVideo.mockRejectedValue(new Error('db down'));
    fetcher.fetchPreview.mockResolvedValue({
      ...PAGE,
      addresses: [SHORT, LANDED],
    });

    await expect(service.sweep(NOW)).resolves.toMatchObject({ carded: 1 });
    expect(previews.finish.mock.calls[0][1]).toMatchObject({ embed: TIKTOK });
  });

  it('copies YouTube’s thumbnail for a link that redirects to a video whose image won’t read', async () => {
    const { service, previews, fetcher } = build();
    const SHORTENED = 'https://bit.ly/3abcDEF';
    previews.findPending.mockResolvedValue([row('m1', 0, SHORTENED)]);
    fetcher.fetchPreview.mockResolvedValue({
      ...PAGE,
      addresses: [SHORTENED, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    });
    fetcher.fetchImage
      .mockResolvedValueOnce({ outcome: 'none' })
      .mockResolvedValueOnce({
        outcome: 'image',
        bytes: new Uint8Array([1]),
        contentType: 'image/jpeg',
      });

    await service.sweep(NOW);
    expect(fetcher.fetchImage.mock.calls.map(([url]) => url)).toEqual([
      'https://cdn.example.com/a.png',
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    ]);
    expect(previews.finish.mock.calls[0][1]).toMatchObject({
      has_image: true,
      embed: { provider: 'youtube', id: 'dQw4w9WgXcQ' },
    });
  });
});

describe('LinkPreviewSweepService wake (#6061 step 5)', () => {
  /** Lets the wake's fire-and-forget sweep run to the end. */
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

  it('reads a sent link at once, without the reap', async () => {
    const { service, previews, fetcher } = build();
    previews.findPending.mockResolvedValue([row()]);
    service.wake('look https://example.com/a');
    await settle();
    expect(previews.findPending).toHaveBeenCalledTimes(1);
    expect(fetcher.fetchPreview).toHaveBeenCalledWith('https://example.com/a');
    expect(previews.findGone).not.toHaveBeenCalled();
  });

  it('costs no read for a message with no link', async () => {
    const { service, previews } = build();
    service.wake('see you at chapter');
    service.wake(null);
    await settle();
    expect(previews.findPending).not.toHaveBeenCalled();
  });

  it('sweeps once more when a wake lands mid-sweep, so the new row is not left to the tick', async () => {
    const { service, previews } = build();
    let release!: () => void;
    previews.findPending.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([]);
        }),
    );
    const tick = service.handleLinkPreviewSweep();
    await settle();
    service.wake('https://example.com/b');
    service.wake('https://example.com/c');
    release();
    await tick;
    // The tick's read, then one more for both wakes; the reap runs once.
    expect(previews.findPending).toHaveBeenCalledTimes(2);
    expect(previews.findGone).toHaveBeenCalledTimes(1);
  });

  it('reports a failed wake and never throws', async () => {
    const { service, previews } = build();
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    previews.findPending.mockRejectedValue(new Error('db down'));
    expect(() => service.wake('https://example.com/a')).not.toThrow();
    await settle();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('link preview wake failed'),
    );
    warn.mockRestore();
    // The next tick still runs: the failed wake left nothing held.
    previews.findPending.mockResolvedValue([]);
    await service.handleLinkPreviewSweep();
    expect(previews.findGone).toHaveBeenCalledTimes(1);
  });

  it('hands a tick that lands mid-wake its reap, so busy stretches still reap', async () => {
    const { service, previews } = build();
    let release!: () => void;
    previews.findPending.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([]);
        }),
    );
    service.wake('https://example.com/a');
    await settle();
    await service.handleLinkPreviewSweep();
    expect(previews.findGone).not.toHaveBeenCalled();
    release();
    await settle();
    expect(previews.findGone).toHaveBeenCalledTimes(1);
  });

  it('sweeps once more when a wake lands mid-reap', async () => {
    const { service, previews } = build();
    let release!: () => void;
    previews.findGone.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([]);
        }),
    );
    const tick = service.handleLinkPreviewSweep();
    await settle();
    expect(previews.findPending).toHaveBeenCalledTimes(1);
    service.wake('https://example.com/b');
    release();
    await tick;
    expect(previews.findPending).toHaveBeenCalledTimes(2);
  });

  it('goes again while a pass leaves links waiting, up to the pass cap', async () => {
    const { service, previews, fetcher } = build();
    const burst = (n: number, from: number) =>
      Array.from({ length: n }, (_, i) =>
        row(`m${from + i}`, 0, `https://example.com/${from + i}`),
      );
    previews.findPending
      .mockResolvedValueOnce(burst(7, 0))
      .mockResolvedValueOnce(burst(2, 5));
    service.wake('https://example.com/0');
    await settle();
    expect(previews.findPending).toHaveBeenCalledTimes(2);
    expect(fetcher.fetchPreview).toHaveBeenCalledTimes(7);

    previews.findPending.mockReset();
    previews.findPending.mockResolvedValue(burst(6, 0));
    service.wake('https://example.com/0');
    await settle();
    expect(previews.findPending).toHaveBeenCalledTimes(LINK_PREVIEW_MAX_PASSES);
  });

  it('reaps another batch while one comes back full and wholly reaped', async () => {
    const { service, previews, storage } = build();
    const full = Array.from({ length: LINK_PREVIEW_GONE_BATCH }, (_, i) => ({
      message_id: `g${i}`,
      chapter_id: 'chapter-a',
      image_path: null,
    }));
    previews.findGone
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce(full.slice(0, 3));
    await expect(service.reapGone()).resolves.toBe(LINK_PREVIEW_GONE_BATCH + 3);
    expect(previews.findGone).toHaveBeenCalledTimes(2);

    // A full batch with a kept row stops, rather than reading it again.
    previews.findGone.mockReset();
    previews.findGone.mockResolvedValue(
      full.map((r, i) => (i === 0 ? { ...r, image_path: 'p' } : r)),
    );
    storage.deleteFiles.mockRejectedValue(new Error('storage down'));
    await service.reapGone();
    expect(previews.findGone).toHaveBeenCalledTimes(1);
  });
});
