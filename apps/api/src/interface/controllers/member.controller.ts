import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiOkResponse,
} from '@nestjs/swagger';
import { MemberService } from '../../application/services/member.service';
import { InviteService } from '../../application/services/invite.service';
import { MemberPhoneReachService } from '../../application/services/member-phone-reach.service';
import { CustomFieldService } from '../../application/services/custom-field.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { ThrottleExpensiveWrite } from '../decorators/throttle-profiles.decorator';
import {
  CurrentChapterId,
  CurrentMember,
  CurrentUser,
} from '../decorators/current-user.decorator';
import type { MemberContext } from '../types/request-context.types';
import {
  CorrectMemberProfileDto,
  DismissOpsNudgeDto,
  GiveRoleDto,
  GiveRoleResponseDto,
  UpdateMemberRolesDto,
  UpdateOnboardingDto,
  UpdateOwnNicknameDto,
  FrontDoorSeenDto,
} from '../dtos/member.dto';
import {
  MemberBirthdayDto,
  MemberPhoneReachListDto,
  MemberProfileDto,
  MemberRosterEntryDto,
  OwnNicknameDto,
} from '../dtos/member-profile.dto';
import {
  OwnCustomFieldDto,
  UpdateOwnCustomFieldsDto,
} from '../dtos/custom-field.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { ConflictError } from '#domain/errors/domain-error';

