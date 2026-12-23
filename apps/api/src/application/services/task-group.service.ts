import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import type {
  Task,
  TaskGroupSummary,
  TaskView,
} from '#domain/entities/task.entity';
import {
  TASK_AUDIENCE_COPY,
  type TaskGroupAudience,
  type FrappLink,
} from '@repo/validation';
import {
  TaskAudienceService,
  type TaskAudienceTarget,
} from './task-audience.service';
import {
  checkedDueAt,
  checkedDueDate,
  checkedSubtaskTitles,
} from './task-input-checks';
import {
  type CreateTaskInput,
  type CreateTaskResult,
  type UpdateTaskInput,
} from './task-inputs';
import {
  GROUP_NOTIFY_CONCURRENCY,
  TaskNoticeService,
} from './task-notice.service';
import { TaskReadService } from './task-read.service';
import { TaskEditService } from './task-edit.service';
import { TaskPhotoService } from './task-photo.service';
import { TaskViewService } from './task-view.service';

/**
 * The copy a group's new copies are made from (#5905): the group as it
 * stands. One copy can change on its own (more time for one person, an edit
 * to theirs), so it is the version most open copies hold, whichever copy was
 * asked on (#8303). Where as many hold each, it is the one due first, since
 * more time only moves a copy later. With every copy confirmed, it is the one
 * confirmed last, which saw the most edits.
 */
export function groupTemplate(asked: Task, copies: readonly Task[]): Task {
  // The one asked on first, so it is the template whenever it agrees.
  const open = [asked, ...copies.filter((copy) => copy.id !== asked.id)].filter(
    (copy) => !copy.points_awarded,
  );
  if (open.length === 0) {
    return copies.reduce(
      (latest, copy) =>
        (copy.confirmed_at ?? '') > (latest.confirmed_at ?? '') ? copy : latest,
      asked,
    );
  }
  const versions = new Map<string, { copy: Task; held: number }>();
  for (const copy of open) {
    const version = versions.get(groupVersion(copy));
    if (version) version.held += 1;
    else versions.set(groupVersion(copy), { copy, held: 1 });
  }
  return [...versions.values()].reduce((best, version) =>
    version.held > best.held ||
    (version.held === best.held && dueMs(version.copy) < dueMs(best.copy))
      ? version
      : best,
  ).copy;
}

/** What a copy asks for: copies that match are the same version of the task. */
function groupVersion(copy: Task): string {
  return JSON.stringify([
    copy.title,
    copy.description,
    copy.due_date,
    copy.due_at,
    copy.point_reward,
    copy.proof_kind,
  ]);
}

/** When a copy is due, for telling which comes first; no due comes last. */
function dueMs(copy: Task): number {
  const due = copy.due_at ?? copy.due_date;
  return due ? Date.parse(due) : Infinity;
}

/**
 * One task given to many (#4295 step 3): a copy each, made, edited, grown,
 * trimmed and deleted together.
 */
