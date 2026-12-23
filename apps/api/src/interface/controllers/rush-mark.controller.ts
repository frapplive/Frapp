import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RushMarkService } from '../../application/services/rush-mark.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { FeatureEvent } from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RushBidDto } from '../dtos/rush-pipeline.dto';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * A prospect's marks after the first (`spec/behavior/ifc-recruitment.md`
 * § Bids). Bid given is `POST /v1/rush/candidates/:id/bid` (`RushController`),
 * which the chat card calls too. Same class gates as the other recruitment
 * routes, and `rush:bid` on each. Nobody marks their own prospect (403).
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('rush')
@Controller('rush/candidates/:id')
export class RushMarkController {
  constructor(private readonly marks: RushMarkService) {}

  @Delete('bid')
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({
    summary:
      'Mark a bid not given, undoing the mark (idempotent; 409 once they joined or said no)',
  })
  @ApiOkResponse({ type: RushBidDto })
  @FeatureEvent('rush-candidate-bid-undone')
  async undoBid(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidDto> {
    return this.marks.undoBid(id, chapterId, userId);
  }

  @Post('bid/decline')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({
    summary:
      'Mark that they said no to the bid, which closes the prospect (idempotent; 409 with no bid given, or once they joined)',
  })
  @ApiOkResponse({ type: RushBidDto })
  @FeatureEvent('rush-candidate-said-no')
  async saidNo(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidDto> {
    return this.marks.markSaidNo(id, chapterId, userId);
  }

  @Delete('bid/decline')
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({
    summary:
      'Mark that they didn’t say no: back to the bid as it was given, and reopened (idempotent; 409 with no bid given, or once they joined)',
  })
  @ApiOkResponse({ type: RushBidDto })
  @FeatureEvent('rush-candidate-said-no-undone')
  async undoSaidNo(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidDto> {
    return this.marks.undoSaidNo(id, chapterId, userId);
  }

  @Post('joined')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({
    summary: 'Mark them joined, with or without a bid given (idempotent)',
  })
  @ApiOkResponse({ type: RushBidDto })
  @FeatureEvent('rush-candidate-joined', () => ({ by_hand: true }))
  async joined(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidDto> {
    return this.marks.markJoined(id, chapterId, userId);
  }

  @Delete('joined')
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({
    summary:
      'Mark them not joined: back to the bid when one was given, else to none (idempotent)',
  })
  @ApiOkResponse({ type: RushBidDto })
  @FeatureEvent('rush-candidate-joined-undone')
  async undoJoined(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RushBidDto> {
    return this.marks.undoJoined(id, chapterId, userId);
  }
}
