import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { GifService } from '../../application/services/gif.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  AddGifFavoriteDto,
  GifAvailabilityDto,
  GifPageDto,
  GifPageQueryDto,
  GifSearchQueryDto,
} from '../dtos/gif.dto';

/**
 * GIF search for chat's GIF picker (#4631). The provider's key never leaves
 * the server: clients search here, and the provider sees only Frapp's server,
 * never which member searched. Same guard chain as `ChatController`,
 * since only someone who can read chat has a use for it.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('gifs')
export class GifController {
  constructor(private readonly gifs: GifService) {}

  @Get('availability')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Whether GIF search is set up, and its provider' })
  @ApiOkResponse({ type: GifAvailabilityDto })
  availability(): GifAvailabilityDto {
    return this.gifs.availability();
  }

  @Get('trending')
  @ApiOperation({ summary: 'Trending GIFs, for the picker before a search' })
  @ApiOkResponse({ type: GifPageDto })
  trending(@Query() query: GifPageQueryDto): Promise<GifPageDto> {
    return this.gifs.trending(query.page ?? 1);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search GIFs (rated PG-13 at most)' })
  @ApiOkResponse({ type: GifPageDto })
  search(@Query() query: GifSearchQueryDto): Promise<GifPageDto> {
    return this.gifs.search(query.q, query.page ?? 1);
  }

  @Get('favorites')
  @ApiOperation({
    summary: "The member's favorite GIFs, newest first (#5772)",
  })
  @ApiOkResponse({ type: GifPageDto })
  favorites(@CurrentUser('id') userId: string): Promise<GifPageDto> {
    return this.gifs.listFavorites(userId);
  }

  @Post('favorites')
  @HttpCode(204)
  @ApiOperation({ summary: 'Star a GIF from the picker (#5772)' })
  @ApiNoContentResponse()
  addFavorite(
    @CurrentUser('id') userId: string,
    @Body() dto: AddGifFavoriteDto,
  ): Promise<void> {
    return this.gifs.addFavorite(userId, dto);
  }

  @Post('favorites/messages/:messageId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Star the GIF a chat message shows, from the message',
    description:
      'The GIF is read from the message, which the member must be able to read; a forward of a GIF stars the GIF it carries. 400 when the message has no GIF or it is from another provider, or at the favorites limit.',
  })
  @ApiNoContentResponse()
  addFavoriteFromMessage(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ): Promise<void> {
    return this.gifs.addFavoriteFromMessage(userId, chapterId, messageId);
  }

  @Delete('favorites/:gifId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unstar a GIF (#5772)' })
  @ApiNoContentResponse()
  removeFavorite(
    @CurrentUser('id') userId: string,
    @Param('gifId') gifId: string,
  ): Promise<void> {
    return this.gifs.removeFavorite(userId, gifId);
  }
}
