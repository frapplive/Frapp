/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stubs keep
   their parameters and bodies so the contract the phone builds in stores
   were made against is unchanged; they read none of them. */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  ActivityNudgeCardDto,
  ActivityNudgeDismissDto,
  ActivityNudgeSeenDto,
} from '../dtos/activity-card.dto';
import {
  MemberNudgeSettingsDto,
  UpdateMemberNudgeSettingsDto,
} from '../dtos/member-nudge.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/** The card is off for everyone: there is none to turn on. */
const NO_CARD: MemberNudgeSettingsDto = { enabled: false };

/**
 * Kept only for the mobile builds already in the stores. The card at the top
 * of Activity (#5464) was a member nudge, and member nudges were taken out
 * (Paul, 2026-12-18: "get rid of nudges for now, keep it as an idea"; the
 * epic #4777 holds it), so these routes serve no card and keep nothing. The
 * builds from 0.14.0 to 0.19.0 draw the card (`useActivityNudge`,
 * `useActivityNudgeActions`), and every build from 0.14.0 to 0.20.0 has its
 * switch in Settings › Notifications (`useActivityNudgeSettings`); a 404
 * would fail the shipped-contract check. Delete them once production's
 * minimum mobile version is above 0.20.0.
 */
@ApiTags('Activity')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@Controller('activity/card')
export class ActivityCardController {
  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Deprecated: never a card (member nudges were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: ActivityNudgeCardDto })
  card(): ActivityNudgeCardDto {
    return { card: null, tray: [] };
  }

  @Post('seen')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Deprecated: does nothing (member nudges were taken out)',
    deprecated: true,
  })
  @ApiNoContentResponse()
  seen(@Body() _dto: ActivityNudgeSeenDto): void {}

  @Post('dismiss')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Deprecated: does nothing (member nudges were taken out)',
    deprecated: true,
  })
  @ApiNoContentResponse()
  dismiss(@Body() _dto: ActivityNudgeDismissDto): void {}

  @Get('settings')
  @ApiOperation({
    summary: 'Deprecated: always off (member nudges were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: MemberNudgeSettingsDto })
  settings(): MemberNudgeSettingsDto {
    return NO_CARD;
  }

  @Put('settings')
  @ApiOperation({
    summary: 'Deprecated: stays off (member nudges were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: MemberNudgeSettingsDto })
  updateSettings(
    @Body() _dto: UpdateMemberNudgeSettingsDto,
  ): MemberNudgeSettingsDto {
    return NO_CARD;
  }
}
