import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ChapterSetupService } from '../../application/services/chapter-setup.service';
import type { ChapterSetup } from '../../application/services/chapter-setup.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { ChapterSetupDto } from '../dtos/chapter-setup.dto';

/**
 * The officer setup checklist (#6563). `members:view` is the floor; which
 * lines come back is the caller's own permissions (`setupLinesFor`), so a
 * member who can do none gets an empty list rather than a refusal.
 */
@ApiTags('Chapters')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@Controller('chapters/current/setup')
export class ChapterSetupController {
  constructor(private readonly setupService: ChapterSetupService) {}

  @Get()
  @ApiOperation({
    summary:
      "The setup checklist's lines the caller can do, and which are done",
  })
  @ApiOkResponse({ type: ChapterSetupDto })
  async read(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
  ): Promise<ChapterSetup> {
    return this.setupService.read(
      chapterId,
      userId,
      enabledModules,
      new Date(),
    );
  }
}
