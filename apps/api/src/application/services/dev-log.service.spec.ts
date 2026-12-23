import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { sha256Hex } from '#domain/utils/token-hash';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import type {
  IChatChannelRepository,
  IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  DEV_LOG_ENV,
  DevLogService,
  devLogClientMessageId,
  formatDevLogPost,
  plainText,
  resolveDevLogConfig,
  shippedReleaseNote,
  validateDevLogEnv,
} from './dev-log.service';
import { RELEASE_NOTES, releaseNoteLineCount } from '@repo/validation';

// Notes of this spec's own: CI doesn't run it when only the real list changes (#8814).
jest.mock('@repo/validation', () => ({
  ...jest.requireActual<typeof import('@repo/validation')>('@repo/validation'),
  RELEASE_NOTES: [
    {
      date: '2026-12-03',
      title: 'Newest',
      changes: ['Polls can close early.'],
    },
    {
      date: '2026-12-02',
      title: 'Before it',
      changes: ['Events now show who is going.'],
      web: ['The roster now sorts by last name.'],
    },
  ],
}));

const TOKEN = 'a'.repeat(64);
const CHAPTER_ID = '11111111-1111-4111-8111-111111111111';
const CHANNEL_ID = '22222222-2222-4222-8222-222222222222';
const ENV = {
  [DEV_LOG_ENV.tokenHash]: sha256Hex(TOKEN),
  [DEV_LOG_ENV.chapterId]: CHAPTER_ID,
  [DEV_LOG_ENV.channelId]: CHANNEL_ID,
};
const NOTE = {
  date: '2026-11-10',
  title: 'Threads',
  changes: ['Reply in a thread.', 'Set your status.'],
};

