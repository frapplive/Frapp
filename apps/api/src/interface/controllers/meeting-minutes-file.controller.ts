import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { MeetingMinutesFileService } from '../../application/services/meeting-minutes-file.service';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { FeatureEvent } from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  ConfirmMinutesFileDto,
  MinutesFileStateDto,
  MinutesFileUploadDto,
  MinutesFileUploadUrlDto,
} from '../dtos/meeting-minutes-file.dto';

/**
 * A meeting's uploaded minutes (`spec/behavior/meetings.md` § Uploaded
 * minutes, #6313): the chapter's own minutes file beside Frapp's. Read by
 * whoever may read the minutes; uploaded, replaced and removed by whoever may
 * edit them. Anyone else gets the 404 a missing id does, by the service's
 * rule. The file itself never passes through this API.
 */
@ApiTags('Meetings')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('meetings')
@Controller('meetings/:id/minutes-file')
export class MeetingMinutesFileController {
  constructor(private readonly files: MeetingMinutesFileService) {}

  @Get()
  @ApiOperation({
    summary:
      'The uploaded minutes file, with links to open and save it, and whether the reader may change it. 404 when the reader may not read these minutes',
  })
  @ApiOkResponse({ type: MinutesFileStateDto })
  async get(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MinutesFileStateDto> {
    return this.files.state(chapterId, id, userId);
  }

  @Post('upload-url')
  @ApiOperation({
    summary:
      'Sign an upload of a minutes file (a Documents type, up to 25 MB). Nothing is stored until `uploaded`. 403 or 404 unless the caller may edit the minutes',
  })
  @ApiCreatedResponse({ type: MinutesFileUploadUrlDto })
  async uploadUrl(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MinutesFileUploadDto,
  ): Promise<MinutesFileUploadUrlDto> {
    return this.files.requestUpload(chapterId, id, userId, dto);
  }

  @Post('uploaded')
  @ApiOperation({
    summary:
      'The file is in storage: make it the minutes’ uploaded file, replacing an earlier one. 400 when the upload is missing',
  })
  @ApiCreatedResponse({ type: MinutesFileStateDto })
  @FeatureEvent('meeting-minutes-file-uploaded')
  async uploaded(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmMinutesFileDto,
  ): Promise<MinutesFileStateDto> {
    const { storage_path, ...file } = dto;
    return this.files.uploaded(chapterId, id, userId, storage_path, file);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Remove the uploaded minutes file. For whoever may edit the minutes, or the member who uploaded it',
  })
  @ApiNoContentResponse()
  async remove(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.files.remove(chapterId, id, userId);
  }
}
