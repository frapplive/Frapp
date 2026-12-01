import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { RbacService } from './rbac.service';
import type { Role } from '#domain/entities/role.entity';
import {
  createTieredRbacHarness,
  type TieredRoleRepoMock,
} from '#test/helpers/rbac-service.harness';
import type { AuditLogServiceMock } from '#test/helpers/audit-log.mock';
import {
  CHAPTER_ID,
  ROLE,
  TIER,
  USER,
  tieredChapterRoles,
} from '#test/helpers/tiered-chapter.fixture';

/**
 * `PUT /v1/roles/order` (#4596): one list's roles in a new order, written in
 * one request, behind the rank rules, and a new role placed last in its list.
 */
describe('RbacService role order (#4596)', () => {
  let service: RbacService;
  let roles: Role[];
  let audit: AuditLogServiceMock;
  let roleRepo: TieredRoleRepoMock;

  const ordered = (orders: Record<string, number>): Role[] =>
    tieredChapterRoles().map((role) => ({
      ...role,
      display_order: orders[role.id] ?? role.display_order,
    }));

  const EVERYONE: Role = {
    ...tieredChapterRoles()[0],
    id: 'role-everyone',
    name: 'Everyone',
    system_key: 'EVERYONE',
    is_system: true,
    tier_id: null,
    permissions: ['members:view'],
    permission_overrides: { 'members:view': true },
    display_order: 99,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    ({ service, roles, audit, roleRepo } = await createTieredRbacHarness(
      ordered({
        [ROLE.brother]: 1,
        [ROLE.treasuryAssistant]: 2,
        [ROLE.riskChair]: 1,
        [ROLE.socialChair]: 2,
      }).concat(EVERYONE),
    ));
  });

  it('swaps two roles of a tier below the caller in one write, and records it', async () => {
    const result = await service.reorderAsMember(
      CHAPTER_ID,
      USER.riskChair,
      [ROLE.treasuryAssistant, ROLE.brother],
      [ROLE.brother, ROLE.treasuryAssistant],
    );
    expect(roleRepo.reorder).toHaveBeenCalledTimes(1);
    expect(roleRepo.reorder).toHaveBeenCalledWith(
      CHAPTER_ID,
      [
        { id: ROLE.treasuryAssistant, display_order: 1 },
        { id: ROLE.brother, display_order: 2 },
      ],
      // The list as read, for `reorder_roles` to check under its lock.
      expect.arrayContaining([
        expect.objectContaining({ id: ROLE.brother, display_order: 1 }),
        expect.objectContaining({
          id: ROLE.treasuryAssistant,
          display_order: 2,
        }),
      ]),
    );
    expect(result.map((role) => [role.id, role.display_order])).toEqual([
      [ROLE.treasuryAssistant, 1],
      [ROLE.brother, 2],
    ]);
    expect(audit.record).toHaveBeenCalledWith({
      chapterId: CHAPTER_ID,
      actorUserId: USER.riskChair,
      action: 'roles_reordered',
      targetType: 'role',
      targetId: null,
      diff: {
        order: {
          from: ['Brother', 'Treasury assistant'],
          to: ['Treasury assistant', 'Brother'],
        },
      },
    });
  });

  it('numbers a list with a tie afresh from its lowest order', async () => {
    // The board's three roles all sit at 0 in the fixture.
    await service.reorderAsMember(
      CHAPTER_ID,
      USER.president,
      [ROLE.president, ROLE.treasurer, ROLE.vicePresident],
      [ROLE.president, ROLE.vicePresident, ROLE.treasurer],
    );
    expect(roleRepo.reorder).toHaveBeenCalledWith(
      CHAPTER_ID,
      [
        { id: ROLE.treasurer, display_order: 1 },
        { id: ROLE.vicePresident, display_order: 2 },
      ],
      expect.any(Array),
    );
  });

  it("refuses a chair reordering their own tier's roles", async () => {
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.riskChair,
        [ROLE.socialChair, ROLE.riskChair],
        [ROLE.riskChair, ROLE.socialChair],
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(roleRepo.reorder).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('writes nothing when the order is unchanged', async () => {
    const result = await service.reorderAsMember(
      CHAPTER_ID,
      USER.riskChair,
      [ROLE.brother, ROLE.treasuryAssistant],
      [ROLE.brother, ROLE.treasuryAssistant],
    );
    expect(result).toHaveLength(2);
    expect(roleRepo.reorder).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses ids from two lists, and the Everyone role', async () => {
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.president,
        [ROLE.brother, ROLE.pledge],
        [ROLE.brother, ROLE.pledge],
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.president,
        [EVERYONE.id, ROLE.alumni],
        [EVERYONE.id, ROLE.alumni],
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('answers 409 for a list that is missing a role, or names one the chapter no longer has', async () => {
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.president,
        [ROLE.brother],
        [ROLE.brother],
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.president,
        [ROLE.brother, ROLE.treasuryAssistant, 'role-gone'],
        [ROLE.brother, ROLE.treasuryAssistant, 'role-gone'],
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(roleRepo.reorder).not.toHaveBeenCalled();
  });

  it('answers 409 when the database finds a role gone mid-write', async () => {
    roleRepo.reorder.mockResolvedValueOnce('stale');
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.riskChair,
        [ROLE.treasuryAssistant, ROLE.brother],
        [ROLE.brother, ROLE.treasuryAssistant],
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('answers 409 for a move planned from an order another officer has since changed', async () => {
    // The page still shows Treasury assistant first; the list now reads
    // Brother (1), Treasury assistant (2).
    await expect(
      service.reorderAsMember(
        CHAPTER_ID,
        USER.riskChair,
        [ROLE.brother, ROLE.treasuryAssistant],
        [ROLE.treasuryAssistant, ROLE.brother],
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(roleRepo.reorder).not.toHaveBeenCalled();
  });

  it('reads upper-case ids as the roles they name', async () => {
    await service.reorderAsMember(
      CHAPTER_ID,
      USER.riskChair,
      [ROLE.treasuryAssistant.toUpperCase(), ROLE.brother.toUpperCase()],
      [ROLE.brother.toUpperCase(), ROLE.treasuryAssistant.toUpperCase()],
    );
    expect(roleRepo.reorder).toHaveBeenCalledTimes(1);
  });

  it('puts a new role last, after every role in the chapter', async () => {
    await service.createAsMember(CHAPTER_ID, USER.president, {
      name: 'Historian',
      permissions: [],
      tier_id: TIER.chairs,
    });
    const highest = Math.max(...roles.map((role) => role.display_order));
    expect(roleRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ display_order: highest + 1 }),
    );
    // From the roles the rank rules already read, not a second read.
    expect(roleRepo.findByChapter).toHaveBeenCalledTimes(1);
  });

  it('keeps an order the caller sends for a new role', async () => {
    await service.createAsMember(CHAPTER_ID, USER.president, {
      name: 'Historian',
      permissions: [],
      tier_id: TIER.chairs,
      display_order: 5,
    });
    expect(roleRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ display_order: 5 }),
    );
  });
});
