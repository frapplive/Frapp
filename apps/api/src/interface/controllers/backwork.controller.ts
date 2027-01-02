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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { FreeTier } from '../decorators/subscription.decorator';
import { BackworkService } from '../../application/services/backwork.service';
import { RbacService } from '../../application/services/rbac.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import {
  RequireAnyOfPermissions,
  RequirePermissions,
} from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  BackworkConfirmResultsDto,
  BackworkUploadUrlsResponseDto,
  ConfirmBackworkUploadsDto,
  RequestBackworkUploadUrlDto,
  RequestBackworkUploadUrlsDto,
  BackworkUploadUrlResponseDto,
  ConfirmBackworkUploadDto,
  UpdateDepartmentDto,
  UpdateProfessorDto,
  MergeBackworkTaxonomyDto,
  MergeBackworkTaxonomyResponseDto,
  BackworkDownloadUrlsQueryDto,
  BackworkDownloadUrlsResponseDto,
  BackworkCourseDto,
  UpsertBackworkCourseDto,
  EditBackworkDraftsDto,
  UpdateBackworkDraftsDto,
  PublishBackworkDraftsDto,
  PublishBackworkDraftsResponseDto,
  DeleteBackworkDraftsDto,
  DeleteBackworkDraftsResponseDto,
  CheckBackworkDraftDto,
  BackworkDraftFileUrlDto,
} from '../dtos/backwork.dto';
import { DocumentPreviewDto } from '../dtos/chapter-document.dto';
import type { BackworkResource } from '#domain/entities/backwork.entity';
import { InternalFaultError } from '#domain/errors/domain-error';

/**
 * The service's ticket as the apps read it: snake_case, and never a 201 with
 * no link in it, which a client takes for success.
 */
function uploadTicket(ticket: {
  signedUrl: string;
  storagePath: string;
  resourceId: string;
}): BackworkUploadUrlResponseDto {
  if (!ticket.signedUrl || !ticket.storagePath) {
    throw new InternalFaultError(
      'Storage did not return a signed upload URL or storage path.',
    );
  }
  return {
    upload_url: ticket.signedUrl,
    storage_path: ticket.storagePath,
    resource_id: ticket.resourceId,
  };
}

@ApiTags('Backwork')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequireAnyOfPermissions(
  SystemPermissions.BACKWORK_UPLOAD,
  SystemPermissions.BACKWORK_ADMIN,
)
@RequireModule('backwork')
@Controller('backwork')
export class BackworkController {
  constructor(
    private readonly backworkService: BackworkService,
    private readonly rbacService: RbacService,
  ) {}

  @Post('upload-url')
  @ThrottleFanOutWrite()
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({ summary: 'Request a signed upload URL' })
  @ApiCreatedResponse({ type: BackworkUploadUrlResponseDto })
  async requestUploadUrl(
    @CurrentChapterId() chapterId: string,
    @Body() dto: RequestBackworkUploadUrlDto,
  ): Promise<BackworkUploadUrlResponseDto> {
    return uploadTicket(
      await this.backworkService.requestUploadUrl({
        chapterId,
        filename: dto.filename,
        contentType: dto.content_type,
        sizeBytes: dto.size_bytes,
      }),
    );
  }

  // A folder goes up in batches: one file a request would spend the whole
  // minute's allowance on the first ten files.
  @Post('upload-urls')
  @ThrottleFanOutWrite()
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({ summary: 'Get signed upload URLs for up to 25 files' })
  @ApiCreatedResponse({ type: BackworkUploadUrlsResponseDto })
  async requestUploadUrls(
    @CurrentChapterId() chapterId: string,
    @Body() dto: RequestBackworkUploadUrlsDto,
  ): Promise<BackworkUploadUrlsResponseDto> {
    const tickets = await this.backworkService.requestUploadUrls(
      chapterId,
      dto.files.map((file) => ({
        filename: file.filename,
        contentType: file.content_type,
        sizeBytes: file.size_bytes,
      })),
    );
    return { tickets: tickets.map(uploadTicket) };
  }

