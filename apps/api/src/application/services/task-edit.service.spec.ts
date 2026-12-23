import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { TASK_REPEAT_NEEDS_DUE_DATE } from '@repo/validation';
import { Task, TaskStatus } from '#domain/entities/task.entity';
import {
  noDetails,
  baseTask,
  baseMember,
  REF,
  PROOF,
  photo,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskEditService', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let mockExtensionRepo: TaskServices['mockExtensionRepo'];
  let mockStorage: TaskServices['mockStorage'];
  let taskReads: TaskServices['taskReads'];
  let taskEdits: TaskServices['taskEdits'];

  beforeEach(async () => {
    ({
      mockTaskRepo,
      mockMemberRepo,
      mockNotificationService,
      mockExtensionRepo,
      mockStorage,
      taskReads,
      taskEdits,
    } = await taskServices());
  });

  describe('update (#4296)', () => {
    it('changes only what differs and keeps the reminders when the due date stays', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...baseTask, ...patch }),
      );

      const result = await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        title: '  Book the venue ',
        description: 'Test description',
        due_date: '2099-03-15',
        point_reward: 25,
      });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { title: 'Book the venue', point_reward: 25 },
      );
      expect(mockTaskRepo.releaseReminderClaims).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        title: 'Book the venue',
        point_reward: 25,
        stored_status: TaskStatus.TODO,
        subtasks: [],
      });
    });

    it('re-arms the reminders when a timed task moves within its day', async () => {
      const timed = {
        ...baseTask,
        due_at: '2099-03-15T21:00:00.000Z',
      };
      mockTaskRepo.findById.mockResolvedValue(timed);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...timed, ...patch }),
      );

      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        due_date: '2099-03-15',
        due_at: '2099-03-15T23:00:00-00:00',
      });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { due_at: '2099-03-15T23:00:00.000Z' },
      );
      expect(mockTaskRepo.releaseReminderClaims).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
      );
    });

    it('takes a time off with due_at null', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        due_at: '2099-03-15T21:00:00.000Z',
      });
      mockTaskRepo.updateUnconfirmed.mockResolvedValue(baseTask);

      await taskEdits.update('task-1', 'ch-1', 'admin-1', { due_at: null });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { due_at: null },
      );
    });

    it('takes the due date off with null, and its time with it (#5761)', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        due_at: '2099-03-15T21:00:00.000Z',
      });
      mockTaskRepo.updateUnconfirmed.mockResolvedValue({
        ...baseTask,
        due_date: null,
      });

      await taskEdits.update('task-1', 'ch-1', 'admin-1', { due_date: null });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { due_date: null, due_at: null },
      );
      expect(mockTaskRepo.releaseReminderClaims).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
      );
    });

    it('gives an undated task a due date (#5761)', async () => {
      mockTaskRepo.findById.mockResolvedValue({ ...baseTask, due_date: null });
      mockTaskRepo.updateUnconfirmed.mockResolvedValue(baseTask);

      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        due_date: '2099-04-01',
      });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { due_date: '2099-04-01' },
      );
    });

    it('keeps a repeating copy on its day: null is refused (#5761)', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        series_id: 'series-1',
        occurrence_date: '2099-03-15',
      });

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', { due_date: null }),
      ).rejects.toThrow(TASK_REPEAT_NEEDS_DUE_DATE);
      expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();
    });

    it('refuses a time that does not fall on the due date', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', {
          due_date: '2099-03-15',
          due_at: '2099-03-20T17:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();
    });

    it('starts a reassigned task over and tells the new assignee', async () => {
      const waiting = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2099-03-14T12:00:00.000Z',
        sent_back_at: '2099-03-13T12:00:00.000Z',
      };
      mockTaskRepo.findById.mockResolvedValue(waiting);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...waiting, ...patch }),
      );

      const result = await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        assignee_id: 'user-2',
      });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        {
          assignee_id: 'user-2',
          status: TaskStatus.TODO,
          completed_at: null,
          completed_by: null,
          sent_back_at: null,
          sent_back_reason: null,
          proof_link: null,
          completion_note: null,
        },
      );
      // The completion it held is gone from Activity (#5732).
      expect(
        mockNotificationService.retractTaskCompletion,
      ).toHaveBeenCalledWith('ch-1', 'task-1');
      expect(mockTaskRepo.releaseReminderClaims).toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-2',
        'ch-1',
        expect.objectContaining({ title: 'Test Task' }),
      );
      expect(result.status).toBe(TaskStatus.TODO);
    });

    it('sends no push when the officer reassigns the task to themselves (#1340)', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...baseTask, ...patch }),
      );

      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        assignee_id: 'admin-1',
      });

      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('refuses an assignee outside the chapter', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', {
          assignee_id: 'stranger',
        }),
      ).rejects.toThrow('Assignee must be a member of the chapter');
    });

    it('refuses a blank title', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', { title: '   ' }),
      ).rejects.toThrow('A task needs a title');
    });

    it('refuses a confirmed task', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        status: TaskStatus.COMPLETED,
        points_awarded: true,
      });

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', { title: 'New' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();
    });

    it('refuses when a confirm lands between the read and the write', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.updateUnconfirmed.mockResolvedValue(null);

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', { title: 'New' }),
      ).rejects.toThrow('confirmed while you were editing');
    });

    it('404s a missing task', async () => {
      mockTaskRepo.findById.mockResolvedValue(null);

      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', { title: 'New' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('keeps the edit when releasing the reminders fails', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...baseTask, ...patch }),
      );
      mockTaskRepo.releaseReminderClaims.mockRejectedValue(new Error('down'));
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);

      const result = await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        due_date: '2099-03-20',
      });

      expect(result.due_date).toBe('2099-03-20');
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'task-edit-release-reminders' }),
      );
      report.mockRestore();
    });
  });

  describe('delete', () => {
    it('should delete task', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.delete.mockResolvedValue();

      await taskEdits.delete('task-1', 'ch-1');

      expect(mockTaskRepo.findById).toHaveBeenCalledWith('task-1', 'ch-1');
      expect(mockTaskRepo.delete).toHaveBeenCalledWith('task-1', 'ch-1');
    });

    it('should throw NotFoundException when task not found', async () => {
      mockTaskRepo.findById.mockResolvedValue(null);

      await expect(taskEdits.delete('task-1', 'ch-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockTaskRepo.delete).not.toHaveBeenCalled();
    });
  });

  describe('subtasks (#4003)', () => {
    const subtask = {
      id: 'sub-1',
      task_id: 'task-1',
      chapter_id: 'ch-1',
      title: 'Mop the floor',
      position: 0,
      done_at: null,
      created_at: '2026-02-26T00:00:00.000Z',
    };

    it('lists each task with its own subtasks', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        baseTask,
        { ...baseTask, id: 'task-2' },
      ]);
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({ subtasks: [subtask] }),
      );

      const result = await taskReads.list('ch-1', 'admin-1', true);

      expect(mockTaskRepo.readTaskDetails).toHaveBeenCalledWith('ch-1', [
        'task-1',
        'task-2',
      ]);
      expect(result.map((task) => task.subtasks)).toEqual([[subtask], []]);
    });

    it('lets the assignee check one off', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.setSubtaskDone.mockResolvedValue({
        ...subtask,
        done_at: 'now',
      });

      await taskEdits.setSubtaskDone(
        'task-1',
        'sub-1',
        'ch-1',
        'user-1',
        false,
        true,
      );

      expect(mockTaskRepo.setSubtaskDone).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
        'sub-1',
        expect.any(String),
      );
    });

    it('refuses anyone else without tasks:manage', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      await expect(
        taskEdits.setSubtaskDone(
          'task-1',
          'sub-1',
          'ch-1',
          'user-9',
          false,
          true,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockTaskRepo.setSubtaskDone).not.toHaveBeenCalled();
    });

    it('keeps a confirmed task closed', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        points_awarded: true,
      });
      await expect(
        taskEdits.setSubtaskDone(
          'task-1',
          'sub-1',
          'ch-1',
          'user-1',
          false,
          false,
        ),
      ).rejects.toThrow('This task is already confirmed');
    });

    it('adds one at the end, up to the limit', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.findSubtasks.mockResolvedValue([
        subtask,
        { ...subtask, id: 'sub-2', position: 3 },
      ]);
      mockTaskRepo.createSubtasks.mockResolvedValue([subtask]);

      await taskEdits.addSubtask('task-1', 'ch-1', 'Take out the trash');

      expect(mockTaskRepo.createSubtasks).toHaveBeenCalledWith([
        expect.objectContaining({ title: 'Take out the trash', position: 4 }),
      ]);

      mockTaskRepo.findSubtasks.mockResolvedValue(
        Array.from({ length: 20 }, (_, i) => ({ ...subtask, id: `s${i}` })),
      );
      await expect(
        taskEdits.addSubtask('task-1', 'ch-1', 'One more'),
      ).rejects.toThrow('up to 20 subtasks');
    });

    it('removes one, and refuses once the task is confirmed (#7914)', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.deleteSubtask.mockResolvedValue(true);
      await taskEdits.deleteSubtask('task-1', 'sub-1', 'ch-1');
      expect(mockTaskRepo.deleteSubtask).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
        'sub-1',
      );

      mockTaskRepo.deleteSubtask.mockClear();
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        points_awarded: true,
      });
      await expect(
        taskEdits.deleteSubtask('task-1', 'sub-1', 'ch-1'),
      ).rejects.toThrow('This task is already confirmed');
      expect(mockTaskRepo.deleteSubtask).not.toHaveBeenCalled();
    });
  });

  describe('photos and proof kinds (#4565, #4635)', () => {
    const uploaded = (...paths: string[]) =>
      mockStorage.listFiles.mockResolvedValue(paths);

    describe('edit', () => {
      const NEW = 'chapters/ch-1/tasks/admin-1/p3/new.jpg';

      it('adds new reference photos after the held ones and removes missing ones', async () => {
        // Saved before paths had a member folder (#6337): held, so kept.
        const KEEP = 'chapters/ch-1/tasks/p4/keep.jpg';
        const keep = photo('ph-1', 'reference', KEEP, 0);
        const gone = photo('ph-3', 'reference', REF, 1);
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.findPhotos.mockResolvedValue([keep, gone]);
        mockTaskRepo.deletePhotos.mockResolvedValue([gone]);
        // Only the new path is uploaded: a held one is not re-checked.
        uploaded(NEW);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue(baseTask);

        await taskEdits.update('task-1', 'ch-1', 'admin-1', {
          reference_photo_paths: [KEEP, NEW],
        });

        // A photos-only edit still goes through the compare-and-set.
        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          { title: baseTask.title },
        );
        expect(mockTaskRepo.isPhotoPathInUse).toHaveBeenCalledTimes(1);
        expect(mockTaskRepo.isPhotoPathInUse).toHaveBeenCalledWith('ch-1', NEW);
        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([
          expect.objectContaining({
            kind: 'reference',
            storage_path: NEW,
            position: 2,
            created_by: 'admin-1',
          }),
        ]);
        expect(
          mockTaskRepo.updateUnconfirmed.mock.invocationCallOrder[0],
        ).toBeLessThan(mockTaskRepo.createPhotos.mock.invocationCallOrder[0]);
        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-3'],
        );
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [REF]);
      });

      it("refuses to add another member's uploaded, unsaved photo (#6337)", async () => {
        const theirs = 'chapters/ch-1/tasks/user-2/p9/theirs.jpg';
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.findPhotos.mockResolvedValue([]);
        uploaded(theirs);
        await expect(
          taskEdits.update('task-1', 'ch-1', 'admin-1', {
            reference_photo_paths: [theirs],
          }),
        ).rejects.toThrow('must be a photo you uploaded in this chapter');
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
      });

      it("checks a new photo against the editor's folder, not the creator's", async () => {
        const mine = 'chapters/ch-1/tasks/admin-2/p7/mine.jpg';
        mockTaskRepo.findById.mockResolvedValue(baseTask); // created by admin-1
        mockTaskRepo.findPhotos.mockResolvedValue([]);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue(baseTask);
        uploaded(mine, NEW);
        await taskEdits.update('task-1', 'ch-1', 'admin-2', {
          reference_photo_paths: [mine],
        });
        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: mine }),
        ]);
        // The creator's uploaded, unsaved photo is not the editor's.
        await expect(
          taskEdits.update('task-1', 'ch-1', 'admin-2', {
            reference_photo_paths: [NEW],
          }),
        ).rejects.toThrow('must be a photo you uploaded in this chapter');
      });

      it("keeps a held photo another officer uploaded, untouched by the caller's folder check", async () => {
        const theirs = 'chapters/ch-1/tasks/admin-2/p8/theirs.jpg';
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.findPhotos.mockResolvedValue([
          photo('ph-1', 'reference', theirs),
        ]);
        uploaded(NEW);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue(baseTask);
        await taskEdits.update('task-1', 'ch-1', 'admin-1', {
          reference_photo_paths: [theirs, NEW],
        });
        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([
          expect.objectContaining({ storage_path: NEW, position: 1 }),
        ]);
        expect(mockTaskRepo.deletePhotos).not.toHaveBeenCalled();
      });

      it('removes every reference photo with []', async () => {
        const held = photo('ph-1', 'reference', REF);
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.findPhotos.mockResolvedValue([held]);
        mockTaskRepo.deletePhotos.mockResolvedValue([held]);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue(baseTask);

        await taskEdits.update('task-1', 'ch-1', 'admin-1', {
          reference_photo_paths: [],
        });

        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-1'],
        );
      });

      it('writes nothing when the reference set is unchanged', async () => {
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.findPhotos.mockResolvedValue([
          photo('ph-1', 'reference', REF),
        ]);
        await taskEdits.update('task-1', 'ch-1', 'admin-1', {
          reference_photo_paths: [REF],
        });
        expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();
        expect(mockTaskRepo.deletePhotos).not.toHaveBeenCalled();
      });

      it('changes the proof kind', async () => {
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue({
          ...baseTask,
          proof_kind: 'link',
        });
        await taskEdits.update('task-1', 'ch-1', 'admin-1', {
          proof_kind: 'link',
        });
        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          { proof_kind: 'link' },
        );
      });

      it('reads no photos for an edit without photos or a new assignee', async () => {
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue({
          ...baseTask,
          title: 'New',
        });
        await taskEdits.update('task-1', 'ch-1', 'admin-1', { title: 'New' });
        expect(mockTaskRepo.findPhotos).not.toHaveBeenCalled();
        // The one read is the response's own, after the write.
        expect(mockTaskRepo.readTaskDetails).toHaveBeenCalledTimes(1);
        expect(
          mockTaskRepo.updateUnconfirmed.mock.invocationCallOrder[0],
        ).toBeLessThan(
          mockTaskRepo.readTaskDetails.mock.invocationCallOrder[0],
        );
      });

      describe('a completion waiting on sign-off', () => {
        const waiting: Task = {
          ...baseTask,
          status: TaskStatus.COMPLETED,
          completed_at: '2026-02-26T18:30:00.000Z',
        };

        it('signs it off, stamped with its completion time, when an edit zeroes its points', async () => {
          mockTaskRepo.findById.mockResolvedValue(waiting);
          mockTaskRepo.updateUnconfirmed.mockResolvedValue(waiting);
          await taskEdits.update('task-1', 'ch-1', 'admin-1', {
            point_reward: 0,
          });
          expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
            'task-1',
            'ch-1',
            {
              point_reward: null,
              confirmed_at: '2026-02-26T18:30:00.000Z',
              completed_at: '2026-02-26T18:30:00.000Z',
              points_awarded: true,
            },
          );
        });

        it('signs it off when an edit drops the last proof it needed', async () => {
          mockTaskRepo.findById.mockResolvedValue({
            ...waiting,
            point_reward: null,
            proof_kind: 'link',
          });
          mockTaskRepo.updateUnconfirmed.mockResolvedValue(waiting);
          await taskEdits.update('task-1', 'ch-1', 'admin-1', {
            proof_kind: 'none',
          });
          expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
            'task-1',
            'ch-1',
            expect.objectContaining({
              proof_kind: 'none',
              points_awarded: true,
            }),
          );
        });

        it('leaves it waiting when the edit still leaves something to check', async () => {
          mockTaskRepo.findById.mockResolvedValue({
            ...waiting,
            proof_kind: 'photo',
          });
          mockTaskRepo.updateUnconfirmed.mockResolvedValue(waiting);
          await taskEdits.update('task-1', 'ch-1', 'admin-1', {
            point_reward: 0,
          });
          const patch = mockTaskRepo.updateUnconfirmed.mock.calls[0][2];
          expect(patch).toEqual({ point_reward: null });
        });

        it('leaves it waiting when the edit touches neither points nor proof', async () => {
          mockTaskRepo.findById.mockResolvedValue({
            ...waiting,
            point_reward: null,
          });
          mockTaskRepo.updateUnconfirmed.mockResolvedValue(waiting);
          await taskEdits.update('task-1', 'ch-1', 'admin-1', { title: 'New' });
          expect(mockTaskRepo.updateUnconfirmed.mock.calls[0][2]).toEqual({
            title: 'New',
          });
        });

        it('hands it over instead of signing it off when it is also reassigned', async () => {
          mockTaskRepo.findById.mockResolvedValue(waiting);
          mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
          mockTaskRepo.updateUnconfirmed.mockResolvedValue(waiting);
          await taskEdits.update('task-1', 'ch-1', 'admin-1', {
            point_reward: 0,
            assignee_id: 'user-2',
          });
          const patch = mockTaskRepo.updateUnconfirmed.mock.calls[0][2];
          expect(patch).toMatchObject({
            status: TaskStatus.TODO,
            completed_at: null,
          });
          expect(patch).not.toHaveProperty('confirmed_at');
          expect(patch).not.toHaveProperty('points_awarded');
        });
      });

      it('a hand-over drops the proof rows and clears the reason, link and reply', async () => {
        const ref = photo('ph-1', 'reference', REF);
        const proofRow = photo('ph-2', 'proof', PROOF);
        mockTaskRepo.findById.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
          sent_back_at: '2026-02-27T00:00:00.000Z',
          sent_back_reason: 'Blurry',
          proof_link: 'https://example.com',
          completion_note: 'Done',
        });
        mockTaskRepo.findPhotos.mockResolvedValue([ref, proofRow]);
        mockTaskRepo.deletePhotos.mockResolvedValue([proofRow]);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.updateUnconfirmed.mockResolvedValue({
          ...baseTask,
          assignee_id: 'user-2',
        });

        await taskEdits.update('task-1', 'ch-1', 'admin-1', {
          assignee_id: 'user-2',
        });

        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.objectContaining({
            assignee_id: 'user-2',
            status: TaskStatus.TODO,
            completed_at: null,
            sent_back_at: null,
            sent_back_reason: null,
            proof_link: null,
            completion_note: null,
          }),
        );
        expect(mockTaskRepo.deletePhotos).toHaveBeenCalledWith(
          'ch-1',
          'task-1',
          ['ph-2'],
        );
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [PROOF]);
      });
    });

    it('delete releases every photo the task held, and a failed delete never fails it', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.findPhotos.mockResolvedValue([
        photo('ph-1', 'reference', REF),
        photo('ph-2', 'proof', PROOF),
      ]);
      mockStorage.deleteFiles.mockRejectedValue(new Error('storage down'));
      await expect(taskEdits.delete('task-1', 'ch-1')).resolves.toBeUndefined();
      expect(mockTaskRepo.delete).toHaveBeenCalled();
      expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [
        REF,
        PROOF,
      ]);
    });
  });

  describe('asking for more time and fixed deadlines (#6096)', () => {
    it('fixes a deadline on an edit and closes the request waiting on it', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...baseTask, ...patch }),
      );

      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        fixed_deadline: true,
      });

      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { fixed_deadline: true },
      );
      expect(mockExtensionRepo.withdrawPending).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
      );
    });

    it('closes the waiting request when an officer moves the due', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...baseTask, ...patch }),
      );

      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        due_date: '2099-03-20',
      });

      expect(mockExtensionRepo.withdrawPending).toHaveBeenCalledWith(
        'ch-1',
        'task-1',
      );
    });
  });
});
