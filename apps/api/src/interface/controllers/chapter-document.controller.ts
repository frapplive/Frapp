import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ChapterDocumentService } from '../../application/services/chapter-document.service';
import { ChapterDocumentTypeService } from '../../application/services/chapter-document-type.service';
import { DocumentChannelService } from '../../application/services/document-channel.service';
import { DocumentPreviewService } from '../../application/services/document-preview.service';
import { ChatCardService } from '../../application/services/chat-card.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { ReadsEarly } from '../decorators/reads-early.decorator';
import {
  readDocumentFoldersEarly,
  readDocumentsEarly,
  readDocumentsSummaryEarly,
} from '../../infrastructure/supabase/resources-early-read';
import { runWithEarlyReads } from '../../infrastructure/supabase/request-reads';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
  hasText,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  RequestDocumentUploadUrlDto,
  DocumentUploadUrlResponseDto,
  DocumentVersionUploadUrlResponseDto,
  ConfirmDocumentUploadDto,
  CreateDocumentFolderDto,
  UpdateDocumentFolderDto,
  DocumentStarsDto,
  DocumentsAnyDto,
  ChapterDocumentDto,
  OpenedDocumentDto,
  DocumentPreviewDto,
  DocumentFolderDto,
  DocumentsSummaryDto,
  CreateDocumentTypeDto,
  RequestDocumentUploadUrlsDto,
  DocumentUploadUrlsResponseDto,
  ConfirmDocumentUploadsDto,
  DocumentConfirmResultsDto,
  UpdateDocumentTypeDto,
  DocumentTypeDto,
  DocumentAccessOptionsDto,
  SetDocumentAccessDto,
  UpdateDocumentDto,
  MoveDocumentsDto,
  ReplaceDocumentFileDto,
  SetDocumentFolderAccessDto,
  DocumentFolderAccessSavedDto,
  SendDocumentDto,
  SendDocumentResultDto,
  DocumentChannelReachQueryDto,
  DocumentChannelReachDto,
} from '../dtos/chapter-document.dto';
import { InternalFaultError } from '#domain/errors/domain-error';

@ApiTags('Documents')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('documents')
@Controller('documents')
export class ChapterDocumentController {
  constructor(
    private readonly chapterDocumentService: ChapterDocumentService,
    private readonly chapterDocumentTypeService: ChapterDocumentTypeService,
    private readonly documentChannels: DocumentChannelService,
    private readonly documentPreviews: DocumentPreviewService,
    private readonly chatCards: ChatCardService,
  ) {}

  // Adding a file (#6449): `chapter_docs:upload`, or Can edit in the folder it
  // goes to. A link is minted before its file has a folder, so these two ask
  // only that the member may add somewhere, and filing asks the folder. The
  // service checks both, since a level is a folder's and no route decorator
  // can read one.
  @Post('upload-url')
  @ThrottleFanOutWrite()
  @ApiOperation({ summary: 'Get signed upload URL' })
  @ApiCreatedResponse({ type: DocumentUploadUrlResponseDto })
  async requestUploadUrl(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RequestDocumentUploadUrlDto,
  ): Promise<DocumentUploadUrlResponseDto> {
    return toUploadUrlResponse(
      await this.chapterDocumentService.requestUploadUrl(
        {
          chapterId,
          filename: dto.filename,
          contentType: dto.content_type,
          sizeBytes: dto.size_bytes,
        },
        userId,
        dto.event_id,
      ),
    );
  }

