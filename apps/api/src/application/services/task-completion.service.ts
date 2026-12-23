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
import type { Task, TaskView } from '#domain/entities/task.entity';
import { TaskStatus } from '#domain/entities/task.entity';
import {
  normalizeProofLink,
  proofLinkOpens,
  TASK_COMPLETION_NOTE_MAX,
  TASK_PROOF_LINK_INVALID_MESSAGE,
  TASK_PROOF_LINK_REQUIRED_MESSAGE,
  TASK_PROOF_REQUIRED_CODE,
  TASK_PROOF_REQUIRED_MESSAGE,
  TASK_RESUBMIT_NEEDS_CHANGE_CODE,
  TASK_RESUBMIT_NEEDS_CHANGE_MESSAGE,
  TASK_SEND_BACK_REASON_MAX,
  taskNeedsSignOff,
  taskSignedOffAutomatically,
} from '@repo/validation';
import { NotificationService } from './notification.service';
import {
  TASK_EXTENSION_REQUEST_REPOSITORY,
  type ITaskExtensionRequestRepository,
} from '#domain/repositories/task-extension-request.repository.interface';
import { closeWaitingExtension } from './task-extension/close-waiting-extension';
import { type CompletionInput } from './task-inputs';
import { TaskViewService } from './task-view.service';
import { TaskPhotoService } from './task-photo.service';
import { TaskNoticeService } from './task-notice.service';

const VALID_ASSIGNEE_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  [TaskStatus.TODO]: [TaskStatus.IN_PROGRESS],
  [TaskStatus.IN_PROGRESS]: [TaskStatus.COMPLETED],
  [TaskStatus.COMPLETED]: [],
  [TaskStatus.OVERDUE]: [TaskStatus.IN_PROGRESS],
};

/**
 * A task moving from To do to signed off (`spec/behavior/tasks.md`): the
 * assignee marks it done or takes that back, and an officer confirms it or
 * sends it back.
 */
@Injectable()
export class TaskCompletionService {
  private readonly logger = new Logger(TaskCompletionService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    private readonly notificationService: NotificationService,
    private readonly photos: TaskPhotoService,
    private readonly views: TaskViewService,
    private readonly notices: TaskNoticeService,
    @Inject(TASK_EXTENSION_REQUEST_REPOSITORY)
    private readonly extensionRepo: ITaskExtensionRequestRepository,
  ) {}

  async updateStatus(
    id: string,
    chapterId: string,
    userId: string,
    isAdmin: boolean,
    newStatus: TaskStatus,
    completion: CompletionInput = {},
  ): Promise<TaskView> {
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (task.assignee_id !== userId && !isAdmin) {
      throw new ForbiddenException(
        'Only the assignee or an admin can update task status',
      );
    }

    // The assignee taking back their own "done" before an officer confirms it
    // (a stray tap, or a second look). It is the reject write without the
    // reject: same compare-and-set, so a confirm that lands first wins and
    // this refuses rather than un-completing a task whose points were paid.
    // Only the assignee: an officer moving someone else's completed task back
    // is a rejection, which notifies them, and goes through its own endpoint.
    if (
      task.status === TaskStatus.COMPLETED &&
      newStatus === TaskStatus.IN_PROGRESS &&
      task.assignee_id === userId
    ) {
      return this.reopenOwnCompletion(task, chapterId);
    }

    const allowed = VALID_ASSIGNEE_TRANSITIONS[task.status];
    if (!allowed?.includes(newStatus)) {
      if (
        isAdmin &&
        newStatus === TaskStatus.IN_PROGRESS &&
        task.status === TaskStatus.COMPLETED
      ) {
        // Admin can revert (reject) - handled in rejectCompletion
        throw new BadRequestException(
          'Use the reject completion endpoint to revert a completed task',
        );
      }
      throw new BadRequestException(
        `Invalid status transition from ${task.status} to ${newStatus}`,
      );
    }

    if (newStatus !== TaskStatus.COMPLETED) {
      const updated = await this.taskRepo.update(id, chapterId, {
        status: newStatus,
      });
      return this.views.viewWithPhotos(chapterId, updated);
    }
    return this.complete(task, chapterId, userId, completion);
  }

