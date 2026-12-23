import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import { createChapterGroupRepoMock } from '#test/helpers/chapter-group-repo.mock';
import type { Role } from '#domain/entities/role.entity';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IChatCategoryRepository } from '#domain/repositories/chat.repository.interface';
import { ChannelAccessListService } from './channel-access-list.service';
import { InvalidInputError } from '#domain/errors/domain-error';

function role(id: string, name: string, extra: Partial<Role> = {}): Role {
  return {
    id,
    chapter_id: 'ch-1',
    name,
    system_key: null,
    permissions: [],
    is_system: false,
    display_order: 1,
    color: null,
    mentionable: true,
    tier_id: null,
    permission_overrides: {},
    self_assignable: false,
    created_at: '2026-11-12T00:00:00Z',
    ...extra,
  };
}

describe('ChannelAccessListService.listOptions', () => {
  it('marks only the Everyone role hidden, so no list offers to add it (#4191)', async () => {
    const service = new ChannelAccessListService(
      {
        findByChapter: jest
          .fn()
          .mockResolvedValue([
            role('r-everyone', 'Everyone', { system_key: 'EVERYONE' }),
            role('r-chair', 'Rush Chair'),
          ]),
      } as unknown as IRoleRepository,
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as IRoleTierRepository,
      {
        findByChapter: jest
          .fn()
          .mockResolvedValue([
            { chapter_id: 'ch-1', user_id: 'u1', role_ids: ['r-everyone'] },
          ]),
      } as unknown as IMemberRepository,
      {} as IChatCategoryRepository,
      createChapterGroupRepoMock(),
    );

    const options = await service.listOptions('ch-1');
    expect(
      Object.fromEntries(options.map((option) => [option.name, option.hidden])),
    ).toEqual({ Everyone: true, 'Rush Chair': false });
  });
});

describe('ChannelAccessListService.namesFor (#7833)', () => {
  it('names only the entries asked for, with no member lists, an empty role included', async () => {
    const service = new ChannelAccessListService(
      {
        findByChapter: jest
          .fn()
          .mockResolvedValue([
            role('r-chair', 'Rush Chair'),
            role('r-alumni', 'Alumni'),
          ]),
      } as unknown as IRoleRepository,
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as IRoleTierRepository,
      {
        findByChapter: jest
          .fn()
          .mockResolvedValue([
            { chapter_id: 'ch-1', user_id: 'u1', role_ids: ['r-chair'] },
          ]),
      } as unknown as IMemberRepository,
      {} as IChatCategoryRepository,
      createChapterGroupRepoMock(),
    );

    const names = await service.namesFor('ch-1', [
      'role:r-alumni',
      'role:gone',
    ]);
    expect(names).toEqual([
      expect.objectContaining({ entry: 'role:r-alumni', name: 'Alumni' }),
    ]);
    expect(names[0]).not.toHaveProperty('user_ids');
    expect(await service.namesFor('ch-1', [])).toEqual([]);
  });
});

describe('ChannelAccessListService.listOptions — groups (#4076)', () => {
  it('offers groups after tiers and roles with who is in them, hiding an automatic one nobody is in and every class year and major', async () => {
    const groups = createChapterGroupRepoMock();
    const group = (id: string, name: string, kind: string) => ({
      id,
      chapter_id: 'ch-1',
      kind,
      name,
      color: null,
      mentionable: true,
      pledge_class_id: kind === 'pledge_class' ? `pc-${id}` : null,
      class_year: null,
      major_key: null,
      created_at: '2026-11-12T00:00:00Z',
      updated_at: '2026-11-12T00:00:00Z',
    });
    groups.findByChapter.mockImplementation(async () => [
      group('g-year', 'Class of 2027', 'class_year'),
      group('g-major', 'Music', 'major'),
      group('g-class', 'Alpha', 'pledge_class'),
      group('g-empty', 'Beta', 'pledge_class'),
      { ...group('g-other', 'Elsewhere', 'pledge_class'), chapter_id: 'ch-2' },
    ]);
    groups.findMemberships.mockResolvedValue([
      {
        chapter_id: 'ch-1',
        group_id: 'g-class',
        user_id: 'u2',
        kind: 'pledge_class',
      },
      {
        chapter_id: 'ch-1',
        group_id: 'g-class',
        user_id: 'u1',
        kind: 'pledge_class',
      },
      {
        chapter_id: 'ch-1',
        group_id: 'g-year',
        user_id: 'u1',
        kind: 'class_year',
      },
      {
        chapter_id: 'ch-1',
        group_id: 'g-major',
        user_id: 'u1',
        kind: 'major',
      },
    ]);
    const service = new ChannelAccessListService(
      {
        findByChapter: jest.fn().mockResolvedValue([role('r-chair', 'Chair')]),
      } as unknown as IRoleRepository,
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as IRoleTierRepository,
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as IMemberRepository,
      {} as IChatCategoryRepository,
      groups,
    );

    const options = await service.listOptions('ch-1');

    expect(
      options.map(({ entry, kind, user_ids, hidden }) => ({
        entry,
        kind,
        user_ids,
        hidden,
      })),
    ).toEqual([
      { entry: 'role:r-chair', kind: 'role', user_ids: [], hidden: false },
      {
        entry: 'group:g-class',
        kind: 'group',
        user_ids: ['u1', 'u2'],
        hidden: false,
      },
      { entry: 'group:g-empty', kind: 'group', user_ids: [], hidden: true },
    ]);
  });
});

