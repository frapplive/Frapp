import {
  Body,
  Controller,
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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { GoogleDriveLinkFilingService } from '../../application/services/google-drive/google-drive-link-filing.service';
import { GoogleDriveLinkService } from '../../application/services/google-drive/google-drive-link.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  AddGoogleDriveLinkDto,
  GoogleDriveLinkFilingDto,
  GoogleDriveLinkFilingRequestDto,
  GoogleDriveLinkInfoDto,
} from '../dtos/google-drive.dto';
import { ChapterDocumentDto } from '../dtos/chapter-document.dto';

/**
 * One Google Drive file added to Documents by its link (#5434;
 * `spec/behavior/chapter-docs.md` § Google Drive file by link). Its own path,
 * not under `/documents`, where `GET /documents/:id` would take it, nor under
 * `/google-drive`, whose routes all take Manage documents: adding a file is
 * an upload, so it takes what uploading does: `chapter_docs:upload`, or Can
 * edit in the folder it goes to (#6449). A level is a folder's, so the routes
 * carry the class floor and `GoogleDriveLinkService` asks
 * `ChapterDocumentService` for the rest, as the upload routes do.
 */
@ApiTags('Documents')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('documents')
@Controller('google-drive-links')
export class GoogleDriveLinkController {
  constructor(
    private readonly links: GoogleDriveLinkService,
    private readonly filing: GoogleDriveLinkFilingService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Whether a Google Drive file can be added by link here, and the address to share one with.',
  })
  @ApiOkResponse({ type: GoogleDriveLinkInfoDto })
  info(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<GoogleDriveLinkInfoDto> {
    return this.links.infoFor(chapterId, userId);
  }

  @Post()
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Add one Google Drive file by its link. It is copied into Documents now and kept matching Drive.',
  })
  @ApiCreatedResponse({ type: ChapterDocumentDto })
  add(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: AddGoogleDriveLinkDto,
  ): Promise<ChapterDocumentDto> {
    return this.links.add(chapterId, userId, body);
  }

  /** A read: a link and its title belong in a body, not in a logged address. */
  @Post('filing')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Where the caller could file a Google Drive link found in an answer, and which folder to start on. Changes nothing.',
  })
  @ApiOkResponse({ type: GoogleDriveLinkFilingDto })
  filingOf(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: GoogleDriveLinkFilingRequestDto,
  ): Promise<GoogleDriveLinkFilingDto> {
    return this.filing.filingOf(chapterId, userId, body);
  }

  @Post(':documentId/sync')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Check a linked document against Google Drive now.',
  })
  @ApiNoContentResponse()
  async syncNow(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ): Promise<void> {
    await this.links.syncNow(documentId, chapterId, userId);
  }
}