  /**
   * Mark done (#4565, #4635). Proof rides with it: the photos or link the
   * task's proof kind asks for, refused without them with a code a phone
   * build can match for as long as it stays installed, like service hours'
   * receipt rule. A task an officer sent back needs something new: fresh
   * proof, or a reply to the reason. A task with no points and no proof
   * needs no sign-off, so it is confirmed as it is marked done.
   */
  private async complete(
    task: Task,
    chapterId: string,
    userId: string,
    completion: CompletionInput,
  ): Promise<TaskView> {
    const proofPhotos = await this.photos.checkedPhotoPaths(
      chapterId,
      userId,
      completion.proof_photo_paths ?? [],
      'proof_photo_paths',
    );
    let proofLink: string | null = null;
    if (completion.proof_link?.trim()) {
      proofLink = normalizeProofLink(completion.proof_link);
      // A name that resolves nowhere (`https://test`) opened as "server
      // can't be found" on the officer's phone (#5882). Mark done's own
      // sentence, capitalised, so a phone build from before that check shows
      // it rather than "Try again" (`isMemberSentence` in @repo/hooks).
      if (!proofLink || !proofLinkOpens(proofLink)) {
        throw new BadRequestException(TASK_PROOF_LINK_INVALID_MESSAGE);
      }
    }
    const note = completion.completion_note?.trim() || null;
    if (note && note.length > TASK_COMPLETION_NOTE_MAX) {
      throw new BadRequestException(
        `completion_note must be at most ${TASK_COMPLETION_NOTE_MAX} characters`,
      );
    }

    if (task.proof_kind === 'photo' && proofPhotos.length === 0) {
      throw new BadRequestException({
        code: TASK_PROOF_REQUIRED_CODE,
        message: TASK_PROOF_REQUIRED_MESSAGE,
      });
    }
    if (task.proof_kind === 'link' && !proofLink) {
      throw new BadRequestException({
        code: TASK_PROOF_REQUIRED_CODE,
        message: TASK_PROOF_LINK_REQUIRED_MESSAGE,
      });
    }
    // A send-back reopened the completion and cleared its proof, so any
    // proof sent now is new; with none, a reply to the reason is the change.
    if (task.sent_back_at && proofPhotos.length === 0 && !proofLink && !note) {
      throw new BadRequestException({
        code: TASK_RESUBMIT_NEEDS_CHANGE_CODE,
        message: TASK_RESUBMIT_NEEDS_CHANGE_MESSAGE,
      });
    }

    // The rows go in first: `storage_path` is unique, so a path another
    // write took in the meantime fails here, before the task moves.
    const photos = await this.taskRepo.createPhotos(
      this.photos.photoRows(task, 'proof', proofPhotos, userId),
    );

    const now = new Date().toISOString();
    const signedOff = !taskNeedsSignOff(task);
    let updated: Task | null;
    try {
      // Compare-and-set on what this completion was judged on: still in
      // progress, with the points and proof kind read above. An officer's
      // edit or a second Mark done landing in between matches nothing, so a
      // task is never signed off on points it has since gained, and proof
      // never piles up past the cap.
      updated = await this.taskRepo.updateIfMatches(
        task.id,
        chapterId,
        {
          status: task.status,
          point_reward: task.point_reward,
          proof_kind: task.proof_kind,
        },
        {
          status: TaskStatus.COMPLETED,
          completed_at: now,
          completed_by: userId,
          proof_link: proofLink,
          completion_note: note,
          // Decision C (#4635): nothing to award and nothing to check, so it
          // is Done now, stamped with the completion's own time
          // (`taskSignedOffAutomatically`). An officer can still send it
          // back.
          ...(signedOff ? { confirmed_at: now, points_awarded: true } : {}),
        },
      );
    } catch (error) {
      await this.photos.dropPhotos(chapterId, task.id, photos);
      throw error;
    }
    if (!updated) {
      await this.photos.dropPhotos(chapterId, task.id, photos);
      throw new BadRequestException(
        'This task changed while you were marking it done. Look again and retry.',
      );
    }

    // A request for more time waiting on it no longer fits a task marked
    // done (#6096): it is closed, not left for an officer to find.
    await closeWaitingExtension(
      this.extensionRepo,
      this.logger,
      chapterId,
      task.id,
    );
    await this.notices.notifyTaskCompleted(updated, userId, chapterId, {
      photoCount: photos.length,
      resubmitted: !!task.sent_back_at,
    });
    return this.views.viewWithPhotos(chapterId, updated);
  }

  /**
   * Whether a completion can still be reopened: unconfirmed, or confirmed
   * only because it needed no sign-off (#4635), so no points were paid.
   */
  private isReopenable(task: Task): boolean {
    return !task.points_awarded || taskSignedOffAutomatically(task);
  }

  private async reopenOwnCompletion(
    task: Task,
    chapterId: string,
  ): Promise<TaskView> {
    if (!this.isReopenable(task)) {
      throw new BadRequestException(
        'An officer already confirmed this task, so it stays done',
      );
    }
    const proof = await this.photos.proofPhotosOf(chapterId, task.id);
    const updated = await this.taskRepo.reopenCompletion(task.id, chapterId, {
      expectedCompletedAt: task.completed_at,
      pointsAwarded: task.points_awarded,
    });
    if (!updated) {
      // Null is any write that moved it first: an officer's confirm, their
      // reject, or this member's own take-back from another device.
      throw new BadRequestException(
        'This task is no longer waiting on confirmation',
      );
    }
    // The reopen cleared the link and reply; the photos it read go too, and
    // the next Mark done sends its own.
    await this.photos.dropPhotos(chapterId, task.id, proof);
    // What Mark done told the officer and the followers isn't so any more:
    // Activity drops the "finished" rows (#5732).
    await this.notificationService.retractTaskCompletion(chapterId, task.id);
    return this.views.viewWithPhotos(chapterId, updated);
  }

