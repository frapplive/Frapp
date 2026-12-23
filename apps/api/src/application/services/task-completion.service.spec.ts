import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { TASK_PROOF_LINK_INVALID_MESSAGE } from '@repo/validation';
import { Task, TaskStatus } from '#domain/entities/task.entity';
import {
  TASK_PROOF_REQUIRED_CODE,
  TASK_RESUBMIT_NEEDS_CHANGE_CODE,
} from '@repo/validation';
import { userFixture } from '#test/helpers/entity-fixtures';
import { TaskCompletionService } from './task-completion.service';
import {
  ADMIN,
  baseTask,
  baseMember,
  REF,
  PROOF,
  photo,
  inProgress,
  refusalOf,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskCompletionService', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockUserRepo: TaskServices['mockUserRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let mockExtensionRepo: TaskServices['mockExtensionRepo'];
  let mockStorage: TaskServices['mockStorage'];
  let taskCompletions: TaskServices['taskCompletions'];

  beforeEach(async () => {
    ({
      mockTaskRepo,
      mockMemberRepo,
      mockUserRepo,
      mockNotificationService,
      mockExtensionRepo,
      mockStorage,
      taskCompletions,
    } = await taskServices());
  });

  describe('updateStatus', () => {
    it('should allow TODO → IN_PROGRESS transition', async () => {
      const updated: Task = { ...baseTask, status: TaskStatus.IN_PROGRESS };
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.update.mockResolvedValue(updated);

      const result = await taskCompletions.updateStatus(
        'task-1',
        'ch-1',
        'user-1',
        false,
        TaskStatus.IN_PROGRESS,
      );

      expect(mockTaskRepo.update).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        expect.objectContaining({ status: TaskStatus.IN_PROGRESS }),
      );
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('should allow IN_PROGRESS → COMPLETED transition', async () => {
      const inProgress: Task = { ...baseTask, status: TaskStatus.IN_PROGRESS };
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };
      mockTaskRepo.findById.mockResolvedValue(inProgress);
      mockTaskRepo.updateIfMatches.mockResolvedValue(completed);

      const result = await taskCompletions.updateStatus(
        'task-1',
        'ch-1',
        'user-1',
        false,
        TaskStatus.COMPLETED,
      );

      expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        expect.anything(),
        expect.objectContaining({
          status: TaskStatus.COMPLETED,
          completed_at: expect.any(String),
          // Who marked it done (#5732).
          completed_by: 'user-1',
        }),
      );
      expect(result.status).toBe(TaskStatus.COMPLETED);
    });

    describe('the assignee taking back their own completion', () => {
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };

      it('moves an unconfirmed completion back to IN_PROGRESS through the compare-and-set', async () => {
        mockTaskRepo.findById.mockResolvedValue(completed);
        mockTaskRepo.reopenCompletion.mockResolvedValue({
          ...completed,
          status: TaskStatus.IN_PROGRESS,
          completed_at: null,
        });

        const result = await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.IN_PROGRESS,
        );

        expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          {
            expectedCompletedAt: '2026-02-26T18:30:00.000Z',
            pointsAwarded: false,
          },
        );
        expect(mockTaskRepo.update).not.toHaveBeenCalled();
        expect(result.status).toBe(TaskStatus.IN_PROGRESS);
        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
        // Activity no longer says it was finished (#5732).
        expect(
          mockNotificationService.retractTaskCompletion,
        ).toHaveBeenCalledWith('ch-1', 'task-1');
      });

      it('refuses once an officer has confirmed it', async () => {
        mockTaskRepo.findById.mockResolvedValue({
          ...completed,
          points_awarded: true,
          confirmed_at: '2026-02-26T19:00:00.000Z',
        });

        await expect(
          taskCompletions.updateStatus(
            'task-1',
            'ch-1',
            'user-1',
            false,
            TaskStatus.IN_PROGRESS,
          ),
        ).rejects.toThrow('An officer already confirmed this task');
        expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
      });

      it('refuses when a confirm wins the race to the row', async () => {
        mockTaskRepo.findById.mockResolvedValue(completed);
        mockTaskRepo.reopenCompletion.mockResolvedValue(null);

        await expect(
          taskCompletions.updateStatus(
            'task-1',
            'ch-1',
            'user-1',
            false,
            TaskStatus.IN_PROGRESS,
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it("still sends an officer moving someone else's completion to the reject endpoint", async () => {
        mockTaskRepo.findById.mockResolvedValue(completed);

        await expect(
          taskCompletions.updateStatus(
            'task-1',
            'ch-1',
            'officer-1',
            true,
            TaskStatus.IN_PROGRESS,
          ),
        ).rejects.toThrow('Use the reject completion endpoint');
        expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
      });
    });

    it('should reject invalid transition TODO → COMPLETED', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.COMPLETED,
        ),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.COMPLETED,
        ),
      ).rejects.toThrow('Invalid status transition from TODO to COMPLETED');

      expect(mockTaskRepo.update).not.toHaveBeenCalled();
    });

    it('should reject invalid transition TODO → OVERDUE', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.OVERDUE,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockTaskRepo.update).not.toHaveBeenCalled();
    });

    it('should reject non-assignee updating status without admin', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'other-user',
          false,
          TaskStatus.IN_PROGRESS,
        ),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'other-user',
          false,
          TaskStatus.IN_PROGRESS,
        ),
      ).rejects.toThrow('Only the assignee or an admin can update task status');

      expect(mockTaskRepo.update).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when task not found', async () => {
      mockTaskRepo.findById.mockResolvedValue(null);

      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.IN_PROGRESS,
        ),
      ).rejects.toThrow(NotFoundException);
      await expect(
        taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.IN_PROGRESS,
        ),
      ).rejects.toThrow('Task not found');
    });
  });

  describe('confirmCompletion', () => {
    it('should confirm completion with points via the atomic RPC', async () => {
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };
      const confirmed: Task = {
        ...completed,
        confirmed_at: '2026-02-26T19:00:00.000Z',
        points_awarded: true,
      };
      mockTaskRepo.findById.mockResolvedValue(completed);
      mockTaskRepo.confirmCompletionAtomic.mockResolvedValue(confirmed);

      const result = await taskCompletions.confirmCompletion(
        'task-1',
        'ch-1',
        'admin-1',
      );

      // The confirm + ledger insert now happen in one DB transaction, so the
      // service delegates to the RPC and never issues separate writes.
      expect(mockTaskRepo.confirmCompletionAtomic).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
      );
      expect(mockTaskRepo.update).not.toHaveBeenCalled();
      expect(result.points_awarded).toBe(true);
    });

    it('should confirm a completion without points that needed proof', async () => {
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
        point_reward: null,
        proof_kind: 'photo',
      };
      const confirmed: Task = {
        ...completed,
        confirmed_at: '2026-02-26T19:00:00.000Z',
        points_awarded: true,
      };
      mockTaskRepo.findById.mockResolvedValue(completed);
      mockTaskRepo.confirmCompletionAtomic.mockResolvedValue(confirmed);

      const result = await taskCompletions.confirmCompletion(
        'task-1',
        'ch-1',
        'admin-1',
      );

      expect(mockTaskRepo.confirmCompletionAtomic).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
      );
      expect(result.points_awarded).toBe(true);
    });

    it('should prevent double point award (fast-path guard)', async () => {
      const alreadyConfirmed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
        confirmed_at: '2026-02-26T19:00:00.000Z',
        points_awarded: true,
      };
      mockTaskRepo.findById.mockResolvedValue(alreadyConfirmed);

      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
      ).rejects.toThrow('Points have already been awarded for this task');

      expect(mockTaskRepo.confirmCompletionAtomic).not.toHaveBeenCalled();
    });

    it('should reject when the atomic confirm awards nothing (lost race)', async () => {
      // findById sees an un-awarded task, but a concurrent confirm flips
      // points_awarded first, so the compare-and-set updates 0 rows (null).
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };
      mockTaskRepo.findById.mockResolvedValue(completed);
      mockTaskRepo.confirmCompletionAtomic.mockResolvedValue(null);

      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
      ).rejects.toThrow('no longer eligible or points were already awarded');
    });

    it('refuses a self-confirmation, mirroring adjustPoints (#1056)', async () => {
      // The assignee is `user-1`, and here `user-1` is also the caller: an
      // officer holding `tasks:manage` who assigned a task to themselves,
      // marked it COMPLETED, and is now confirming it. Confirming would insert
      // `point_reward` into their own ledger with no second party — exactly
      // what `PointsService.adjustPoints` refuses for `points:adjust`.
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };
      mockTaskRepo.findById.mockResolvedValue(completed);

      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Admins cannot confirm their own task completions');

      // The ledger must not move. Refusing after the award would be no refusal
      // at all, so this assertion is the actual point of the test.
      expect(mockTaskRepo.confirmCompletionAtomic).not.toHaveBeenCalled();
    });

    it('refuses a self-confirmation before the status guard', async () => {
      // A self-confirm on a task that is not COMPLETED must still read as
      // Forbidden, not BadRequest: which refusal a caller sees must not depend
      // on what state their own task happens to be in.
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockTaskRepo.confirmCompletionAtomic).not.toHaveBeenCalled();
    });

    it('still allows a different admin to confirm', async () => {
      // The guard keys on the assignee, not on "is an admin involved" — the
      // ordinary two-party path must stay open.
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };
      const confirmed: Task = {
        ...completed,
        confirmed_at: '2026-02-26T19:00:00.000Z',
        points_awarded: true,
      };
      mockTaskRepo.findById.mockResolvedValue(completed);
      mockTaskRepo.confirmCompletionAtomic.mockResolvedValue(confirmed);

      const result = await taskCompletions.confirmCompletion(
        'task-1',
        'ch-1',
        'some-other-officer',
      );

      expect(mockTaskRepo.confirmCompletionAtomic).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
      );
      expect(result.points_awarded).toBe(true);
    });

    it('should reject confirmation when task not COMPLETED', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
      ).rejects.toThrow(
        'Task must be marked COMPLETED by assignee before confirmation',
      );

      expect(mockTaskRepo.confirmCompletionAtomic).not.toHaveBeenCalled();
    });
  });

  describe('rejectCompletion', () => {
    it('should reject completion and revert to IN_PROGRESS', async () => {
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };
      const reverted: Task = {
        ...completed,
        status: TaskStatus.IN_PROGRESS,
        completed_at: null,
      };
      mockTaskRepo.findById.mockResolvedValue(completed);
      mockTaskRepo.reopenCompletion.mockResolvedValue(reverted);

      const result = await taskCompletions.rejectCompletion(
        'task-1',
        'ch-1',
        'Needs more work',
        ADMIN,
      );

      // Stamped with when it was sent back, which Activity reads as the
      // moment it waits on the assignee again.
      expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        {
          sentBackAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
          sentBackReason: 'Needs more work',
          expectedCompletedAt: '2026-02-26T18:30:00.000Z',
          pointsAwarded: false,
        },
      );
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
      // The push carries the reason (#4635).
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          title: 'An officer sent back: Test Task',
          body: '"Needs more work"',
        }),
      );
      // Open again, so Activity stops saying it was finished (#5732).
      expect(
        mockNotificationService.retractTaskCompletion,
      ).toHaveBeenCalledWith('ch-1', 'task-1');
    });

    it('names the officer who sent it back', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      });
      mockTaskRepo.reopenCompletion.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.IN_PROGRESS,
      });
      mockUserRepo.findByIds.mockResolvedValue([
        userFixture({ id: 'admin-1', display_name: 'Paul Carlson' }),
      ]);

      await taskCompletions.rejectCompletion(
        'task-1',
        'ch-1',
        'Corner is dusty',
        {
          actorUserId: 'admin-1',
        },
      );

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          title: 'Paul Carlson sent back: Test Task',
          body: '"Corner is dusty"',
        }),
      );
    });

    it.each([undefined, null, '', '   '])(
      'refuses a send-back with no reason (%p)',
      async (comment) => {
        await expect(
          taskCompletions.rejectCompletion('task-1', 'ch-1', comment, ADMIN),
        ).rejects.toThrow('Say what needs to change to send it back');
        expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
      },
    );

    it("refuses an officer's send-back of their own task with a 403, writing nothing (#5917)", async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        assignee_id: 'admin-1',
        status: TaskStatus.COMPLETED,
      });

      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow('Admins cannot send back their own task completions');
      expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('refuses a reason over 200 characters', async () => {
      await expect(
        taskCompletions.rejectCompletion(
          'task-1',
          'ch-1',
          'x'.repeat(201),
          ADMIN,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
    });

    it('stores the trimmed reason, and "ask for a photo" raises the proof kind', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      });
      mockTaskRepo.reopenCompletion.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.IN_PROGRESS,
        proof_kind: 'photo',
      });

      await taskCompletions.rejectCompletion('task-1', 'ch-1', '  Blurry  ', {
        ...ADMIN,
        requirePhoto: true,
      });

      expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        expect.objectContaining({
          sentBackReason: 'Blurry',
          proofKind: 'photo',
        }),
      );
    });

    it('sends back a task that needed no sign-off, though it reads confirmed', async () => {
      // No points, no proof: confirmed as it was marked done (#4635).
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        point_reward: null,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
        confirmed_at: '2026-02-26T18:30:00.000Z',
        points_awarded: true,
      });
      mockTaskRepo.reopenCompletion.mockResolvedValue({
        ...baseTask,
        point_reward: null,
        status: TaskStatus.IN_PROGRESS,
      });

      await taskCompletions.rejectCompletion(
        'task-1',
        'ch-1',
        'Not finished',
        ADMIN,
      );

      expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        expect.objectContaining({ pointsAwarded: true }),
      );
    });

    it('refuses when a confirm lands between the guard and the write', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      });
      mockTaskRepo.reopenCompletion.mockResolvedValue(null);

      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow(BadRequestException);
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('should reject when task already has points awarded', async () => {
      const confirmed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
        confirmed_at: '2026-02-26T19:00:00.000Z',
        points_awarded: true,
      };
      mockTaskRepo.findById.mockResolvedValue(confirmed);

      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow(
        'Cannot reject a task that has already been confirmed and points awarded',
      );

      expect(mockTaskRepo.update).not.toHaveBeenCalled();
    });

    it('should reject when task is not COMPLETED', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
      ).rejects.toThrow('Only completed tasks can be rejected');

      expect(mockTaskRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('photos and proof kinds (#4565, #4635)', () => {
    const uploaded = (...paths: string[]) =>
      mockStorage.listFiles.mockResolvedValue(paths);
    const markDone = (
      completion?: Parameters<TaskCompletionService['updateStatus']>[5],
    ) =>
      taskCompletions.updateStatus(
        'task-1',
        'ch-1',
        'user-1',
        false,
        TaskStatus.COMPLETED,
        completion,
      );

    describe('Mark done', () => {
      it('refuses a Photo task without photos, by code', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        expect(await refusalOf(markDone())).toMatchObject({
          code: TASK_PROOF_REQUIRED_CODE,
        });
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it('refuses a Link task without a link, by code', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'link' }),
        );
        expect(await refusalOf(markDone({ proof_link: '  ' }))).toMatchObject({
          code: TASK_PROOF_REQUIRED_CODE,
        });
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it.each([
        'javascript:alert(1)',
        'not a link',
        'ftp://example.com/x',
        // Names that resolve nowhere, which opened as "server can't be
        // found" on the officer's phone (#5882).
        'https://test',
        'http://localhost:3000/x',
        'https://192.168.1.20/photo.jpg',
      ])('refuses an invalid link (%s)', async (link) => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'link' }),
        );
        await expect(markDone({ proof_link: link })).rejects.toThrow(
          TASK_PROOF_LINK_INVALID_MESSAGE,
        );
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it('stores a Link task’s trimmed link with the completion', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'link' }),
        );
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.COMPLETED,
        });
        await markDone({ proof_link: ' https://docs.example.com/x ' });
        expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.anything(),
          expect.objectContaining({
            status: TaskStatus.COMPLETED,
            proof_link: 'https://docs.example.com/x',
            completion_note: null,
          }),
        );
      });

      it('refuses a 7th proof photo', async () => {
        const paths = Array.from(
          { length: 7 },
          (_, i) => `chapters/ch-1/tasks/user-1/q${i}/x.jpg`,
        );
        uploaded(...paths);
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        await expect(markDone({ proof_photo_paths: paths })).rejects.toThrow(
          'at most 6',
        );
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it('inserts the proof rows before the task moves, and returns them', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        uploaded(PROOF);
        const proofRow = photo('ph-2', 'proof', PROOF);
        mockTaskRepo.createPhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          proof_kind: 'photo',
          status: TaskStatus.COMPLETED,
        });
        mockTaskRepo.findPhotos.mockResolvedValue([proofRow]);

        const result = await markDone({ proof_photo_paths: [PROOF] });

        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([
          expect.objectContaining({
            kind: 'proof',
            storage_path: PROOF,
            position: 0,
            created_by: 'user-1',
          }),
        ]);
        expect(
          mockTaskRepo.createPhotos.mock.invocationCallOrder[0],
        ).toBeLessThan(
          mockTaskRepo.updateIfMatches.mock.invocationCallOrder[0],
        );
        expect(result.photos).toEqual([proofRow]);
      });

      it('deletes the proof rows again when the task update throws', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        uploaded(PROOF);
        const proofRow = photo('ph-2', 'proof', PROOF);
        mockTaskRepo.createPhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.deletePhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.updateIfMatches.mockRejectedValue(new Error('db down'));

        await expect(markDone({ proof_photo_paths: [PROOF] })).rejects.toThrow(
          'db down',
        );
        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-2'],
        );
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [PROOF]);
      });

      it.each([
        ['another chapter', 'chapters/ch-2/tasks/user-1/p2/done.jpg', true],
        ['nothing uploaded', PROOF, false],
      ])('refuses a proof photo from %s', async (_, path, uploadedIt) => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        uploaded(...(uploadedIt ? [path] : []));
        await expect(markDone({ proof_photo_paths: [path] })).rejects.toThrow(
          BadRequestException,
        );
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it("refuses as proof another member's uploaded, unsaved photo (#6337)", async () => {
        // An officer's reference upload, path learned before it was saved.
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        uploaded(REF);
        await expect(markDone({ proof_photo_paths: [REF] })).rejects.toThrow(
          'must be a photo you uploaded in this chapter',
        );
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it("checks an officer's Mark done against the officer's folder, not the assignee's", async () => {
        const officers = 'chapters/ch-1/tasks/admin-1/p6/done.jpg';
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        ); // assigned to user-1
        uploaded(officers, PROOF);
        const officerMarksDone = (path: string) =>
          taskCompletions.updateStatus(
            'task-1',
            'ch-1',
            'admin-1',
            true,
            TaskStatus.COMPLETED,
            { proof_photo_paths: [path] },
          );
        // The assignee's uploaded, unsaved photo is not the officer's.
        await expect(officerMarksDone(PROOF)).rejects.toThrow(
          'must be a photo you uploaded in this chapter',
        );
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
        mockTaskRepo.createPhotos.mockResolvedValue([]);
        await officerMarksDone(officers).catch(() => undefined);
        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: officers }),
        ]);
      });

      it('refuses as proof a photo another task holds', async () => {
        mockTaskRepo.findById.mockResolvedValue(inProgress());
        uploaded(PROOF);
        mockTaskRepo.isPhotoPathInUse.mockResolvedValue(true);
        await expect(markDone({ proof_photo_paths: [PROOF] })).rejects.toThrow(
          'already attached',
        );
      });

      it('refuses a sent-back task marked done again with nothing new', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({
            sent_back_at: '2026-02-27T00:00:00.000Z',
            sent_back_reason: 'Blurry',
          }),
        );
        expect(await refusalOf(markDone())).toMatchObject({
          code: TASK_RESUBMIT_NEEDS_CHANGE_CODE,
        });
        expect(mockTaskRepo.updateIfMatches).not.toHaveBeenCalled();
      });

      it('takes a sent-back task back with a reply', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ sent_back_at: '2026-02-27T00:00:00.000Z' }),
        );
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.COMPLETED,
        });
        await markDone({ completion_note: '  Fixed the corner  ' });
        expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.anything(),
          expect.objectContaining({ completion_note: 'Fixed the corner' }),
        );
      });

      it("names the assignee, the proof and a resubmission's reply in the review push", async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({
            proof_kind: 'photo',
            sent_back_at: '2026-02-27T00:00:00.000Z',
          }),
        );
        uploaded(PROOF);
        mockTaskRepo.createPhotos.mockResolvedValue([
          photo('ph-2', 'proof', PROOF),
        ]);
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          proof_kind: 'photo',
          status: TaskStatus.COMPLETED,
          completion_note: 'Fixed the corner',
        });
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockUserRepo.findByIds.mockResolvedValue([
          userFixture({ id: 'user-1', display_name: 'Shawn Klein' }),
        ]);

        await markDone({
          completion_note: 'Fixed the corner',
          proof_photo_paths: [PROOF],
        });

        expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
          'admin-1',
          'ch-1',
          expect.objectContaining({
            title: 'Shawn Klein resubmitted: Test Task',
            body: 'Replied "Fixed the corner" · 1 photo · 10 points',
            threadId: 'tasks:review',
          }),
        );
      });

      it('marks a points task with no proof done, waiting on sign-off', async () => {
        mockTaskRepo.findById.mockResolvedValue(inProgress());
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.COMPLETED,
        });
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        await markDone();
        const patch = mockTaskRepo.updateIfMatches.mock.calls[0][3];
        expect(patch).not.toHaveProperty('confirmed_at');
        expect(patch).not.toHaveProperty('points_awarded');
        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([]);
        expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
          'admin-1',
          'ch-1',
          expect.objectContaining({
            body: '10 points',
          }),
        );
      });

      it('signs off at once a task with no points and no proof, and the push asks nothing', async () => {
        const free = inProgress({ point_reward: null });
        mockTaskRepo.findById.mockResolvedValue(free);
        mockTaskRepo.updateIfMatches.mockImplementation(
          (_id, _ch, _match, patch) => Promise.resolve({ ...free, ...patch }),
        );
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);

        const result = await markDone();

        const patch = mockTaskRepo.updateIfMatches.mock.calls[0][3];
        expect(patch.points_awarded).toBe(true);
        expect(patch.confirmed_at).toBe(patch.completed_at);
        expect(result.points_awarded).toBe(true);
        const push = mockNotificationService.notifyUser.mock.calls[0][2];
        expect(push.title).toBe('A member finished: Test Task');
        expect(push.body).toBe('Done');
      });

      it('compare-and-sets on the status, points and proof kind it judged', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ point_reward: null, proof_kind: 'link' }),
        );
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.COMPLETED,
        });
        await markDone({ proof_link: 'https://example.com/x' });
        expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          {
            status: TaskStatus.IN_PROGRESS,
            point_reward: null,
            proof_kind: 'link',
          },
          expect.objectContaining({ status: TaskStatus.COMPLETED }),
        );
        expect(mockTaskRepo.update).not.toHaveBeenCalled();
      });

      it('a lost compare-and-set refuses with 400 and drops the proof rows it inserted', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({ proof_kind: 'photo' }),
        );
        uploaded(PROOF);
        const proofRow = photo('ph-2', 'proof', PROOF);
        mockTaskRepo.createPhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.deletePhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.updateIfMatches.mockResolvedValue(null);

        await expect(markDone({ proof_photo_paths: [PROOF] })).rejects.toThrow(
          'This task changed while you were marking it done',
        );
        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-2'],
        );
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [PROOF]);
        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      });

      it('takes a sent-back Link task back with only a new link', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({
            proof_kind: 'link',
            sent_back_at: '2026-02-27T00:00:00.000Z',
            sent_back_reason: 'Wrong doc',
          }),
        );
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.COMPLETED,
        });
        await markDone({ proof_link: 'https://docs.example.com/right' });
        expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.anything(),
          expect.objectContaining({
            proof_link: 'https://docs.example.com/right',
            completion_note: null,
          }),
        );
      });

      it('takes a sent-back Photo task back with only new photos', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          inProgress({
            proof_kind: 'photo',
            sent_back_at: '2026-02-27T00:00:00.000Z',
            sent_back_reason: 'Blurry',
          }),
        );
        uploaded(PROOF);
        mockTaskRepo.createPhotos.mockResolvedValue([
          photo('ph-2', 'proof', PROOF),
        ]);
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.COMPLETED,
        });
        await markDone({ proof_photo_paths: [PROOF] });
        expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.anything(),
          expect.objectContaining({
            status: TaskStatus.COMPLETED,
            proof_link: null,
            completion_note: null,
          }),
        );
      });
    });

    describe('reopening a completion', () => {
      const done = (overrides: Partial<Task> = {}): Task => ({
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
        ...overrides,
      });

      it('take-back reopens only the completion it read and deletes only its proof rows', async () => {
        mockTaskRepo.findById.mockResolvedValue(done());
        const ref = photo('ph-1', 'reference', REF);
        const proofRow = photo('ph-2', 'proof', PROOF);
        mockTaskRepo.findPhotos.mockResolvedValue([ref, proofRow]);
        mockTaskRepo.deletePhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.reopenCompletion.mockResolvedValue(
          inProgress({ completed_at: null }),
        );

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.IN_PROGRESS,
        );

        expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          {
            expectedCompletedAt: '2026-02-26T18:30:00.000Z',
            pointsAwarded: false,
          },
        );
        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-2'],
        );
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [PROOF]);
      });

      it('take-back reopens a task that needed no sign-off, though it reads confirmed', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          done({
            point_reward: null,
            confirmed_at: '2026-02-26T18:30:00.000Z',
            points_awarded: true,
          }),
        );
        mockTaskRepo.reopenCompletion.mockResolvedValue(
          inProgress({ point_reward: null }),
        );

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.IN_PROGRESS,
        );

        expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.objectContaining({ pointsAwarded: true }),
        );
      });

      it('take-back still refuses a task whose points were paid', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          done({ points_awarded: true, confirmed_at: '2026-02-27T00:00:00Z' }),
        );
        await expect(
          taskCompletions.updateStatus(
            'task-1',
            'ch-1',
            'user-1',
            false,
            TaskStatus.IN_PROGRESS,
          ),
        ).rejects.toThrow('stays done');
        expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
      });

      it('a send-back deletes the proof it read', async () => {
        mockTaskRepo.findById.mockResolvedValue(done());
        const proofRow = photo('ph-2', 'proof', PROOF);
        mockTaskRepo.findPhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.deletePhotos.mockResolvedValue([proofRow]);
        mockTaskRepo.reopenCompletion.mockResolvedValue(inProgress());

        await taskCompletions.rejectCompletion(
          'task-1',
          'ch-1',
          'Redo it',
          ADMIN,
        );

        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-2'],
        );
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [PROOF]);
      });

      it('a lost compare-and-set deletes nothing', async () => {
        mockTaskRepo.findById.mockResolvedValue(done());
        mockTaskRepo.findPhotos.mockResolvedValue([
          photo('ph-2', 'proof', PROOF),
        ]);
        mockTaskRepo.reopenCompletion.mockResolvedValue(null);

        await expect(
          taskCompletions.rejectCompletion('task-1', 'ch-1', 'Redo it', ADMIN),
        ).rejects.toThrow(BadRequestException);
        expect(mockTaskRepo.deletePhotos).not.toHaveBeenCalled();
        expect(mockStorage.deleteFiles).not.toHaveBeenCalled();
      });

      describe('an officer-confirmed task with no points (confirmed after it was done)', () => {
        const officerConfirmed = done({
          point_reward: null,
          points_awarded: true,
          confirmed_at: '2026-02-27T09:00:00.000Z',
        });

        it('take-back refuses it', async () => {
          mockTaskRepo.findById.mockResolvedValue(officerConfirmed);
          await expect(
            taskCompletions.updateStatus(
              'task-1',
              'ch-1',
              'user-1',
              false,
              TaskStatus.IN_PROGRESS,
            ),
          ).rejects.toThrow('stays done');
          expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
        });

        it('send-back refuses it', async () => {
          mockTaskRepo.findById.mockResolvedValue(officerConfirmed);
          await expect(
            taskCompletions.rejectCompletion(
              'task-1',
              'ch-1',
              'Redo it',
              ADMIN,
            ),
          ).rejects.toThrow('already been confirmed');
          expect(mockTaskRepo.reopenCompletion).not.toHaveBeenCalled();
        });
      });

      it('send-back reopens a task signed off automatically (same instant, other offset)', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          done({
            point_reward: null,
            points_awarded: true,
            completed_at: '2026-02-26T18:30:00.000Z',
            confirmed_at: '2026-02-26T18:30:00+00:00',
          }),
        );
        mockTaskRepo.reopenCompletion.mockResolvedValue(inProgress());

        await taskCompletions.rejectCompletion(
          'task-1',
          'ch-1',
          'Redo it',
          ADMIN,
        );

        expect(mockTaskRepo.reopenCompletion).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.objectContaining({ pointsAwarded: true }),
        );
      });

      it('confirm refuses a task that needs no sign-off', async () => {
        mockTaskRepo.findById.mockResolvedValue(
          done({
            point_reward: null,
            confirmed_at: '2026-02-26T18:30:00.000Z',
            points_awarded: true,
          }),
        );
        await expect(
          taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1'),
        ).rejects.toThrow("doesn't need an officer to confirm it");
        expect(mockTaskRepo.confirmCompletionAtomic).not.toHaveBeenCalled();
      });
    });
  });

  describe('asking for more time and fixed deadlines (#6096)', () => {
    it('closes the waiting request when the task is marked done', async () => {
      const inProgress: Task = { ...baseTask, status: TaskStatus.IN_PROGRESS };
      mockTaskRepo.findById.mockResolvedValue(inProgress);
      mockTaskRepo.updateIfMatches.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      });

      await taskCompletions.updateStatus(
        'task-1',
        'ch-1',
        baseTask.assignee_id,
        false,
        TaskStatus.COMPLETED,
      );

      expect(mockExtensionRepo.withdrawPending).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
      );
    });
  });
});
