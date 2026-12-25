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
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiOkResponse,
} from '@nestjs/swagger';
import { RbacService } from '../../application/services/rbac.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentMember,
  CurrentUser,
} from '../decorators/current-user.decorator';
import type { MemberContext } from '../types/request-context.types';
import {
  CreateRoleDto,
  UpdateRoleDto,
  ReorderRolesDto,
  TransferPresidencyDto,
  PresidencyClaimStatusDto,
  PermissionCatalogEntryDto,
  SelfAssignRoleResultDto,
} from '../dtos/rbac.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';

/** Every setting a role PATCH can change, keyed so a new one can't be missed. */
const ROLE_SECTIONS: Record<keyof UpdateRoleDto, true> = {
  name: true,
  permissions: true,
  display_order: true,
  color: true,
  mentionable: true,
  tier_id: true,
  permission_overrides: true,
  self_assignable: true,
  included_in_events: true,
  included_in_tasks: true,
  included_in_study_hours: true,
  included_in_points: true,
};

/**
 * What a role PATCH changed: the field when it sent one, `multiple` when it
 * sent several, nothing for an empty one. The four switches (#8816) carry the
 * value they were set to, so which areas chapters turn off can be read. The
 * body is read before validation, so a value counts only as a boolean.
 */
function describeRoleUpdate({ body }: FeatureEventInput<UpdateRoleDto>) {
  const sent = Object.keys(body ?? {}).filter((key) =>
    Object.prototype.hasOwnProperty.call(ROLE_SECTIONS, key),
  );
  if (sent.length === 0) return null;
  const flag = (value: unknown) =>
    typeof value === 'boolean' ? value : undefined;
  return {
    section: sent.length === 1 ? sent[0] : 'multiple',
    included_in_events: flag(body.included_in_events),
    included_in_tasks: flag(body.included_in_tasks),
    included_in_study_hours: flag(body.included_in_study_hours),
    included_in_points: flag(body.included_in_points),
  };
}

@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('roles')
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get()
  @ApiOperation({ summary: 'List chapter roles' })
  async list(@CurrentChapterId() chapterId: string) {
    return this.rbacService.findByChapter(chapterId);
  }

  @Get('permissions-catalog')
  @ApiOperation({ summary: 'Get system permissions catalog' })
  @ApiOkResponse({ type: PermissionCatalogEntryDto, isArray: true })
  catalog(
    @CurrentChapterId() chapterId: string,
  ): Promise<PermissionCatalogEntryDto[]> {
    return this.rbacService.getPermissionsCatalog(chapterId);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a custom role',
    description:
      "Into a tier ranked below the caller's own, or outside the tiers, holding only permissions the caller holds (#4071).",
  })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  async create(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rbacService.createAsMember(chapterId, userId, dto);
  }

  // Declared before `:id` routes so `order` is never read as a role id.
  @Put('order')
  @ApiOperation({
    summary: 'Reorder the roles in one list',
    description:
      "One list's roles (a tier's, the roles outside the tiers, or the roles members pick themselves) in their new order, with the order the caller planned from, saved in one transaction (#4596). Every role whose place changes must rank below the caller's own. 400 when the ids aren't one list or name the Everyone role; 409 when the list no longer reads as `previous_role_ids` (another officer moved, added or removed a role in it). Order breaks ties within a tier, so it can change a member's title and name color and who may claim a vacant presidency.",
  })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  async reorder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ReorderRolesDto,
  ) {
    return this.rbacService.reorderAsMember(
      chapterId,
      userId,
      dto.role_ids,
      dto.previous_role_ids,
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a role',
    description:
      "Only a role ranked below the caller's own, and only granting permissions the caller holds (#4071). Send `permissions` (the whole list), or `tier_id` and `permission_overrides`, not both.",
  })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  @FeatureEvent('role-updated', describeRoleUpdate)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rbacService.updateAsMember(id, chapterId, userId, dto);
  }

  // Behind the controller's `members:view` only: any member joins and leaves
  // a role an officer marked self-assignable (#4958), and only while it is
  // marked (#5650). The service refuses every other role, whatever the
  // caller holds.
  @Post(':id/join')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Join a self-assignable role',
    description:
      "Adds the role to the caller's own roles (#4958). 403 `role.not_self_assignable` unless an officer marked it and it is still safe to pick; 409 when it changed mid-save. Joining a role already held changes nothing.",
  })
  @ApiOkResponse({ type: SelfAssignRoleResultDto })
  async join(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SelfAssignRoleResultDto> {
    return this.rbacService.setOwnSelfAssignableRole(
      chapterId,
      userId,
      id,
      true,
    );
  }

  @Post(':id/leave')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Leave a self-assignable role',
    description:
      "Takes the role off the caller's own roles (#4958). 403 `role.not_self_assignable` unless the role is still marked: a role an officer gave, or has stopped offering, stays until an officer removes it (#5650). Alumni may leave a marked role. Leaving a role not held changes nothing.",
  })
  @ApiOkResponse({ type: SelfAssignRoleResultDto })
  async leave(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SelfAssignRoleResultDto> {
    return this.rbacService.setOwnSelfAssignableRole(
      chapterId,
      userId,
      id,
      false,
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a custom role',
    description: "Only a role ranked below the caller's own (#4071).",
  })
  @RequirePermissions(SystemPermissions.ROLES_MANAGE)
  async delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.rbacService.deleteAsMember(id, chapterId, userId);
    return { success: true };
  }

  @Post('transfer-presidency')
  @RequirePermissions(SystemPermissions.WILDCARD)
  @ApiOperation({ summary: 'Transfer presidency to another member' })
  async transferPresidency(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
    @Body() dto: TransferPresidencyDto,
  ) {
    await this.rbacService.transferPresidency(
      chapterId,
      member.id,
      dto.target_member_id,
    );
    return { success: true };
  }

  // No RequirePermissions beyond the controller-level `members:view`: the
  // eligible claimant is by definition not the (now-vacant) President and is
  // often not a `roles:manage` holder either, so this must be readable by
  // every chapter member — the service enforces actual eligibility.
  @Get('presidency-claim-status')
  @ApiOperation({
    summary: "Whether the caller may claim the chapter's vacant presidency",
  })
  @ApiOkResponse({ type: PresidencyClaimStatusDto })
  async presidencyClaimStatus(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
  ) {
    return this.rbacService.getPresidencyClaimStatus(chapterId, member.id);
  }

  @Post('claim-presidency')
  @ApiOperation({ summary: "Claim the chapter's vacant presidency" })
  async claimPresidency(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
  ) {
    await this.rbacService.claimPresidency(chapterId, member.id);
    return { success: true };
  }
}