@ApiTags('Members')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('members')
export class MemberController {
  constructor(
    private readonly memberService: MemberService,
    private readonly phoneReachService: MemberPhoneReachService,
    private readonly inviteService: InviteService,
    private readonly customFieldService: CustomFieldService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List chapter members' })
  @ApiOkResponse({ type: MemberProfileDto, isArray: true })
  async list(@CurrentChapterId() chapterId: string) {
    return this.memberService.findProfilesByChapter(chapterId);
  }

  // MUST stay above `@Get(':id')`. Nest matches routes in declaration order and
  // a single-segment `:id` would otherwise swallow this path, resolving it as
  // `getOne('search')` and answering 404 for a route that exists.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('search')
  @ApiOperation({ summary: 'Search members by name' })
  @ApiQuery({ name: 'q', required: true, description: 'Search query (name)' })
  @ApiOkResponse({ type: MemberProfileDto, isArray: true })
  async search(
    @CurrentChapterId() chapterId: string,
    @Query('q') query: string,
    @CurrentUser('id') viewerUserId: string,
  ) {
    return this.memberService.searchByChapterAndName(
      chapterId,
      query ?? '',
      viewerUserId,
    );
  }

  // MUST stay above `@Get(':id')`. Nest matches routes in declaration order and
  // a single-segment `:id` would otherwise swallow this path, resolving it as
  // `getOne('roster')` and answering 404 for a route that exists.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('roster')
  @ApiOperation({
    summary:
      'Display roster for the chapter — id, name, avatar, role color and title only',
  })
  @ApiOkResponse({ type: MemberRosterEntryDto, isArray: true })
  async roster(@CurrentChapterId() chapterId: string) {
    return this.memberService.findRosterByChapter(chapterId);
  }

  // MUST stay above `@Get(':id')`, like `search` and `roster` (#990).
  @Get('birthdays')
  @ApiOperation({
    summary: 'Birthdays members share with the chapter',
    description:
      'Month and day of every member who shares their birthday with their chapter (#4959), for the calendar. A member who keeps theirs to themselves is left out, and the year is never sent.',
  })
  @ApiOkResponse({ type: MemberBirthdayDto, isArray: true })
  async birthdays(@CurrentChapterId() chapterId: string) {
    return this.memberService.findBirthdaysByChapter(chapterId);
  }

  // MUST stay above `@Get(':id')`, like `search` and `roster` (#990).
  @Get('phone-reach')
  @ApiOperation({
    summary: "Whether Frapp's notifications reach each member's phone",
    description:
      'Per member: notifications on, off, not reported yet, or web only (no phone signed in), with the platform and last-opened date. Officers who can invite members or manage roles get every member; anyone else gets only themselves.',
  })
  @ApiOkResponse({ type: MemberPhoneReachListDto })
  async phoneReach(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') viewerUserId: string,
  ) {
    return this.phoneReachService.findForViewer(chapterId, viewerUserId);
  }

  /**
   * Your own custom-field values (#581): every field the chapter keeps on a
   * member, whatever its tier, with your value. Own only: the membership is
   * `ChapterGuard`'s, never a parameter, so no one reads another member's
   * values here. MUST stay above `@Get(':id')`, like `search` (#990).
   */
  @Get('me/custom-fields')
  @ApiOperation({ summary: 'Your own custom-field values' })
  @ApiOkResponse({ type: OwnCustomFieldDto, isArray: true })
  async getOwnCustomFields(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
  ) {
    return this.customFieldService.findOwnFields(chapterId, member.id);
  }

  /**
   * Your own nickname in this chapter, and whether the chapter allows one
   * (#8231). Own only, like `me/custom-fields`. MUST stay above
   * `@Get(':id')`.
   */
  @Get('me/nickname')
  @ApiOperation({ summary: 'Your own nickname in this chapter' })
  @ApiOkResponse({ type: OwnNicknameDto })
  async getOwnNickname(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
  ) {
    return this.memberService.ownNickname(chapterId, member.id);
  }

  /**
   * Set or clear your own nickname in this chapter (#8231). Rides the
   * class-level `members:view` like `me/custom-fields`: it writes only the
   * caller's own membership, resolved by `ChapterGuard`.
   */
  @Patch('me/nickname')
  @ApiOperation({
    summary: 'Set or clear your own nickname in this chapter',
    description:
      'Chat, mentions, pushes and your member card show it in place of your real name; the Directory, attendance, minutes and records keep the real name. Refused with 403 while the chapter has nicknames off, and 400 for a nickname over 32 characters, on two lines, or holding a link.',
  })
  @ApiOkResponse({ type: OwnNicknameDto })
  async updateOwnNickname(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
    @Body() dto: UpdateOwnNicknameDto,
  ) {
    return this.memberService.setOwnNickname(
      chapterId,
      member.id,
      dto.nickname,
    );
  }

  /**
   * Set or clear your own custom-field values (#581). Like `me/onboarding`,
   * a write that rides the class-level `members:view`: it writes only the
   * caller's own membership, resolved by `ChapterGuard`, so there is no id to
   * authorize. Officers can't set another member's values; nothing does
   * (`spec/behavior/members.md` § Custom Fields).
   */
  @Patch('me/custom-fields')
  @ApiOperation({
    summary: 'Set your own custom-field values',
    description:
      "Each value is checked against its field's type and required flag; one refused value refuses the whole save (400). Fields not in the body keep their values. Recorded in the chapter audit log as member_custom_fields_updated, naming the fields changed but never their values. Answers with all your fields, as GET does.",
  })
  @ApiOkResponse({ type: OwnCustomFieldDto, isArray: true })
  async updateOwnCustomFields(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentMember() member: MemberContext,
    @Body() dto: UpdateOwnCustomFieldsDto,
  ) {
    return this.customFieldService.updateOwnValues(
      chapterId,
      member.id,
      userId,
      dto.values,
    );
  }

  // Two segments, so `:id` never swallows it. Chat knows a person by their
  // `users.id` (a message's `sender_id`, a mention), not by the membership row,
  // and the roster deliberately carries no membership id; this lets a chat tap
  // open the same profile the directory does without a whole-roster read.
  @Get('by-user/:userId')
  @ApiOperation({ summary: 'Get member profile by user ID' })
  @ApiOkResponse({ type: MemberProfileDto })
  async getByUser(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') viewerUserId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.memberService.findProfileByUserId(
      userId,
      chapterId,
      viewerUserId,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get member profile by ID' })
  @ApiOkResponse({ type: MemberProfileDto })
  async getOne(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') viewerUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.memberService.findProfileById(id, chapterId, viewerUserId);
  }

  @Post('give-role')
  // 200, not Nest's default 201: nothing is created, and a request that gives
  // the role to nobody still answers with what happened to each member.
  @HttpCode(200)
  @ApiOperation({
    summary: 'Give one role to several members',
    description:
      'Adds the role to each member named, one save per member under the rules of `PATCH /v1/members/:id/roles`: the role and the member within the caller’s reach, one base role at a time (giving a base role takes the one they held), never a wildcard role. A member who can’t be given it is reported as `refused` with the reason, and the rest are still saved. A role that isn’t the chapter’s is a 400. 5 requests a minute.',
  })
  @ApiOkResponse({ type: GiveRoleResponseDto })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  // One request saves up to GIVE_ROLE_MEMBERS_MAX members.
  @ThrottleExpensiveWrite()
  async giveRole(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: GiveRoleDto,
  ): Promise<GiveRoleResponseDto> {
    return {
      results: await this.memberService.giveRole(
        dto.role_id,
        dto.member_ids,
        chapterId,
        userId,
      ),
    };
  }

  @Patch(':id/roles')
  @ApiOperation({ summary: 'Update member roles' })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  async updateRoles(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMemberRolesDto,
  ) {
    // A non-empty list can only come from a page that read the member before
    // #4075 folded custom roles into role_ids. Its role_ids then lack the
    // folded roles, so saving it would quietly take them away: ask for a
    // reload instead.
    if (dto.custom_role_ids && dto.custom_role_ids.length > 0) {
      throw new ConflictError(
        "This member's roles changed since the page loaded. Reload and try again.",
      );
    }
    return this.memberService.updateRoles(id, dto.role_ids, chapterId, userId);
  }

  /**
   * An officer fixes another member's name or graduation year (#4367). The
   * guard is `roles:manage`, the officers who already set a member's roles
   * and pledge class; `MemberService.correctProfile` narrows it to members
   * ranked below the caller or at their own rank (#5900), never the caller,
   * and only a member of this chapter alone, since both fields live on the
   * shared `users` row.
   */
  @Patch(':id/profile')
  @ApiOperation({
    summary: "Fix a member's name or graduation year (officers)",
    description:
      "Needs roles:manage. Refused (403) for your own profile (use PATCH /v1/users/me), for a member ranked above you (a member at your own rank is in reach, #5900), and for a member who is also in another chapter. Changes are recorded in the chapter audit log as member_profile_corrected. Answers with the member's profile.",
  })
  @ApiOkResponse({ type: MemberProfileDto })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  async correctProfile(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectMemberProfileDto,
  ) {
    return this.memberService.correctProfile(id, chapterId, userId, {
      display_name: dto.display_name,
      graduation_year: dto.graduation_year,
    });
  }

  @Patch('me/onboarding')
  @ApiOperation({ summary: 'Update onboarding status' })
  @FeatureEvent(
    'member-onboarding-completed',
    ({ body }: FeatureEventInput<UpdateOnboardingDto>) =>
      body.has_completed_onboarding === true ? {} : null,
  )
  async updateOnboarding(
    @CurrentMember() member: MemberContext,
    @Body() dto: UpdateOnboardingDto,
  ) {
    const { member: updated, firstFinish } =
      await this.memberService.updateOnboarding(
        member.id,
        dto.has_completed_onboarding,
      );
    // The member has just given their name (web /welcome, phone s03), so the
    // chapter hears who joined now rather than at redeem (#5627).
    if (firstFinish) await this.inviteService.announceJoin(updated);
    return updated;
  }

  /**
   * The front door opens once per person (#6560, Cutover 4.2): the joining
   * flow records it here as the door opens, on the account rather than the
   * membership, so it holds across devices and chapters. `GET /v1/users/me`
   * returns it as `front_door_seen_at`. On the onboarding route because the
   * door is a step of joining; like `me/onboarding` it writes only the
   * caller's own row and rides the class-level `members:view`. Doesn't touch
   * `has_completed_onboarding`, which only leaving the last step sets.
   */
  @Patch('me/onboarding/front-door')
  @ApiOperation({
    summary: 'Record that the caller has walked through the front door',
    description:
      'Sets front_door_seen_at on the account the first time and never moves it. Idempotent: answers the stored time.',
  })
  @ApiOkResponse({ type: FrontDoorSeenDto })
  async markFrontDoorSeen(
    @CurrentUser('id') userId: string,
  ): Promise<FrontDoorSeenDto> {
    return {
      front_door_seen_at: await this.memberService.markFrontDoorSeen(userId),
    };
  }

  /**
   * Dismiss one ops-setup nudge for the caller in the active chapter (#492).
   *
   * Carries no *handler-level* `@RequirePermissions`, matching `me/onboarding`
   * directly above. It is not unauthenticated or unpermissioned: `PermissionsGuard`
   * unions the handler and class lists, so this route inherits the controller's
   * class-level `@RequirePermissions(MEMBERS_VIEW)` and requires `members:view`,
   * resolved against the caller's own roles re-scoped by `chapter_id`.
   *
   * That a *write* rides a read permission is deliberate and is the same exception
   * `me/onboarding` takes: both write only the caller's own row through
   * `@CurrentMember()`, which `ChapterGuard` resolves filtered by both `user_id`
   * and `chapter_id`, so there is no id to authorize against and nothing a caller
   * could reach beyond their own membership. Recorded in
   * `frapp-internal/security/routes-meetings-members-tasks.mdx`.
   *
   * Whether the member can *act* on the nudge is a separate question the client
   * answers — the nudge renders only behind `chapter-config:manage`, and the
   * setup checklist (`setup-checklist`) only to officers who can do one of its
   * lines — and dismissing a card one cannot act on is a legitimate thing to
   * want.
   */
  @Patch('me/ops-nudges/dismiss')
  @ApiOperation({
    summary: 'Dismiss an ops-module setup nudge, or bring it back',
  })
  async dismissOpsNudge(
    @CurrentMember() member: MemberContext,
    @Body() dto: DismissOpsNudgeDto,
  ) {
    return this.memberService.dismissOpsNudge(
      member.id,
      dto.module_key,
      dto.dismissed ?? true,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove member from chapter' })
  @RequirePermissions(SystemPermissions.MEMBERS_REMOVE)
  async remove(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.memberService.remove(id, chapterId, userId);
    return { success: true };
  }
}
