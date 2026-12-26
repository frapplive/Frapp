import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  parsePhotosCursor,
  PhotoAlbumService,
} from '../../application/services/photo-album.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  AddAlbumPhotosDto,
  AlbumPageQueryDto,
  AlbumSourceChannelDto,
  AlbumUploadTicketsDto,
  ChannelAlbumDto,
  ChannelPhotosPageDto,
  ChannelPhotosQueryDto,
  CreatePhotoAlbumDto,
  PhotoAlbumDto,
  PhotoAlbumSummaryDto,
  RequestAlbumUploadUrlsDto,
  SetChannelAlbumDto,
  UpdatePhotoAlbumDto,
} from '../dtos/photo-album.dto';

/**
 * Photos (#6263, `spec/behavior/photos.md`): the chapter's photo albums.
 *
 * Every route needs `members:view`, which every tier holds: any member sees
 * every album but a locked channel's, makes one and adds photos. Renaming, changing the cover,
 * removing photos and deleting take the album's creator or `albums:manage`,
 * which the service decides because the creator is a row, not a permission.
 * `@FreeTier()`: albums belong to no paid module, like groups and the
 * Directory. No `@VerifySessionLocally()`: every read hands out signed URLs
 * to private files.
 */
@ApiTags('Photos')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@Controller('albums')
export class PhotoAlbumController {
  constructor(private readonly albums: PhotoAlbumService) {}

  @Get()
  @ApiOperation({
    summary:
      "List the chapter's albums, newest first, each with its cover and how many photos it has",
  })
  @ApiOkResponse({ type: PhotoAlbumSummaryDto, isArray: true })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.albums.list(chapterId, userId);
  }

  @Post()
  @FeatureEvent('album-created')
  @ApiOperation({ summary: 'Make an album; any member can' })
  @ApiCreatedResponse({ type: PhotoAlbumDto })
  create(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePhotoAlbumDto,
  ) {
    return this.albums.create(chapterId, userId, dto.title);
  }

  @Post('upload-urls')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Signed upload URLs for photos to add to an album, each with one for its smaller copy when asked',
  })
  @ApiOkResponse({ type: AlbumUploadTicketsDto })
  uploadUrls(
    @CurrentChapterId() chapterId: string,
    @Body() dto: RequestAlbumUploadUrlsDto,
  ) {
    return this.albums.requestUploadUrls(chapterId, dto.files);
  }

  // Declared before `:id` so `/albums/channels` is not read as an album id.
  @Get('channels')
  @ApiOperation({
    summary:
      'The channels photos can be pulled from: every one the caller reads but direct conversations and the audit log',
  })
  @ApiOkResponse({ type: AlbumSourceChannelDto, isArray: true })
  channels(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.albums.listSourceChannels(chapterId, userId);
  }

  @Get('channels/:channelId/photos')
  @ApiOperation({
    summary:
      "A page of a channel's photos, newest first. 404 for a channel the caller can't read; refused for a direct conversation and the audit log",
  })
  @ApiOkResponse({ type: ChannelPhotosPageDto })
  channelPhotos(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Query() query: ChannelPhotosQueryDto,
  ) {
    return this.albums.listChannelPhotos(
      chapterId,
      userId,
      channelId,
      query.before ? parsePhotosCursor(query.before) : null,
    );
  }

  @Get('channels/:channelId/album')
  @ApiOperation({
    summary:
      'A channel\'s "Keep a photo album" switch: whether it can be on, whether it is, and its album. 404 for a channel the caller can\'t read',
  })
  @ApiOkResponse({ type: ChannelAlbumDto })
  channelAlbum(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
  ) {
    return this.albums.channelAlbum(chapterId, userId, channelId);
  }

  @Put('channels/:channelId/album')
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @FeatureEvent(
    'channel-album-set',
    ({ body }: FeatureEventInput<SetChannelAlbumDto>) => ({
      following: body?.following === true,
    }),
  )
  @ApiOperation({
    summary:
      "Turn a channel's \"Keep a photo album\" on or off: `channels:manage`, and the caller must read the channel (404 otherwise). On is refused for a DM, a group DM or the audit log. The album's readers are exactly the channel's readers",
  })
  @ApiOkResponse({ type: ChannelAlbumDto })
  setChannelAlbum(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() dto: SetChannelAlbumDto,
  ) {
    return this.albums.setChannelAlbum(
      chapterId,
      userId,
      channelId,
      dto.following,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary:
      "One album with a page of its photos. 404 for one tied to a channel the caller can't read",
  })
  @ApiOkResponse({ type: PhotoAlbumDto })
  get(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AlbumPageQueryDto,
  ) {
    return this.albums.get(id, chapterId, userId, {
      after: query.after ? parsePhotosCursor(query.after) : null,
      limit: query.limit,
    });
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Rename an album or change its cover: its creator, or `albums:manage`',
  })
  @ApiOkResponse({ type: PhotoAlbumDto })
  update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePhotoAlbumDto,
  ) {
    return this.albums.update(id, chapterId, userId, dto);
  }

  @Delete(':id')
  @ApiOperation({
    summary:
      "Delete an album and the photos uploaded into it; chat's photos stay in chat. Its creator, or `albums:manage`",
  })
  async remove(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.albums.remove(id, chapterId, userId);
    return { success: true };
  }

  @Post(':id/photos')
  @HttpCode(200)
  @FeatureEvent(
    'album-photos-added',
    ({ body }: FeatureEventInput<AddAlbumPhotosDto>) => ({
      upload_count: body?.uploads?.length ?? 0,
      chat_count: body?.chat_attachment_ids?.length ?? 0,
      limited: Boolean(body?.limited_to_channel_id),
    }),
  )
  @ApiOperation({
    summary:
      'Add uploaded photos, and photos from channels the caller reads, to the end of an album; any member can',
  })
  @ApiOkResponse({ type: PhotoAlbumDto })
  addPhotos(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddAlbumPhotosDto,
  ) {
    return this.albums.addPhotos(id, chapterId, userId, dto);
  }

  @Delete(':id/photos/:photoId')
  @ApiOperation({
    summary:
      "Remove a photo from an album: its creator, or `albums:manage`. An uploaded photo's file is deleted; a chat photo stays in chat",
  })
  @ApiOkResponse({ type: PhotoAlbumDto })
  removePhoto(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.albums.removePhoto(id, chapterId, userId, photoId);
  }
}
