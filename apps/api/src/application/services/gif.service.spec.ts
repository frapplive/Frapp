import { createHmac } from 'node:crypto';
import type {
  GifPage,
  GifResult,
  GifSearchOutcome,
  IGifSearch,
} from '#domain/adapters/gif-search.interface';
import { isKlipyMediaUrl } from '../../infrastructure/gifs/klipy-gif-search';
import type { GifFavorite } from '#domain/entities';
import type { IGifFavoriteRepository } from '#domain/repositories/gif-favorite.repository.interface';
import { GIF_FAVORITES_MAX, GifService } from './gif.service';
import type { ChannelAccessService } from './channel-access.service';
import type { ChatBlockService } from './chat-block.service';
import {
  InvalidInputError,
  UnavailableError,
} from '#domain/errors/domain-error';

const dance: GifResult = {
  id: 'dance',
  title: 'Happy dance',
  preview: { url: 'https://static.klipy.com/s.webp', width: 220, height: 124 },
  full: { url: 'https://static.klipy.com/h.webp', width: 498, height: 280 },
};

function pageOf(results: GifResult[], next_page: number | null = 2): GifPage {
  return { results, next_page };
}

function okOutcome(page: GifPage = pageOf([dance])): GifSearchOutcome {
  return { outcome: 'ok', page };
}

function fakeSearch(configured = true) {
  return {
    provider: 'KLIPY',
    isConfigured: jest.fn(() => configured),
    isMediaUrl: jest.fn(isKlipyMediaUrl),
    trending: jest.fn<Promise<GifSearchOutcome>, [number]>(() =>
      Promise.resolve(okOutcome()),
    ),
    search: jest.fn<Promise<GifSearchOutcome>, [string, number]>(() =>
      Promise.resolve(okOutcome()),
    ),
    recordShare: jest.fn<Promise<void>, [string]>(() => Promise.resolve()),
    sign: jest.fn((message: string) =>
      configured
        ? createHmac('sha256', 'test').update(message).digest('base64url')
        : null,
    ),
  } satisfies IGifSearch;
}

function fakeFavorites(
  rows: GifFavorite[] = [],
  count = rows.length,
  starred = false,
) {
  return {
    listByUser: jest.fn((_user: string, provider: string) =>
      Promise.resolve(rows.filter((row) => row.provider === provider)),
    ),
    countByUser: jest.fn(() => Promise.resolve(count)),
    has: jest.fn(() => Promise.resolve(starred)),
    add: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
  } satisfies IGifFavoriteRepository;
}

/** For tests that never read a message. */
const noAccess = {} as ChannelAccessService;
const noBlocks = {
  blockedIn: jest.fn(() => Promise.resolve([] as string[])),
} as unknown as ChatBlockService;

