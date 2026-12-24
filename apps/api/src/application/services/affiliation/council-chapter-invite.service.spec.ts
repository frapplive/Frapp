import type { ConfigService } from '@nestjs/config';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { CouncilChapterInviteRow } from '#domain/entities/council-chapter-invite.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type {
  ChapterDirectorySearchResult,
  IChapterDirectoryRepository,
} from '#domain/repositories/chapter-directory.repository.interface';
import type { ICouncilChapterInviteRepository } from '#domain/repositories/council-chapter-invite.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { AnalyticsService } from '../analytics.service';
import { CouncilChapterInviteService } from './council-chapter-invite.service';

const NOW = new Date('2026-12-26T18:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const SCHOOL = 'Northfield University';

const row = (
  id: string,
  org_name: string,
  archetype = 'ifc',
): ChapterDirectorySearchResult => ({
  id,
  org_name,
  org_letters: '',
  archetype,
  chapter_designation: null,
  university: SCHOOL,
  university_short: 'NU',
  founded_year: null,
  default_colors: {},
  website: null,
});

const invite = (
  over: Partial<CouncilChapterInviteRow> = {},
): CouncilChapterInviteRow => ({
  id: 'invite',
  council_id: 'ifc',
  directory_id: 'beta',
  email: 'morgan@example.com',
  invited_by: 'jordan',
  created_at: '2026-12-24T18:00:00Z',
  sent_at: null,
  notice_due_at: null,
  notice_sent: 0,
  notice_attempts: 1,
  ...over,
});

const council = {
  id: 'ifc',
  kind: 'council',
  name: 'Interfraternity Council',
  council_type: 'ifc',
  council_school_id: 'school',
  council_verified_at: '2026-12-23T18:00:00Z',
};

function setup({
  invites = [],
  onFrapp = {},
  links = [],
  listing = council,
}: {
  invites?: CouncilChapterInviteRow[];
  onFrapp?: Record<string, string>;
  links?: { chapter_id: string }[];
  listing?: Omit<typeof council, 'council_verified_at'> & {
    council_verified_at: string | null;
  };
} = {}) {
  const rows = [
    row('beta', 'Beta Theta Omega'),
    row('alpha', 'Alpha Kappa Rho'),
    row('delta', 'Delta Lambda Mu', 'npc'),
  ];
  const linkedTo = (ids: readonly string[]) =>
    new Map(ids.flatMap((id) => (onFrapp[id] ? [[id, onFrapp[id]]] : [])));
  const repo = {
    findByCouncil: jest.fn().mockResolvedValue(invites),
    findByEmail: jest.fn().mockResolvedValue(invites),
    save: jest.fn((saved: object) => Promise.resolve(invite(saved))),
    delete: jest.fn().mockResolvedValue(true),
    claimDue: jest.fn().mockResolvedValue([]),
    settleSent: jest.fn().mockResolvedValue(undefined),
  };
  const email = {
    sendCouncilChapterInviteEmail: jest.fn().mockResolvedValue(true),
  };
  const trackForChapter = jest.fn().mockResolvedValue(undefined);
  const service = new CouncilChapterInviteService(
    repo as unknown as ICouncilChapterInviteRepository,
    {
      findListings: jest.fn().mockResolvedValue([listing]),
      findLiveLinksForCouncil: jest.fn().mockResolvedValue(links),
    } as unknown as IAffiliationRepository,
    {
      findAtUniversity: jest.fn().mockResolvedValue(rows),
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(rows.filter((found) => ids.includes(found.id))),
      ),
      findLinkedIds: jest.fn((ids: string[]) =>
        Promise.resolve(new Set(linkedTo(ids).keys())),
      ),
      findLinkedChapters: jest.fn((ids: string[]) =>
        Promise.resolve(linkedTo(ids)),
      ),
    } as unknown as IChapterDirectoryRepository,
    {
      findById: jest.fn().mockResolvedValue({ directory_university: SCHOOL }),
    } as unknown as ISchoolRepository,
    email as unknown as IEmailProvider,
    { trackForChapter } as unknown as AnalyticsService,
    { get: () => 'https://app.example.com/' } as unknown as ConfigService,
  );
  return { service, repo, email, trackForChapter };
}

const ask = { directory_id: 'beta', email: ' Morgan@Example.com ' };

