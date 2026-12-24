import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CouncilSchoolService } from '../../application/services/council-school.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  ThrottleExpensiveRead,
  ThrottleSchoolShare,
} from '../decorators/throttle-profiles.decorator';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  CurrentChapterId,
  CurrentUser,
  CurrentVerifiedEmail,
} from '../decorators/current-user.decorator';
import {
  AddSchoolShareDto,
  ChangeSchoolShareDto,
  CouncilSchoolSharesDto,
  SchoolPageDto,
} from '../dtos/council-school.dto';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * What a council shares with its school (#8827, `ifc-recruitment.md` § The
 * school's page). Council kind only, and `council:recruitment_manage`, the
 * key that already reads everything here one person at a time. Every write
 * answers the whole list again.
 */
@ApiTags('Council school page')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@Controller('council/school-shares')
export class CouncilSchoolSharesController {
  constructor(private readonly school: CouncilSchoolService) {}

  @Get()
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({ summary: 'The school addresses the council shares with' })
  @ApiOkResponse({ type: CouncilSchoolSharesDto })
  list(@CurrentChapterId() councilId: string): Promise<CouncilSchoolSharesDto> {
    return this.school.settings(councilId);
  }

  @Get('preview')
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ThrottleExpensiveRead()
  @ApiOperation({
    summary: 'Everything the council could share, as the school would see it',
    description:
      'For the preview beside the ticks: `schoolPageFor` in `@repo/validation` cuts it to the ticked pieces, as the API does for the school. Never a phone number. Logged per candidate.',
  })
  @ApiOkResponse({ type: SchoolPageDto })
  preview(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SchoolPageDto> {
    return this.school.preview(councilId, userId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ThrottleSchoolShare()
  @ApiOperation({
    summary: 'Share with a school address',
    description:
      "Emails the address, once the council is approved. 400 `council_school.wrong_address` for one that isn't at the council's school; 409 `council_school.exists` when it already has a page, `council_school.full` past 20.",
  })
  @ApiCreatedResponse({ type: CouncilSchoolSharesDto })
  add(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: AddSchoolShareDto,
  ): Promise<CouncilSchoolSharesDto> {
    return this.school.add(councilId, userId, dto);
  }

  @Patch(':id')
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({
    summary: 'Change what an address sees',
    description: '404 `council_school.not_found`.',
  })
  @ApiOkResponse({ type: CouncilSchoolSharesDto })
  change(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeSchoolShareDto,
  ): Promise<CouncilSchoolSharesDto> {
    return this.school.change(councilId, id, dto.pieces);
  }

  /** `@FreeTier`: whoever sees people's names is taken off at any time. */
  @Delete(':id')
  @FreeTier()
  @RequirePermissions(SystemPermissions.COUNCIL_RECRUITMENT_MANAGE)
  @ApiOperation({
    summary: 'Stop sharing with an address',
    description: 'Its page closes at once. 404 `council_school.not_found`.',
  })
  @ApiOkResponse({ type: CouncilSchoolSharesDto })
  stop(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CouncilSchoolSharesDto> {
    return this.school.stop(councilId, id);
  }
}

/**
 * The school's side (#8827): the caller's own shares, by the address Auth
 * verified for this sign-in. No `ChapterGuard`: someone at a school belongs
 * to no council.
 */
@ApiTags('Council school page')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('school-pages')
export class SchoolPagesController {
  constructor(private readonly school: CouncilSchoolService) {}

  @Get('mine')
  @ThrottleExpensiveRead()
  @ApiOperation({
    summary: 'The pages councils share with your address',
    description:
      'One per council that ticked something for the address you signed in with, cut to what it ticked; empty when none did. Logged per candidate shown.',
  })
  @ApiOkResponse({ type: [SchoolPageDto] })
  mine(
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() email: string | null,
  ): Promise<SchoolPageDto[]> {
    return this.school.pagesFor(userId, email);
  }
}