  @Post('upload-urls')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Get signed upload URLs for up to 25 files (folder import)',
  })
  @ApiCreatedResponse({ type: DocumentUploadUrlsResponseDto })
  async requestUploadUrls(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RequestDocumentUploadUrlsDto,
  ): Promise<DocumentUploadUrlsResponseDto> {
    const tickets = await this.chapterDocumentService.requestUploadUrls(
      chapterId,
      dto.files.map((file) => ({
        filename: file.filename,
        contentType: file.content_type,
        sizeBytes: file.size_bytes,
      })),
      userId,
    );
    if (tickets.some((ticket) => !ticket.signedUrl || !ticket.storagePath)) {
      throw new InternalFaultError(
        'Storage did not return a signed upload URL or storage path.',
      );
    }
    return {
      tickets: tickets.map((ticket) => ({
        upload_url: ticket.signedUrl,
        storage_path: ticket.storagePath,
        document_id: ticket.documentId,
      })),
    };
  }

  @Post('batch')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Confirm up to 25 uploads with metadata (folder import); each succeeds or fails on its own',
  })
  @ApiCreatedResponse({ type: DocumentConfirmResultsDto })
  @FeatureEvent(
    'documents-imported',
    ({
      result,
    }: FeatureEventInput<
      ConfirmDocumentUploadsDto,
      DocumentConfirmResultsDto
    >) => {
      // Counted from what was filed, not what was sent: a document the
      // service refused on its own isn't an import.
      const filed = (Array.isArray(result?.results) ? result.results : [])
        .map((entry) => entry?.document)
        .filter((doc): doc is ChapterDocumentDto => Boolean(doc));
      return {
        count: filed.length,
        typed_count: filed.filter((doc) => hasText(doc.document_type)).length,
        filed_count: filed.filter((doc) => hasText(doc.folder)).length,
      };
    },
  )
  async confirmUploads(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ConfirmDocumentUploadsDto,
  ): Promise<DocumentConfirmResultsDto> {
    const results = await this.chapterDocumentService.confirmUploads(
      dto.documents.map((doc) => ({
        chapter_id: chapterId,
        title: doc.title,
        description: doc.description,
        folder: doc.folder,
        storage_path: doc.storage_path,
        uploaded_by: userId,
        content_type: doc.content_type,
        byte_size: doc.byte_size,
        document_type: doc.document_type,
        effective_date: doc.effective_date,
        who_can_see: doc.who_can_see,
        event_id: doc.event_id,
      })),
    );
    return { results };
  }

  @Post()
  @ApiOperation({ summary: 'Confirm upload with metadata' })
  @ApiCreatedResponse({ type: ChapterDocumentDto })
  @FeatureEvent(
    'document-uploaded',
    ({ body }: FeatureEventInput<ConfirmDocumentUploadDto>) => ({
      // Both are free text, so only their presence is sent.
      has_document_type: hasText(body.document_type),
      has_folder: hasText(body.folder),
      to_event: body.event_id !== undefined,
    }),
  )
  async confirmUpload(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ConfirmDocumentUploadDto,
  ) {
    return this.chapterDocumentService.confirmUpload({
      chapter_id: chapterId,
      title: dto.title,
      description: dto.description,
      folder: dto.folder,
      storage_path: dto.storage_path,
      uploaded_by: userId,
      content_type: dto.content_type,
      byte_size: dto.byte_size,
      document_type: dto.document_type,
      effective_date: dto.effective_date,
      who_can_see: dto.who_can_see,
      event_id: dto.event_id,
    });
  }

  // Before `:id` routes, though no other POST would take it. The service
  // checks each file: its uploader, or someone who can edit its folder.
  @Post('move')
  @HttpCode(200)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Move up to 200 documents into one folder; if one may not move, none does (not copies from the Google Drive folder)',
  })
  @ApiOkResponse({ type: ChapterDocumentDto, isArray: true })
  async move(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: MoveDocumentsDto,
  ): Promise<ChapterDocumentDto[]> {
    return this.chapterDocumentService.moveDocuments(
      dto.document_ids,
      chapterId,
      userId,
      dto.folder,
    );
  }

  @Get()
  @ReadsEarly(readDocumentsEarly)
  @ApiOperation({
    summary: 'List documents (optional folder and title search)',
  })
  @ApiQuery({ name: 'folder', required: false })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Case-insensitive substring match on the document title',
  })
  @ApiQuery({
    name: 'minutes',
    required: false,
    enum: ['true'],
    description:
      "Send `true` to also get the rows that file meetings' posted minutes (#5949): rows with `meeting_id` set and no file, which open the minutes. Left out unless asked for, so a client from before them never gets a row with no file.",
  })
  @ApiOkResponse({ type: ChapterDocumentDto, isArray: true })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query('folder') folder?: string,
    @Query('search') search?: string,
    @Query('minutes', new ParseBoolPipe({ optional: true })) minutes = false,
  ): Promise<ChapterDocumentDto[]> {
    const folderFilter =
      folder !== undefined
        ? { folder: folder === '' || folder === 'null' ? null : folder }
        : undefined;
    const searchFilter = search?.trim() ? { search: search.trim() } : undefined;
    const filter =
      folderFilter || searchFilter
        ? { ...folderFilter, ...searchFilter }
        : undefined;
    return runWithEarlyReads(() =>
      this.chapterDocumentService.findByChapter(chapterId, userId, filter, {
        minutes,
      }),
    );
  }

  // Before `:id`, so `summary` isn't read as a document id.
  @Get('summary')
  @ReadsEarly(readDocumentsSummaryEarly)
  @ApiOperation({
    summary:
      'What Resources opens with: the folders with what each holds, and the files its first page names',
  })
  @ApiOkResponse({ type: DocumentsSummaryDto })
  async summary(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<DocumentsSummaryDto> {
    return runWithEarlyReads(() =>
      this.chapterDocumentService.summary(chapterId, userId),
    );
  }

  // Whether the caller sees any file (#7112), for the nav's not-set-up check
  // and the setup checklist, which only need "none or some". Before `:id`, so
  // `any` isn't read as a document id.
  @Get('any')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Whether the caller sees at least one document' })
  @ApiOkResponse({ type: DocumentsAnyDto })
  async any(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<DocumentsAnyDto> {
    return {
      any: await this.chapterDocumentService.hasVisible(chapterId, userId),
    };
  }

  // Type routes, like the folder routes below, are declared before `:id` so
  // `@Get(':id')` doesn't take `/documents/types` for a document id.

  @Get('types')
  @ApiOperation({
    summary: "List the chapter's document types in display order",
  })
  @ApiOkResponse({ type: DocumentTypeDto, isArray: true })
  async listTypes(
    @CurrentChapterId() chapterId: string,
  ): Promise<DocumentTypeDto[]> {
    return this.chapterDocumentTypeService.list(chapterId);
  }

  @Post('types')
  @RequirePermissions(SystemPermissions.CHAPTER_DOCS_MANAGE)
  @ApiOperation({ summary: 'Add a document type' })
  @ApiCreatedResponse({ type: DocumentTypeDto })
  async createType(
    @CurrentChapterId() chapterId: string,
    @Body() dto: CreateDocumentTypeDto,
  ): Promise<DocumentTypeDto> {
    return this.chapterDocumentTypeService.create(
      chapterId,
      dto.name,
      dto.sort_order,
    );
  }

  @Patch('types/:id')
  @RequirePermissions(SystemPermissions.CHAPTER_DOCS_MANAGE)
  @ApiOperation({
    summary:
      'Rename or reorder a document type (a rename renames it on its documents)',
  })
  @ApiOkResponse({ type: DocumentTypeDto })
  async updateType(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentTypeDto,
  ): Promise<DocumentTypeDto> {
    return this.chapterDocumentTypeService.update(id, chapterId, {
      name: dto.name,
      sort_order: dto.sort_order,
    });
  }

  @Delete('types/:id')
  @RequirePermissions(SystemPermissions.CHAPTER_DOCS_MANAGE)
  @ApiOperation({
    summary: 'Delete a document type (its documents keep everything else)',
  })
  async deleteType(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.chapterDocumentTypeService.delete(id, chapterId);
    return { success: true };
  }

  // Folder routes are declared before `:id` on purpose — Nest matches in
  // declaration order, so `@Get(':id')` above would swallow `/documents/folders`
  // and try to load a document whose id is the literal string "folders".
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).

  @Get('folders')
  @ReadsEarly(readDocumentFoldersEarly)
  @ApiOperation({ summary: 'List document folders in display order' })
  @ApiOkResponse({ type: DocumentFolderDto, isArray: true })
  async listFolders(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return runWithEarlyReads(() =>
      this.chapterDocumentService.listFolders(chapterId, userId),
    );
  }

  // Who can see (#3642 piece 1): what the picker offers, for anyone who sets
  // a list: an uploader (a file's list is theirs) or whoever edits or manages
  // a folder (#6449), which the service checks.
  // Before `:id` like the folder routes, so it isn't read as a document id.
  @Get('access-options')
  @ApiOperation({
    summary:
      "What a who-can-see list may hold, the tiers the caller's lists always keep, and the tiers and roles that outrank them",
  })
  @ApiOkResponse({ type: DocumentAccessOptionsDto })
  async accessOptions(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<DocumentAccessOptionsDto> {
    return this.chapterDocumentService.accessOptions(chapterId, userId);
  }

  // Pins are chapter-wide and need Can manage in the folder (#6449; until
  // then `chapter_docs:manage`, which is that wherever its holder sees). The
  // service checks it, as it checks every folder write below. Stars are each
  // member's own and need only the class-level read permission (#3934).

  @Get('stars')
  @ApiOperation({
    summary: "The caller's own starred folders and documents",
  })
  @ApiOkResponse({ type: DocumentStarsDto })
  async listStars(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<DocumentStarsDto> {
    return this.chapterDocumentService.listStars(userId, chapterId);
  }

  @Post('folders')
  @ApiOperation({
    summary:
      'Create a document folder: at the top level (chapter_docs:manage), or inside a folder the caller may add to',
  })
  @ApiCreatedResponse({ type: DocumentFolderDto })
  async createFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateDocumentFolderDto,
  ): Promise<DocumentFolderDto> {
    return this.chapterDocumentService.createFolder(
      chapterId,
      dto.name,
      dto.sort_order,
      userId,
      dto.who_can_see,
      dto.inside_folder_id,
    );
  }

  @Patch('folders/:id')
  @ApiOperation({
    summary:
      'Rename or reorder a document folder, or set who can see it (Can manage; reordering needs chapter_docs:manage)',
  })
  @ApiOkResponse({ type: DocumentFolderDto })
  async updateFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentFolderDto,
  ): Promise<DocumentFolderDto> {
    return this.chapterDocumentService.updateFolder(id, chapterId, userId, {
      name: dto.name,
      sort_order: dto.sort_order,
      who_can_see: dto.who_can_see,
    });
  }

  @Delete('folders/:id')
  @ApiOperation({
    summary:
      'Delete a folder (its documents move to the root level); for someone who can manage it',
  })
  async deleteFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.chapterDocumentService.deleteFolder(id, chapterId, userId);
    return { success: true };
  }

  // The three lists together (#6449): who sees a folder, who edits in it and
  // who manages it, for someone who can manage it.
  @Put('folders/:id/access')
  @ApiOperation({
    summary:
      'Set who can see, edit and manage a folder, and optionally the folders inside it that held the same lists',
  })
  @ApiOkResponse({ type: DocumentFolderAccessSavedDto })
  async setFolderAccess(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetDocumentFolderAccessDto,
  ): Promise<DocumentFolderAccessSavedDto> {
    return this.chapterDocumentService.setFolderAccess(id, chapterId, userId, {
      who_can_see: dto.who_can_see,
      can_edit: dto.can_edit,
      can_manage: dto.can_manage,
      inside: dto.include_folders_inside,
    });
  }

  @Put('folders/:id/pin')
  @ApiOperation({ summary: 'Pin a folder for the whole chapter (idempotent)' })
  @ApiOkResponse({ type: DocumentFolderDto })
  async pinFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DocumentFolderDto> {
    return this.chapterDocumentService.setFolderPinned(
      id,
      chapterId,
      userId,
      true,
    );
  }

  @Delete('folders/:id/pin')
  @ApiOperation({ summary: 'Unpin a folder (idempotent)' })
  @ApiOkResponse({ type: DocumentFolderDto })
  async unpinFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DocumentFolderDto> {
    return this.chapterDocumentService.setFolderPinned(
      id,
      chapterId,
      userId,
      false,
    );
  }

  @Put('folders/:id/star')
  @HttpCode(204)
  @ApiOperation({ summary: 'Star a folder for yourself (idempotent)' })
  @ApiNoContentResponse()
  async starFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.chapterDocumentService.setFolderStarred(
      userId,
      chapterId,
      id,
      true,
    );
  }

  @Delete('folders/:id/star')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove your star from a folder (idempotent)' })
  @ApiNoContentResponse()
  async unstarFolder(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.chapterDocumentService.setFolderStarred(
      userId,
      chapterId,
      id,
      false,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document with download URL' })
  @ApiOkResponse({ type: OpenedDocumentDto })
  @FeatureEvent('document-viewed')
  async getOne(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OpenedDocumentDto> {
    return this.chapterDocumentService.findById(id, chapterId, userId);
  }

  @Get(':id/preview')
  @ApiOperation({
    summary: 'Get a Word, Excel or PowerPoint file as a PDF to show in place',
  })
  @ApiOkResponse({ type: DocumentPreviewDto })
  async getPreview(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DocumentPreviewDto> {
    return this.documentPreviews.open(id, chapterId, userId);
  }

  /**
   * Send a file to a channel or DM (#8187): an ordinary message from the
   * sender, the file's mention token and then their note on its own line.
   * The file must be one the sender sees (404 otherwise) and a file, not
   * minutes (400); the channel must be one they may post in, refused as a
   * send is. It never changes who may open the file: readers who can't
   * open it see a pill they can't open (`channel-reach` counts them first).
   */
  @Post(':id/send')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Send a file to a channel or DM as a message: its link, then the sender’s note on its own line. Changes no one’s access to the file (idempotent on client_message_id)',
  })
  @ApiCreatedResponse({ type: SendDocumentResultDto })
  async send(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendDocumentDto,
  ): Promise<SendDocumentResultDto> {
    const file = await this.chapterDocumentService.sendableDocument(
      id,
      chapterId,
      userId,
    );
    return this.chatCards.sendRecordMention({
      record: { kind: 'document', id: file.id },
      chapter_id: chapterId,
      sender_id: userId,
      channel_id: dto.channel_id,
      content: dto.content,
      client_message_id: dto.client_message_id,
      mention_picks: dto.mention_picks,
    });
  }

  @Get(':id/channel-reach')
  @ApiOperation({
    summary:
      'How many read a channel, and how many of them can’t open this file, before it is sent there. 404 when the caller can’t see the file or read the channel',
  })
  @ApiOkResponse({ type: DocumentChannelReachDto })
  async channelReach(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DocumentChannelReachQueryDto,
  ): Promise<DocumentChannelReachDto> {
    return this.documentChannels.reach(chapterId, userId, id, query.channel_id);
  }

  // Deleting is Can edit in the file's folder (#6449); the service checks it.
  @Delete(':id')
  @ApiOperation({ summary: 'Delete a document' })
  async delete(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.chapterDocumentService.delete(id, chapterId, userId);
    return { success: true };
  }

  // A file is renamed and refiled by its uploader or by someone who can edit
  // its folder; the service checks which.
  @Patch(':id')
  @ApiOperation({
    summary:
      'Rename a document, move it to another folder (not a copy from the Google Drive folder), or set the readers it adds past its folder (`also_seen_by`, #7890: its uploader or whoever manages its folder)',
  })
  @ApiOkResponse({ type: ChapterDocumentDto })
  async update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
  ): Promise<ChapterDocumentDto> {
    return this.chapterDocumentService.updateDocument(id, chapterId, userId, {
      title: dto.title,
      folder: dto.folder,
      also_seen_by: dto.also_seen_by,
    });
  }

  // A file's own list is set by its uploader within its folder, or by someone
  // who can manage that folder (Paul's pick 5, by level since #6449); the
  // service checks which, since the uploader needs no permission beyond
  // seeing the file.
  @Put(':id/access')
  @ApiOperation({ summary: 'Set who can see one document' })
  @ApiOkResponse({ type: ChapterDocumentDto })
  async setAccess(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetDocumentAccessDto,
  ): Promise<ChapterDocumentDto> {
    return this.chapterDocumentService.setDocumentAccess(
      id,
      chapterId,
      userId,
      dto.who_can_see ?? null,
    );
  }

  // A new version (#6055): for someone who can edit the file's folder
  // (#6449), or its uploader while they still hold `chapter_docs:upload`,
  // since storing a new file is an upload; the service checks which. Never a
  // file from Google Drive or a meeting's minutes.
  @Post(':id/version-upload-url')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Get a signed upload URL for a new version of an uploaded document (not a Google Drive file or minutes); confirm it with PUT /v1/documents/{id}/file',
  })
  @ApiCreatedResponse({ type: DocumentVersionUploadUrlResponseDto })
  async requestVersionUploadUrl(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RequestDocumentUploadUrlDto,
  ): Promise<DocumentVersionUploadUrlResponseDto> {
    return toUploadUrlResponse(
      await this.chapterDocumentService.requestVersionUploadUrl(
        id,
        chapterId,
        userId,
        {
          filename: dto.filename,
          contentType: dto.content_type,
          sizeBytes: dto.size_bytes,
        },
      ),
    );
  }

  @Put(':id/file')
  @ApiOperation({
    summary:
      'Replace a document’s file with a new version, keeping its id, folder, who can see it, pin and stars (the earlier file is deleted)',
  })
  @ApiOkResponse({ type: ChapterDocumentDto })
  @FeatureEvent('document-version-uploaded')
  async replaceFile(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceDocumentFileDto,
  ): Promise<ChapterDocumentDto> {
    return this.chapterDocumentService.replaceFile(id, chapterId, userId, {
      storage_path: dto.storage_path,
      content_type: dto.content_type,
      byte_size: dto.byte_size,
    });
  }

  @Put(':id/pin')
  @ApiOperation({
    summary: 'Pin a document for the whole chapter (idempotent)',
  })
  @ApiOkResponse({ type: ChapterDocumentDto })
  async pinDocument(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ChapterDocumentDto> {
    return this.chapterDocumentService.setDocumentPinned(
      id,
      chapterId,
      userId,
      true,
    );
  }

  @Delete(':id/pin')
  @ApiOperation({ summary: 'Unpin a document (idempotent)' })
  @ApiOkResponse({ type: ChapterDocumentDto })
  async unpinDocument(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ChapterDocumentDto> {
    return this.chapterDocumentService.setDocumentPinned(
      id,
      chapterId,
      userId,
      false,
    );
  }

  @Put(':id/star')
  @HttpCode(204)
  @ApiOperation({ summary: 'Star a document for yourself (idempotent)' })
  @ApiNoContentResponse()
  async starDocument(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.chapterDocumentService.setDocumentStarred(
      userId,
      chapterId,
      id,
      true,
    );
  }

  @Delete(':id/star')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove your star from a document (idempotent)' })
  @ApiNoContentResponse()
  async unstarDocument(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.chapterDocumentService.setDocumentStarred(
      userId,
      chapterId,
      id,
      false,
    );
  }
}

/**
 * A minted upload ticket on the wire, for an upload and a new version alike.
 * The service returns camelCase and the clients read snake_case (as
 * `BackworkController.requestUploadUrl` maps it); passthrough once made a
 * successful mint look like a missing ticket. A ticket without its URL or
 * path fails closed.
 */
function toUploadUrlResponse(ticket: {
  signedUrl: string;
  storagePath: string;
  documentId: string;
}): DocumentUploadUrlResponseDto {
  if (!ticket.signedUrl || !ticket.storagePath) {
    throw new InternalFaultError(
      'Storage did not return a signed upload URL or storage path.',
    );
  }
  return {
    upload_url: ticket.signedUrl,
    storage_path: ticket.storagePath,
    document_id: ticket.documentId,
  };
}
