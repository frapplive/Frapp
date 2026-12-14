import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { BidService } from '../../application/services/bid.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { CurrentChapterId } from '../decorators/current-user.decorator';
import { BidNightDto } from '../dtos/bid.dto';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * Bid night (#6561, `spec/behavior/ifc-recruitment.md` § Bids): the screen
 * the chair projects while the class answers. Counts only, never names, and
 * the link with no token. Same class gates as the other recruitment routes,
 * plus `rush:manage`. Answers 403 while the chapter has the screen off.
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('rush')
@Controller('rush')
export class RushBidNightController {
  constructor(private readonly bidService: BidService) {}

  @Get('bid-night')
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({
    summary:
      "Bid night: the current class's yeses, bids out and expired, the house without names, and the link to project",
  })
  @ApiOkResponse({ type: BidNightDto })
  @ApiForbiddenResponse({ description: 'The bid-night screen is off' })
  async bidNight(@CurrentChapterId() chapterId: string): Promise<BidNightDto> {
    return this.bidService.bidNight(chapterId);
  }
}
