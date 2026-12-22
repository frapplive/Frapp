/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stubs keep
   their parameters so the contract the phone builds in stores were made
   against is unchanged; they read none of them. */
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { GoneError } from '#domain/errors/domain-error';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { BookmarkDto, BookmarkRefDto } from '../dtos/chat.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

export const SAVED_MESSAGES_GONE = 'Saved messages are no longer in Frapp.';

/**
 * Kept only for the mobile builds already in the stores. Saved messages were
 * taken out (Paul, 2026-12-18: "not coming back", #8308): the list is always
 * empty and a new save is refused, so an old build never shows a message as
 * saved when nothing kept it. Delete these, the `bookmarks` section of
 * bootstrap and their DTOs once production's minimum mobile version is above
 * 0.20.0.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@TenantKinds('chapter', 'council')
@Controller('bookmarks')
export class ChatBookmarkController {
  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Deprecated: always empty (saved messages were taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: BookmarkDto, isArray: true })
  listBookmarks(): BookmarkDto[] {
    return [];
  }

  @Post('messages/:messageId')
  @ApiOperation({
    summary: 'Gone: saved messages were taken out',
    deprecated: true,
  })
  @ApiCreatedResponse({ type: BookmarkRefDto })
  @ApiGoneResponse({ description: SAVED_MESSAGES_GONE })
  bookmarkMessage(
    @Param('messageId', ParseUUIDPipe) _messageId: string,
  ): never {
    throw new GoneError(SAVED_MESSAGES_GONE);
  }

  @Delete('messages/:messageId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Deprecated: does nothing (saved messages were taken out)',
    deprecated: true,
  })
  unbookmarkMessage(
    @Param('messageId', ParseUUIDPipe) _messageId: string,
  ): void {}
}
