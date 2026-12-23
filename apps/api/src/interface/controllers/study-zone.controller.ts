import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * Kept only for the mobile builds already in the stores. Study zones went when
 * study hours were rebuilt (Paul, 2026-12-22, #8758): with none to list, an old
 * build offers no Start and has nothing to change. Delete this, the deprecated
 * routes in `StudySessionController` and the `geofences` section of bootstrap
 * once production's minimum mobile version is above the last build that drew a
 * zone (0.20.0).
 */
@ApiTags('Study Hours')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@Controller('geofences')
export class StudyZoneController {
  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Deprecated: always empty (study zones were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ schema: { type: 'array', items: { type: 'object' } } })
  list(): never[] {
    return [];
  }
}
