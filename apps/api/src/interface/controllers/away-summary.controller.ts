import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { FALLBACK_TIME_ZONE, isSupportedTimeZone } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { TIME_ZONE_HEADER } from '#domain/constants/time-zone-header';
import { AwaySummaryService } from '../../application/services/chat-catch-up/away-summary.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  AwaySummaryDto,
  AwaySummaryRequestDto,
} from '../dtos/away-summary.dto';
import { AiEnabledGuard } from '../guards/ai-enabled.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * Catch me up (#8298, `spec/behavior/ai.md` § Catch me up): what a member
 * missed across their channels, asked for by their app when they come back.
 *
 * `AiEnabledGuard` first, so a server with no AI (`isAiEnabled`) answers 404
 * `ai.not_available`. Then the member, their chapter and `ai:use`. The
 * chapter's switches, the member's answer on the AI sheet and which channels
 * are read are the service's checks.
 *
 * A POST because it costs a model call and must never be cached or
 * prefetched; it changes nothing and stores nothing.
 */
@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(AiEnabledGuard, SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.AI_USE)
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('ai/away-summary')
export class AwaySummaryController {
  constructor(private readonly summaries: AwaySummaryService) {}

  @Post()
  @HttpCode(200)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Summarize what the member missed while they were away',
    description:
      "Reads the member's unread channels since `since`, never a direct message or a group DM, and a muted channel only when it names them. Reads only messages whose authors agreed to AI reading their messages while the chapter has channel messages turned on as a source. Every line names the message it rests on. Not stored.",
  })
  @ApiOkResponse({ type: AwaySummaryDto })
  @ApiForbiddenResponse({
    description:
      'The caller has not said yes on the AI sheet (`ai.consent.required`), or the president has summaries turned off (`ai.chapter_off`).',
  })
  @ApiNotFoundResponse({
    description: 'AI is off on this server (`ai.not_available`).',
  })
  async summarize(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Headers(TIME_ZONE_HEADER) timeZoneHeader: string | undefined,
    @Body() dto: AwaySummaryRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AwaySummaryDto> {
    // A member who left: stop the model call and its spend. The response's
    // `close`, as Ask listens for: the request's has already fired by the
    // time the body is parsed. It also fires after a normal end, when
    // aborting does nothing.
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    // Gone while the guards ran: `close` will not fire again.
    if (response.destroyed) abort.abort();

    return this.summaries.summarize({
      chapterId,
      userId,
      since: dto.since,
      timeZone: isSupportedTimeZone(timeZoneHeader)
        ? timeZoneHeader
        : FALLBACK_TIME_ZONE,
      signal: abort.signal,
    });
  }
}
