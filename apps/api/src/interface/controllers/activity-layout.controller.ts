/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stubs keep
   their parameters and bodies so the contract the phone builds in stores
   were made against is unchanged; they read none of them. */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
  ActivityLayoutDto,
  UpdateActivityLayoutDto,
} from '../dtos/activity-layout.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/** Nothing saved: the app shows the default for the member's role. */
const DEFAULT_LAYOUT: ActivityLayoutDto = {
  card_order: [],
  hidden_cards: [],
  saved: false,
};

/**
 * Kept only for the mobile builds already in the stores. A member's own
 * order of their Activity cards (#5520) was the legacy Activity page's, and
 * was taken out with it (Paul, 2026-12-18), so these routes keep nothing and
 * always answer the default. The builds from 0.14.0 to 0.19.0 call them on
 * Activity (`useActivityLayout`, `useSaveActivityLayout`,
 * `useResetActivityLayout`); a 404 would fail the shipped-contract check.
 * Delete them once production's minimum mobile version is above 0.19.0.
 */
@ApiTags('Activity')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@Controller('activity/layout')
export class ActivityLayoutController {
  @Get()
  @ApiOperation({
    summary: 'Deprecated: always the default (card layouts were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: ActivityLayoutDto })
  get(): ActivityLayoutDto {
    return DEFAULT_LAYOUT;
  }

  @Put()
  @ApiOperation({
    summary: 'Deprecated: saves nothing (card layouts were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: ActivityLayoutDto })
  save(@Body() _dto: UpdateActivityLayoutDto): ActivityLayoutDto {
    return DEFAULT_LAYOUT;
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Deprecated: does nothing (card layouts were taken out)',
    deprecated: true,
  })
  @ApiNoContentResponse()
  reset(): void {}
}