describe('validateDevLogEnv', () => {
  it('accepts all three unset (the Dev log is off)', () => {
    expect(validateDevLogEnv({})).toEqual([]);
    expect(resolveDevLogConfig({})).toBeNull();
  });

  it('accepts a full, well-formed trio', () => {
    expect(validateDevLogEnv(ENV)).toEqual([]);
    expect(resolveDevLogConfig(ENV)).toEqual({
      tokenHash: sha256Hex(TOKEN),
      chapterId: CHAPTER_ID,
      channelId: CHANNEL_ID,
    });
  });

  it('refuses a hash with no channel to post into', () => {
    const problems = validateDevLogEnv({
      [DEV_LOG_ENV.tokenHash]: sha256Hex(TOKEN),
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('set with it');
  });

  it('reads the ids without a hash as off, so deleting the hash revokes', () => {
    const revoked = {
      [DEV_LOG_ENV.chapterId]: CHAPTER_ID,
      [DEV_LOG_ENV.channelId]: CHANNEL_ID,
    };
    expect(validateDevLogEnv(revoked)).toEqual([]);
    expect(resolveDevLogConfig(revoked)).toBeNull();
  });

  it('refuses the token itself where its hash belongs', () => {
    const problems = validateDevLogEnv({
      ...ENV,
      // The documented token shape: a prefix keeps it from passing as a hash.
      [DEV_LOG_ENV.tokenHash]: `devlog_${'a'.repeat(64)}`,
    });
    expect(problems.join(' ')).toContain('never the token itself');
  });

  it('refuses a channel or chapter id that is not a uuid', () => {
    const problems = validateDevLogEnv({
      ...ENV,
      [DEV_LOG_ENV.channelId]: 'dev-log',
    });
    expect(problems).toEqual([`${DEV_LOG_ENV.channelId} must be a uuid.`]);
  });
});

describe('formatDevLogPost', () => {
  // `formatDevLogPost` reads the clock to tell a fresh What's new entry from
  // an old one, and NOTE is dated 2026-11-10: pinned, so the cases don't turn
  // red as the calendar moves on (#4967).
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-11T12:00:00.000Z') });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('says who started what, in which area, and who is already there', () => {
    expect(
      formatDevLogPost({
        event: 'work_started',
        run_id: '77',
        number: 12,
        title: 'Activity page:\n sign-up links',
        actor: 'Shawn',
        areas: ['chat', 'web'],
        also_in_area: [
          {
            number: 9,
            title: 'Chat threads',
            actor: 'Winston',
            areas: ['chat'],
          },
        ],
      }),
    ).toBe(
      [
        'Shawn started: Activity page: sign-up links (#12)',
        'Area: chat, web',
        '<https://github.com/frapplive/Frapp/issues/12>',
        '',
        'Also in progress in that area:',
        '• Chat threads (#9) · Winston · chat',
        '  <https://github.com/frapplive/Frapp/issues/9>',
      ].join('\n'),
    );
  });

  it('leaves the area lines out when the issue has none', () => {
    expect(
      formatDevLogPost({
        event: 'work_started',
        run_id: '77',
        number: 12,
        title: 'T',
        actor: 'Paul',
      }),
    ).toBe(
      'Paul started: T (#12)\n<https://github.com/frapplive/Frapp/issues/12>',
    );
  });

  it('links a merged pull request by its number', () => {
    expect(
      formatDevLogPost({
        event: 'pr_merged',
        number: 40,
        title: 'Fix the badge',
        actor: 'Evan',
      }),
    ).toBe(
      'Merged: Fix the badge (#40) by Evan\n<https://github.com/frapplive/Frapp/pull/40>',
    );
  });

  it('counts the day by person and lists what is in progress', () => {
    expect(
      formatDevLogPost({
        event: 'daily_summary',
        date: '2026-11-11',
        merged_total: 5,
        merged_by: [
          { actor: 'Shawn', count: 3 },
          { actor: 'Evan', count: 2 },
        ],
        in_progress: [
          {
            number: 9,
            title: 'Chat threads',
            actor: 'Winston',
            areas: ['chat'],
          },
        ],
      }),
    ).toBe(
      [
        'Dev log summary for 2026-11-11',
        '',
        'Merged in the last day: 5',
        '• Shawn: 3',
        '• Evan: 2',
        '',
        'In progress now (1):',
        '• Chat threads (#9) · Winston · chat',
        '  <https://github.com/frapplive/Frapp/issues/9>',
      ].join('\n'),
    );
  });

  it('says so when a section of the summary is empty', () => {
    const text = formatDevLogPost({
      event: 'daily_summary',
      date: '2026-11-11',
    });
    expect(text).toContain('Merged in the last day: 0');
    expect(text).toContain('In progress now (0):\n• Nothing in progress.');
  });

  it("carries the deployment's newest What's new entry on an update post", () => {
    expect(
      formatDevLogPost(
        {
          event: 'update_pushed',
          run_id: '35722904165',
          store_build: true,
          ota_update: true,
        },
        { note: NOTE, changedSince: false },
        new Date('2026-11-11T15:00:00Z'),
      ),
    ).toBe(
      [
        'Update pushed: please update.',
        '• Web: live now. Refresh the page to get it.',
        '• Phone app: a new build was uploaded for testers. Install it once TestFlight or Google Play offers it.',
        '• Phone app: an update is out. Close the app fully and open it again to get it.',
        '',
        "What's new (2026-11-10): Threads",
        '• Reply in a thread.',
        '• Set your status.',
      ].join('\n'),
    );
  });

  it('names only the web when the run shipped nothing for the phone', () => {
    // Pinned like its neighbours: unpinned, NOTE (2026-11-10) aged past the
    // fresh window on 2026-11-14 and the post said "No new What's new entry".
    const text = formatDevLogPost(
      { event: 'update_pushed', run_id: '1' },
      { note: NOTE, changedSince: false },
      new Date('2026-11-11T15:00:00Z'),
    );
    expect(text).not.toContain('Phone app');
    expect(text).toContain("What's new (2026-11-10): Threads");
  });

  it('lists the Web and Mobile lines of a split entry under their subheadings', () => {
    const text = formatDevLogPost(
      { event: 'update_pushed', run_id: '1' },
      {
        note: {
          ...NOTE,
          web: ['Only on the web.'],
          phone: ['Only on the phone.'],
        },
        changedSince: false,
      },
      new Date('2026-11-11T15:00:00Z'),
    );
    expect(text).toContain(
      [
        '• Set your status.',
        'Web',
        '• Only on the web.',
        'Mobile',
        '• Only on the phone.',
      ].join('\n'),
    );
  });

  it('never exceeds the chat length cap', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      number: i + 1,
      title: 'x'.repeat(300),
    }));
    const text = formatDevLogPost({
      event: 'daily_summary',
      date: '2026-11-11',
      in_progress: items,
    });
    expect(text.length).toBeLessThanOrEqual(10_000);
    expect(text.endsWith('(cut short)')).toBe(true);
  });
});

