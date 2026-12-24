import type { RbacService } from './rbac.service';
import type { Role } from '#domain/entities/role.entity';
import { ROLE_AREAS, ROLE_AREA_FIELDS } from '@repo/validation';
import {
  createTieredRbacHarness,
  type TieredRoleRepoMock,
} from '#test/helpers/rbac-service.harness';
import type { AuditLogServiceMock } from '#test/helpers/audit-log.mock';
import {
  CHAPTER_ID,
  ROLE,
  USER,
  tieredChapterRoles,
} from '#test/helpers/tiered-chapter.fixture';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';

const EVERYONE = 'role-everyone';
const INTRAMURALS = 'role-intramurals';
const LEAVES_OUT = 'role-leaves-out';
const FIELDS = ROLE_AREAS.map((area) => ROLE_AREA_FIELDS[area]);

/**
 * Who may change what a role is included in, and to what (#8816), walked on
 * the tiered fixture chapter.
 */
describe('RbacService included_in switches (#8816)', () => {
  let service: RbacService;
  let audit: AuditLogServiceMock;
  let roleRepo: TieredRoleRepoMock;

  beforeEach(async () => {
    const base = tieredChapterRoles();
    const outside = (id: string, over: Partial<Role>): Role => ({
      ...base.find((role) => role.id === ROLE.brother)!,
      id,
      name: id,
      tier_id: null,
      permissions: [],
      permission_overrides: {},
      ...over,
    });
    ({ service, audit, roleRepo } = await createTieredRbacHarness([
      ...base,
      outside(EVERYONE, {
        system_key: 'EVERYONE',
        permissions: ['members:view'],
        permission_overrides: { 'members:view': true },
      }),
      outside(INTRAMURALS, { self_assignable: true }),
      outside(LEAVES_OUT, { included_in_tasks: false }),
    ]));
  });

  const save = (
    roleId: string,
    changes: Parameters<RbacService['updateAsMember']>[3],
    userId: string = USER.president,
  ) => service.updateAsMember(roleId, CHAPTER_ID, userId, changes);

  /** Refused with `type` (and `code`), with nothing written or logged. */
  const refused = async (
    promise: Promise<unknown>,
    type: new (...args: never[]) => Error,
    code?: string,
  ) => {
    const error = await promise.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(type);
    if (code) {
      expect((error as InvalidInputError).getResponse()).toMatchObject({
        code,
      });
    }
    expect(roleRepo.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  };

  it.each(FIELDS)(
    'saves %s off, and the log says who did it',
    async (field) => {
      const saved = await save(ROLE.socialChair, { [field]: false });

      expect(roleRepo.update).toHaveBeenCalledWith(ROLE.socialChair, {
        [field]: false,
      });
      expect(saved[field]).toBe(false);
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(audit.record).toHaveBeenCalledWith({
        chapterId: CHAPTER_ID,
        actorUserId: USER.president,
        action: 'role_updated',
        targetType: 'role',
        targetId: ROLE.socialChair,
        diff: { [field]: { from: true, to: false }, role_name: 'Social chair' },
      });
    },
  );

  it('switches Alumni on as any role', async () => {
    await save(ROLE.alumni, { included_in_tasks: false });
    const saved = await save(ROLE.alumni, { included_in_tasks: true });
    expect(saved.included_in_tasks).toBe(true);
  });

  it.each(FIELDS)('refuses %s off on the Everyone role', async (field) => {
    await refused(
      save(EVERYONE, { [field]: false }),
      InvalidInputError,
      'role.everyone_fixed',
    );
  });

  it.each(FIELDS)(
    'refuses %s off on a role members pick themselves',
    async (field) => {
      await refused(
        save(INTRAMURALS, { [field]: false }),
        InvalidInputError,
        'role.self_assignable_leaves_out',
      );
    },
  );

  it('takes it off once the same save stops members picking the role', async () => {
    const saved = await save(INTRAMURALS, {
      self_assignable: false,
      included_in_tasks: false,
    });
    expect(saved).toMatchObject({
      self_assignable: false,
      included_in_tasks: false,
    });
  });

  it('refuses letting members pick a role while a switch is off', async () => {
    await refused(
      save(LEAVES_OUT, { self_assignable: true }),
      InvalidInputError,
      'role.self_assignable_leaves_out',
    );
  });

  it('lets members pick it once the same save switches it on', async () => {
    const saved = await save(LEAVES_OUT, {
      self_assignable: true,
      included_in_tasks: true,
    });
    expect(saved.self_assignable).toBe(true);
  });

  it.each([
    [
      "an officer, on a role they don't outrank",
      USER.riskChair,
      ROLE.treasurer,
    ],
    [
      'an officer, on a role beside their own',
      USER.riskChair,
      ROLE.socialChair,
    ],
    ['a member, on their own role', USER.brother, ROLE.brother],
    ['someone outside the chapter', 'user-elsewhere', ROLE.pledge],
  ])('refuses %s', async (_who, userId, roleId) => {
    await refused(
      save(roleId, { included_in_points: false }, userId),
      NotAllowedError,
    );
  });

  it('answers 409 when members started picking the role meanwhile', async () => {
    roleRepo.update.mockRejectedValue(
      Object.assign(
        new Error('violates check "roles_self_assignable_included"'),
        { code: '23514' },
      ),
    );
    await expect(
      save(ROLE.socialChair, { included_in_tasks: false }),
    ).rejects.toThrow(ConflictError);
    expect(audit.record).not.toHaveBeenCalled();
  });
});