describe('GifService', () => {
  it('says whether GIFs are set up, and by whom', () => {
    expect(
      new GifService(
        fakeSearch(false),
        fakeFavorites(),
        noAccess,
        noBlocks,
      ).availability(),
    ).toEqual({
      available: false,
      provider: 'KLIPY',
    });
  });

  it('answers 503, not an empty list, when no key is set', async () => {
    const service = new GifService(
      fakeSearch(false),
      fakeFavorites(),
      noAccess,
      noBlocks,
    );
    await expect(service.trending(1)).rejects.toBeInstanceOf(UnavailableError);
  });

  it('answers 503 when the provider is down', async () => {
    const search = fakeSearch();
    search.search.mockResolvedValue({ outcome: 'unavailable' });
    await expect(
      new GifService(search, fakeFavorites(), noAccess, noBlocks).search(
        'party',
        1,
      ),
    ).rejects.toBeInstanceOf(UnavailableError);
  });

  it('caches trending and repeated searches', async () => {
    const search = fakeSearch();
    const service = new GifService(search, fakeFavorites(), noAccess, noBlocks);
    await service.trending(1);
    await service.trending(1);
    await service.search('Party ', 1);
    await service.search('party', 1);
    expect(search.trending).toHaveBeenCalledTimes(1);
    expect(search.search).toHaveBeenCalledTimes(1);
    expect(search.search).toHaveBeenCalledWith('party', 1);
  });

  it('serves trending for a blank search', async () => {
    const search = fakeSearch();
    await new GifService(search, fakeFavorites(), noAccess, noBlocks).search(
      '   ',
      1,
    );
    expect(search.trending).toHaveBeenCalled();
    expect(search.search).not.toHaveBeenCalled();
  });

  it('signs every result it hands out', async () => {
    const page = await new GifService(
      fakeSearch(),
      fakeFavorites(),
      noAccess,
      noBlocks,
    ).trending(1);
    expect(page.results).toHaveLength(1);
    expect(page.results[0]?.token).toMatch(/^[\w-]{43}$/);
  });

  it('leaves out a result a send would refuse', async () => {
    const search = fakeSearch();
    const sliver = {
      ...dance,
      id: 'sliver',
      full: { ...dance.full, width: 4000, height: 10 },
    };
    search.trending.mockResolvedValue(okOutcome(pageOf([sliver, dance])));
    const page = await new GifService(
      search,
      fakeFavorites(),
      noAccess,
      noBlocks,
    ).trending(1);
    expect(page.results.map((gif) => gif.id)).toEqual(['dance']);
  });

  it('ends the list at the last page a client may ask for', async () => {
    const search = fakeSearch();
    search.trending.mockResolvedValue(okOutcome(pageOf([dance], 51)));
    expect(
      (
        await new GifService(
          search,
          fakeFavorites(),
          noAccess,
          noBlocks,
        ).trending(50)
      ).next_page,
    ).toBeNull();
  });

  it('tells the provider about a share only when set up', () => {
    const on = fakeSearch();
    new GifService(on, fakeFavorites(), noAccess, noBlocks).recordShare(
      'dance',
    );
    expect(on.recordShare).toHaveBeenCalledWith('dance');
    const off = fakeSearch(false);
    new GifService(off, fakeFavorites(), noAccess, noBlocks).recordShare(
      'dance',
    );
    expect(off.recordShare).not.toHaveBeenCalled();
  });

  describe('messageGif', () => {
    const service = new GifService(
      fakeSearch(),
      fakeFavorites(),
      noAccess,
      noBlocks,
    );
    let sent: {
      id: string;
      title: string;
      url: string;
      width: number;
      height: number;
      token: string;
    };

    beforeAll(async () => {
      const [gif] = (await service.trending(1)).results;
      sent = {
        ...gif.full,
        id: gif.id,
        title: '  Happy dance ',
        token: gif.token,
      };
    });

    it('normalizes a GIF this server handed out', () => {
      expect(service.messageGif(sent)).toEqual({
        provider: 'klipy',
        id: 'dance',
        title: 'Happy dance',
        url: 'https://static.klipy.com/h.webp',
        width: 498,
        height: 280,
      });
    });

    it('refuses a GIF its search never returned (the PG-13 lock)', () => {
      const other = 'https://static.klipy.com/unrated.webp';
      expect(() => service.messageGif({ ...sent, url: other })).toThrow(
        InvalidInputError,
      );
      expect(() => service.messageGif({ ...sent, id: 'other' })).toThrow(
        InvalidInputError,
      );
      expect(() => service.messageGif({ ...sent, width: 497 })).toThrow(
        InvalidInputError,
      );
      expect(() => service.messageGif({ ...sent, token: 'forged' })).toThrow(
        InvalidInputError,
      );
    });

    it.each([
      'https://evil.test/h.webp',
      'http://static.klipy.com/h.webp',
      'https://static.klipy.com.evil.test/h.webp',
      'javascript:alert(1)',
    ])('refuses %s', (url) => {
      expect(() => service.messageGif({ ...sent, url })).toThrow(
        InvalidInputError,
      );
    });

    it('refuses a size out of range or too thin to draw', () => {
      expect(() => service.messageGif({ ...sent, width: 0 })).toThrow(
        InvalidInputError,
      );
      expect(() => service.messageGif({ ...sent, height: 5000 })).toThrow(
        InvalidInputError,
      );
      expect(() =>
        service.messageGif({ ...sent, width: 4096, height: 1 }),
      ).toThrow(InvalidInputError);
    });

    it('answers 503 when GIFs are not set up', () => {
      expect(() =>
        new GifService(
          fakeSearch(false),
          fakeFavorites(),
          noAccess,
          noBlocks,
        ).messageGif(sent),
      ).toThrow(UnavailableError);
    });
  });

  describe('favorites (#5772)', () => {
    const starred: GifFavorite = {
      id: 'f1',
      user_id: 'u1',
      provider: 'klipy',
      gif_id: dance.id,
      title: dance.title,
      full_url: dance.full.url,
      full_width: dance.full.width,
      full_height: dance.full.height,
      preview_url: dance.preview.url,
      preview_width: dance.preview.width,
      preview_height: dance.preview.height,
      created_at: '2026-11-20T00:00:00Z',
    };

    it('lists them signed, so a send from Favorites passes the check', async () => {
      const service = new GifService(
        fakeSearch(),
        fakeFavorites([starred]),
        noAccess,
        noBlocks,
      );
      const page = await service.listFavorites('u1');
      expect(page.next_page).toBeNull();
      expect(page.results).toHaveLength(1);
      const [gif] = page.results;
      expect(gif.preview).toEqual(dance.preview);
      expect(() =>
        service.messageGif({
          id: gif.id,
          url: gif.full.url,
          width: gif.full.width,
          height: gif.full.height,
          token: gif.token,
        }),
      ).not.toThrow();
    });

    it("asks only for this server's provider", async () => {
      const favorites = fakeFavorites([{ ...starred, provider: 'tenor' }]);
      const service = new GifService(
        fakeSearch(),
        favorites,
        noAccess,
        noBlocks,
      );
      expect((await service.listFavorites('u1')).results).toEqual([]);
      expect(favorites.listByUser).toHaveBeenCalledWith('u1', 'klipy');
    });

    it('stars only a GIF this server handed out', async () => {
      const favorites = fakeFavorites();
      const service = new GifService(
        fakeSearch(),
        favorites,
        noAccess,
        noBlocks,
      );
      const [signed] = (await service.trending(1)).results;
      await service.addFavorite('u1', signed);
      expect(favorites.add).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({
          provider: 'klipy',
          gif_id: 'dance',
          full_url: dance.full.url,
          preview_url: dance.preview.url,
        }),
      );
      await expect(
        service.addFavorite('u1', { ...signed, token: 'forged' }),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        service.addFavorite('u1', {
          ...signed,
          preview: { ...signed.preview, url: 'https://evil.test/s.webp' },
        }),
      ).rejects.toThrow(InvalidInputError);
    });

    it('refuses a star past the limit, with the reason', async () => {
      const favorites = fakeFavorites([], GIF_FAVORITES_MAX);
      const service = new GifService(
        fakeSearch(),
        favorites,
        noAccess,
        noBlocks,
      );
      const [signed] = (await service.trending(1)).results;
      await expect(service.addFavorite('u1', signed)).rejects.toThrow(
        /up to 200 favorite GIFs/,
      );
      expect(favorites.add).not.toHaveBeenCalled();
      expect(favorites.countByUser).toHaveBeenCalledWith('u1', 'klipy');
    });

    it('lets a re-star through at the limit as a no-op', async () => {
      const favorites = fakeFavorites([], GIF_FAVORITES_MAX, true);
      const service = new GifService(
        fakeSearch(),
        favorites,
        noAccess,
        noBlocks,
      );
      const [signed] = (await service.trending(1)).results;
      await expect(service.addFavorite('u1', signed)).resolves.toBeUndefined();
      expect(favorites.has).toHaveBeenCalledWith('u1', 'klipy', 'dance');
      expect(favorites.add).not.toHaveBeenCalled();
    });

    describe('from a chat message', () => {
      const stored = {
        provider: 'klipy',
        id: 'dance',
        title: 'Happy dance',
        url: dance.full.url,
        width: 498,
        height: 280,
      };
      function accessTo(message: Record<string, unknown>) {
        const messageAndChannel = jest.fn(() =>
          Promise.resolve({
            message: { is_deleted: false, metadata: {}, ...message },
            channel: { type: 'PUBLIC' },
          }),
        );
        return {
          access: { messageAndChannel } as unknown as ChannelAccessService,
          messageAndChannel,
        };
      }

      it('stars the GIF the message shows, after checking it can be read', async () => {
        const favorites = fakeFavorites();
        const { access, messageAndChannel } = accessTo({
          metadata: { gif: stored },
        });
        await new GifService(
          fakeSearch(),
          favorites,
          access,
          noBlocks,
        ).addFavoriteFromMessage('u1', 'ch1', 'm1');
        expect(messageAndChannel).toHaveBeenCalledWith(
          'm1',
          'ch1',
          'u1',
          'read',
          { between: true },
        );
        expect(favorites.add).toHaveBeenCalledWith('u1', {
          provider: 'klipy',
          gif_id: 'dance',
          title: 'Happy dance',
          full_url: dance.full.url,
          full_width: 498,
          full_height: 280,
          preview_url: dance.full.url,
          preview_width: 498,
          preview_height: 280,
        });
      });

      it("stars a forward's GIF, but not once the original is gone", async () => {
        const favorites = fakeFavorites();
        const forward = { message_id: 'm0', gif: stored };
        await new GifService(
          fakeSearch(),
          favorites,
          accessTo({ forwarded_from: forward }).access,
          noBlocks,
        ).addFavoriteFromMessage('u1', 'ch1', 'm1');
        expect(favorites.add).toHaveBeenCalledTimes(1);
        await expect(
          new GifService(
            fakeSearch(),
            favorites,
            accessTo({ forwarded_from: { ...forward, deleted: true } }).access,
            noBlocks,
          ).addFavoriteFromMessage('u1', 'ch1', 'm1'),
        ).rejects.toThrow(InvalidInputError);
      });

      it('refuses a message with no GIF, a deleted one, or another provider', async () => {
        const favorites = fakeFavorites();
        const run = (message: Record<string, unknown>) =>
          new GifService(
            fakeSearch(),
            favorites,
            accessTo(message).access,
            noBlocks,
          ).addFavoriteFromMessage('u1', 'ch1', 'm1');
        await expect(run({})).rejects.toThrow('This message has no GIF');
        await expect(
          run({ is_deleted: true, metadata: { gif: stored } }),
        ).rejects.toThrow('Message not found');
        await expect(
          run({ metadata: { gif: { ...stored, provider: 'tenor' } } }),
        ).rejects.toThrow(InvalidInputError);
        await expect(
          run({
            metadata: { gif: { ...stored, url: 'https://evil.test/a.gif' } },
          }),
        ).rejects.toThrow(InvalidInputError);
        expect(favorites.add).not.toHaveBeenCalled();
      });

      it('refuses a GIF whose author the caller blocked, as a read would hide it', async () => {
        const favorites = fakeFavorites();
        const blocks = {
          blockedIn: jest.fn(() => Promise.resolve(['blocked-user'])),
        } as unknown as ChatBlockService;
        const run = (message: Record<string, unknown>) =>
          new GifService(
            fakeSearch(),
            favorites,
            accessTo(message).access,
            blocks,
          ).addFavoriteFromMessage('u1', 'ch1', 'm1');
        await expect(
          run({ sender_id: 'blocked-user', metadata: { gif: stored } }),
        ).rejects.toThrow('This message has no GIF');
        await expect(
          run({
            sender_id: 'friend',
            forwarded_from: { sender_id: 'blocked-user', gif: stored },
          }),
        ).rejects.toThrow('This message has no GIF');
        expect(blocks.blockedIn).toHaveBeenCalledWith(
          { type: 'PUBLIC' },
          'ch1',
          'u1',
        );
        expect(favorites.add).not.toHaveBeenCalled();
      });

      it('refuses a GIF too narrow to draw, which Favorites would never list', async () => {
        const favorites = fakeFavorites();
        await expect(
          new GifService(
            fakeSearch(),
            favorites,
            accessTo({
              metadata: { gif: { ...stored, width: 900, height: 100 } },
            }).access,
            noBlocks,
          ).addFavoriteFromMessage('u1', 'ch1', 'm1'),
        ).rejects.toThrow(InvalidInputError);
        expect(favorites.add).not.toHaveBeenCalled();
      });

      it('holds a message GIF to the same limit', async () => {
        const favorites = fakeFavorites([], GIF_FAVORITES_MAX);
        await expect(
          new GifService(
            fakeSearch(),
            favorites,
            accessTo({ metadata: { gif: stored } }).access,
            noBlocks,
          ).addFavoriteFromMessage('u1', 'ch1', 'm1'),
        ).rejects.toThrow(/up to 200 favorite GIFs/);
      });
    });

    it("unstars by this server's provider", async () => {
      const favorites = fakeFavorites();
      await new GifService(
        fakeSearch(),
        favorites,
        noAccess,
        noBlocks,
      ).removeFavorite('u1', 'dance');
      expect(favorites.remove).toHaveBeenCalledWith('u1', 'klipy', 'dance');
    });
  });
});
