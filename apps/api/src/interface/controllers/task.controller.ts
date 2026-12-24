import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { TaskReadService } from '../../application/services/task-read.service';
import { TaskPhotoService } from '../../application/services/task-photo.service';
import { TaskCardService } from '../../application/services/task-card.service';
import { TaskCompletionService } from '../../application/services/task-completion.service';
import { TaskEditService } from '../../application/services/task-edit.service';
import { TaskGroupService } from '../../application/services/task-group.service';
import { TaskCreateService } from '../../application/services/task-create.service';
import { TaskAudienceService } from '../../application/services/task-audience.service';
import { TaskSeriesService } from '../../application/services/task-series.service';
import { RbacService } from '../../application/services/rbac.service';
import { OpenTaskService } from '../../application/services/open-task.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { clampListLimit } from '#domain/constants/list-query-limits';
import {
  ListTasksQueryDto,
  CreateTaskDto,
  CreateTaskResponseDto,
  CreateTaskSubtaskDto,
  DeleteTaskQueryDto,
  AddToTaskGroupDto,
  AddToTaskGroupResponseDto,
  RemoveFromTaskGroupDto,
  RemoveFromTaskGroupResponseDto,
  TaskGroupSummaryDto,
  TaskSeriesSummaryDto,
  TaskSubtaskDto,
  UpdateTaskDto,
  UpdateTaskSubtaskDto,
  UpdateTaskStatusDto,
  RejectTaskCompletionDto,
  RequestTaskPhotoUploadUrlDto,
  TaskPhotoUploadUrlResponseDto,
  TaskPhotoUrlResponseDto,
  ShareTaskToChatDto,
  ShareTaskToChatResponseDto,
  NudgeTaskResponseDto,
  NudgeTasksDto,
  NudgeTasksResponseDto,
} from '../dtos/task.dto';
import { OpenTaskDto } from '../dtos/open-task.dto';
import {
  BlockedFromExtensionsDto,
  DeclineTaskExtensionDto,
  DecideTaskExtensionResponseDto,
  RequestTaskExtensionDto,
  RequestTaskExtensionResponseDto,
  RestoreTaskExtensionsDto,
} from '../dtos/task-extension.dto';
import { TaskExtensionService } from '../../application/services/task-extension/task-extension.service';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  TASK_EXTENSION_BLOCK_COUNT,
  TASK_EXTENSION_BLOCK_DAYS,
  TASK_FOLLOWER_COPY,
} from '@repo/validation';