  @Post('batch')
  @ThrottleFanOutWrite()
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary:
      'Confirm up to 25 uploads with their details; each succeeds or fails on its own',
  })
  @ApiCreatedResponse({ type: BackworkConfirmResultsDto })
  @FeatureEvent(
    'backwork-files-added',
    ({
      result,
    }: FeatureEventInput<
      ConfirmBackworkUploadsDto,
      BackworkConfirmResultsDto
    >) => {
      // Counted from what was saved, not what was sent.
      const saved = (Array.isArray(result?.results) ? result.results : [])
        .map((entry) => entry?.resource as Partial<BackworkResource>)
        .filter(Boolean);
      const details = saved.map((file) => file.draft_fields ?? {});
      return {
        count: saved.length,
        refused_count: (result?.results?.length ?? 0) - saved.length,
        redacted_count: saved.filter((file) => file.is_redacted).length,
        unsure_count: details.filter((fields) => fields.unsure?.length).length,
        pages_unchecked_count: details.filter(
          (fields) => fields.pages_unchecked,
        ).length,
      };
    },
  )
  async confirmUploads(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ConfirmBackworkUploadsDto,
  ): Promise<BackworkConfirmResultsDto> {
    return {
      results: await this.backworkService.confirmUploads(
        dto.files.map((file) => ({
          ...file,
          chapter_id: chapterId,
          uploader_id: userId,
        })),
      ),
    };
  }

  @Post()
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({ summary: 'Confirm upload and store resource metadata' })
  @FeatureEvent(
    'backwork-uploaded',
    ({ body }: FeatureEventInput<ConfirmBackworkUploadDto>) => ({
      // A closed `@IsIn(ASSIGNMENT_TYPES)` set, so safe to send as a value.
      assignment_type: body.assignment_type ?? null,
      is_redacted: body.is_redacted === true,
      tag_count: Array.isArray(body.tags) ? body.tags.length : 0,
    }),
  )
  async confirmUpload(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ConfirmBackworkUploadDto,
  ) {
    return this.backworkService.confirmUpload({
      // Server-decided keys last — see the note in event.controller.ts.
      ...dto,
      chapter_id: chapterId,
      uploader_id: userId,
    });
  }

  @Get()
  @ApiOperation({ summary: 'Browse/search backwork resources' })
  @ApiQuery({ name: 'department_id', required: false })
  @ApiQuery({ name: 'professor_id', required: false })
  @ApiQuery({ name: 'course_number', required: false })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiQuery({ name: 'semester', required: false })
  @ApiQuery({ name: 'assignment_type', required: false })
  @ApiQuery({ name: 'document_variant', required: false })
  @ApiQuery({ name: 'search', required: false })
  async list(
    @CurrentChapterId() chapterId: string,
    @Query('department_id') departmentId?: string,
    @Query('professor_id') professorId?: string,
    @Query('course_number') courseNumber?: string,
    @Query('year') year?: number,
    @Query('semester') semester?: string,
    @Query('assignment_type') assignmentType?: string,
    @Query('document_variant') documentVariant?: string,
    @Query('search') search?: string,
  ) {
    return this.backworkService.findByChapter(chapterId, {
      department_id: departmentId,
      professor_id: professorId,
      course_number: courseNumber,
      year,
      semester,
      assignment_type: assignmentType,
      document_variant: documentVariant,
      search,
    });
  }

  // Drafts (#5208). Every route here is the caller's own drafts only, so
  // `backwork:upload` is the gate and ownership is checked in the query. MUST
  // stay above `@Get(':id')`/`@Delete(':id')`, like `departments` below.
  @Get('drafts')
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({ summary: "The caller's backwork drafts, in upload order" })
  async listDrafts(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.backworkService.findDrafts(chapterId, userId);
  }

  @Patch('drafts')
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary: "Set fields on several of the caller's drafts at once",
  })
  async updateDrafts(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateBackworkDraftsDto,
  ) {
    return this.backworkService.updateDrafts(
      chapterId,
      userId,
      dto.ids,
      dto.fields,
    );
  }

  @Patch('drafts/each')
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary: "Edit several of the caller's drafts, each its own way",
  })
  async editDrafts(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: EditBackworkDraftsDto,
  ) {
    return this.backworkService.editDrafts(chapterId, userId, dto.drafts);
  }

  @Post('drafts/publish')
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary: "File the caller's drafts; ones that can't be filed stay drafts",
  })
  @ApiCreatedResponse({ type: PublishBackworkDraftsResponseDto })
  @FeatureEvent(
    'backwork-drafts-published',
    ({
      result,
    }: FeatureEventInput<
      PublishBackworkDraftsDto,
      PublishBackworkDraftsResponseDto
    >) => ({
      // Counted from the response: a draft that stayed a draft wasn't filed.
      count: Array.isArray(result?.published) ? result.published.length : 0,
      failed_count: Array.isArray(result?.failed) ? result.failed.length : 0,
    }),
  )
  async publishDrafts(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: PublishBackworkDraftsDto,
  ): Promise<PublishBackworkDraftsResponseDto> {
    return this.backworkService.publishDrafts(chapterId, userId, dto.ids);
  }

  // A POST because a selection's ids are a body, which a DELETE may drop.
  @Post('drafts/delete')
  @HttpCode(200)
  @FreeTier()
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary: "Delete several of the caller's drafts and their files",
  })
  @ApiOkResponse({ type: DeleteBackworkDraftsResponseDto })
  @FeatureEvent(
    'backwork-drafts-deleted',
    ({
      result,
    }: FeatureEventInput<
      DeleteBackworkDraftsDto,
      DeleteBackworkDraftsResponseDto
    >) => ({ count: result?.deleted_ids?.length ?? 0 }),
  )
  async deleteDrafts(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: DeleteBackworkDraftsDto,
  ): Promise<DeleteBackworkDraftsResponseDto> {
    return {
      deleted_ids: await this.backworkService.deleteDrafts(
        dto.ids,
        chapterId,
        userId,
      ),
    };
  }

  // Checking a draft's pages (#5252): the uploader's device fetches the stored
  // file to show its pages, then marks the draft checked, swapping in a file
  // made again when they changed its boxes.
  @Get('drafts/:id/file')
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary: "A short-lived link to one of the caller's drafts' file",
  })
  @ApiOkResponse({ type: BackworkDraftFileUrlDto })
  async draftFileUrl(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BackworkDraftFileUrlDto> {
    return {
      url: await this.backworkService.draftFileUrl(id, chapterId, userId),
    };
  }

  @Get('drafts/:id/preview')
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary:
      "Get one of the caller's Word, Excel or PowerPoint drafts as a PDF to show in place",
  })
  @ApiOkResponse({ type: DocumentPreviewDto })
  async draftPreview(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DocumentPreviewDto> {
    return this.backworkService.draftPreview(id, chapterId, userId);
  }

  @Post('drafts/:id/check')
  @HttpCode(200)
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({
    summary:
      "Mark one of the caller's drafts' pages checked, with its file made again when its boxes changed",
  })
  async checkDraft(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckBackworkDraftDto,
  ) {
    return this.backworkService.checkDraft(
      id,
      chapterId,
      userId,
      dto.storage_path !== undefined && dto.file_hash !== undefined
        ? {
            storage_path: dto.storage_path,
            file_hash: dto.file_hash,
            unseen: dto.pages_checked === false,
          }
        : undefined,
    );
  }

  // Only for apps from before `drafts/delete`; goes with the others in #9548.
  @Delete('drafts/:id')
  @FreeTier()
  @RequirePermissions(SystemPermissions.BACKWORK_UPLOAD)
  @ApiOperation({ summary: "Delete one of the caller's drafts and its file" })
  async deleteDraft(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.backworkService.deleteDraft(id, chapterId, userId);
    return { success: true };
  }

  // MUST stay above `@Get(':id')`, like `departments` below. A GET, not a
  // POST, so it stays a read: a lapsed chapter can still download its files,
  // one at a time or zipped (`enforceSubscription` lets GETs through).
  @Get('download-urls')
  @ApiOperation({
    summary: 'Signed download links for several resources, for a zip',
  })
  @ApiOkResponse({ type: BackworkDownloadUrlsResponseDto })
  async downloadUrls(
    @CurrentChapterId() chapterId: string,
    @Query() query: BackworkDownloadUrlsQueryDto,
  ): Promise<BackworkDownloadUrlsResponseDto> {
    return {
      files: await this.backworkService.getDownloadUrls(query.ids, chapterId),
    };
  }

  // MUST stay above `@Get(':id')`. Nest matches routes in declaration order and
  // a single-segment `:id` would otherwise swallow this path, resolving it as
  // `getOne('departments')` and answering 404 for a route that exists.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('departments')
  @ApiOperation({ summary: 'List chapter departments' })
  async listDepartments(@CurrentChapterId() chapterId: string) {
    return this.backworkService.getDepartments(chapterId);
  }

  @Patch('departments/:id')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({ summary: 'Update department name' })
  async updateDepartment(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.backworkService.updateDepartment(id, chapterId, dto);
  }

  @Delete('departments/:id')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({
    summary: 'Delete a department (blocked while any resource references it)',
  })
  async deleteDepartment(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.backworkService.deleteDepartment(id, chapterId);
    return { success: true };
  }

  @Post('departments/:id/merge')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({
    summary: 'Merge a department into another, reassigning its resources',
  })
  @ApiCreatedResponse({ type: MergeBackworkTaxonomyResponseDto })
  async mergeDepartments(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeBackworkTaxonomyDto,
  ) {
    return this.backworkService.mergeDepartments(id, dto.target_id, chapterId);
  }

  // MUST stay above `@Get(':id')`, like `departments` above: a single-segment
  // `:id` would otherwise swallow this path as `getOne('courses')`.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('courses')
  @ApiOperation({ summary: 'List chapter course names and nicknames' })
  @ApiOkResponse({ type: [BackworkCourseDto] })
  async listCourses(
    @CurrentChapterId() chapterId: string,
  ): Promise<BackworkCourseDto[]> {
    return this.backworkService.getCourses(chapterId);
  }

  // Open to `backwork:upload` (the class baseline): an uploader may name an
  // unnamed course and add nicknames. Renaming and removing need
  // `backwork:admin`, which the service decides against the stored row
  // (`courseEditRefusal`), so the permission is resolved here rather than by
  // a decorator.
  @Put('courses')
  @ApiOperation({
    summary: 'Name a course or add nicknames (create on first write)',
  })
  @ApiOkResponse({ type: BackworkCourseDto })
  async upsertCourse(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpsertBackworkCourseDto,
  ): Promise<BackworkCourseDto> {
    const isAdmin = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.BACKWORK_ADMIN],
    );
    return this.backworkService.upsertCourse(chapterId, dto, isAdmin);
  }

  @Delete('courses/:id')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({
    summary: "Delete a course's name and nicknames (its files are untouched)",
  })
  async deleteCourse(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.backworkService.deleteCourse(id, chapterId);
    return { success: true };
  }

  // MUST stay above `@Get(':id')`. Nest matches routes in declaration order and
  // a single-segment `:id` would otherwise swallow this path, resolving it as
  // `getOne('professors')` and answering 404 for a route that exists.
  // Enforced by `test/route-declaration-order.e2e-spec.ts` (#990).
  @Get('professors')
  @ApiOperation({ summary: 'List chapter professors' })
  async listProfessors(@CurrentChapterId() chapterId: string) {
    return this.backworkService.getProfessors(chapterId);
  }

  @Patch('professors/:id')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({ summary: 'Update professor name' })
  async updateProfessor(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProfessorDto,
  ) {
    return this.backworkService.updateProfessor(id, chapterId, dto);
  }

  @Delete('professors/:id')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({
    summary: 'Delete a professor (blocked while any resource references it)',
  })
  async deleteProfessor(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.backworkService.deleteProfessor(id, chapterId);
    return { success: true };
  }

  @Post('professors/:id/merge')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({
    summary: 'Merge a professor into another, reassigning its resources',
  })
  @ApiCreatedResponse({ type: MergeBackworkTaxonomyResponseDto })
  async mergeProfessors(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeBackworkTaxonomyDto,
  ) {
    return this.backworkService.mergeProfessors(id, dto.target_id, chapterId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get resource detail with download URL' })
  @FeatureEvent('backwork-viewed')
  async getOne(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.backworkService.findById(id, chapterId);
  }

  @Delete(':id')
  @RequirePermissions(SystemPermissions.BACKWORK_ADMIN)
  @ApiOperation({ summary: 'Delete a backwork resource' })
  async delete(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.backworkService.delete(id, chapterId);
    return { success: true };
  }
}
