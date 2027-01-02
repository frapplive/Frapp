import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RbacService } from '../../application/services/rbac.service';
import { RoleEmailService } from '../../application/services/role-email.service';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  CurrentChapterId,
  CurrentMember,
} from '../decorators/current-user.decorator';
import type { MemberContext } from '../types/request-context.types';
import {
  PresidencyClaimStatusDto,
  TransferPresidencyDto,
} from '../dtos/rbac.dto';

/** Handing the presidency on, and claiming a vacant one. */
@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('roles')
export class PresidencyController {
  constructor(
    private readonly rbacService: RbacService,
    private readonly roleEmails: RoleEmailService,
  ) {}

  @Post('transfer-presidency')
  @RequirePermissions(SystemPermissions.WILDCARD)
  @ApiOperation({ summary: 'Transfer presidency to another member' })
  async transferPresidency(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: MemberContext,
    @Body() dto: TransferPresidencyDto,
  ) {
    const { userId, roleId } = await this.rbacService.transferPresidency(
      chapterId,
      member.id,
      dto.target_member_id,
    );
    await this.roleEmails.tellNewHolder(chapterId, userId, [], [roleId]);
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
    const { userId, roleId } = await this.rbacService.claimPresidency(
      chapterId,
      member.id,
    );
    await this.roleEmails.tellNewHolder(chapterId, userId, [], [roleId]);
    return { success: true };
  }
}
