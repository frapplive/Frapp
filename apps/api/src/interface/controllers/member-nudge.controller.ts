/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stubs keep
   their parameters and bodies so the contract the phone builds in stores
   were made against is unchanged; they read none of them. */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
  DismissMemberNudgeDto,
  MemberNudgeCurrentDto,
  MemberNudgeSettingsDto,
  UpdateMemberNudgeSettingsDto,
} from '../dtos/member-nudge.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/** Cards are off for everyone: there are none to turn on. */
const NO_CARDS: MemberNudgeSettingsDto = { enabled: false };

/**
 * Kept only for the mobile builds already in the stores. Member nudges
 * (#4781) were taken out (Paul, 2026-12-18: "get rid of nudges for now, keep
 * it as an idea"; the epic #4777 holds it), so these routes serve no card and
 * keep nothing. The 0.12.0 and 0.13.0 builds' Activity and Preferences call
 * them (`useMemberNudge`, `useMemberNudgeActions`, `useMemberNudgeSettings`);
 * a 404 would fail the shipped-contract check. Delete them once production's
 * minimum mobile version is above 0.13.0.
 */
@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.AI_USE)
@Controller('nudges')
export class MemberNudgeController {
  @Post('current')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Deprecated: always null (member nudges were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: MemberNudgeCurrentDto })
  current(): MemberNudgeCurrentDto {
    return { nudge: null };
  }

  @Post(':id/seen')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Deprecated: does nothing (member nudges were taken out)',
    deprecated: true,
  })
  @ApiNoContentResponse()
  seen(@Param('id', new ParseUUIDPipe()) _id: string): void {}

  @Post(':id/dismiss')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Deprecated: does nothing (member nudges were taken out)',
    deprecated: true,
  })
  @ApiNoContentResponse()
  dismiss(
    @Param('id', new ParseUUIDPipe()) _id: string,
    @Body() _dto: DismissMemberNudgeDto,
  ): void {}

  @Get('settings')
  @ApiOperation({
    summary: 'Deprecated: always off (member nudges were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: MemberNudgeSettingsDto })
  settings(): MemberNudgeSettingsDto {
    return NO_CARDS;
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
    return NO_CARDS;
  }
}
