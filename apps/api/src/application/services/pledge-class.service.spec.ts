import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PLEDGE_CLASSES_MAX } from '@repo/validation';
import { PledgeClassService } from './pledge-class.service';
import type { RbacService } from './rbac.service';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { PledgeClass } from '#domain/entities/pledge-class.entity';
import type { Member } from '#domain/entities/member.entity';
import type { ChapterGroup } from '#domain/entities/chapter-group.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import { memberFixture } from '#test/helpers/entity-fixtures';
import {
  createChapterGroupRepoMock,
  type ChapterGroupRepoMock,
} from '#test/helpers/chapter-group-repo.mock';
import {
  CHAPTER_ID,
  MEMBER,
  ROLE,
  USER,
  tieredChapterMembers,
  tieredRankContext,
} from '#test/helpers/tiered-chapter.fixture';
import { OUTSIDE_TIERS_RANK } from '#domain/utils/role-rank';
import type { RankContext } from './rbac.service';

const OUTSIDE_TIERS_REFUSAL =
  "Your role isn't in any tier, so you can't change another member's class.";

/** The risk chair's context with their roles moved outside every tier. */
function outsideTiers(): RankContext {
  const context = tieredRankContext(USER.riskChair);
  return { ...context, reach: { ...context.reach, rank: OUTSIDE_TIERS_RANK } };
}

const CHAPTER = 'ch-1';

