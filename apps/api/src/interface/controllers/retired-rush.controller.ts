import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { RushCandidateViewDto } from '../dtos/rush-candidate.dto';
import { RushBidDto } from '../dtos/rush-pipeline.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import { GoneError } from '#domain/errors/domain-error';

const GONE = 'This is no longer available.';
const BID_GONE = `${GONE} Update the app to mark who joined or said no.`;
const VOTE_GONE = `${GONE} Update the app to vote on bids.`;

/**
 * Phones up to 0.20 draw buttons that call these routes, and their `/rush
 * vote` command calls the vote; both show a 410's message. The success each
 * route documents is the answer those builds were made against. The
 * controller goes once production's minimum version is above 0.20.0.
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('rush')
@ApiParam({ name: 'id', type: String })
@ApiGoneResponse({ description: GONE })
@Controller('rush/candidates/:id')
export class RetiredRushController {
  @Post('vote')
  @ApiCreatedResponse({ type: RushCandidateViewDto })
  @RequirePermissions(SystemPermissions.RUSH_VOTE)
  @ApiOperation({
    summary: 'Gone: the chapter votes on bids instead',
    deprecated: true,
  })
  vote(): never {
    throw new GoneError(VOTE_GONE);
  }

  @Post('bid/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RushBidDto })
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({ summary: 'Gone: mark them joined instead', deprecated: true })
  accept(): never {
    throw new GoneError(BID_GONE);
  }

  @Post('bid/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RushBidDto })
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({ summary: 'Gone: mark them joined instead', deprecated: true })
  confirm(): never {
    throw new GoneError(BID_GONE);
  }

  @Post('bid/rescind')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RushBidDto })
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({
    summary: 'Gone: mark the bid not given instead',
    deprecated: true,
  })
  rescind(): never {
    throw new GoneError(BID_GONE);
  }
}
