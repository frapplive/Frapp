import { ChapterSetupService } from './chapter-setup.service';
import type { ChapterDocumentService } from './chapter-document.service';
import type { EventService } from './event.service';
import type { RbacService } from './rbac.service';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { ICouncilChapterInviteRepository } from '#domain/repositories/council-chapter-invite.repository.interface';
import type { ICouncilSchoolShareRepository } from '#domain/repositories/council-school-share.repository.interface';
import type { IInterestFormRepository } from '#domain/repositories/interest-form.repository.interface';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IPnmRepository } from '#domain/repositories/pnm.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';

const CHAPTER = 'ch-1';
const ME = 'user-me';
const NOW = new Date('2026-12-22T12:00:00.000Z');
const LATER = '2026-12-29T12:00:00.000Z';
const EARLIER = '2026-12-01T12:00:00.000Z';

const invite = (extra: object = {}) => ({
  reusable: false,
  expires_at: LATER,
  used_at: null,
  revoked_at: null,
  ...extra,
});

/** A brand-new chapter: its founder, the starter roles, nothing else. */
function setup() {
  const mocks = {
    permissions: jest.fn().mockResolvedValue(['*']),
    countByChapter: jest.fn().mockResolvedValue(1),
    members: jest
      .fn()
      .mockResolvedValue([{ user_id: ME, role_ids: ['president', 'active'] }]),
    invites: jest.fn().mockResolvedValue([]),
    roles: jest.fn().mockResolvedValue([
      {
        id: 'president',
        name: 'President',
        tier_id: 'tier-exec',
        display_order: 1,
        system_key: 'PRESIDENT',
      },
      {
        id: 'treasurer',
        name: 'Treasurer',
        tier_id: 'tier-exec',
        display_order: 2,
        system_key: null,
      },
      {
        id: 'active',
        name: 'Active',
        tier_id: null,
        display_order: 3,
        system_key: 'ACTIVE',
      },
    ]),
    tiers: jest
      .fn()
      .mockResolvedValue([{ id: 'tier-exec', name: 'Exec', position: 0 }]),
    events: jest.fn().mockResolvedValue([]),
    title: jest.fn().mockResolvedValue(null),
    links: jest.fn().mockResolvedValue([]),
    tenant: jest.fn().mockResolvedValue({ recruitment_model: 'open_bidding' }),
    season: jest.fn().mockResolvedValue(null),
    form: jest.fn().mockResolvedValue(null),
    shares: jest.fn().mockResolvedValue([]),
    emailed: jest.fn().mockResolvedValue([]),
  };
  const service = new ChapterSetupService(
    { getEffectivePermissions: mocks.permissions } as unknown as RbacService,
    {
      countByChapter: mocks.countByChapter,
      findByChapter: mocks.members,
    } as unknown as IMemberRepository,
    { findByChapter: mocks.invites } as unknown as IInviteRepository,
    { findByChapter: mocks.roles } as unknown as IRoleRepository,
    { findByChapter: mocks.tiers } as unknown as IRoleTierRepository,
    { findByChapter: mocks.events } as unknown as EventService,
    { firstVisibleTitle: mocks.title } as unknown as ChapterDocumentService,
    {
      findLiveLinksForCouncil: mocks.links,
    } as unknown as IAffiliationRepository,
    { findById: mocks.tenant } as unknown as IChapterRepository,
    { findLatestSeason: mocks.season } as unknown as IPnmRepository,
    { findLiveForm: mocks.form } as unknown as IInterestFormRepository,
    {
      findByCouncil: mocks.shares,
    } as unknown as ICouncilSchoolShareRepository,
    {
      findByCouncil: mocks.emailed,
    } as unknown as ICouncilChapterInviteRepository,
  );
  const line = async (key: string) =>
    (await service.read(CHAPTER, ME, null, 'chapter', NOW)).lines.find(
      (candidate) => candidate.key === key,
    );
  return { service, mocks, line };
}

