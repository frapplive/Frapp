import { Inject, Injectable, Logger } from '@nestjs/common';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { Task, TaskPhoto } from '#domain/entities/task.entity';
import { TaskStatus } from '#domain/entities/task.entity';
import {
  TASK_REPEAT_NEEDS_DUE_DATE,
  TASK_FOLLOWER_COPY,
} from '@repo/validation';
import { assertCardNoteHasChannel } from '#domain/utils/card-note';
import { TaskAudienceService } from './task-audience.service';
import {
  checkedDueAt,
  checkedDueDate,
  checkedSubtaskTitles,
} from './task-input-checks';
import { planSeriesStart, readTaskRule } from './task-series-schedule';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';
import { replayFor } from './create-replay';
import { type CreateTaskInput, type CreateTaskResult } from './task-inputs';
import { TaskEditService } from './task-edit.service';
import { TaskGroupService } from './task-group.service';
import { TaskPhotoService } from './task-photo.service';
import { TaskNoticeService } from './task-notice.service';
import { TaskCardService } from './task-card.service';
import { InvalidInputError } from '#domain/errors/domain-error';

/** Makes a task: for one member, repeating, or handed to {@link TaskGroupService} for many. */
@Injectable()
export class TaskCreateService {
  private readonly logger = new Logger(TaskCreateService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly audiences: TaskAudienceService,
    private readonly photos: TaskPhotoService,
    private readonly notices: TaskNoticeService,
    private readonly cards: TaskCardService,
    private readonly edits: TaskEditService,
    private readonly groups: TaskGroupService,
  ) {}