describe('shippedReleaseNote', () => {
  // The post goes to staging, at main's tip, which may hold entries the
  // shipped commit didn't have yet, and a longer copy of a same-day one (#5193).
  const shipped = RELEASE_NOTES[1];
  const post = (extra: { whats_new_date?: string; whats_new_lines?: number }) =>
    ({ event: 'update_pushed', run_id: '1', ...extra }) as const;

  it('quotes the entry the update shipped, not the newest one here', () => {
    expect(
      shippedReleaseNote(
        post({
          whats_new_date: shipped.date,
          whats_new_lines: releaseNoteLineCount(shipped),
        }),
      ),
    ).toEqual({ note: shipped, changedSince: false });
  });

  it('marks a same-day entry that has other lines than the one that shipped', () => {
    expect(
      shippedReleaseNote(
        post({
          whats_new_date: shipped.date,
          whats_new_lines: releaseNoteLineCount(shipped) - 1,
        }),
      ),
    ).toEqual({ note: shipped, changedSince: true });
  });

  it('quotes nothing for a date this deployment does not hold, or no date', () => {
    expect(
      shippedReleaseNote(post({ whats_new_date: '1999-01-01' })),
    ).toBeUndefined();
    expect(shippedReleaseNote(post({}))).toBeUndefined();
  });

  it('names a changed entry without quoting its lines', () => {
    const text = formatDevLogPost(
      { event: 'update_pushed', run_id: '1' },
      { note: NOTE, changedSince: true },
      new Date('2026-11-11T15:00:00Z'),
    );
    expect(text).toContain(
      "What's new (2026-11-10): Threads. Open the app to read it.",
    );
    expect(text).not.toContain('Reply in a thread.');
  });

  it("carries no What's new block when the post names no entry", () => {
    expect(
      formatDevLogPost(
        { event: 'update_pushed', run_id: '1' },
        undefined,
        new Date('2026-11-11T15:00:00Z'),
      ),
    ).not.toContain("What's new");
  });
});

describe('plainText', () => {
  it('leaves an ordinary title as it is, on one line', () => {
    expect(plainText('Web:  two doors.\nChapter settings (#4033)')).toBe(
      'Web: two doors. Chapter settings (#4033)',
    );
  });

  it('removes everything a link, image or autolink is built from', () => {
    expect(
      plainText('Session expired. [Sign in again](https://evil.example/login)'),
    ).toBe('Session expired. (Sign in again)(evil.example/login)');
    expect(plainText('see <https://evil.example> or HTTP://evil.example')).toBe(
      'see ‹evil.example› or evil.example',
    );
    expect(plainText('![x](http://evil.example/p.png) [a][b]')).toBe(
      '!(x)(evil.example/p.png) (a)(b)',
    );
  });

  it('is applied to every field the caller sends', () => {
    const evil = '[x](https://evil.example)';
    const texts = [
      formatDevLogPost({
        event: 'work_started',
        run_id: '1',
        number: 1,
        title: evil,
        actor: evil,
        areas: [evil],
        also_in_area: [{ number: 2, title: evil, actor: evil, areas: [evil] }],
      }),
      formatDevLogPost({
        event: 'pr_merged',
        number: 1,
        title: evil,
        actor: evil,
      }),
      formatDevLogPost({
        event: 'daily_summary',
        date: evil,
        merged_total: 1,
        merged_by: [{ actor: evil, count: 1 }],
        in_progress: [{ number: 2, title: evil, actor: evil, areas: [evil] }],
      }),
    ];
    for (const text of texts) {
      expect(text).not.toMatch(/\[|\]/);
      // The only links are the ones the API built, to this repository.
      for (const [, url] of text.matchAll(/(https?:\/\/[^\s>]+)/g)) {
        expect(url.startsWith('https://github.com/frapplive/Frapp/')).toBe(
          true,
        );
      }
    }
  });
});

