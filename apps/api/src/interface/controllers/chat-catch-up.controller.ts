/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stub keeps
   its body so the contract the phone builds in stores were made against is
   unchanged; it reads none of it. */
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  ChatCatchUpDto,
  ChatCatchUpRequestDto,
} from '../dtos/chat-catch-up.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * Kept only for the mobile builds already in the stores, whose channels
 * offer a summary of that one channel. The summary of a member's time away
 * replaced it (`AwaySummaryController`, #8298), so this always answers that
 * summaries are not available and makes no model call. Delete it and its
 * DTOs once production's minimum mobile version is above 0.20.0.
 */
@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.AI_USE)
@TenantKinds('chapter', 'council')
@Controller('ai/catch-up')
export class ChatCatchUpController {
  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Deprecated: always unavailable (see `POST /v1/ai/away-summary`)',
    deprecated: true,
  })
  @ApiOkResponse({ type: ChatCatchUpDto })
  catchUp(@Body() _dto: ChatCatchUpRequestDto): ChatCatchUpDto {
    return {
      status: 'unavailable',
      reason: 'not_available',
      points: [],
      messages_read: 0,
      messages_total: 0,
      left_out_messages: 0,
      unverified_points: 0,
      covers_from: null,
      covers_to: null,
    };
  }
}