describe('ChapterSetupService (#6563)', () => {
  it('answers every line undone for the founder of a new chapter', async () => {
    const { service } = setup();

    const { lines } = await service.read(CHAPTER, ME, null, 'chapter', NOW);

    expect(lines.map(({ key, done }) => [key, done])).toEqual([
      ['members', false],
      ['roles', false],
      ['event', false],
      ['document', false],
    ]);
    expect(lines[1]).toMatchObject({ count: 1, only_you: true });
  });

  it('reads only for the lines the caller can do', async () => {
    const { service, mocks } = setup();
    mocks.permissions.mockResolvedValue([
      'members:view',
      'chapter_docs:upload',
    ]);

    const { lines } = await service.read(CHAPTER, ME, null, 'chapter', NOW);

    expect(lines.map((line) => line.key)).toEqual(['document']);
    for (const read of [
      mocks.countByChapter,
      mocks.invites,
      mocks.members,
      mocks.events,
    ]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it('is empty for a member who can do none', async () => {
    const { service, mocks } = setup();
    mocks.permissions.mockResolvedValue(['members:view', 'events:create']);

    await expect(
      service.read(CHAPTER, ME, null, 'chapter', NOW),
    ).resolves.toEqual({
      lines: [],
    });
  });

  it('drops the line of a module that is off', async () => {
    const { service } = setup();

    const { lines } = await service.read(
      CHAPTER,
      ME,
      { documents: false },
      'chapter',
      NOW,
    );

    expect(lines.map((line) => line.key)).toEqual([
      'members',
      'roles',
      'event',
    ]);
  });

  it('counts personal invites that wait, not the chapter link or spent ones', async () => {
    const { mocks, line } = setup();
    mocks.invites.mockResolvedValue([
      invite({ reusable: true }),
      invite({ expires_at: EARLIER }),
      invite({ revoked_at: EARLIER, used_at: EARLIER }),
    ]);
    expect(await line('members')).toMatchObject({ done: false, waiting: 0 });

    mocks.invites.mockResolvedValue([invite(), invite({ reusable: true })]);
    expect(await line('members')).toMatchObject({
      done: true,
      count: 1,
      waiting: 1,
    });
  });

  it('is done with roles once a second person holds an office', async () => {
    const { mocks, line } = setup();
    mocks.members.mockResolvedValue([
      { user_id: ME, role_ids: ['president'] },
      { user_id: 'user-b', role_ids: ['active'] },
    ]);
    expect(await line('roles')).toMatchObject({ done: false, only_you: true });

    mocks.members.mockResolvedValue([
      { user_id: ME, role_ids: ['president'] },
      { user_id: 'user-b', role_ids: ['active', 'treasurer'] },
    ]);
    expect(await line('roles')).toMatchObject({
      done: true,
      count: 2,
      only_you: false,
    });
  });

  it('names the next event, else the latest past one', async () => {
    const { mocks, line } = setup();
    const next = { name: 'Chapter meeting', start_time: LATER };
    mocks.events.mockResolvedValueOnce([next, { name: 'Formal' }]);
    expect(await line('event')).toMatchObject({
      done: true,
      name: 'Chapter meeting',
      starts_at: LATER,
    });

    mocks.events.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { name: 'First', start_time: EARLIER },
      { name: 'Last', start_time: EARLIER },
    ]);
    expect(await line('event')).toMatchObject({ done: true, name: 'Last' });
    // Through the caller's own access both times.
    for (const call of mocks.events.mock.calls) {
      expect(call.slice(0, 2)).toEqual([CHAPTER, ME]);
    }
  });

  it('names a document', async () => {
    const { mocks, line } = setup();
    mocks.title.mockResolvedValue('Bylaws 2026');
    expect(await line('document')).toMatchObject({
      done: true,
      name: 'Bylaws 2026',
    });
  });

  it('fails whole when one read fails', async () => {
    const { service, mocks } = setup();
    mocks.title.mockRejectedValue(new Error('down'));

    await expect(
      service.read(CHAPTER, ME, null, 'chapter', NOW),
    ).rejects.toThrow('down');
  });

  describe("a council's (#8757)", () => {
    const council = async (mocksOver: (m: Mocks) => void) => {
      const { service, mocks } = setup();
      mocksOver(mocks);
      return (await service.read(CHAPTER, ME, null, 'council', NOW)).lines;
    };
    type Mocks = ReturnType<typeof setup>['mocks'];

    it('is chapters, officers, the season, the form and the school, undone for a new one', async () => {
      const lines = await council(() => undefined);
      expect(lines.map(({ key, done }) => [key, done])).toEqual([
        ['council-chapters', false],
        ['council-officers', false],
        ['council-season', false],
        ['council-form', false],
        ['council-school', false],
      ]);
    });

    it('asks a council that runs no recruitment for no season or form', async () => {
      const lines = await council((mocks) =>
        mocks.tenant.mockResolvedValue({ recruitment_model: 'none' }),
      );
      expect(lines.map(({ key }) => key)).toEqual([
        'council-chapters',
        'council-officers',
        'council-school',
      ]);
    });

    it.each([
      ['open or still to come', LATER, { done: true, name: 'Spring 2027' }],
      ['over', EARLIER, { done: false, name: null }],
    ])('reads the season when the latest is %s', async (_, closes_at, is) => {
      const lines = await council((mocks) =>
        mocks.season.mockResolvedValue({ term: 'Spring 2027', closes_at }),
      );
      expect(lines.find(({ key }) => key === 'council-season')).toMatchObject(
        is,
      );
    });

    it.each([true, false])(
      'ticks the form by whether it is open: %s',
      async (is_open) => {
        const lines = await council((mocks) =>
          mocks.form.mockResolvedValue({ is_open }),
        );
        expect(lines.find(({ key }) => key === 'council-form')?.done).toBe(
          is_open,
        );
      },
    );

    it('names the one school address, and counts more', async () => {
      const school = async (emails: string[]) =>
        (
          await council((mocks) =>
            mocks.shares.mockResolvedValue(emails.map((email) => ({ email }))),
          )
        ).find(({ key }) => key === 'council-school');
      await expect(school(['fsl@example.edu'])).resolves.toMatchObject({
        done: true,
        count: 1,
        name: 'fsl@example.edu',
      });
      await expect(school(['a@x.edu', 'b@x.edu'])).resolves.toMatchObject({
        done: true,
        count: 2,
        name: null,
      });
    });

    it('counts chapters that joined and ones the council asked, not one on hold or one asking', async () => {
      const [chapters] = await council((mocks) =>
        mocks.links.mockResolvedValue([
          { status: 'accepted' },
          { status: 'proposed', proposed_by_side: 'council' },
          { status: 'proposed', proposed_by_side: 'council' },
          { status: 'proposed', proposed_by_side: 'chapter' },
          { status: 'suspended' },
        ]),
      );
      expect(chapters).toMatchObject({ done: true, count: 1, waiting: 2 });
    });

    it("counts one invited by an officer's email (#9071)", async () => {
      const [chapters] = await council((mocks) =>
        mocks.emailed.mockResolvedValue([{ id: 'invite-1' }]),
      );
      expect(chapters).toMatchObject({ done: true, count: 0, waiting: 1 });
    });

    it('stays undone with only a chapter on hold', async () => {
      const [chapters] = await council((mocks) =>
        mocks.links.mockResolvedValue([{ status: 'suspended' }]),
      );
      expect(chapters.done).toBe(false);
    });

    it('stays undone while only a chapter has asked', async () => {
      const [chapters] = await council((mocks) =>
        mocks.links.mockResolvedValue([
          { status: 'proposed', proposed_by_side: 'chapter' },
        ]),
      );
      expect(chapters).toMatchObject({ done: false, waiting: 0 });
    });

    it('ticks Officers once one is invited by name', async () => {
      const [, officers] = await council((mocks) =>
        mocks.invites.mockResolvedValue([invite()]),
      );
      expect(officers).toMatchObject({ done: true, count: 1, waiting: 1 });
    });

    it('gives an officer who can only invite the one line', async () => {
      const lines = await council((mocks) =>
        mocks.permissions.mockResolvedValue(['members:invite']),
      );
      expect(lines.map(({ key }) => key)).toEqual(['council-officers']);
    });
  });
});
