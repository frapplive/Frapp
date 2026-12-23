import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import { Task, TaskStatus } from '#domain/entities/task.entity';
import type { Member } from '#domain/entities/member.entity';
import { userFixture } from '#test/helpers/entity-fixtures';
import {
  baseTask,
  baseMember,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskNoticeService', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockUserRepo: TaskServices['mockUserRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let taskCompletions: TaskServices['taskCompletions'];
  let taskCreates: TaskServices['taskCreates'];

  beforeEach(async () => {
    ({
      mockTaskRepo,
      mockMemberRepo,
      mockUserRepo,
      mockNotificationService,
      taskCompletions,
      taskCreates,
    } = await taskServices());
  });

  describe('notifications', () => {
    it('should notify assignee when task is created', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      mockUserRepo.findByIds.mockResolvedValue([
        userFixture({ id: 'admin-1', display_name: 'Paul Carlson' }),
      ]);

      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        point_reward: 10,
      });

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          title: 'Test Task',
          body: 'New task from Paul Carlson · due Sunday, March 15, 2099 · 10 points',
          priority: 'NORMAL',
          category: 'tasks',
        }),
      );
    });

    it('does not push a task someone assigns to themselves', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue({
        ...baseTask,
        assignee_id: 'admin-1',
      });

      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'admin-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });

      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('should notify assignee when task completion is confirmed', async () => {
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

      mockUserRepo.findByIds.mockResolvedValue([
        userFixture({ id: 'admin-1', display_name: 'Paul Carlson' }),
      ]);

      await taskCompletions.confirmCompletion('task-1', 'ch-1', 'admin-1');

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          title: 'Paul Carlson confirmed: Test Task',
          body: '+10 points',
          priority: 'NORMAL',
          category: 'tasks',
        }),
      );
    });

    // #358: the creator is notified so a completed task doesn't strand
    // waiting for a manual board check — mirrors the OVERDUE sweep's
    // "notify the creator, not every tasks:manage holder" rule.
    describe('task completion (#358)', () => {
      const creatorMember: Member = {
        ...baseMember,
        id: 'member-admin',
        user_id: 'admin-1',
      };
      const completed: Task = {
        ...baseTask,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      };

      it("notifies the task's creator when the assignee marks it completed", async () => {
        mockTaskRepo.findById.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
        });
        mockTaskRepo.updateIfMatches.mockResolvedValue(completed);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(creatorMember);

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1', // the assignee
          false,
          TaskStatus.COMPLETED,
        );

        expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
          'admin-1', // task.created_by
          'ch-1',
        );
        expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
          'admin-1',
          'ch-1',
          expect.objectContaining({
            title: 'A member submitted: Test Task',
            body: '10 points',
            priority: 'NORMAL',
            category: 'tasks',
            threadId: 'tasks:review',
            data: {
              target: { screen: 'tasks', taskId: 'task-1', view: 'review' },
            },
          }),
        );
      });

      it("notifies the creator when an admin marks a task completed on the assignee's behalf", async () => {
        mockTaskRepo.findById.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
        });
        mockTaskRepo.updateIfMatches.mockResolvedValue(completed);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(creatorMember);

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'other-admin', // a different tasks:manage holder, not the creator
          true,
          TaskStatus.COMPLETED,
        );

        expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
          'admin-1',
          'ch-1',
          expect.objectContaining({ title: 'A member submitted: Test Task' }),
        );
      });

      it('does not notify when the creator is the one who completed their own task', async () => {
        const selfAssigned: Task = {
          ...baseTask,
          assignee_id: 'admin-1',
          created_by: 'admin-1',
          status: TaskStatus.IN_PROGRESS,
        };
        mockTaskRepo.findById.mockResolvedValue(selfAssigned);
        mockTaskRepo.updateIfMatches.mockResolvedValue({
          ...selfAssigned,
          status: TaskStatus.COMPLETED,
        });

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'admin-1',
          false,
          TaskStatus.COMPLETED,
        );

        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      });

      it('does not notify a creator who has since left the chapter', async () => {
        mockTaskRepo.findById.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
        });
        mockTaskRepo.updateIfMatches.mockResolvedValue(completed);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.COMPLETED,
        );

        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      });

      it('does not notify for a transition other than COMPLETED', async () => {
        mockTaskRepo.findById.mockResolvedValue(baseTask);
        mockTaskRepo.update.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
        });

        await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.IN_PROGRESS,
        );

        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      });

      it('returns the completed task even when the notification provider fails (best-effort)', async () => {
        mockTaskRepo.findById.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
        });
        mockTaskRepo.updateIfMatches.mockResolvedValue(completed);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(creatorMember);
        mockNotificationService.notifyUser.mockRejectedValueOnce(
          new Error('push provider down'),
        );
        const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

        const result = await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.COMPLETED,
        );

        expect(result.status).toBe(TaskStatus.COMPLETED);
        // Reported, not only logged (#4096).
        expect(reported).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ level: 'warning', site: 'task-notify' }),
        );
        reported.mockRestore();
        expect(mockTaskRepo.updateIfMatches).toHaveBeenCalledWith(
          'task-1',
          'ch-1',
          expect.anything(),
          expect.objectContaining({ status: TaskStatus.COMPLETED }),
        );
      });

      it('returns the completed task even when the creator-membership lookup itself throws', async () => {
        mockTaskRepo.findById.mockResolvedValue({
          ...baseTask,
          status: TaskStatus.IN_PROGRESS,
        });
        mockTaskRepo.updateIfMatches.mockResolvedValue(completed);
        mockMemberRepo.findByUserAndChapter.mockRejectedValueOnce(
          new Error('connection pool exhausted'),
        );

        const result = await taskCompletions.updateStatus(
          'task-1',
          'ch-1',
          'user-1',
          false,
          TaskStatus.COMPLETED,
        );

        expect(result.status).toBe(TaskStatus.COMPLETED);
        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      });
    });
  });
});
