import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type {
  Task,
  TaskPhoto,
  TaskSubtask,
  TaskView,
} from '#domain/entities/task.entity';
import { TaskStatus } from '#domain/entities/task.entity';
import {
  TASK_REPEAT_NEEDS_DUE_DATE,
  TASK_SUBTASKS_MAX,
  taskNeedsSignOff,
  type FrappLink,
  readFrappLinks,
  sameFrappLinks,
} from '@repo/validation';
import {
  normalizeFrappLinks,
  type FrappLinkInput,
} from './frapp-link/frapp-link-input';
import { FrappLinkChecker } from './frapp-link/frapp-link-checker.service';
import { NotificationService } from './notification.service';
import { TaskAudienceService } from './task-audience.service';
import {
  checkedDueAt,
  checkedDueDate,
  checkedSubtaskTitles,
} from './task-input-checks';
import {
  TASK_EXTENSION_REQUEST_REPOSITORY,
  type ITaskExtensionRequestRepository,
} from '#domain/repositories/task-extension-request.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { closeWaitingExtension } from './task-extension/close-waiting-extension';
import { type UpdateTaskInput } from './task-inputs';
import { TaskViewService } from './task-view.service';
import { TaskPhotoService } from './task-photo.service';
import { TaskNoticeService } from './task-notice.service';

/** Changes to one task after it is made: its fields, its subtasks, its removal. */
@Injectable()
export class TaskEditService {
  private readonly logger = new Logger(TaskEditService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly notificationService: NotificationService,
    private readonly links: FrappLinkChecker,
    private readonly audiences: TaskAudienceService,
    private readonly photos: TaskPhotoService,
    private readonly views: TaskViewService,
    private readonly notices: TaskNoticeService,
    @Inject(TASK_EXTENSION_REQUEST_REPOSITORY)
    private readonly extensionRepo: ITaskExtensionRequestRepository,
  ) {}

  /**
   * A write's attachments, normalized and each newly added record checked as
   * the chapter's (`FrappLinkChecker`); undefined when the write sends none.
   * `stored` is what the task already holds, which passes unchecked.
   */
  async checkedAttachments(
    chapterId: string,
    input: readonly FrappLinkInput[] | undefined,
    stored: readonly FrappLink[] = [],
  ): Promise<FrappLink[] | undefined> {
    const links = normalizeFrappLinks(input, 'task', stored);
    if (!links) return undefined;
    return this.links.checked(chapterId, links, stored);
  }

  /**
   * Tick or untick one of a task's subtasks (#4003). The assignee, whose
   * checklist it is, or an officer who can manage tasks. A confirmed task is
   * closed: its points are paid, so its checklist no longer moves.
   */
  async setSubtaskDone(
    taskId: string,
    subtaskId: string,
    chapterId: string,
    userId: string,
    isAdmin: boolean,
    done: boolean,
  ): Promise<TaskSubtask> {
    const task = await this.taskRepo.findById(taskId, chapterId);
    if (!task) throw new NotFoundException('Task not found');
    if (task.assignee_id !== userId && !isAdmin) {
      throw new ForbiddenException(
        'Only the assignee or an admin can check off subtasks',
      );
    }
    if (task.points_awarded) {
      throw new BadRequestException('This task is already confirmed');
    }
    const updated = await this.taskRepo.setSubtaskDone(
      chapterId,
      taskId,
      subtaskId,
      done ? new Date().toISOString() : null,
    );
    if (!updated) throw new NotFoundException('Subtask not found');
    return updated;
  }

  /** An officer adds a subtask at the end of a task's list (#4003). */
  async addSubtask(
    taskId: string,
    chapterId: string,
    title: string,
  ): Promise<TaskSubtask> {
    const task = await this.taskRepo.findById(taskId, chapterId);
    if (!task) throw new NotFoundException('Task not found');
    if (task.points_awarded) {
      throw new BadRequestException('This task is already confirmed');
    }
    const [clean] = checkedSubtaskTitles([title]);
    const existing = await this.taskRepo.findSubtasks(chapterId, [taskId]);
    if (existing.length >= TASK_SUBTASKS_MAX) {
      throw new BadRequestException(
        `A task can have up to ${TASK_SUBTASKS_MAX} subtasks`,
      );
    }
    const position =
      existing.reduce((max, row) => Math.max(max, row.position), -1) + 1;
    const [created] = await this.taskRepo.createSubtasks([
      { task_id: taskId, chapter_id: chapterId, title: clean, position },
    ]);
    return created;
  }

  /**
   * An officer removes one of a task's subtasks (#4003). A confirmed task's
   * steps are frozen, as adding and ticking them are (#7914).
   */
  async deleteSubtask(
    taskId: string,
    subtaskId: string,
    chapterId: string,
  ): Promise<void> {
    const task = await this.taskRepo.findById(taskId, chapterId);
    if (!task) throw new NotFoundException('Task not found');
    if (task.points_awarded) {
      throw new BadRequestException('This task is already confirmed');
    }
    const removed = await this.taskRepo.deleteSubtask(
      chapterId,
      taskId,
      subtaskId,
    );
    if (!removed) throw new NotFoundException('Subtask not found');
  }