function pledgeClass(id: string, position: number, name = id): PledgeClass {
  return {
    id,
    chapter_id: CHAPTER,
    name,
    position,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

const pledge = {
  id: 'member-pledge',
  user_id: 'user-pledge',
  chapter_id: CHAPTER_ID,
  role_ids: [ROLE.pledge],
  pledge_class_id: null,
  order_number: null,
} as unknown as Member;
const withClass = (
  member: Member,
  pledge_class_id: string | null,
  order_number: number | null = null,
) => ({ ...member, pledge_class_id, order_number });
const classGroup = (classId: string): ChapterGroup => ({
  id: `group-${classId}`,
  chapter_id: CHAPTER_ID,
  kind: 'pledge_class',
  name: classId,
  color: null,
  mentionable: true,
  pledge_class_id: classId,
  class_year: null,
  major_key: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

describe('PledgeClassService', () => {
  let repo: jest.Mocked<IPledgeClassRepository>;
  let memberRepo: { findByChapter: jest.Mock };
  let groupRepo: ChapterGroupRepoMock;
  let rbac: {
    getRankContext: jest.Mock;
    memberHasAnyPermission: jest.Mock;
  };
  let service: PledgeClassService;

  beforeEach(() => {
    repo = {
      findByChapter: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
      create: jest.fn(),
      rename: jest.fn(),
      reorder: jest.fn().mockResolvedValue([]),
      delete: jest.fn(),
      assignMembers: jest.fn().mockResolvedValue([]),
      findChannelId: jest.fn(),
      setChannelIfUnset: jest.fn(),
      setFraternalOrder: jest.fn().mockResolvedValue([]),
    };
    memberRepo = { findByChapter: jest.fn().mockResolvedValue([]) };
    groupRepo = createChapterGroupRepoMock();
    rbac = {
      getRankContext: jest.fn((_chapterId: string, userId: string) =>
        Promise.resolve(tieredRankContext(userId)),
      ),
      // What the fixture's roles hold, `*` included.
      memberHasAnyPermission: jest.fn(
        (_chapterId: string, userId: string, permissions: string[]) => {
          const held = tieredRankContext(userId).reach.permissions;
          return Promise.resolve(
            held.has('*') || permissions.some((p) => held.has(p)),
          );
        },
      ),
    };
    service = new PledgeClassService(
      repo,
      memberRepo as unknown as IMemberRepository,
      groupRepo,
      rbac as unknown as RbacService,
    );
  });

  describe('create', () => {
    it('adds the class after the last one, with the name trimmed', async () => {
      repo.findByChapter.mockResolvedValue([
        pledgeClass('a', 1),
        pledgeClass('b', 7),
      ]);
      repo.create.mockResolvedValue(pledgeClass('c', 8, 'Gamma'));

      await service.create(CHAPTER, '  Gamma ');

      expect(repo.create).toHaveBeenCalledWith({
        chapter_id: CHAPTER,
        name: 'Gamma',
        position: 8,
      });
    });

    it("starts a chapter's first class at position 1", async () => {
      repo.create.mockResolvedValue(pledgeClass('a', 1));

      await service.create(CHAPTER, 'Alpha');

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ position: 1 }),
      );
    });

    it('answers 409 when the chapter already has that name', async () => {
      repo.create.mockResolvedValue(null);

      await expect(service.create(CHAPTER, 'Alpha')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('refuses a class past the per-chapter cap', async () => {
      repo.findByChapter.mockResolvedValue(
        Array.from({ length: PLEDGE_CLASSES_MAX }, (_, i) =>
          pledgeClass(`c${i}`, i + 1),
        ),
      );

      await expect(service.create(CHAPTER, 'One more')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('rename', () => {
    it('stores the name trimmed and returns the class', async () => {
      const renamed = pledgeClass('a', 1, 'Beta');
      repo.rename.mockResolvedValue(renamed);

      await expect(service.rename('a', CHAPTER, '  Beta ')).resolves.toBe(
        renamed,
      );
      expect(repo.rename).toHaveBeenCalledWith('a', CHAPTER, 'Beta');
    });

    it('answers 404 for a class the chapter does not have', async () => {
      repo.rename.mockResolvedValue(undefined);

      await expect(service.rename('x', CHAPTER, 'Beta')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('answers 409 when another class has the name', async () => {
      repo.rename.mockResolvedValue(null);

      await expect(service.rename('a', CHAPTER, 'Beta')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('reorder', () => {
    beforeEach(() => {
      repo.findByChapter.mockResolvedValue([
        pledgeClass('a', 1),
        pledgeClass('b', 2),
      ]);
    });

    it("applies a list that is exactly the chapter's classes", async () => {
      await service.reorder(CHAPTER, ['b', 'a']);

      expect(repo.reorder).toHaveBeenCalledWith(CHAPTER, ['b', 'a']);
    });

    it('answers 400 for a list that names a class twice, and writes nothing', async () => {
      await expect(service.reorder(CHAPTER, ['a', 'a'])).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repo.reorder).not.toHaveBeenCalled();
    });

    it('takes an id in upper case as the same class', async () => {
      await service.reorder(CHAPTER, ['B', 'A']);

      expect(repo.reorder).toHaveBeenCalledWith(CHAPTER, ['b', 'a']);
    });

    it.each([
      ['a class is missing', ['a']],
      ['it names a class the chapter does not have', ['a', 'b', 'z']],
      ['it swaps one for a stranger', ['a', 'z']],
    ])('answers 409 and writes nothing when %s', async (_why, ids) => {
      await expect(service.reorder(CHAPTER, ids)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repo.reorder).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('answers 404 for a class the chapter does not have', async () => {
      repo.findById.mockResolvedValue(null);

      await expect(
        service.remove('x', CHAPTER, USER.president),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('deletes within the chapter', async () => {
      repo.findById.mockResolvedValue(pledgeClass('a', 1));

      await service.remove('a', CHAPTER, USER.president);

      expect(repo.delete).toHaveBeenCalledWith('a', CHAPTER);
    });

    describe('who may delete a class', () => {
      let members: Member[];

      beforeEach(() => {
        repo.findById.mockResolvedValue({
          ...pledgeClass('class-new', 2),
          chapter_id: CHAPTER_ID,
        });
        members = [
          ...tieredChapterMembers().map((m) => withClass(m, 'class-old', 3)),
          withClass(pledge, 'class-new', 1),
        ];
        memberRepo.findByChapter.mockImplementation(() =>
          Promise.resolve(members),
        );
        groupRepo.findByChapter.mockResolvedValue([
          classGroup('class-old'),
          classGroup('class-new'),
        ]);
      });

      it('lets a chair delete a class of members ranked below them that no channel names', async () => {
        await service.remove('class-new', CHAPTER_ID, USER.riskChair);

        expect(repo.delete).toHaveBeenCalledWith('class-new', CHAPTER_ID);
        expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
      });

      // #5903 (Paul's option 3, relayed by Shawn, 2026-11-23): a class
      // holding a member ranked above the officer, the President included,
      // is in reach too.
      it('lets a chair delete a class that holds the President', async () => {
        members = members.map((m) =>
          m.id === MEMBER.president ? withClass(m, 'CLASS-NEW', 2) : m,
        );

        await service.remove('class-new', CHAPTER_ID, USER.riskChair);

        expect(repo.delete).toHaveBeenCalledWith('class-new', CHAPTER_ID);
      });

      it('refuses a caller outside the tiers a class holding anyone else, and deletes nothing', async () => {
        rbac.getRankContext.mockResolvedValueOnce(outsideTiers());

        await expect(
          service.remove('class-new', CHAPTER_ID, USER.riskChair),
        ).rejects.toThrow(OUTSIDE_TIERS_REFUSAL);
        expect(repo.delete).not.toHaveBeenCalled();
      });

      it("needs channels:manage when a channel's list names the class", async () => {
        groupRepo.isNamedOnChannelList.mockImplementation(
          (_chapterId: string, groupId: string) =>
            Promise.resolve(groupId === 'group-class-new'),
        );
        rbac.memberHasAnyPermission.mockResolvedValue(false);

        await expect(
          service.remove('class-new', CHAPTER_ID, USER.riskChair),
        ).rejects.toThrow(/only someone who can manage channels/);
        expect(groupRepo.isNamedOnChannelList).toHaveBeenCalledWith(
          CHAPTER_ID,
          'group-class-new',
        );
        expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(
          CHAPTER_ID,
          USER.riskChair,
          [SystemPermissions.CHANNELS_MANAGE],
        );
        expect(repo.delete).not.toHaveBeenCalled();
      });

      it('asks the channel rule about the deleted class only, even when it has no members', async () => {
        members = members.filter((m) => m.id !== pledge.id);
        groupRepo.isNamedOnChannelList.mockImplementation(
          (_chapterId: string, groupId: string) =>
            Promise.resolve(groupId === 'group-class-old'),
        );
        rbac.memberHasAnyPermission.mockResolvedValue(false);

        await service.remove('class-new', CHAPTER_ID, USER.riskChair);

        expect(rbac.getRankContext).not.toHaveBeenCalled();
        expect(repo.delete).toHaveBeenCalled();
      });
    });
  });

  describe('assign', () => {
    it('writes every listed member in one call and returns what was stored', async () => {
      memberRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm1', pledge_class_id: null, order_number: 2 }),
        memberFixture({ id: 'm2', pledge_class_id: 'a', order_number: 9 }),
      ]);
      repo.assignMembers.mockResolvedValue([
        memberFixture({ id: 'm1', pledge_class_id: 'a', order_number: 2 }),
        memberFixture({ id: 'm2', pledge_class_id: null, order_number: 9 }),
      ]);
      const assignments = [
        { member_id: 'm1', pledge_class_id: 'a', order_number: 2 },
        { member_id: 'm2', pledge_class_id: null, order_number: 9 },
      ];

      const result = await service.assign(CHAPTER, USER.president, assignments);

      expect(repo.assignMembers).toHaveBeenCalledTimes(1);
      expect(repo.assignMembers).toHaveBeenCalledWith(CHAPTER, assignments);
      expect(result).toEqual(assignments);
    });

    it('takes an order number with no class: a chapter may keep only a chapter-wide number', async () => {
      await service.assign(CHAPTER, USER.president, [
        { member_id: 'm1', pledge_class_id: null, order_number: 41 },
      ]);

      expect(repo.assignMembers).toHaveBeenCalled();
    });

    it('answers 404 when the write refuses a member who is not in the chapter', async () => {
      repo.assignMembers.mockResolvedValue('member_not_found');

      await expect(
        service.assign(CHAPTER, USER.president, [
          { member_id: 'stranger', pledge_class_id: null, order_number: 2 },
        ]),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 400 when the write refuses a class the chapter does not have', async () => {
      repo.assignMembers.mockResolvedValue('class_not_found');

      await expect(
        service.assign(CHAPTER, USER.president, [
          { member_id: 'm1', pledge_class_id: 'elsewhere', order_number: 1 },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([
      ['in the same case', 'm1'],
      ['in a different case', 'M1'],
    ])(
      'answers 400 when a member is listed twice %s, and writes nothing',
      async (_why, second) => {
        await expect(
          service.assign(CHAPTER, USER.president, [
            { member_id: 'm1', pledge_class_id: 'a', order_number: 1 },
            { member_id: second, pledge_class_id: null, order_number: null },
          ]),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(repo.assignMembers).not.toHaveBeenCalled();
      },
    );

    it('sends the RPC only the three fields, whatever else the request carried', async () => {
      memberRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm1', pledge_class_id: null, order_number: 1 }),
      ]);
      const assignment = {
        member_id: 'm1',
        pledge_class_id: 'a',
        order_number: 1,
        chapter_id: 'someone-else',
      };

      await service.assign(CHAPTER, USER.president, [assignment]);

      expect(repo.assignMembers).toHaveBeenCalledWith(CHAPTER, [
        { member_id: 'm1', pledge_class_id: 'a', order_number: 1 },
      ]);
    });

    describe('who may assign whom', () => {
      let members: Member[];

      beforeEach(() => {
        members = [
          ...tieredChapterMembers().map((m) => withClass(m, 'class-old', 3)),
          pledge,
        ];
        memberRepo.findByChapter.mockImplementation(() =>
          Promise.resolve(members),
        );
        groupRepo.findByChapter.mockResolvedValue([
          classGroup('class-old'),
          classGroup('class-new'),
        ]);
      });

      it("lets a recruitment chair put this year's new members in their class", async () => {
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: pledge.id,
            pledge_class_id: 'class-new',
            order_number: 1,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalled();
        // No channel names the class, so channels:manage was never asked.
        expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
      });

      // #5903 (Paul's option 3, relayed by Shawn, 2026-11-23): a member
      // ranked above the officer, the President included, is in reach for
      // the class and number, though not for their name (#5900 keeps that).
      it("lets a chair set the President's and a higher officer's class and number", async () => {
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: MEMBER.president,
            pledge_class_id: 'class-new',
            order_number: 1,
          },
          {
            member_id: MEMBER.vicePresident,
            pledge_class_id: null,
            order_number: 3,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalled();
      });

      it('refuses a caller outside the tiers anyone but themselves, and writes nothing', async () => {
        rbac.getRankContext.mockResolvedValueOnce(outsideTiers());

        await expect(
          service.assign(CHAPTER, USER.riskChair, [
            {
              member_id: MEMBER.brother,
              pledge_class_id: 'class-new',
              order_number: 1,
            },
          ]),
        ).rejects.toThrow(OUTSIDE_TIERS_REFUSAL);
        expect(repo.assignMembers).not.toHaveBeenCalled();
      });

      // #5900 (Paul's go, relayed by Shawn, 2026-11-23): a peer at the
      // officer's own rank is in reach, as for roles (#5843).
      it("lets a chair set a fellow chair's class and number", async () => {
        const socialChair = {
          ...pledge,
          id: 'member-social-chair',
          user_id: 'user-social-chair',
          role_ids: [ROLE.socialChair, ROLE.brother],
        } as Member;
        members = [...members, socialChair];
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: socialChair.id,
            pledge_class_id: 'class-new',
            order_number: 7,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalled();
      });

      it('lets a chair renumber a higher-ranked member within their class (#5903)', async () => {
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: MEMBER.vicePresident,
            pledge_class_id: 'class-old',
            order_number: 4,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalled();
      });

      it('lets an officer set their own class, and the President anyone', async () => {
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: MEMBER.riskChair,
            pledge_class_id: 'class-new',
            order_number: 3,
          },
        ]);
        await service.assign(CHAPTER, USER.president, [
          {
            member_id: MEMBER.vicePresident,
            pledge_class_id: 'class-new',
            order_number: 9,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalledTimes(2);
      });

      it('judges only the members whose class or number would change', async () => {
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: MEMBER.vicePresident.toUpperCase(),
            pledge_class_id: 'CLASS-OLD',
            order_number: 3,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalled();
        expect(rbac.getRankContext).not.toHaveBeenCalled();
      });

      it("needs channels:manage to move someone into a class a channel's list names", async () => {
        groupRepo.isNamedOnChannelList.mockImplementation(
          (_chapterId: string, groupId: string) =>
            Promise.resolve(groupId === 'group-class-new'),
        );
        rbac.memberHasAnyPermission.mockResolvedValue(false);
        await expect(
          service.assign(CHAPTER, USER.riskChair, [
            {
              member_id: MEMBER.riskChair,
              pledge_class_id: 'class-new',
              order_number: 3,
            },
          ]),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(
          CHAPTER,
          USER.riskChair,
          [SystemPermissions.CHANNELS_MANAGE],
        );
        expect(repo.assignMembers).not.toHaveBeenCalled();
      });

      it('needs it to move someone out of one too', async () => {
        groupRepo.isNamedOnChannelList.mockImplementation(
          (_chapterId: string, groupId: string) =>
            Promise.resolve(groupId === 'group-class-old'),
        );
        rbac.memberHasAnyPermission.mockResolvedValue(false);
        await expect(
          service.assign(CHAPTER, USER.riskChair, [
            {
              member_id: MEMBER.brother,
              pledge_class_id: null,
              order_number: 3,
            },
          ]),
        ).rejects.toThrow(/only someone who can manage channels/);
      });

      it('lets a channels:manage holder move them, and anyone renumber within a class', async () => {
        groupRepo.isNamedOnChannelList.mockResolvedValue(true);
        // The risk chair's tier holds channels:manage.
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: pledge.id,
            pledge_class_id: 'class-new',
            order_number: 1,
          },
        ]);
        rbac.memberHasAnyPermission.mockResolvedValue(false);
        await service.assign(CHAPTER, USER.riskChair, [
          {
            member_id: MEMBER.brother,
            pledge_class_id: 'class-old',
            order_number: 12,
          },
        ]);
        expect(repo.assignMembers).toHaveBeenCalledTimes(2);
      });
    });
  });

  // #6529: a legacy editor's number change re-orders the class by number.
  describe('assign, since the order is stored (#6529)', () => {
    it('ignores a sent order number: each member keeps the one they have', async () => {
      memberRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm1', pledge_class_id: 'a', order_number: 1 }),
        memberFixture({ id: 'm2', pledge_class_id: 'a', order_number: null }),
      ]);

      await service.assign(CHAPTER, USER.president, [
        { member_id: 'm1', pledge_class_id: 'a', order_number: 7 },
        { member_id: 'M2', pledge_class_id: 'b', order_number: 3 },
      ]);

      expect(repo.assignMembers).toHaveBeenCalledWith(CHAPTER, [
        { member_id: 'm1', pledge_class_id: 'a', order_number: 1 },
        { member_id: 'm2', pledge_class_id: 'b', order_number: null },
      ]);
    });

    it('judges no one for a number alone, since it changes nothing', async () => {
      memberRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm1', pledge_class_id: 'a', order_number: 1 }),
      ]);

      await service.assign(CHAPTER, USER.president, [
        { member_id: 'm1', pledge_class_id: 'a', order_number: 5 },
      ]);

      expect(rbac.getRankContext).not.toHaveBeenCalled();
    });
  });

  describe('setOrder', () => {
    it("writes the lists lower-cased and returns each member's place", async () => {
      memberRepo.findByChapter.mockResolvedValue([
        memberFixture({ id: 'm1', pledge_class_id: 'a' }),
        memberFixture({ id: 'm2', pledge_class_id: 'a' }),
      ]);
      repo.setFraternalOrder.mockResolvedValue([
        memberFixture({
          id: 'm2',
          pledge_class_id: 'a',
          fraternal_position: 1,
        }),
        memberFixture({
          id: 'm1',
          pledge_class_id: 'a',
          fraternal_position: 2,
        }),
      ]);

      const result = await service.setOrder(CHAPTER, USER.president, [
        { class_id: 'A', member_ids: ['M2', 'm1'] },
      ]);

      expect(repo.setFraternalOrder).toHaveBeenCalledWith(CHAPTER, [
        { class_id: 'a', member_ids: ['m2', 'm1'] },
      ]);
      expect(result).toEqual([
        { member_id: 'm2', pledge_class_id: 'a', fraternal_position: 1 },
        { member_id: 'm1', pledge_class_id: 'a', fraternal_position: 2 },
      ]);
      // Reordering inside a class changes nobody's access: no channel rule.
      expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
    });

    it('refuses an officer outside the tiers who reorders anyone but themselves', async () => {
      memberRepo.findByChapter.mockResolvedValue(tieredChapterMembers());
      rbac.getRankContext.mockResolvedValue(outsideTiers());

      await expect(
        service.setOrder(CHAPTER, USER.riskChair, [
          { class_id: 'a', member_ids: [MEMBER.brother, MEMBER.riskChair] },
        ]),
      ).rejects.toThrow(OUTSIDE_TIERS_REFUSAL);
      expect(repo.setFraternalOrder).not.toHaveBeenCalled();
    });

    it('answers 409 when the lists were read before someone changed the class', async () => {
      repo.setFraternalOrder.mockResolvedValue('stale');

      await expect(
        service.setOrder(CHAPTER, USER.president, [
          { class_id: 'a', member_ids: ['m1'] },
        ]),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('answers 400 for a class the chapter does not have', async () => {
      repo.setFraternalOrder.mockResolvedValue('class_not_found');

      await expect(
        service.setOrder(CHAPTER, USER.president, [
          { class_id: 'elsewhere', member_ids: ['m1'] },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('answers 400 when a member or a class is listed twice, and writes nothing', async () => {
      await expect(
        service.setOrder(CHAPTER, USER.president, [
          { class_id: 'a', member_ids: ['m1'] },
          { class_id: 'b', member_ids: ['M1'] },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.setOrder(CHAPTER, USER.president, [
          { class_id: 'a', member_ids: ['m1'] },
          { class_id: 'A', member_ids: ['m2'] },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.setFraternalOrder).not.toHaveBeenCalled();
    });

    it('judges a move between classes by the channel rule', async () => {
      memberRepo.findByChapter.mockResolvedValue(
        tieredChapterMembers().map((m) =>
          withClass(m, m.id === MEMBER.brother ? 'class-old' : 'class-new'),
        ),
      );
      groupRepo.findByChapter.mockResolvedValue([
        classGroup('class-old'),
        classGroup('class-new'),
      ]);
      groupRepo.isNamedOnChannelList.mockImplementation(
        (_chapterId: string, groupId: string) =>
          Promise.resolve(groupId === 'group-class-old'),
      );
      rbac.memberHasAnyPermission.mockResolvedValue(false);

      await expect(
        service.setOrder(CHAPTER, USER.riskChair, [
          { class_id: 'class-old', member_ids: [] },
          {
            class_id: 'class-new',
            member_ids: tieredChapterMembers().map((m) => m.id),
          },
        ]),
      ).rejects.toThrow(/only someone who can manage channels/);
      expect(repo.setFraternalOrder).not.toHaveBeenCalled();
    });
  });
});