describe('CouncilChapterInviteService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  it('offers the chapters at its school of a kind it takes, by name', async () => {
    const { service } = setup();
    const offered = await service.candidates('ifc');
    expect(offered.map((chapter) => chapter.name)).toEqual([
      'Alpha Kappa Rho',
      'Beta Theta Omega',
    ]);
  });

  it("leaves out one it invited and one that's on Frapp", async () => {
    const { service } = setup({
      invites: [invite()],
      onFrapp: { alpha: 'chapter-alpha' },
    });
    await expect(service.candidates('ifc')).resolves.toEqual([]);
  });

  it('saves the address as it is matched, and writes to it at once', async () => {
    const { service, repo, trackForChapter } = setup();
    const made = await service.invite('ifc', 'jordan', ask);
    expect(repo.save).toHaveBeenCalledWith({
      council_id: 'ifc',
      directory_id: 'beta',
      email: 'morgan@example.com',
      invited_by: 'jordan',
    });
    expect(repo.claimDue).toHaveBeenCalledWith(1, 'invite');
    expect(made).toMatchObject({
      id: 'invite',
      chapter: { directory_id: 'beta', name: 'Beta Theta Omega' },
      chapter_id: null,
    });
    expect(trackForChapter).toHaveBeenCalledWith(
      'council_chapter_invite_changed',
      'ifc',
      { step: 'invited' },
    );
  });

  it("refuses a chapter it isn't offered, and one that joined Frapp", async () => {
    const other = setup();
    await expect(
      other.service.invite('ifc', 'jordan', { ...ask, directory_id: 'delta' }),
    ).rejects.toMatchObject({
      body: { code: 'affiliation.not_found' },
    });
    const taken = setup({ onFrapp: { beta: 'chapter-beta' } });
    await expect(
      taken.service.invite('ifc', 'jordan', ask),
    ).rejects.toMatchObject({
      body: { code: 'chapter.already_on_frapp' },
    });
    expect(other.repo.save).not.toHaveBeenCalled();
    expect(taken.repo.save).not.toHaveBeenCalled();
  });

  it('points at the chapter once somebody else set it up, until it is linked', async () => {
    const onFrapp = { beta: 'chapter-beta' };
    const waiting = setup({ invites: [invite()], onFrapp });
    await expect(waiting.service.list('ifc')).resolves.toEqual([
      expect.objectContaining({ id: 'invite', chapter_id: 'chapter-beta' }),
    ]);
    const linked = setup({
      invites: [invite()],
      onFrapp,
      links: [{ chapter_id: 'chapter-beta' }],
    });
    await expect(linked.service.list('ifc')).resolves.toEqual([]);
  });

  it("refuses to cancel an invite that isn't the council's", async () => {
    const { service, repo } = setup();
    repo.delete.mockResolvedValue(false);
    await expect(service.cancel('ifc', 'other')).rejects.toMatchObject({
      body: { code: 'affiliation.not_found' },
    });
  });

  describe('what waits for the reader', () => {
    it('is the directory row, for the address the invite went to', async () => {
      const { service, repo } = setup({ invites: [invite()] });
      await expect(service.waitingFor('Morgan@example.com')).resolves.toEqual([
        {
          id: 'invite',
          council_name: 'Interfraternity Council',
          chapter: { ...row('beta', 'Beta Theta Omega'), on_frapp: false },
        },
      ]);
      expect(repo.findByEmail).toHaveBeenCalledWith('morgan@example.com');
    });

    it('is nothing without an address, or before the council is approved', async () => {
      const none = setup({ invites: [invite()] });
      await expect(none.service.waitingFor(null)).resolves.toEqual([]);
      expect(none.repo.findByEmail).not.toHaveBeenCalled();
      const pending = setup({
        invites: [invite()],
        listing: { ...council, council_verified_at: null },
      });
      await expect(
        pending.service.waitingFor('morgan@example.com'),
      ).resolves.toEqual([]);
    });

    it('is gone once the chapter is on Frapp', async () => {
      const { service } = setup({
        invites: [invite()],
        onFrapp: { beta: 'chapter-beta' },
      });
      await expect(service.waitingFor('morgan@example.com')).resolves.toEqual(
        [],
      );
    });
  });

  describe('the email', () => {
    it.each([
      [0, false, new Date(NOW.getTime() + 3 * DAY)],
      [1, true, new Date(NOW.getTime() + 7 * DAY)],
      [2, true, null],
    ])(
      'after %i sent: reminder %s, next due %s',
      async (sent, reminder, next) => {
        const { service, repo, email } = setup();
        const claimed = invite({ notice_sent: sent });
        repo.claimDue.mockResolvedValue([claimed]);
        await expect(service.sendDue()).resolves.toEqual({
          sent: 1,
          failed: 0,
        });
        expect(email.sendCouncilChapterInviteEmail).toHaveBeenCalledWith({
          to: 'morgan@example.com',
          councilName: 'Interfraternity Council',
          chapterName: 'Beta Theta Omega',
          reminder,
          setUpUrl: 'https://app.example.com/join',
        });
        expect(repo.settleSent).toHaveBeenCalledWith(claimed, next);
      },
    );

    it('stays owed when it could not be sent', async () => {
      const { service, repo, email } = setup();
      repo.claimDue.mockResolvedValue([invite()]);
      email.sendCouncilChapterInviteEmail.mockResolvedValue(false);
      await expect(service.sendDue()).resolves.toEqual({ sent: 0, failed: 1 });
      expect(repo.settleSent).not.toHaveBeenCalled();
    });
  });
});