  /**
   * An officer edits a task after it is made (#4296): title, description,
   * assignee, due date and time, points. Any of them, until the task is
   * confirmed; after that its points are paid on the task as it stood, so it
   * is a record and stays as it is.
   *
   * - A new assignee starts the task over: back to To do with no completion
   *   and no send-back, since the old assignee's progress isn't theirs. They
   *   get the assignment push. It is also how a single-officer chapter clears
   *   a completed self-assigned task no one may confirm (#1340).
   * - A new due date or time, or a new assignee, releases the task's reminder
   *   claims so the sweeps remind about it afresh.
   * - The chat card posted at creation is a snapshot and stays as posted; its
   *   live status line reads the task.
   */
  async update(
    id: string,
    chapterId: string,
    actorId: string,
    input: UpdateTaskInput,
    /** `input.attachments` already checked, by a series edit that checked it once. */
    checkedLinks?: FrappLink[],
  ): Promise<TaskView> {
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) throw new NotFoundException('Task not found');
    // A group follows as one task (#5473): who it is from changes on every
    // copy with `scope: "group"`, never on one member's copy.
    if (task.group_id && input.followed_by !== undefined) {
      throw new BadRequestException(
        'Change who a group task is from on every copy, with scope "group"',
      );
    }
    const updated = await this.applyEdit(
      task,
      chapterId,
      actorId,
      input,
      checkedLinks,
    );
    const [view] = await this.views.withSubtasks(chapterId, [updated]);
    return view;
  }

  /**
   * One task's edit, read from the row as given: the write and its side
   * effects, without the view. `update` reads the row first; a group edit
   * passes the copies it already read.
   */
  async applyEdit(
    task: Task,
    chapterId: string,
    actorId: string,
    input: UpdateTaskInput,
    checkedLinks?: FrappLink[],
  ): Promise<Task> {
    const id = task.id;
    if (task.points_awarded) {
      throw new BadRequestException(
        'This task is already confirmed, so it can no longer change',
      );
    }

    const patch: Partial<Task> = {};

    if (input.title !== undefined) {
      const title = input.title?.trim();
      if (!title) throw new BadRequestException('A task needs a title');
      if (title !== task.title) patch.title = title;
    }

    if (input.description !== undefined) {
      const description = input.description?.trim() || null;
      if (description !== task.description) patch.description = description;
    }

    if (input.point_reward !== undefined) {
      const reward = input.point_reward || null;
      if (reward !== task.point_reward) patch.point_reward = reward;
    }

    if (input.due_date !== undefined || input.due_at !== undefined) {
      // Null takes the due date off (#5761); a repeating copy keeps its day.
      if (input.due_date === null && task.series_id !== null) {
        throw new BadRequestException(TASK_REPEAT_NEEDS_DUE_DATE);
      }
      const dueDate = checkedDueDate(
        (input.due_date === undefined ? task.due_date : input.due_date)?.slice(
          0,
          10,
        ) ?? null,
      );
      // A time needs a day, so taking the day off takes the time off too.
      const dueAt = checkedDueAt(
        dueDate,
        input.due_at === undefined
          ? dueDate === null
            ? null
            : task.due_at
          : input.due_at,
      );
      const storedAt = task.due_at ? new Date(task.due_at).toISOString() : null;
      if (dueDate !== (task.due_date?.slice(0, 10) ?? null)) {
        patch.due_date = dueDate;
      }
      if (dueAt !== storedAt) patch.due_at = dueAt;
    }

    if (
      input.proof_kind !== undefined &&
      input.proof_kind !== task.proof_kind
    ) {
      patch.proof_kind = input.proof_kind;
    }

    if (
      input.fixed_deadline !== undefined &&
      input.fixed_deadline !== task.fixed_deadline
    ) {
      patch.fixed_deadline = input.fixed_deadline;
    }

    if (input.attachments !== undefined) {
      const stored = task.attachments ?? [];
      const next =
        checkedLinks ??
        (await this.checkedAttachments(chapterId, input.attachments, stored)) ??
        [];
      if (!sameFrappLinks(next, readFrappLinks(stored))) {
        patch.attachments = next;
      }
    }

    if (input.followed_by !== undefined) {
      const next = await this.audiences.checkedFollowerEdit(
        task,
        chapterId,
        actorId,
        input.followed_by,
      );
      if (next !== task.followed_by) patch.followed_by = next;
    }

    // Photos live in their own rows (#4635): read them once for the
    // reference set below and the proof a hand-over drops.
    const reassigned =
      input.assignee_id !== undefined && input.assignee_id !== task.assignee_id;
    const held =
      input.reference_photo_paths !== undefined || reassigned
        ? await this.taskRepo.findPhotos(chapterId, [id])
        : [];
    const heldReference = held.filter((photo) => photo.kind === 'reference');
    let addReference: string[] = [];
    let dropReference: TaskPhoto[] = [];
    if (input.reference_photo_paths !== undefined) {
      const heldPaths = new Set(heldReference.map((p) => p.storage_path));
      const wanted = await this.photos.checkedPhotoPaths(
        chapterId,
        actorId,
        input.reference_photo_paths,
        'reference_photo_paths',
        heldPaths,
      );
      addReference = wanted.filter((path) => !heldPaths.has(path));
      dropReference = heldReference.filter(
        (photo) => !wanted.includes(photo.storage_path),
      );
    }
    const photosChange = addReference.length > 0 || dropReference.length > 0;

    if (reassigned) {
      if (!input.assignee_id) {
        throw new BadRequestException('A task needs an assignee');
      }
      const member = await this.memberRepo.findByUserAndChapter(
        input.assignee_id,
        chapterId,
      );
      if (!member) {
        throw new BadRequestException(
          'Assignee must be a member of the chapter',
        );
      }
      patch.assignee_id = input.assignee_id;
      patch.status = TaskStatus.TODO;
      patch.completed_at = null;
      patch.completed_by = null;
      patch.sent_back_at = null;
      // The old assignee's proof, link, reply and send-back aren't the new
      // one's (#4635).
      patch.sent_back_reason = null;
      patch.proof_link = null;
      patch.completion_note = null;
    }

    // A completion still waiting on an officer that this edit leaves with no
    // points and no proof needs no sign-off any more (#4635, decision C):
    // signed off now, as Mark done would have, stamped with its own
    // completion time so it reads as automatic and can still be reopened.
    // Otherwise Confirm would refuse it and it would wait for good.
    if (
      !reassigned &&
      task.status === TaskStatus.COMPLETED &&
      ('point_reward' in patch || 'proof_kind' in patch) &&
      !taskNeedsSignOff({ ...task, ...patch })
    ) {
      patch.confirmed_at = task.completed_at ?? new Date().toISOString();
      patch.completed_at = patch.confirmed_at;
      patch.points_awarded = true;
    }

    if (Object.keys(patch).length === 0 && !photosChange) return task;

    // A photos-only edit still goes through the compare-and-set, as a write
    // of the one field it can't change, so a confirm that landed first wins.
    const updated = await this.taskRepo.updateUnconfirmed(
      id,
      chapterId,
      Object.keys(patch).length > 0 ? patch : { title: task.title },
    );
    if (!updated) {
      throw new BadRequestException(
        'This task was confirmed while you were editing it, so it can no longer change',
      );
    }

    // A request for more time waiting on the task no longer fits it once
    // an officer moves its due, fixes it or hands it over (#6096). Approving
    // one decides it before moving the due, so this never closes that one.
    if (
      reassigned ||
      'due_date' in patch ||
      'due_at' in patch ||
      patch.fixed_deadline === true
    ) {
      await closeWaitingExtension(
        this.extensionRepo,
        this.logger,
        chapterId,
        id,
      );
    }

    if (reassigned || 'due_date' in patch || 'due_at' in patch) {
      try {
        await this.taskRepo.releaseReminderClaims(chapterId, id);
      } catch (error) {
        // The edit stands; the cost is a reminder that may not go out again.
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-edit-release-reminders',
          message: `reminder release failed for task ${id}`,
          error,
        });
      }
    }

    // A completed task handed to someone else starts over at To do: its
    // "finished" rows in Activity are no longer so (#5732).
    if (reassigned && task.status === TaskStatus.COMPLETED) {
      await this.notificationService.retractTaskCompletion(chapterId, id);
    }

    // The removed reference photos, and on a hand-over the old proof.
    await this.photos.dropPhotos(chapterId, id, [
      ...dropReference,
      ...(reassigned ? held.filter((photo) => photo.kind === 'proof') : []),
    ]);
    // New reference photos go in after the edit, as on create: a failed
    // insert (a path another write took first) is reported and the edit
    // stands; the officer sees the photos missing and adds them again.
    if (addReference.length > 0) {
      const from =
        Math.max(-1, ...heldReference.map((photo) => photo.position)) + 1;
      try {
        await this.taskRepo.createPhotos(
          this.photos.photoRows(
            updated,
            'reference',
            addReference,
            actorId,
            from,
          ),
        );
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-photos-edit',
          message: `reference photo insert failed for task ${id}`,
          error,
        });
      }
    }

    if (reassigned) await this.notices.notifyAssigned(updated, actorId);
    return updated;
  }

  async delete(id: string, chapterId: string): Promise<void> {
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    const photos = await this.taskRepo.findPhotos(chapterId, [id]);
    // The rows go with the task (on delete cascade); the objects after.
    await this.taskRepo.delete(id, chapterId);
    await this.photos.releasePhotos(
      chapterId,
      photos.map((photo) => photo.storage_path),
    );
  }
}