  async confirmCompletion(
    id: string,
    chapterId: string,
    callerUserId: string,
  ): Promise<TaskView> {
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    // Confirming awards `point_reward` to the assignee's ledger, so a holder of
    // `tasks:manage` confirming their own task moves their own balance with no
    // second party. `PointsService.adjustPoints` already refuses the equivalent
    // (`points.service.ts:215`). The rule this implements is `points.md`'s
    // "No self-award" bullet, which binds the ledger rather than one endpoint;
    // the neighbouring ceiling bullet applies that same ledger-wide reasoning to
    // a different control. This is the rule reaching the path it missed.
    //
    // Ordered before the status guard deliberately: which refusal a caller sees
    // must not depend on what state their own task happens to be in, and an
    // authorization failure is the more fundamental of the two.
    if (task.assignee_id === callerUserId) {
      throw new ForbiddenException(
        'Admins cannot confirm their own task completions',
      );
    }

    if (task.status !== TaskStatus.COMPLETED) {
      throw new BadRequestException(
        'Task must be marked COMPLETED by assignee before confirmation',
      );
    }

    // No points and no proof: it was Done when marked (#4635), so there is
    // nothing to confirm.
    if (!taskNeedsSignOff(task)) {
      throw new BadRequestException(
        "This task doesn't need an officer to confirm it",
      );
    }

    if (task.points_awarded) {
      throw new BadRequestException(
        'Points have already been awarded for this task',
      );
    }

    // Confirm the task and award its point reward atomically: a single DB
    // transaction (compare-and-set on `points_awarded`) so a partial failure
    // can't leave points without a confirmation, and concurrent confirms can't
    // double-award. The guards above are a friendly fast path; the RPC's
    // conditional update is the authoritative concurrency guard. Returns null
    // when nothing was updated: points already awarded, or the task is no longer
    // COMPLETED (e.g. a concurrent admin rejection reverted it) between the
    // fast-path guard and the RPC — so keep the message broad enough for both.
    const updated = await this.taskRepo.confirmCompletionAtomic(id, chapterId);
    if (!updated) {
      throw new BadRequestException(
        'Task confirmation failed — task is no longer eligible or points were already awarded',
      );
    }

    await this.notices.notifyConfirmed(
      task,
      callerUserId,
      chapterId,
      updated.point_reward,
    );

    return this.views.viewWithPhotos(chapterId, updated);
  }

  async rejectCompletion(
    id: string,
    chapterId: string,
    comment: string | null | undefined,
    options: { requirePhoto?: boolean; actorUserId: string },
  ): Promise<TaskView> {
    // A send-back says why (#4635): the reason stays on the task for the
    // assignee, and the push carries it.
    const reason = comment?.trim() ?? '';
    if (!reason) {
      throw new BadRequestException('Say what needs to change to send it back');
    }
    if (reason.length > TASK_SEND_BACK_REASON_MAX) {
      throw new BadRequestException(
        `The reason must be at most ${TASK_SEND_BACK_REASON_MAX} characters`,
      );
    }
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    // No one sends back their own task (#5917), as no one confirms it
    // ({@link confirmCompletion}): an officer's own completion is undone with
    // Mark not done. Before the status guard, as there.
    if (task.assignee_id === options.actorUserId) {
      throw new ForbiddenException(
        'Admins cannot send back their own task completions',
      );
    }

    if (task.status !== TaskStatus.COMPLETED) {
      throw new BadRequestException('Only completed tasks can be rejected');
    }

    if (!this.isReopenable(task)) {
      throw new BadRequestException(
        'Cannot reject a task that has already been confirmed and points awarded',
      );
    }

    // Compare-and-set, so a confirm (or the assignee taking it back) that
    // lands between the guards above and this write is not overwritten. The
    // send-back time is when it waits on the assignee again: Activity serves
    // it unread to them from then (`spec/behavior/activity.md` § Unread).
    const proof = await this.photos.proofPhotosOf(chapterId, id);
    const updated = await this.taskRepo.reopenCompletion(id, chapterId, {
      sentBackAt: new Date().toISOString(),
      sentBackReason: reason,
      // "Ask for a photo next time" raises a None or Link task to Photo.
      ...(options.requirePhoto ? { proofKind: 'photo' as const } : {}),
      expectedCompletedAt: task.completed_at,
      pointsAwarded: task.points_awarded,
    });
    if (!updated) {
      throw new BadRequestException(
        'Task is no longer waiting on confirmation — it was confirmed or moved back already',
      );
    }
    await this.photos.dropPhotos(chapterId, id, proof);
    // Open again: the "finished" rows in Activity are no longer so (#5732).
    await this.notificationService.retractTaskCompletion(chapterId, id);

    await this.notices.notifySentBack(
      task,
      options.actorUserId,
      chapterId,
      reason,
    );

    return this.views.viewWithPhotos(chapterId, updated);
  }
}