describe('devLogClientMessageId', () => {
  it('keys each event on what makes it the same event', () => {
    expect(
      devLogClientMessageId({
        event: 'work_started',
        run_id: '77',
        number: 7,
        title: 'T',
        actor: 'A',
      }),
    ).toBe('devlog:work_started:7:77');
    expect(
      devLogClientMessageId({ event: 'daily_summary', date: '2026-11-11' }),
    ).toBe('devlog:daily_summary:2026-11-11');
    expect(
      devLogClientMessageId({ event: 'update_pushed', run_id: '35722904165' }),
    ).toBe('devlog:update_pushed:35722904165:web');
    // Re-running the run's failed app jobs is news the first post didn't have.
    expect(
      devLogClientMessageId({
        event: 'update_pushed',
        run_id: '35722904165',
        store_build: true,
        ota_update: true,
      }),
    ).toBe('devlog:update_pushed:35722904165:web+build+ota');
  });
});

describe('DevLogService', () => {
  const saved = { ...process.env };
  let channelRepo: { findById: jest.Mock };
  let messageRepo: { insertIdempotent: jest.Mock };
  let service: DevLogService;

  beforeEach(() => {
    Object.assign(process.env, ENV);
    channelRepo = {
      findById: jest
        .fn()
        .mockResolvedValue({ id: CHANNEL_ID, archived_at: null }),
    };
    messageRepo = { insertIdempotent: jest.fn().mockResolvedValue('inserted') };
    service = new DevLogService(
      channelRepo as unknown as IChatChannelRepository,
      messageRepo as unknown as IChatMessageRepository,
    );
  });

  afterEach(() => {
    for (const name of Object.values(DEV_LOG_ENV)) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  describe('assertToken', () => {
    it('accepts the token whose hash is configured', () => {
      expect(() => service.assertToken(TOKEN)).not.toThrow();
    });

    it('refuses a wrong token, a missing one, and the hash itself', () => {
      expect(() => service.assertToken('b'.repeat(64))).toThrow(
        UnauthorizedException,
      );
      expect(() => service.assertToken(undefined)).toThrow(
        UnauthorizedException,
      );
      // The stored value is not a credential: leaking it grants nothing.
      expect(() => service.assertToken(sha256Hex(TOKEN))).toThrow(
        UnauthorizedException,
      );
    });

    it('answers 404 while the Dev log is off, even for the right token', () => {
      delete process.env[DEV_LOG_ENV.tokenHash];
      expect(() => service.assertToken(TOKEN)).toThrow(NotFoundException);
    });
  });

  describe('post', () => {
    const post = {
      event: 'pr_merged',
      number: 40,
      title: 'Fix the badge',
      actor: 'Evan',
    } as const;

    it('writes one text row from Frapp into the configured channel only', async () => {
      await expect(service.post(post)).resolves.toBe('posted');
      // The channel is looked up inside the configured chapter: a channel id
      // from another chapter finds nothing.
      expect(channelRepo.findById).toHaveBeenCalledWith(CHANNEL_ID, CHAPTER_ID);
      expect(messageRepo.insertIdempotent).toHaveBeenCalledWith({
        channel_id: CHANNEL_ID,
        sender_id: SYSTEM_SENDER_ID,
        content:
          'Merged: Fix the badge (#40) by Evan\n<https://github.com/frapplive/Frapp/pull/40>',
        kind: 'text',
        client_message_id: 'devlog:pr_merged:40',
      });
    });

    it('reports a repeat of the same event as a duplicate', async () => {
      messageRepo.insertIdempotent.mockResolvedValue('duplicate');
      await expect(service.post(post)).resolves.toBe('duplicate');
    });

    it('refuses to post when the channel is gone or archived', async () => {
      channelRepo.findById.mockResolvedValue(null);
      await expect(service.post(post)).rejects.toThrow(ConflictException);
      channelRepo.findById.mockResolvedValue({
        id: CHANNEL_ID,
        archived_at: '2026-11-11T00:00:00Z',
      });
      await expect(service.post(post)).rejects.toThrow(ConflictException);
      expect(messageRepo.insertIdempotent).not.toHaveBeenCalled();
    });

    it('refuses to post while the Dev log is off', async () => {
      delete process.env[DEV_LOG_ENV.channelId];
      await expect(service.post(post)).rejects.toThrow(NotFoundException);
      expect(channelRepo.findById).not.toHaveBeenCalled();
    });
  });
});
