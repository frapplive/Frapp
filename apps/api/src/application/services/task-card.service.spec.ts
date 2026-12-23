import type { User } from '#domain/entities/user.entity';
import {
  baseTask,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskCardService', () => {
  let mockUserRepo: TaskServices['mockUserRepo'];
  let mockChatService: TaskServices['mockChatService'];
  let taskCards: TaskServices['taskCards'];

  beforeEach(async () => {
    ({ mockUserRepo, mockChatService, taskCards } = await taskServices());
  });

  describe('shareToChat (#5772)', () => {
    it("posts the task's own card: its creator as assigner, its live status, sent as the linker", async () => {
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'admin-1', display_name: 'Admin Alice' } as User,
        { id: 'user-1', display_name: 'Member Bob' } as User,
      ]);

      await taskCards.shareToChat(
        { ...baseTask, status: 'COMPLETED' } as never,
        {
          chapter_id: 'ch-1',
          channel_id: 'channel-1',
          sender_id: 'user-9',
          client_message_id: 'cmid-9',
        },
      );

      expect(mockChatService.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel_id: 'channel-1',
          sender_id: 'user-9',
          kind: 'task',
          system_originated: true,
          client_message_id: 'cmid-9',
          content: `"${baseTask.title}" for Member Bob (due ${baseTask.due_date})`,
          payload: expect.objectContaining({
            task_id: baseTask.id,
            assigner_user_id: baseTask.created_by,
            assigner_name: 'Admin Alice',
            assignee_name: 'Member Bob',
            status: 'COMPLETED',
            content_is_label: true,
          }),
        }),
      );
    });

    it('sends the linker’s note as the text, with content_is_label false (#8187)', async () => {
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'admin-1', display_name: 'Admin Alice' } as User,
        { id: 'user-1', display_name: 'Member Bob' } as User,
      ]);
      const picks = [{ user_id: 'user-1', label: 'Member Bob' }];

      await taskCards.shareToChat(baseTask as never, {
        chapter_id: 'ch-1',
        channel_id: 'channel-1',
        sender_id: 'user-9',
        client_message_id: 'cmid-9',
        content: 'Still open, @Member Bob?',
        mention_picks: picks,
      });

      expect(mockChatService.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: 'Still open, @Member Bob?',
          mention_picks: picks,
          client_message_id: 'cmid-9',
          payload: expect.objectContaining({ content_is_label: false }),
        }),
      );
    });
  });
});
