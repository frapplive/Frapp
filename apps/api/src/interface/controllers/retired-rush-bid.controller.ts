import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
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
import { RushBidDto } from '../dtos/rush-pipeline.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import { GoneError } from '#domain/errors/domain-error';

const GONE =
  'This is no longer available. Update the app to mark who joined or said no.';

/**
 * Phones on 0.15 to 0.20 draw buttons that call these three routes and show
 * "This is no longer available." for a 410. The 200 each one documents is the
 * answer those builds were made against. The controller goes once production's
 * minimum version is above 0.20.0.
 */
@ApiTags('Rush')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('rush')
@ApiParam({ name: 'id', type: String })
@ApiGoneResponse({ description: GONE })
@Controller('rush/candidates/:id/bid')
export class RetiredRushBidController {
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RushBidDto })
  @RequirePermissions(SystemPermissions.RUSH_BID)
  @ApiOperation({ summary: 'Gone: mark them joined instead', deprecated: true })
  accept(): never {
    throw new GoneError(GONE);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RushBidDto })
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({ summary: 'Gone: mark them joined instead', deprecated: true })
  confirm(): never {
    throw new GoneError(GONE);
  }

  @Post('rescind')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RushBidDto })
  @RequirePermissions(SystemPermissions.RUSH_MANAGE)
  @ApiOperation({
    summary: 'Gone: mark the bid not given instead',
    deprecated: true,
  })
  rescind(): never {
    throw new GoneError(GONE);
  }
}