/** "3 extensions in 30 days", from the limit itself (#6096). */
const EXTENSION_LIMIT = `${TASK_EXTENSION_BLOCK_COUNT} extensions in ${TASK_EXTENSION_BLOCK_DAYS} days`;
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { TaskMentionService } from '../../application/services/task-mention.service';
import { TaskNudgeService } from '../../application/services/task-nudge.service';
import { TaskMentionDto, TaskMentionsQueryDto } from '../dtos/task-mention.dto';
import {
  InternalFaultError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

@ApiTags('Tasks')
@ApiBearerAuth()
// Task reads declare no response schema; the clients type a task's `series`
// summary (#5119) and `group` summary (#4295 step 3) from these.
@ApiExtraModels(TaskSeriesSummaryDto, TaskGroupSummaryDto)
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('tasks')
@Controller('tasks')
export class TaskController {
  constructor(
    private readonly taskReads: TaskReadService,
    private readonly taskPhotos: TaskPhotoService,
    private readonly taskCards: TaskCardService,
    private readonly taskCompletions: TaskCompletionService,
    private readonly taskEdits: TaskEditService,
    private readonly taskGroups: TaskGroupService,
    private readonly taskCreates: TaskCreateService,
    private readonly taskAudiences: TaskAudienceService,
    private readonly taskSeriesService: TaskSeriesService,
    private readonly rbacService: RbacService,
    private readonly openTaskService: OpenTaskService,
    private readonly extensionService: TaskExtensionService,
    private readonly taskMentions: TaskMentionService,
    private readonly taskNudges: TaskNudgeService,
  ) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'List tasks (own or all for admins; own open only with scope=mine_open)',
    description:
      'Newest first, by `created_at` then `id`. Send `limit` (and, for the next page, `before` and `before_id` from the last task received) to page; a page shorter than `limit` is the last. Without paging, every matching task is returned, as before paging existed. With `scope=mine_open`, every caller (including admins) receives only their own non-COMPLETED bare task rows, without checklists, groups, series, or signed photo links.',
  })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: ListTasksQueryDto,
  ) {
    const paged = query.limit !== undefined || query.before !== undefined;
    const paging = {
      ...(query.before && query.before_id
        ? { after: { created_at: query.before, id: query.before_id } }
        : {}),
      ...(paged ? { limit: clampListLimit(query.limit) } : {}),
    };
    if (query.scope === 'mine_open') {
      return this.taskReads.listOwnOpen(chapterId, userId, paging);
    }
    const isAdmin = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.TASKS_MANAGE],
    );
    // A member's board also holds the tasks a tier, role or group they're in
    // follows (#5473), read now, without their proof.
    const follows = isAdmin
      ? []
      : await this.taskAudiences.followEntriesOf(chapterId, userId);
    const tasks = await this.taskReads.list(
      chapterId,
      userId,
      isAdmin,
      paging,
      follows,
    );
    // The page's photos, signed in one call (#4646), so a board draws its
    // thumbnails without a request per photo.
    return this.taskPhotos.withPhotoLinks(chapterId, tasks);
  }

  @Get('extension-requests/blocked')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary: "Members who can't ask for more time (#6096)",
    description: `Each was granted ${EXTENSION_LIMIT}. An officer restores one with \`POST /v1/tasks/extension-requests/restore\`.`,
  })
  @ApiOkResponse({ type: [BlockedFromExtensionsDto] })
  listBlockedFromExtensions(
    @CurrentChapterId() chapterId: string,
  ): Promise<BlockedFromExtensionsDto[]> {
    return this.extensionService.listBlocked(chapterId);
  }

  @Post('extension-requests/restore')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @HttpCode(204)
  @ApiOperation({
    summary: 'Let a member ask for more time again (#6096)',
    description: `Clears the block ${EXTENSION_LIMIT} put on them; extensions granted before now stop counting. 404 when they could already ask.`,
  })
  async restoreExtensions(
    @CurrentChapterId() chapterId: string,
    @Body() dto: RestoreTaskExtensionsDto,
  ): Promise<void> {
    await this.extensionService.restore(chapterId, dto.user_id);
  }

  @Get('mentions')
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'The tasks a chat message mentions, as the caller may see them (#6485)',
    description:
      'For the task chip a `+` mention draws. Each id answers `ok` with the task’s title, assignee, due, done and reminder count when the caller may read the task (its assignee, a `tasks:manage` holder, or a member of what follows it); `hidden` with nothing else when it is there and not theirs; `removed` when it is gone or another chapter’s. In the order asked, once each.',
  })
  @ApiOkResponse({ type: [TaskMentionDto] })
  mentions(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: TaskMentionsQueryDto,
  ): Promise<TaskMentionDto[]> {
    return this.taskMentions.resolve(chapterId, userId, query.ids);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get task by id' })
  async getOne(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const task = await this.readableTask(chapterId, userId, id);
    const [linked] = await this.taskPhotos.withPhotoLinks(chapterId, [task]);
    return linked;
  }

  /**
   * The task, for its assignee, a `tasks:manage` holder, or a member of the
   * tier, role or group that follows it (#5473, without its proof); 403
   * otherwise.
   */
  private async readableTask(chapterId: string, userId: string, id: string) {
    const task = await this.taskReads.findById(id, chapterId);
    const isAdmin = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.TASKS_MANAGE],
    );
    if (!(await this.taskAudiences.mayRead(task, chapterId, userId, isAdmin))) {
      throw new NotAllowedError('Access denied to this task');
    }
    const [view] = await this.taskReads.withViewerStanding(chapterId, userId, [
      task,
    ]);
    return this.taskReads.asReadBy(view, userId, isAdmin);
  }

  @Post('photo-upload-url')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      'Get a signed upload URL for a task photo: a reference photo or a proof photo (#4565)',
    description:
      'PUT the photo to `upload_url`, then send `storage_path` in `reference_photo_paths` on create or edit, or in `proof_photo_paths` with Mark done. JPEG, PNG, GIF or WebP, up to 25 MB.',
  })
  @ApiCreatedResponse({ type: TaskPhotoUploadUrlResponseDto })
  async requestPhotoUploadUrl(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RequestTaskPhotoUploadUrlDto,
  ): Promise<TaskPhotoUploadUrlResponseDto> {
    const ticket = await this.taskPhotos.requestPhotoUploadUrl({
      chapterId,
      userId,
      filename: dto.filename,
      contentType: dto.content_type,
      sizeBytes: dto.size_bytes,
    });
    if (!ticket.signedUrl || !ticket.storagePath) {
      throw new InternalFaultError(
        'Storage did not return a signed upload URL or storage path.',
      );
    }
    return { upload_url: ticket.signedUrl, storage_path: ticket.storagePath };
  }

  @Get(':id/photos/:photoId/url')
  @ApiOperation({
    summary:
      "A short-lived link to one of a task's photos (assignee or tasks:manage, #4635; a following group's member gets reference photos only, #5473)",
  })
  @ApiOkResponse({ type: TaskPhotoUrlResponseDto })
  async getPhotoUrl(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', new ParseUUIDPipe()) photoId: string,
  ): Promise<TaskPhotoUrlResponseDto> {
    const task = await this.readableTask(chapterId, userId, id);
    // A follower's read carries only the reference photos (#5473): a proof
    // photo's id is one it can't link to.
    if (!task.photos?.some((photo) => photo.id === photoId)) {
      throw new NotFoundError('This task has no such photo');
    }
    return this.taskPhotos.getPhotoDownloadUrl(task.id, chapterId, photoId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({ summary: 'Create a task' })
  @ApiCreatedResponse({ type: CreateTaskResponseDto })
  // The created row carries both the assignee and the creator (the acting
  // user), so self-assignment is a comparison of the two, not an id sent.
  @FeatureEvent(
    'task-created',
    ({
      body,
      result,
    }: FeatureEventInput<CreateTaskDto, CreateTaskResponseDto>) => ({
      assigned_to_self:
        !result.group && result.assignee_id === result.created_by,
      audience: result.group?.audience ?? 'person',
      followed: !!result.followed_by,
      group_size: result.group?.total ?? 1,
      has_due_time: !!result.due_at,
      has_subtasks: (body?.subtasks?.length ?? 0) > 0,
      has_point_reward: (result.point_reward ?? 0) > 0,
      has_reference_photo: (result.photos?.length ?? 0) > 0,
      proof_kind: result.proof_kind,
      posted_to_chat: result.card_posted === true,
      repeats: !!result.series_id,
    }),
  )
  async create(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') createdBy: string,
    @Body() dto: CreateTaskDto,
  ) {
    return this.taskCreates.create({
      chapter_id: chapterId,
      title: dto.title,
      description: dto.description ?? null,
      assignee_id: dto.assignee_id ?? null,
      assignee_ids: dto.assignee_ids ?? null,
      audience: dto.audience ?? null,
      audience_role_id: dto.audience_role_id ?? null,
      audience_group_id: dto.audience_group_id ?? null,
      // Left out when not sent, so a suggestion's accept (whose payload has
      // neither yet) makes the very task the form would (#4313).
      audience_tier_id: dto.audience_tier_id,
      audience_also_role_ids: dto.audience_also_role_ids,
      audience_also_no_base_role: dto.audience_also_no_base_role,
      followed_by: dto.followed_by,
      attachments: dto.attachments,
      created_by: createdBy,
      due_date: dto.due_date,
      due_at: dto.due_at ?? null,
      subtasks: dto.subtasks,
      point_reward: dto.point_reward ?? null,
      reference_photo_paths: dto.reference_photo_paths,
      proof_kind: dto.proof_kind,
      fixed_deadline: dto.fixed_deadline,
      recurrence_rule: dto.recurrence_rule,
      channel_id: dto.channel_id,
      client_message_id: dto.client_message_id,
      content: dto.content,
      mention_picks: dto.mention_picks,
    });
  }

  @Post(':id/share')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: "Post an existing task's card into a chat channel",
    description:
      "The chat + sheet's Task row (#5772). Any member who can read the task (its assignee, a `tasks:manage` holder, or a follower) may link it; the card is sent as them, and channel access is checked as for any message. With `content`, the member's note is the message's text and the card says `content_is_label: false`; without, the text is the card's own line and it says `content_is_label: true` (#8187). A retry with the same `client_message_id` posts nothing new.",
  })
  @ApiCreatedResponse({ type: ShareTaskToChatResponseDto })
  async share(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ShareTaskToChatDto,
  ): Promise<ShareTaskToChatResponseDto> {
    const task = await this.readableTask(chapterId, userId, id);
    await this.taskCards.shareToChat(task, {
      chapter_id: chapterId,
      channel_id: dto.channel_id,
      sender_id: userId,
      client_message_id: dto.client_message_id,
      content: dto.content,
      mention_picks: dto.mention_picks,
    });
    return { card_posted: true };
  }

  @Patch(':id')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary:
      'Edit a task: title, description, assignee, due date and time, points (#4296). Refused once confirmed.',
  })
  async update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    const { scope, recurrence_rule, ...edit } = dto;
    if (scope === 'group') {
      if (recurrence_rule !== undefined) {
        throw new InvalidInputError(
          'A repeat rule changes only with scope "series"',
        );
      }
      return this.taskGroups.updateGroup(id, chapterId, userId, edit);
    }
    if (scope === 'series') {
      if (edit.followed_by !== undefined) {
        throw new InvalidInputError(TASK_FOLLOWER_COPY.noRepeat);
      }
      return this.taskSeriesService.update(id, chapterId, userId, {
        ...edit,
        recurrence_rule,
      });
    }
    if (recurrence_rule !== undefined) {
      throw new InvalidInputError(
        'A repeat rule changes only with scope "series"',
      );
    }
    return this.taskEdits.update(id, chapterId, userId, edit);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update task status (assignee or admin)' })
  // `as_admin` is not derivable here: the describer sees neither the acting
  // user nor the handler's `isAdmin`, and the result is the task alone.
  @FeatureEvent(
    'task-status-changed',
    ({ body }: FeatureEventInput<UpdateTaskStatusDto>) => ({
      status: body.status,
      has_proof_photo: (body.proof_photo_paths?.length ?? 0) > 0,
      has_proof_link: !!body.proof_link,
      has_completion_note: !!body.completion_note,
    }),
  )
  async updateStatus(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskStatusDto,
  ) {
    const isAdmin = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.TASKS_MANAGE],
    );
    return this.taskCompletions.updateStatus(
      id,
      chapterId,
      userId,
      isAdmin,
      dto.status,
      {
        proof_photo_paths: dto.proof_photo_paths,
        proof_link: dto.proof_link,
        completion_note: dto.completion_note,
      },
    );
  }

  @Post(':id/confirm')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({ summary: 'Confirm task completion and award points' })
  @FeatureEvent('task-completion-confirmed')
  async confirmCompletion(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.taskCompletions.confirmCompletion(id, chapterId, userId);
  }

  @Post(':id/reject')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({ summary: 'Reject task completion (revert to IN_PROGRESS)' })
  @FeatureEvent(
    'task-completion-rejected',
    ({ body }: FeatureEventInput<RejectTaskCompletionDto>) => ({
      asked_for_photo: body.require_photo === true,
    }),
  )
  async rejectCompletion(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectTaskCompletionDto,
  ) {
    return this.taskCompletions.rejectCompletion(id, chapterId, dto.comment, {
      requirePhoto: dto.require_photo,
      actorUserId: userId,
    });
  }

  @Post(':id/extension-requests')
  @ApiOperation({
    summary: 'Ask for more time on a task (#6096)',
    description: `The task's assignee only (403 otherwise), on an open task with a due date and no fixed deadline (400 \`task.extension_fixed_deadline\`), while they may ask (403 \`task.extension_blocked\` after ${EXTENSION_LIMIT}). One waiting request per task (409 \`task.extension_waiting\`). A due later than the task's and still to come: a time on a task due at a time, a day on one due by a day. Up to a day with a reason AI judges valid is approved at once and moves the due; anything else waits on an officer, who is told.`,
  })
  @ApiCreatedResponse({ type: RequestTaskExtensionResponseDto })
  @FeatureEvent(
    'task-extension-requested',
    ({
      result,
    }: FeatureEventInput<unknown, RequestTaskExtensionResponseDto>) => ({
      auto_approved: result.extension.auto_approved,
      needs_officer: result.extension.needs_officer ?? 'none',
      now_blocked: result.now_blocked,
    }),
  )
  requestExtension(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RequestTaskExtensionDto,
  ): Promise<RequestTaskExtensionResponseDto> {
    return this.extensionService.request({
      chapterId,
      userId,
      taskId: id,
      dueDate: dto.due_date,
      dueAt: dto.due_at ?? null,
      reason: dto.reason,
    });
  }

  @Post(':id/extension-requests/:requestId/approve')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary: 'Approve a request for more time (#6096)',
    description:
      "Moves the task's due through the officer's edit, so the reminders re-arm, and tells the member. Not your own request (403). 409 when someone answered first, or when the task changed since they asked (done, handed over, re-dated or fixed: `task.extension_stale`, and the request is closed).",
  })
  @ApiCreatedResponse({ type: DecideTaskExtensionResponseDto })
  @FeatureEvent('task-extension-approved')
  async approveExtension(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<DecideTaskExtensionResponseDto> {
    return {
      extension: await this.extensionService.approve(
        chapterId,
        id,
        requestId,
        userId,
      ),
    };
  }

  @Post(':id/extension-requests/:requestId/decline')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary: 'Decline a request for more time, with a reason (#6096)',
    description:
      'The due stays and the member is told why. The same refusals as approving.',
  })
  @ApiCreatedResponse({ type: DecideTaskExtensionResponseDto })
  @FeatureEvent('task-extension-declined')
  async declineExtension(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: DeclineTaskExtensionDto,
  ): Promise<DecideTaskExtensionResponseDto> {
    return {
      extension: await this.extensionService.decline(
        chapterId,
        id,
        requestId,
        userId,
        dto.reason,
      ),
    };
  }

  @Post('nudges')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Nudge everyone about their overdue tasks',
    description:
      "Nudge all on the Overdue heading (#8003), an officer's: each named task that is open, assigned to someone else and wasn't nudged in the last day is nudged, and each person gets one push naming their tasks. The rest are skipped, never an error.",
  })
  @ApiCreatedResponse({ type: NudgeTasksResponseDto })
  async nudgeMany(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: NudgeTasksDto,
  ): Promise<NudgeTasksResponseDto> {
    return this.taskNudges.nudgeMany(chapterId, userId, dto.task_ids);
  }

  @Post(':id/nudge')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: "Nudge a task's assignee",
    description:
      'One push to its member (#8003): "{Sender} nudged you" and the task\'s title. Whoever gave the task or a `tasks:manage` holder (403 otherwise), about someone else\'s open task (409 `task.not_nudgeable` for their own, a done or an unassigned one), at most once a day per task by anyone (409 `task.already_nudged`).',
  })
  @ApiCreatedResponse({ type: NudgeTaskResponseDto })
  async nudge(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NudgeTaskResponseDto> {
    return this.taskNudges.nudge(chapterId, userId, id);
  }

  @Post(':id/release')
  @ApiOperation({
    summary: 'Give back a task claimed from Up for grabs',
    description:
      'Its assignee only (403 otherwise), before it is finished: marked done, paid or carrying proof is a 409. The task is deleted and its posting is open again; answers the posting. 404 for a task not taken from Up for grabs.',
  })
  @ApiCreatedResponse({ type: OpenTaskDto })
  async release(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OpenTaskDto> {
    return this.openTaskService.release(chapterId, id, userId);
  }

  @Post(':id/subtasks')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({ summary: 'Add a subtask to the end of a task (#4003)' })
  @ApiCreatedResponse({ type: TaskSubtaskDto })
  async addSubtask(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTaskSubtaskDto,
  ): Promise<TaskSubtaskDto> {
    return this.taskEdits.addSubtask(id, chapterId, dto.title);
  }

  @Patch(':id/subtasks/:subtaskId')
  @ApiOperation({
    summary: 'Check off or uncheck a subtask (assignee or admin, #4003)',
  })
  @ApiOkResponse({ type: TaskSubtaskDto })
  async updateSubtask(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('subtaskId', ParseUUIDPipe) subtaskId: string,
    @Body() dto: UpdateTaskSubtaskDto,
  ): Promise<TaskSubtaskDto> {
    const isAdmin = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.TASKS_MANAGE],
    );
    return this.taskEdits.setSubtaskDone(
      id,
      subtaskId,
      chapterId,
      userId,
      isAdmin,
      dto.done,
    );
  }

  @Delete(':id/subtasks/:subtaskId')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({ summary: 'Remove a subtask (#4003)' })
  async deleteSubtask(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('subtaskId', ParseUUIDPipe) subtaskId: string,
  ) {
    await this.taskEdits.deleteSubtask(id, subtaskId, chapterId);
    return { success: true };
  }

  @Post(':id/group/add')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary:
      'Add members to a group task: each gets a To do copy of it (#5905)',
  })
  @ApiOkResponse({ type: AddToTaskGroupResponseDto })
  async addToGroup(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddToTaskGroupDto,
  ): Promise<AddToTaskGroupResponseDto> {
    return this.taskGroups.addToGroup(id, chapterId, userId, dto.assignee_ids);
  }

  @Post(':id/group/remove')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary:
      'Take members out of a group task: their copies go, the rest stay (#5492)',
  })
  @ApiOkResponse({ type: RemoveFromTaskGroupResponseDto })
  async removeFromGroup(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RemoveFromTaskGroupDto,
  ): Promise<RemoveFromTaskGroupResponseDto> {
    return this.taskGroups.removeFromGroup(id, chapterId, dto.assignee_ids);
  }

  @Delete(':id')
  @RequirePermissions(SystemPermissions.TASKS_MANAGE)
  @ApiOperation({
    summary:
      'Delete a task; with `scope=series`, stop a repeating task (#5119); with `scope=group`, delete everyone’s copy (#4295 step 3)',
  })
  async delete(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DeleteTaskQueryDto,
  ) {
    if (query.scope === 'series') {
      await this.taskSeriesService.delete(id, chapterId);
      return { success: true };
    }
    if (query.scope === 'group') {
      await this.taskGroups.deleteGroup(id, chapterId);
      return { success: true };
    }
    await this.taskEdits.delete(id, chapterId);
    return { success: true };
  }
}