  async create(input: CreateTaskInput): Promise<CreateTaskResult> {
    assertCardNoteHasChannel(input);
    const people = [...new Set(input.assignee_ids ?? [])];
    const answers = [
      !!input.assignee_id,
      input.assignee_ids != null,
      !!input.audience,
    ].filter(Boolean).length;
    if (answers > 1) {
      throw new InvalidInputError(
        'Send one of assignee_id, assignee_ids or audience',
      );
    }
    const narrowed = [
      input.audience_role_id,
      input.audience_group_id,
      input.audience_tier_id,
    ].filter(Boolean).length;
    if (narrowed > 0 && !input.audience) {
      throw new InvalidInputError(
        'audience_role_id, audience_group_id and audience_tier_id go with audience',
      );
    }
    if (narrowed > 1) {
      throw new InvalidInputError(
        'Send one of audience_role_id, audience_group_id and audience_tier_id',
      );
    }
    const adds =
      (input.audience_also_role_ids?.length ?? 0) > 0 ||
      input.audience_also_no_base_role === true;
    if (adds && (!input.audience || narrowed > 0)) {
      throw new InvalidInputError(
        'audience_also_role_ids and audience_also_no_base_role go with audience on its own',
      );
    }
    if (input.followed_by && input.recurrence_rule != null) {
      throw new InvalidInputError(TASK_FOLLOWER_COPY.noRepeat);
    }
    const followedBy = input.followed_by
      ? await this.audiences.checkedFollower(
          input.chapter_id,
          input.created_by,
          input.followed_by,
        )
      : null;
    const attachments =
      (await this.edits.checkedAttachments(
        input.chapter_id,
        input.attachments,
      )) ?? [];
    if (input.audience) {
      return this.groups.createForGroup(
        input,
        input.audience_role_id
          ? { kind: 'role', id: input.audience_role_id }
          : input.audience_group_id
            ? { kind: 'group', id: input.audience_group_id }
            : input.audience_tier_id
              ? { kind: 'tier', id: input.audience_tier_id }
              : {
                  kind: 'chapter',
                  alsoRoleIds: input.audience_also_role_ids ?? [],
                  alsoNoBaseRole: input.audience_also_no_base_role === true,
                },
        followedBy,
        attachments,
      );
    }
    if (input.assignee_ids != null && people.length !== 1) {
      return this.groups.createForGroup(
        input,
        { kind: 'people', userIds: people },
        followedBy,
        attachments,
      );
    }
    // A create sent again with its idempotency key, because its answer never
    // arrived, is answered with the task it made and writes nothing (#3984).
    // Looked up after the request's shape is checked and a task for everyone
    // has refused its key above, so a malformed request is still a 400. Two
    // creates with one key that both miss this read meet the unique index at
    // the insert below.
    const keyed = await this.keyedTask(input);
    if (keyed) return this.answerKeyedCreate(keyed);

    const assigneeId = input.assignee_id ?? people[0];
    if (!assigneeId) {
      throw new InvalidInputError('A task needs an assignee');
    }
    // A list of one is that person's task, held to the list's rule: members
    // only, as two or more are (`TaskAudienceReader.resolve`).
    if (input.assignee_ids != null) {
      (await this.audiences.reader(input.chapter_id)).assertMembers([
        assigneeId,
      ]);
    }
    const dueDate = checkedDueDate(input.due_date ?? null);
    const dueAt = checkedDueAt(dueDate, input.due_at);
    const subtaskTitles = checkedSubtaskTitles(input.subtasks ?? []);
    const referencePhotos = await this.photos.checkedPhotoPaths(
      input.chapter_id,
      input.created_by,
      input.reference_photo_paths ?? [],
      'reference_photo_paths',
    );

    const assignee = await this.memberRepo.findByUserAndChapter(
      assigneeId,
      input.chapter_id,
    );
    if (!assignee) {
      throw new InvalidInputError('Assignee must be a member of the chapter');
    }

    const repeat = this.checkedRepeat(input, dueDate, dueAt);
    let task: Task;
    try {
      task = repeat
        ? await this.taskRepo.createSeries({
            chapter_id: input.chapter_id,
            created_by: input.created_by,
            title: input.title,
            description: input.description ?? null,
            assignee_id: assigneeId,
            point_reward: input.point_reward ?? null,
            proof_kind: input.proof_kind ?? 'none',
            subtask_titles: subtaskTitles,
            due_time: repeat.due_time,
            recurrence_rule: repeat.rule,
            // `checkedRepeat` refuses a repeat with no due date.
            first_due_date: repeat.first_due_date,
            first_due_at: dueAt,
            latest_due_at: repeat.latest_due_at,
            next_due_date: repeat.next_due_date,
            attachments,
            fixed_deadline: input.fixed_deadline ?? false,
            ...(input.client_message_id
              ? { client_message_id: input.client_message_id }
              : {}),
          })
        : await this.taskRepo.create({
            chapter_id: input.chapter_id,
            title: input.title,
            description: input.description ?? null,
            assignee_id: assigneeId,
            created_by: input.created_by,
            due_date: dueDate,
            due_at: dueAt,
            status: TaskStatus.TODO,
            point_reward: input.point_reward ?? null,
            points_awarded: false,
            completed_at: null,
            confirmed_at: null,
            proof_kind: input.proof_kind ?? 'none',
            ...(input.fixed_deadline ? { fixed_deadline: true } : {}),
            ...(input.meeting_id ? { meeting_id: input.meeting_id } : {}),
            ...(followedBy ? { followed_by: followedBy } : {}),
            ...(attachments.length > 0 ? { attachments } : {}),
            ...(input.client_message_id
              ? { client_message_id: input.client_message_id }
              : {}),
          });
    } catch (error) {
      // Two creates with one key raced past `keyedTask`; the loser answers
      // with the winner's task. None readable means it was deleted between
      // the insert and the read, and the original error is the honest answer.
      if (!(error instanceof CreateKeyTakenError)) throw error;
      const raced = await this.keyedTask(input);
      if (!raced) throw error;
      return this.answerKeyedCreate(raced);
    }

    // Reference photos go in after their task, like the checklist below. A
    // failed insert is reported and the create stands; the officer sees no
    // photos and can add them from the task.
    let photos: TaskPhoto[] = [];
    if (referencePhotos.length > 0) {
      try {
        photos = await this.taskRepo.createPhotos(
          this.photos.photoRows(
            task,
            'reference',
            referencePhotos,
            input.created_by,
          ),
        );
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-photos-create',
          message: `reference photo insert failed for task ${task.id}`,
          error,
        });
      }
    }

    // The checklist goes in after its task. A failed insert is reported and
    // the create still succeeds: the task exists, and failing the request
    // would invite a retry that makes a second one. The officer sees a task
    // with no subtasks and can add them from it. A series' first copy got its
    // checklist in the same transaction (#5119).
    if (subtaskTitles.length > 0 && !repeat) {
      try {
        await this.taskRepo.createSubtasks(
          subtaskTitles.map((title, position) => ({
            task_id: task.id,
            chapter_id: input.chapter_id,
            title,
            position,
          })),
        );
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-subtasks-create',
          message: `subtask insert failed for task ${task.id}`,
          error,
        });
      }
    }

    await this.notices.notifyAssigned(task, input.created_by);

    // The `/task` slash command asks us to surface an interactive assignment
    // card in chat. The card is server-originated (a client cannot forge
    // `kind:"task"` — see `SERVER_ONLY_KINDS` in chat-send.service.ts) and best-effort: the
    // task row is the source of truth, so a failed post is logged and never
    // rolls the task back — but the outcome is now REPORTED rather than
    // swallowed. The client renders an optimistic `loading` placeholder keyed
    // on `client_message_id` and waits for the Realtime echo of this card to
    // reconcile it; when the post fails that echo never arrives, so without
    // an explicit signal the placeholder is permanent and the officer cannot
    // tell a committed create from a lost one (#1717).
    //
    // `undefined` means no card was attempted (a dashboard create), which is
    // reported as an ABSENT field rather than a `false` that would claim a card
    // failed when none was ever due.
    const [cardPosted, followedByName] = await Promise.all([
      this.cards.tryPostTaskCard(input, task),
      this.audiences.followerNameOf(
        task.chapter_id,
        task,
        'task-create-follower-name',
      ),
    ]);

    return cardPosted === undefined
      ? { ...task, photos, followed_by_name: followedByName }
      : {
          ...task,
          photos,
          followed_by_name: followedByName,
          card_posted: cardPosted,
        };
  }

  /**
   * A new task's repeat (#5119): its rule, checked, and the schedule its
   * series starts with. Null for a task that doesn't repeat.
   */
  private checkedRepeat(
    input: CreateTaskInput,
    dueDate: string | null,
    dueAt: string | null,
  ) {
    // Null, like omitted, is a task that doesn't repeat.
    if (input.recurrence_rule == null) return null;
    // A repeat counts from the task's day (#5761).
    if (dueDate === null) {
      throw new InvalidInputError(TASK_REPEAT_NEEDS_DUE_DATE);
    }
    const rule = readTaskRule(input.recurrence_rule);
    if (!rule) throw new InvalidInputError("That repeat rule can't be read");
    const firstDueDate = dueDate.slice(0, 10);
    const start = planSeriesStart(rule, firstDueDate, dueAt);
    if (!start) {
      throw new InvalidInputError(
        'The end date leaves no task after the first. Choose a later end date',
      );
    }
    return {
      rule: input.recurrence_rule,
      first_due_date: firstDueDate,
      ...start,
    };
  }

  /**
   * The task this request's idempotency key already made, or null; a 409
   * when the key is on a task someone else made (`replayFor`, #3984).
   */
  private async keyedTask(input: CreateTaskInput): Promise<Task | null> {
    if (!input.client_message_id) return null;
    return replayFor(
      await this.taskRepo.findByClientMessageId(
        input.chapter_id,
        input.client_message_id,
      ),
      (task) => task.created_by,
      input.created_by,
      'task',
    );
  }

  /**
   * Answer a create its key already made with that task, its photos and its
   * follower's name. Nobody is told again and no chat card is posted again:
   * the stored task may have changed since, and the repeat may name another
   * channel than the first, so `card_posted` is absent, as on a points replay
   * with no stored origin (spec/behavior/chat/integrations.md § Slash command
   * dispatch).
   */
  private async answerKeyedCreate(task: Task): Promise<CreateTaskResult> {
    const [photos, followedByName] = await Promise.all([
      this.taskRepo.findPhotos(task.chapter_id, [task.id]),
      this.audiences.followerNameOf(
        task.chapter_id,
        task,
        'task-create-follower-name',
      ),
    ]);
    return { ...task, photos, followed_by_name: followedByName };
  }
}