describe('ChannelAccessListService.normalize — groups (#4076)', () => {
  const FLOOR = '00000000-0000-4000-8000-0000000000f1';
  const YEAR = '00000000-0000-4000-8000-0000000000f2';
  const FOREIGN = '00000000-0000-4000-8000-0000000000f3';
  const MAJOR = '00000000-0000-4000-8000-0000000000f4';
  const service = () => {
    const groups = createChapterGroupRepoMock();
    groups.findByChapter.mockResolvedValue([
      {
        id: FLOOR,
        chapter_id: 'ch-1',
        kind: 'pledge_class',
        name: 'Third floor',
      },
      {
        id: YEAR,
        chapter_id: 'ch-1',
        kind: 'class_year',
        name: 'Class of 2027',
      },
      {
        id: FOREIGN,
        chapter_id: 'ch-2',
        kind: 'pledge_class',
        name: 'Elsewhere',
      },
      { id: MAJOR, chapter_id: 'ch-1', kind: 'major', name: 'Music' },
    ]);
    return new ChannelAccessListService(
      {} as IRoleRepository,
      {} as IRoleTierRepository,
      {} as IMemberRepository,
      {} as IChatCategoryRepository,
      groups,
    );
  };

  it("keeps a chapter group's entry", async () => {
    await expect(
      service().normalize('ch-1', { who_can_see: [`group:${FLOOR}`] }),
    ).resolves.toEqual({ who_can_see: [`group:${FLOOR}`] });
  });

  it("refuses another chapter's group", async () => {
    await expect(
      service().normalize('ch-1', { who_can_post: [`group:${FOREIGN}`] }),
    ).rejects.toThrow(InvalidInputError);
  });

  it('refuses a class year, whose members set their own year', async () => {
    await expect(
      service().normalize('ch-1', { who_can_see: [`group:${YEAR}`] }),
    ).rejects.toThrow(/class year/);
  });

  it('refuses a major, whose members set their own major (#5778)', async () => {
    await expect(
      service().normalize('ch-1', { who_can_post: [`group:${MAJOR}`] }),
    ).rejects.toThrow(/A major can't/);
  });
});

describe('ChannelAccessListService — named people (#8451)', () => {
  const U1 = '00000000-0000-4000-8000-0000000000a1';
  const U2 = '00000000-0000-4000-8000-0000000000a2';
  const FOREIGN_MEMBER = '00000000-0000-4000-8000-0000000000a8';
  const OUTSIDER = '00000000-0000-4000-8000-0000000000a9';

  const makeService = () => {
    const memberRepo = {
      findByChapter: jest.fn().mockResolvedValue([
        { chapter_id: 'ch-1', user_id: U1, role_ids: [] },
        { chapter_id: 'ch-1', user_id: U2, role_ids: [] },
        { chapter_id: 'ch-2', user_id: FOREIGN_MEMBER, role_ids: [] },
      ]),
      findChapterMemberIdentities: jest.fn().mockResolvedValue([
        {
          user_id: U1,
          display_name: 'Jordan Lee',
        },
        {
          user_id: U2,
          display_name: 'Alex Kim',
        },
      ]),
    };
    const service = new ChannelAccessListService(
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as IRoleRepository,
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as IRoleTierRepository,
      memberRepo as unknown as IMemberRepository,
      {} as IChatCategoryRepository,
      createChapterGroupRepoMock(),
    );
    return { service, memberRepo };
  };

  it('keeps and sorts chapter member user: entries when allowUsers is true and reads only the named ids', async () => {
    const { service, memberRepo } = makeService();
    await expect(
      service.forNewChannel('ch-1', 'ROLE_GATED', null, {
        who_can_see: [`user:${U2}`, `user:${U1}`, `user:${U2}`],
      }),
    ).resolves.toMatchObject({
      type: 'ROLE_GATED',
      who_can_see: [`user:${U1}`, `user:${U2}`],
    });
    expect(memberRepo.findByChapter).toHaveBeenCalledWith('ch-1', [U2, U1]);
  });

  it('refuses a user: entry for someone outside the chapter with the exact 400 copy', async () => {
    const { service } = makeService();
    await expect(
      service.normalize(
        'ch-1',
        { who_can_see: [`user:${OUTSIDER}`] },
        { allowUsers: true },
      ),
    ).rejects.toThrow(
      new InvalidInputError(
        "That person isn't in this chapter anymore. Reload and pick again.",
      ),
    );
  });

  it("refuses another chapter's member row even if returned by the repository", async () => {
    const { service } = makeService();
    await expect(
      service.normalize(
        'ch-1',
        { who_can_see: [`user:${FOREIGN_MEMBER}`] },
        { allowUsers: true },
      ),
    ).rejects.toThrow(
      new InvalidInputError(
        "That person isn't in this chapter anymore. Reload and pick again.",
      ),
    );
  });

  it('refuses user: entries on a category (default normalize without allowUsers)', async () => {
    const { service } = makeService();
    await expect(
      service.normalize('ch-1', { who_can_see: [`user:${U1}`] }),
    ).rejects.toThrow(InvalidInputError);
  });

  it('names listed chapter members in namesFor and omits departed members', async () => {
    const { service } = makeService();
    const names = await service.namesFor('ch-1', [
      `user:${U1}`,
      `user:${U2}`,
      `user:${OUTSIDER}`,
    ]);
    expect(names).toEqual([
      { entry: `user:${U1}`, kind: 'user', name: 'Jordan Lee', color: null },
      {
        entry: `user:${U2}`,
        kind: 'user',
        name: 'Alex Kim',
        color: null,
      },
    ]);
  });
});
