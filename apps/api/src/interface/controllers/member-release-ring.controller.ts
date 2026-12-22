import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { MemberReleaseRingService } from '../../application/services/member-release-ring.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { ReleaseRingDto, SetReleaseRingDto } from '../dtos/release-ring.dto';

/**
 * An officer's say over one member's release ring (#7336,
 * `spec/behavior/release-rings.md` § Setting a ring). The ring follows the
 * person out of this chapter, as their name does, so both routes keep the
 * reach of `PATCH /v1/members/{id}/profile`.
 */
@ApiTags('Members')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.ROLES_MANAGE)
@FreeTier()
@Controller('members/:id/release-ring')
export class MemberReleaseRingController {
  constructor(private readonly rings: MemberReleaseRingService) {}

  @Get()
  @ApiOperation({
    summary: "Get a member's release ring (officers)",
    description:
      "Needs roles:manage, and the reach of PATCH /v1/members/{id}/profile: refused (403) wherever that member's viewer_can_edit_profile is false.",
  })
  @ApiOkResponse({ type: ReleaseRingDto })
  get(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
  ): Promise<ReleaseRingDto> {
    return this.rings.get({ memberId, chapterId, actorUserId: userId });
  }

  @Put()
  @ApiOperation({
    summary: 'Give a member the beta or the stable build (officers)',
    description:
      "Refused as the GET is. Setting the ring the member would get anyway clears their own, so they follow their chapter again. The member's apps move the next time they are opened. A change is recorded in the chapter audit log as member_release_ring_set.",
  })
  @ApiOkResponse({ type: ReleaseRingDto })
  set(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
    @Body() dto: SetReleaseRingDto,
  ): Promise<ReleaseRingDto> {
    return this.rings.set(
      { memberId, chapterId, actorUserId: userId },
      dto.ring,
    );
  }
}