@Injectable()
export class TaskGroupService {
  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    private readonly audiences: TaskAudienceService,
    private readonly photos: TaskPhotoService,
    private readonly views: TaskViewService,
    private readonly reads: TaskReadService,
    private readonly notices: TaskNoticeService,
    private readonly edits: TaskEditService,
  ) {}

  /**
   * A task for everyone (#4295 step 3; Paul 2026-11-17, "one group task, a
   * copy each"): a copy per active member, the chapter minus its alumni
   * (`spec/behavior/alumni.md`), the officer included when they are one. Or,
   * since 2026-11-18, for everyone holding a role, everyone in a chapter
   * group, or several people picked one by one (`TaskAudienceService`; the
   * group keeps the role's or group's id and its name as it was). The
   * group, the copies and their checklists are written in one transaction,
   * then each member gets the usual assignment push (none to the officer for
   * their own copy). It can't repeat, carry reference photos (one stored photo
   * belongs to one task) or post a chat card yet. Returns the officer's own
   * copy when they have one, otherwise the first, with the group's summary.
   */
  async createForGroup(
    input: CreateTaskInput,
    target: TaskAudienceTarget,
    followedBy: string | null,
    attachments: FrappLink[],
  ): Promise<CreateTaskResult> {
    const dueDate = checkedDueDate(input.due_date ?? null);
    if (input.recurrence_rule != null) {
      throw new BadRequestException(TASK_AUDIENCE_COPY.noRepeat);
    }
    if ((input.reference_photo_paths ?? []).length > 0) {
      throw new BadRequestException(TASK_AUDIENCE_COPY.noPhotos);
    }
    if (input.channel_id || input.client_message_id) {
      throw new BadRequestException(
        "A task for everyone can't be posted to chat yet",
      );
    }
    const dueAt = checkedDueAt(dueDate, input.due_at);
    const subtaskTitles = checkedSubtaskTitles(input.subtasks ?? []);
    const reader = await this.audiences.reader(input.chapter_id);
    const resolved = await reader.resolve(target);
    const audience: TaskGroupAudience =
      resolved.kind === 'chapter' ? 'everyone' : resolved.kind;

    const copies = await this.taskRepo.createGroup({
      chapter_id: input.chapter_id,
      created_by: input.created_by,
      audience,
      target_id: resolved.targetId,
      target_name: resolved.targetName,
      assignee_ids: resolved.userIds,
      title: input.title,
      description: input.description ?? null,
      due_date: dueDate,
      due_at: dueAt,
      point_reward: input.point_reward ?? null,
      proof_kind: input.proof_kind ?? 'none',
      subtask_titles: subtaskTitles,
      ...(input.meeting_id ? { meeting_id: input.meeting_id } : {}),
      followed_by: followedBy,
      attachments,
      fixed_deadline: input.fixed_deadline ?? false,
    });

    const own =
      copies.find((copy) => copy.assignee_id === input.created_by) ?? copies[0];
    const [, followedByName] = await Promise.all([
      this.notices.notifyEachAssigned(copies, input.created_by),
      this.audiences.followerNameOf(
        input.chapter_id,
        own,
        'task-create-follower-name',
      ),
    ]);
    return {
      ...own,
      photos: [],
      followed_by_name: followedByName,
      group: {
        id: own.group_id ?? '',
        audience,
        target_id: resolved.targetId,
        target_name: resolved.targetName,
        total: copies.length,
        done: 0,
        confirmed: 0,
      },
    };
  }

  /** A copy of a group task, and its group; a 404 or a 400 otherwise. */
  private async groupCopyOrThrow(
    id: string,
    chapterId: string,
  ): Promise<{ task: Task; groupId: string }> {
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) throw new NotFoundException('Task not found');
    if (!task.group_id) {
      throw new BadRequestException("This task isn't for a group");
    }
    return { task, groupId: task.group_id };
  }

  /**
   * An officer's edit of everyone's copy of a group task (#4295 step 3): the
   * same edit as {@link TaskEditService.update}, made to each copy not yet confirmed. A
   * confirmed copy's points were paid on it as it stood, so it stays, as one
   * task does. Who it is for and its photos change per copy only. Returns
   * the copy it was asked on.
   */
  async updateGroup(
    id: string,
    chapterId: string,
    actorId: string,
    input: UpdateTaskInput,
  ): Promise<TaskView> {
    const { task, groupId } = await this.groupCopyOrThrow(id, chapterId);
    if (input.assignee_id !== undefined) {
      throw new BadRequestException(
        "Hand one member's copy to someone else on that copy alone",
      );
    }
    if (input.reference_photo_paths !== undefined) {
      throw new BadRequestException(TASK_AUDIENCE_COPY.noPhotos);
    }
    const { followed_by, ...rest } = input;
    // Checked first, written last: an edit refused below changes nothing.
    // Every copy, confirmed ones too: the group follows as one task.
    const nextFollower =
      followed_by === undefined
        ? undefined
        : await this.audiences.checkedFollowerEdit(
            task,
            chapterId,
            actorId,
            followed_by,
          );
    const writeFollower = async () => {
      if (nextFollower !== undefined && nextFollower !== task.followed_by) {
        await this.taskRepo.setGroupFollower(chapterId, groupId, nextFollower);
      }
    };
    if (Object.values(rest).every((value) => value === undefined)) {
      await writeFollower();
      return this.reads.findById(id, chapterId);
    }
    input = rest;
    // Checked once against the asked copy's list (the copies share one),
    // not once per copy.
    const checkedLinks = await this.edits.checkedAttachments(
      chapterId,
      input.attachments,
      task.attachments ?? [],
    );
    const open = (
      await this.taskRepo.findGroupCopies(chapterId, [groupId])
    ).filter((copy) => !copy.points_awarded);
    if (open.length === 0) {
      throw new BadRequestException(
        'Every copy is already confirmed, so none can change',
      );
    }
    // Each copy its own compare-and-set, a few at a time: a confirm that
    // lands on one mid-edit wins there, and the rest still take the edit. A
    // copy that fails otherwise doesn't stop the others; the first such
    // failure is thrown once all have been tried, and saving again reaches
    // the copies it missed (a copy already edited has nothing to change).
    const failures: Error[] = [];
    for (let i = 0; i < open.length; i += GROUP_NOTIFY_CONCURRENCY) {
      const batch = open.slice(i, i + GROUP_NOTIFY_CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((copy) =>
          this.edits.applyEdit(copy, chapterId, actorId, input, checkedLinks),
        ),
      );
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') return;
        const error: unknown = result.reason;
        const raceLost =
          batch[index].id !== id &&
          error instanceof BadRequestException &&
          /confirmed/.test(error.message);
        if (raceLost) return;
        failures.push(
          error instanceof Error ? error : new Error(String(error)),
        );
      });
    }
    if (failures.length > 0) throw failures[0];
    await writeFollower();
    return this.reads.findById(id, chapterId);
  }

  /**
   * Delete every copy of a group task, and the group (#4295 step 3), as
   * {@link TaskEditService.delete} deletes one task: its photos go after it.
   */
  async deleteGroup(id: string, chapterId: string): Promise<void> {
    const { groupId } = await this.groupCopyOrThrow(id, chapterId);
    const copies = await this.taskRepo.findGroupCopies(chapterId, [groupId]);
    const photos = await this.taskRepo.findPhotos(
      chapterId,
      copies.map((copy) => copy.id),
    );
    await this.taskRepo.deleteGroup(chapterId, groupId);
    await this.photos.releasePhotos(
      chapterId,
      photos.map((photo) => photo.storage_path),
    );
  }

  /**
   * Take members out of a group task (#5492): their copies go, everyone
   * else's stay. An officer who sent a task to everyone by mistake trims it
   * to the members it is for, so the rest aren't handed work that drowns
   * out what matters to them (Paul, 2026-11-18).
   *
   * A confirmed copy stays, its points paid on it as it stood, the rule
   * {@link updateGroup} keeps: asking for one is a 400, and one confirmed
   * between the read and the delete is left by the delete's own filter. A
   * member with no copy is no error, so a retry after a partial failure
   * finishes the job. Taking out every copy is a 400: that is deleting the
   * task, which says so. Returns the group as it now stands.
   */
  async removeFromGroup(
    id: string,
    chapterId: string,
    assigneeIds: string[],
  ): Promise<{ removed: string[]; group: TaskGroupSummary }> {
    const { task, groupId } = await this.groupCopyOrThrow(id, chapterId);
    const copies = await this.taskRepo.findGroupCopies(chapterId, [groupId]);
    const asked = new Set(assigneeIds);
    const picked = copies.filter((copy) => asked.has(copy.assignee_id));
    if (picked.some((copy) => copy.points_awarded)) {
      throw new BadRequestException(
        'A confirmed copy stays: its points were paid on it',
      );
    }
    if (picked.length > 0 && picked.length === copies.length) {
      throw new BadRequestException(
        'That is everyone: delete the task for everyone instead',
      );
    }
    const photos = await this.taskRepo.findPhotos(
      chapterId,
      picked.map((copy) => copy.id),
    );
    const removedIds = await this.taskRepo.deleteGroupCopies(
      chapterId,
      groupId,
      picked.map((copy) => copy.id),
    );
    const removedSet = new Set(removedIds);
    await this.photos.releasePhotos(
      chapterId,
      photos
        .filter((photo) => removedSet.has(photo.task_id))
        .map((photo) => photo.storage_path),
    );
    // Read again, not counted from `copies`: a confirm or a done that
    // landed meanwhile shows in the counts the client redraws from.
    const summary = (await this.views.groupSummaries(chapterId, [task])).get(
      groupId,
    );
    if (!summary) throw new NotFoundException('Task not found');
    return {
      removed: picked
        .filter((copy) => removedSet.has(copy.id))
        .map((copy) => copy.assignee_id),
      group: summary,
    };
  }

  /**
   * Add members to a group task after it's made (#5905), the mirror of
   * {@link removeFromGroup}: each gets a copy at To do, made from the
   * group's current title, notes, due, points, proof, checklist,
   * attachments and follower. A cabinet member who sent a task to four brothers hands it
   * to a fifth (Winston, 2026-11-23).
   *
   * The copy it's made from is {@link groupTemplate}'s: the version most open
   * copies hold, whichever one it was asked on. Everyone listed must be an
   * active member, as when the task was made. A member who already has a copy is
   * skipped, so a retry finishes the job; the repository holds the group
   * locked while it writes, so two adds can't give one member two copies.
   * Each member added gets the usual assignment push. Returns them and the
   * group as it now stands.
   */
  async addToGroup(
    id: string,
    chapterId: string,
    actorId: string,
    assigneeIds: string[],
  ): Promise<{ added: string[]; group: TaskGroupSummary }> {
    const { task, groupId } = await this.groupCopyOrThrow(id, chapterId);
    const asked = [...new Set(assigneeIds)];
    (await this.audiences.reader(chapterId)).assertActive(asked);
    const copies = await this.taskRepo.findGroupCopies(chapterId, [groupId]);
    const has = new Set(copies.map((copy) => copy.assignee_id));
    const fresh = asked.filter((userId) => !has.has(userId));
    let made: Task[] = [];
    if (fresh.length > 0) {
      const template = groupTemplate(task, copies);
      made = await this.taskRepo.addGroupCopies(
        chapterId,
        groupId,
        template.id,
        fresh,
      );
      await this.notices.notifyEachAssigned(made, actorId);
    }
    const summary = (await this.views.groupSummaries(chapterId, [task])).get(
      groupId,
    );
    if (!summary) throw new NotFoundException('Task not found');
    return { added: made.map((copy) => copy.assignee_id), group: summary };
  }
}
