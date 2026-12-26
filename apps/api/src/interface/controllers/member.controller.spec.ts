import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { MemberController } from './member.controller';
import { MemberService } from '../../application/services/member.service';
import { MemberPhoneReachService } from '../../application/services/member-phone-reach.service';
import { InviteService } from '../../application/services/invite.service';
import { CustomFieldService } from '../../application/services/custom-field.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  DismissOpsNudgeDto,
  UpdateMemberRolesDto,
  UpdateOnboardingDto,
} from '../dtos/member.dto';
import { ConflictError } from '#domain/errors/domain-error';

describe('MemberController', () => {
  let controller: MemberController;
  let memberService: jest.Mocked<MemberService>;
  let inviteService: { announceJoin: jest.Mock };
  let customFieldService: {
    findOwnFields: jest.Mock;
    updateOwnValues: jest.Mock;
  };

  beforeEach(async () => {
    memberService = {
      findProfilesByChapter: jest.fn(),
      findRosterByChapter: jest.fn(),
      findByUserAndChapter: jest.fn(),
      findProfileById: jest.fn(),
      findProfileByUserId: jest.fn(),
      searchByChapterAndName: jest.fn(),
      findAlumniByChapter: jest.fn(),
      updateRoles: jest.fn(),
      giveRole: jest.fn(),
      correctProfile: jest.fn(),
      updateOnboarding: jest.fn(),
      markFrontDoorSeen: jest.fn(),
      dismissOpsNudge: jest.fn(),
      remove: jest.fn(),
    } as any;

    inviteService = { announceJoin: jest.fn().mockResolvedValue(undefined) };
    customFieldService = {
      findOwnFields: jest.fn().mockResolvedValue([]),
      updateOwnValues: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [MemberController],
      providers: [
        { provide: MemberService, useValue: memberService },
        {
          provide: MemberPhoneReachService,
          useValue: { findForViewer: jest.fn() },
        },
        { provide: InviteService, useValue: inviteService },
        { provide: CustomFieldService, useValue: customFieldService },
      ],
    }).compile();

    controller = module.get(MemberController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('roster', () => {
    it('returns the display roster for the active chapter', async () => {
      const roster = [
        {
          user_id: 'user-1',
          display_name: 'Marcus Reid',
          nickname: null,
          avatar_url: null,
          role_color: null,
          title: null,
        },
      ];
      memberService.findRosterByChapter.mockResolvedValue(roster);

      await expect(controller.roster('chapter-1')).resolves.toEqual(roster);
      expect(memberService.findRosterByChapter).toHaveBeenCalledWith(
        'chapter-1',
      );
    });

    // NOTE: the declaration-order requirement (`roster` above `@Get(':id')`, or
    // Nest resolves it as `getOne('roster')`) is deliberately NOT asserted here.
    // A unit test calls the handler directly and bypasses the router, so any such
    // assertion passes regardless of the order and would be worse than none.
    // Today the guard is the comment on the route plus the boot-time route map;
    // a real one needs an e2e request through the router.
  });

  describe('list', () => {
    it('returns chapter member profiles', async () => {
      const chapterId = 'chapter-1';
      const expectedResult = [
        {
          id: 'member-1',
          user_id: 'user-1',
          chapter_id: chapterId,
          role_ids: ['role-president'],
          has_completed_onboarding: true,
          dismissed_ops_nudges: [],
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
          display_name: 'Jordan M.',
          avatar_url: null,
          bio: null,
          graduation_year: null,
          current_city: null,
          current_company: null,
          email: 'jordan@example.com',
        },
      ] as any;

      memberService.findProfilesByChapter.mockResolvedValue(expectedResult);

      const result = await controller.list(chapterId);

      expect(memberService.findProfilesByChapter).toHaveBeenCalledWith(
        chapterId,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('search', () => {
    it('forwards chapter-scoped search queries with the viewer id', async () => {
      memberService.searchByChapterAndName.mockResolvedValue([]);

      await controller.search('chapter-1', 'jordan', 'viewer-1');

      expect(memberService.searchByChapterAndName).toHaveBeenCalledWith(
        'chapter-1',
        'jordan',
        'viewer-1',
      );
    });
  });

  describe('getOne', () => {
    it('loads a single member profile', async () => {
      const profile = {
        id: 'member-1',
        display_name: 'Jordan M.',
      } as any;
      memberService.findProfileById.mockResolvedValue(profile);

      const result = await controller.getOne(
        'chapter-1',
        'viewer-1',
        'member-1',
      );

      expect(memberService.findProfileById).toHaveBeenCalledWith(
        'member-1',
        'chapter-1',
        'viewer-1',
      );
      expect(result).toEqual(profile);
    });
  });

  describe('getByUser', () => {
    it("loads the profile by the member's user id", async () => {
      const profile = { id: 'member-1', user_id: 'user-1' } as any;
      memberService.findProfileByUserId.mockResolvedValue(profile);

      const result = await controller.getByUser(
        'chapter-1',
        'viewer-1',
        'user-1',
      );

      expect(memberService.findProfileByUserId).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        'viewer-1',
      );
      expect(result).toEqual(profile);
    });
  });

  describe('giveRole (#6449)', () => {
    it('hands the service the role, the members, the chapter and the caller', async () => {
      const results = [
        { member_id: 'member-1', outcome: 'given', code: null, message: null },
      ];
      memberService.giveRole.mockResolvedValue(results as any);

      const answer = await controller.giveRole('chapter-1', 'user-1', {
        role_id: 'role-1',
        member_ids: ['member-1'],
      });

      expect(memberService.giveRole).toHaveBeenCalledWith(
        'role-1',
        ['member-1'],
        'chapter-1',
        'user-1',
      );
      expect(answer).toEqual({ results });
    });

    it('needs roles:manage, as a single save does', () => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          MemberController.prototype.giveRole,
        ),
      ).toEqual(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          MemberController.prototype.updateRoles,
        ),
      );
    });
  });

  describe('updateRoles', () => {
    it('updates member roles', async () => {
      const dto: UpdateMemberRolesDto = { role_ids: ['role-1', 'role-2'] };
      const updatedMember = { id: 'member-1', role_ids: dto.role_ids } as any;
      memberService.updateRoles.mockResolvedValue(updatedMember);

      const result = await controller.updateRoles(
        'chapter-1',
        'user-1',
        'member-1',
        dto,
      );

      expect(memberService.updateRoles).toHaveBeenCalledWith(
        'member-1',
        dto.role_ids,
        'chapter-1',
        'user-1',
      );
      expect(result).toEqual(updatedMember);
    });

    it('ignores a deprecated custom_role_ids an old web page still sends (#4075)', async () => {
      const dto: UpdateMemberRolesDto = {
        role_ids: ['role-1'],
        custom_role_ids: [],
      };
      memberService.updateRoles.mockResolvedValue({ id: 'member-1' } as any);

      await controller.updateRoles('chapter-1', 'user-1', 'member-1', dto);

      expect(memberService.updateRoles).toHaveBeenCalledWith(
        'member-1',
        dto.role_ids,
        'chapter-1',
        'user-1',
      );
    });

    it('refuses a non-empty custom_role_ids, which only a page read before the fold sends (#4075)', async () => {
      const dto: UpdateMemberRolesDto = {
        role_ids: ['role-1'],
        custom_role_ids: ['11111111-1111-4111-8111-111111111111'],
      };

      await expect(
        controller.updateRoles('chapter-1', 'user-1', 'member-1', dto),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(memberService.updateRoles).not.toHaveBeenCalled();
    });
  });

  // #4367: officers fix a member's name and graduation year.
  describe('correctProfile', () => {
    it('is gated on roles:manage, the officers who set roles and classes', () => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          MemberController.prototype.correctProfile,
        ),
      ).toEqual([SystemPermissions.ROLES_MANAGE]);
    });

    it('passes only the two correctable fields to the service', async () => {
      memberService.correctProfile.mockResolvedValue({ id: 'member-1' } as any);

      await controller.correctProfile('chapter-1', 'user-1', 'member-1', {
        display_name: 'John Smith',
        graduation_year: 2027,
      });

      expect(memberService.correctProfile).toHaveBeenCalledWith(
        'member-1',
        'chapter-1',
        'user-1',
        { display_name: 'John Smith', graduation_year: 2027 },
      );
    });
  });

  describe('updateOnboarding', () => {
    it('updates onboarding status for current member', async () => {
      const dto: UpdateOnboardingDto = { has_completed_onboarding: true };
      const updatedMember = { id: 'member-1', ...dto } as any;
      memberService.updateOnboarding.mockResolvedValue({
        member: updatedMember,
        firstFinish: false,
      });

      const result = await controller.updateOnboarding(
        { id: 'member-1', role_ids: [] },
        dto,
      );

      expect(memberService.updateOnboarding).toHaveBeenCalledWith(
        'member-1',
        true,
      );
      expect(result).toEqual(updatedMember);
      expect(inviteService.announceJoin).not.toHaveBeenCalled();
    });

    it('tells the chapter who joined on the first finish (#5627)', async () => {
      const updatedMember = {
        id: 'member-1',
        user_id: 'user-2',
        chapter_id: 'ch-1',
        joined_via_invite_id: 'inv-1',
        has_completed_onboarding: true,
      } as any;
      memberService.updateOnboarding.mockResolvedValue({
        member: updatedMember,
        firstFinish: true,
      });

      await controller.updateOnboarding(
        { id: 'member-1', role_ids: [] },
        { has_completed_onboarding: true },
      );

      expect(inviteService.announceJoin).toHaveBeenCalledWith(updatedMember);
    });
  });

  describe('markFrontDoorSeen (#6560)', () => {
    it("records the caller's own front door and never finishes onboarding", async () => {
      memberService.markFrontDoorSeen.mockResolvedValue(
        '2026-12-11T12:00:00.000Z',
      );

      await expect(controller.markFrontDoorSeen('user-1')).resolves.toEqual({
        front_door_seen_at: '2026-12-11T12:00:00.000Z',
      });
      expect(memberService.markFrontDoorSeen).toHaveBeenCalledWith('user-1');
      expect(memberService.updateOnboarding).not.toHaveBeenCalled();
      expect(inviteService.announceJoin).not.toHaveBeenCalled();
    });
  });

  describe('own custom fields (#581)', () => {
    it('reads the caller own membership, never a parameter', async () => {
      await controller.getOwnCustomFields('chapter-1', {
        id: 'member-1',
        role_ids: [],
      });
      expect(customFieldService.findOwnFields).toHaveBeenCalledWith(
        'chapter-1',
        'member-1',
      );
    });

    it('writes to the caller own membership, with no officer gate beyond members:view', async () => {
      const values = [{ field_id: 'f-1', value: 'M' }];
      await controller.updateOwnCustomFields(
        'chapter-1',
        'user-1',
        { id: 'member-1', role_ids: [] },
        { values },
      );
      expect(customFieldService.updateOwnValues).toHaveBeenCalledWith(
        'chapter-1',
        'member-1',
        'user-1',
        values,
      );
      // Own only: the route takes no member id, so no permission beyond the
      // class baseline could widen whose values it writes.
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          MemberController.prototype.updateOwnCustomFields,
        ),
      ).toBeUndefined();
    });
  });

  describe('dismissOpsNudge', () => {
    it('dismisses the named nudge for the current member', async () => {
      const dto: DismissOpsNudgeDto = { module_key: 'dues' };
      const updatedMember = {
        id: 'member-1',
        dismissed_ops_nudges: ['dues'],
      } as any;
      memberService.dismissOpsNudge.mockResolvedValue(updatedMember);

      const result = await controller.dismissOpsNudge(
        { id: 'member-1', role_ids: [] },
        dto,
      );

      // The member id comes from `@CurrentMember()`, never from the body:
      // that is what makes this route safe without a permission decorator —
      // there is no id a caller could substitute to write someone else's row.
      expect(memberService.dismissOpsNudge).toHaveBeenCalledWith(
        'member-1',
        'dues',
        true,
      );
      expect(result).toEqual(updatedMember);
    });

    it('passes on the Undo (#6563)', async () => {
      await controller.dismissOpsNudge(
        { id: 'member-1', role_ids: [] },
        { module_key: 'setup-checklist', dismissed: false },
      );

      expect(memberService.dismissOpsNudge).toHaveBeenCalledWith(
        'member-1',
        'setup-checklist',
        false,
      );
    });
  });

  describe('remove', () => {
    it('removes a member and returns success payload', async () => {
      memberService.remove.mockResolvedValue(undefined);

      const result = await controller.remove('chapter-1', 'member-1', 'user-1');

      expect(memberService.remove).toHaveBeenCalledWith(
        'member-1',
        'chapter-1',
        'user-1',
      );
      expect(result).toEqual({ success: true });
    });
  });
});
