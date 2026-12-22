import { ChapterSetupService } from './chapter-setup.service';
import type { ChapterDocumentService } from './chapter-document.service';
import type { EventService } from './event.service';
import type { RbacService } from './rbac.service';
import type { StudyService } from './study.service';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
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
    zones: jest.fn().mockResolvedValue([]),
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
    { listGeofences: mocks.zones } as unknown as StudyService,
  );
  const line = async (key: string) =>
    (await service.read(CHAPTER, ME, null, NOW)).lines.find(
      (candidate) => candidate.key === key,
    );
  return { service, mocks, line };
}

describe('ChapterSetupService (#6563)', () => {
  it('answers every line undone for the founder of a new chapter', async () => {
    const { service } = setup();

    const { lines } = await service.read(CHAPTER, ME, null, NOW);

    expect(lines.map(({ key, done }) => [key, done])).toEqual([
      ['members', false],
      ['roles', false],
      ['event', false],
      ['document', false],
      ['study-zone', false],
    ]);
    expect(lines[1]).toMatchObject({ count: 1, only_you: true });
  });

  it('reads only for the lines the caller can do', async () => {
    const { service, mocks } = setup();
    mocks.permissions.mockResolvedValue(['members:view', 'geofences:manage']);

    const { lines } = await service.read(CHAPTER, ME, null, NOW);

    expect(lines.map((line) => line.key)).toEqual(['study-zone']);
    for (const read of [
      mocks.countByChapter,
      mocks.invites,
      mocks.members,
      mocks.events,
      mocks.title,
    ]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it('is empty for a member who can do none', async () => {
    const { service, mocks } = setup();
    mocks.permissions.mockResolvedValue(['members:view', 'events:create']);

    await expect(service.read(CHAPTER, ME, null, NOW)).resolves.toEqual({
      lines: [],
    });
  });

  it('drops the line of a module that is off', async () => {
    const { service } = setup();

    const { lines } = await service.read(
      CHAPTER,
      ME,
      { geofences: false },
      NOW,
    );

    expect(lines.map((line) => line.key)).not.toContain('study-zone');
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

  it('names a document, and only an active zone', async () => {
    const { mocks, line } = setup();
    mocks.title.mockResolvedValue('Bylaws 2026');
    mocks.zones.mockResolvedValue([{ name: 'Old library', is_active: false }]);
    expect(await line('document')).toMatchObject({
      done: true,
      name: 'Bylaws 2026',
    });
    expect(await line('study-zone')).toMatchObject({ done: false, name: null });

    mocks.zones.mockResolvedValue([{ name: 'Library', is_active: true }]);
    expect(await line('study-zone')).toMatchObject({
      done: true,
      name: 'Library',
    });
  });

  it('fails whole when one read fails', async () => {
    const { service, mocks } = setup();
    mocks.zones.mockRejectedValue(new Error('down'));

    await expect(service.read(CHAPTER, ME, null, NOW)).rejects.toThrow('down');
  });
});
