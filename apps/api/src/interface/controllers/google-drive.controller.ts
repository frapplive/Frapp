import {
  Body,
  Controller,
  Delete,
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
import { GoogleDriveService } from '../../application/services/google-drive/google-drive.service';
import { GoogleDriveAccessService } from '../../application/services/google-drive/google-drive-access.service';
import { ChapterDocumentService } from '../../application/services/chapter-document.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ConnectGoogleDriveDto,
  ConnectPickedGoogleDriveDto,
  GoogleDriveStatusDto,
} from '../dtos/google-drive.dto';
import {
  GoogleDriveAccessDto,
  GoogleDriveAccessReviewDto,
  TurnOnGoogleDriveAccessDto,
} from '../dtos/google-drive-access.dto';
import { ChapterDocumentDto } from '../dtos/chapter-document.dto';

/**
 * The chapter's connected Google Drive folder (#5157;
 * `spec/behavior/chapter-docs.md` § Google Drive folder). Its own path, not
 * under `/documents`, where `GET /documents/:id` would take `drive`.
 *
 * Every route takes Manage documents, reading too: a member sees where a copy
 * came from on its row, and the folder's id stays with the officers who
 * manage it. Disconnecting and turning access off are `@FreeTier()`: an
 * officer can always stop Frapp reading the folder, or changing who opens it.
 */
@ApiTags('Documents')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.CHAPTER_DOCS_MANAGE)
@RequireModule('documents')
@Controller('google-drive')
export class GoogleDriveController {
  constructor(
    private readonly drive: GoogleDriveService,
    private readonly documents: ChapterDocumentService,
    private readonly access: GoogleDriveAccessService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      "Whether Google Drive is offered here, and the chapter's connected folder.",
  })
  @ApiOkResponse({ type: GoogleDriveStatusDto })
  status(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<GoogleDriveStatusDto> {
    return this.drive.status(chapterId, userId);
  }

  @Put()
  @ApiOperation({
    summary:
      'Connect a Google Drive folder shared with Frapp; its files are copied into Documents and kept in sync.',
  })
  @ApiOkResponse({ type: GoogleDriveStatusDto })
  connect(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: ConnectGoogleDriveDto,
  ): Promise<GoogleDriveStatusDto> {
    return this.drive.connect(
      chapterId,
      userId,
      body.folder_link,
      body.who_can_see,
    );
  }

  @Post('picked')
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Connect the folder the officer picked in Google's picker: Frapp shares it with itself using their Google sign-in, then copies its files into Documents and keeps them in sync. Google allows that share only for an empty folder: for any other the answer is 409 `google_drive.share_by_hand`, and once the officer has shared it in Drive the same request connects it.",
  })
  @ApiOkResponse({ type: GoogleDriveStatusDto })
  connectPicked(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: ConnectPickedGoogleDriveDto,
  ): Promise<GoogleDriveStatusDto> {
    return this.drive.connectPicked(
      chapterId,
      userId,
      body.folder_id,
      body.access_token,
      body.who_can_see,
    );
  }

  @Post('copies/:id/open-up')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Move a Drive copy that sync held back into the folder Drive put it in, which more people may see.',
  })
  @ApiOkResponse({ type: ChapterDocumentDto })
  openUp(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ChapterDocumentDto> {
    return this.documents.openUpDriveCopy(id, chapterId, userId);
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sync the connected folder now.' })
  @ApiOkResponse({ type: GoogleDriveStatusDto })
  syncNow(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<GoogleDriveStatusDto> {
    return this.drive.syncNow(chapterId, userId);
  }

  @Delete()
  @HttpCode(204)
  @FreeTier()
  @ApiOperation({
    summary:
      'Disconnect the folder. Its copies leave Documents; the files in Drive are untouched.',
  })
  @ApiNoContentResponse()
  async disconnect(@CurrentChapterId() chapterId: string): Promise<void> {
    await this.drive.disconnect(chapterId);
  }

  @Post('access/review')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start reading who can open each folder in Google Drive, before turning access on. Changes nothing in Drive. Asking again shows the reading already going, or one just done. Answers 409 `google_drive.make_editor` while Frapp is only a Viewer on the folder, and `google_drive.shared_drive` for a folder in a shared drive.',
  })
  @ApiOkResponse({ type: GoogleDriveAccessReviewDto })
  startAccessReview(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<GoogleDriveAccessReviewDto> {
    return this.access.startReview(chapterId, userId);
  }

  @Get('access/review')
  @ApiOperation({
    summary:
      'Who would lose and get access in Google Drive if it followed Frapp. Answers 404 with no review going, and 409 `google_drive.access_changed` when it has to be read again.',
  })
  @ApiOkResponse({ type: GoogleDriveAccessReviewDto })
  accessReview(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<GoogleDriveAccessReviewDto> {
    return this.access.review(chapterId, userId);
  }

  @Post('access')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Make who can open each folder in Google Drive follow who sees it in Frapp. Answers 409 `google_drive.access_changed` when it would do anything by now that the review didn’t show.',
  })
  @ApiOkResponse({ type: GoogleDriveAccessDto })
  turnAccessOn(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: TurnOnGoogleDriveAccessDto,
  ): Promise<GoogleDriveAccessDto> {
    return this.access.turnOn(chapterId, userId, body.seen);
  }

  @Delete('access')
  @HttpCode(204)
  @FreeTier()
  @ApiOperation({
    summary:
      'Stop changing who can open the folders in Google Drive, or drop a review. Everyone keeps the access they have there.',
  })
  @ApiNoContentResponse()
  async turnAccessOff(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    await this.access.turnOff(chapterId, userId);
  }
}
