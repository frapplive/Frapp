import { BadRequestException, ConflictException } from '@nestjs/common';
import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';
import { TASK_REPEAT_NEEDS_DUE_DATE } from '@repo/validation';
import { TaskStatus } from '#domain/entities/task.entity';
import type { User } from '#domain/entities/user.entity';
import { userFixture } from '#test/helpers/entity-fixtures';
import {
  CLEAN_PHOTO,
  downloadsGeotaggedPhoto,
} from '#test/helpers/geotagged-photo.fixture';
import type { CreateTaskInput } from './task-inputs';
import {
  noDetails,
  baseTask,
  baseMember,
  REF,
  photo,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskCreateService', () => {
  let linkRepos: TaskServices['linkRepos'];
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockUserRepo: TaskServices['mockUserRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let mockChatService: TaskServices['mockChatService'];
  let mockStorage: TaskServices['mockStorage'];
  let taskReads: TaskServices['taskReads'];
  let taskEdits: TaskServices['taskEdits'];
  let taskCreates: TaskServices['taskCreates'];

  beforeEach(async () => {
    ({
      linkRepos,
      mockTaskRepo,
      mockMemberRepo,
      mockUserRepo,
      mockNotificationService,
      mockChatService,
      mockStorage,
      taskReads,
      taskEdits,
      taskCreates,
    } = await taskServices());
  });

  describe('repeating tasks (#5119)', () => {
    const RULE = 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;TZID=America/New_York';
    const create = (extra: Partial<CreateTaskInput> = {}) =>
      taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Kitchen duty',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2026-11-16',
        // 9 PM New York.
        due_at: '2026-11-17T02:00:00.000Z',
        subtasks: ['Wipe', 'Mop'],
        point_reward: 5,
        recurrence_rule: RULE,
        ...extra,
      });

    beforeEach(() => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.createSeries.mockResolvedValue({
        ...baseTask,
        series_id: 'series-1',
        occurrence_date: '2026-11-16',
      });
    });

    it('puts the idempotency key on the first copy through the series write (#3984)', async () => {
      const key = '11111111-1111-4111-8111-111111111111';
      await create({ client_message_id: key });

      expect(mockTaskRepo.createSeries).toHaveBeenCalledWith(
        expect.objectContaining({ client_message_id: key }),
      );
    });

    it('writes the series and its first copy, with its checklist, in one call', async () => {
      const result = await create();

      expect(mockTaskRepo.createSeries).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        created_by: 'admin-1',
        title: 'Kitchen duty',
        description: null,
        assignee_id: 'user-1',
        point_reward: 5,
        proof_kind: 'none',
        subtask_titles: ['Wipe', 'Mop'],
        due_time: '21:00:00',
        recurrence_rule: RULE,
        first_due_date: '2026-11-16',
        first_due_at: '2026-11-17T02:00:00.000Z',
        latest_due_at: '2026-11-17T02:00:00.000Z',
        next_due_date: '2026-11-23',
        attachments: [],
        fixed_deadline: false,
      });
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
      expect(mockTaskRepo.createSubtasks).not.toHaveBeenCalled();
      expect(result.series_id).toBe('series-1');
    });

    it('keeps an untimed series due by the end of the day in its zone', async () => {
      await create({ due_at: undefined });

      expect(mockTaskRepo.createSeries).toHaveBeenCalledWith(
        expect.objectContaining({
          due_time: null,
          first_due_at: null,
          latest_due_at: '2026-11-17T05:00:00.000Z',
        }),
      );
    });

    it('refuses an UNTIL that leaves no copy after the first, writing nothing', async () => {
      await expect(
        create({
          recurrence_rule:
            'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;UNTIL=20261120;TZID=America/New_York',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.createSeries).not.toHaveBeenCalled();
    });

    it('refuses a repeat with no due date, writing nothing (#5761)', async () => {
      await expect(
        create({ due_date: null, due_at: undefined }),
      ).rejects.toThrow(TASK_REPEAT_NEEDS_DUE_DATE);
      expect(mockTaskRepo.createSeries).not.toHaveBeenCalled();
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('makes a plain task for a null rule', async () => {
      mockTaskRepo.create.mockResolvedValue(baseTask);

      await create({ recurrence_rule: null });

      expect(mockTaskRepo.create).toHaveBeenCalled();
      expect(mockTaskRepo.createSeries).not.toHaveBeenCalled();
    });

    it('refuses a rule it cannot read, writing nothing', async () => {
      await expect(create({ recurrence_rule: 'WEEKLY' })).rejects.toThrow(
        BadRequestException,
      );
      expect(mockTaskRepo.createSeries).not.toHaveBeenCalled();
    });

    it('says how a copy repeats on reads', async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        series_id: 'series-1',
      });
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({
          series: [
            {
              id: 'series-1',
              recurrence_rule: RULE,
              next_due_date: '2026-11-23',
              ended_at: null,
            } as never,
          ],
        }),
      );

      const task = await taskReads.findById('task-1', 'ch-1');

      expect(task.series).toEqual({
        recurrence_rule: RULE,
        next_due_date: '2026-11-23',
        ended: false,
      });
      expect(mockTaskRepo.findSeries).not.toHaveBeenCalled();
    });

    it('reads no series for tasks that do not repeat', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      const task = await taskReads.findById('task-1', 'ch-1');

      expect(task.series).toBeNull();
    });
  });

  describe('attachments (Frapp links)', () => {
    const DOC = '00000000-0000-4000-8000-0000000000d1';
    const MSG = '00000000-0000-4000-8000-0000000000a1';

    it("stores a task's links with ids only, its message on its own channel", async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Finish the rush schedule',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        attachments: [
          { id: 'a', kind: 'document', document_id: DOC, title: 'Bylaws' },
          {
            id: 'b',
            kind: 'message',
            channel_id: 'sent-by-the-client',
            message_id: MSG,
          },
          { id: 'c', kind: 'link', url: 'https://www.docs.google.com/x' },
        ],
      });
      expect(mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: [
            { id: 'a', kind: 'document', document_id: DOC },
            {
              id: 'b',
              kind: 'message',
              channel_id: `channel-of-${MSG}`,
              message_id: MSG,
            },
            {
              id: 'c',
              kind: 'link',
              url: 'https://www.docs.google.com/x',
              title: 'docs.google.com',
            },
          ],
        }),
      );
    });

    it("refuses a record that is not the chapter's, writing nothing", async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      linkRepos.missing.add(DOC);
      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Read the bylaws',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          attachments: [{ id: 'a', kind: 'document', document_id: DOC }],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('refuses a record newly attached from a module the chapter turned off', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      linkRepos.enabledModules.documents = false;
      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Read the bylaws',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          attachments: [{ id: 'a', kind: 'document', document_id: DOC }],
        }),
      ).rejects.toThrow('Chapter Files is off in this chapter');
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('keeps the first when the same record comes twice', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Read the bylaws',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        attachments: [
          { id: 'a', kind: 'event', event_id: DOC },
          { id: 'b', kind: 'event', event_id: DOC },
        ],
      });
      expect(mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: [{ id: 'a', kind: 'event', event_id: DOC }],
        }),
      );
    });

    it('keeps a record it already held, even once it is gone', async () => {
      const held = { id: 'a', kind: 'document' as const, document_id: DOC };
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        attachments: [held],
      });
      mockTaskRepo.updateUnconfirmed.mockImplementation((_id, _ch, patch) =>
        Promise.resolve({ ...baseTask, ...patch }),
      );
      linkRepos.missing.add(DOC);
      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        attachments: [
          held,
          { id: 'b', kind: 'link', url: 'https://a.example.com', title: 'A' },
        ],
      });
      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        {
          attachments: [
            held,
            { id: 'b', kind: 'link', url: 'https://a.example.com', title: 'A' },
          ],
        },
      );
      expect(linkRepos.documentRepo.findByIds).not.toHaveBeenCalled();
    });

    it('writes nothing when the list is unchanged', async () => {
      const held = {
        id: 'a',
        kind: 'link' as const,
        url: 'https://a.example.com',
        title: 'A',
      };
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        attachments: [held],
      });
      await taskEdits.update('task-1', 'ch-1', 'admin-1', {
        attachments: [held],
      });
      expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();
    });
  });

  describe('create with an idempotency key (#3984)', () => {
    const KEY = '11111111-1111-4111-8111-111111111111';
    const keyedInput: CreateTaskInput = {
      chapter_id: 'ch-1',
      title: 'Test Task',
      assignee_id: 'user-1',
      created_by: 'admin-1',
      due_date: '2099-03-15',
      client_message_id: KEY,
    };

    it('writes the key on the task it makes', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);

      await taskCreates.create(keyedInput);

      expect(mockTaskRepo.findByClientMessageId).toHaveBeenCalledWith(
        'ch-1',
        KEY,
      );
      expect(mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ client_message_id: KEY }),
      );
    });

    it('answers a repeat with the task it made, writing, telling and posting nothing', async () => {
      const made = { ...baseTask, client_message_id: KEY };
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.findByClientMessageId.mockResolvedValue(made);

      const result = await taskCreates.create({
        ...keyedInput,
        channel_id: 'channel-1',
      });

      // No `card_posted`: the repeat may name another channel than the first.
      expect(result).toEqual({ ...made, photos: [], followed_by_name: null });
      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
      expect(mockTaskRepo.createSeries).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('still refuses a malformed request whose key is already used', async () => {
      mockTaskRepo.findByClientMessageId.mockResolvedValue({
        ...baseTask,
        client_message_id: KEY,
      });

      await expect(
        taskCreates.create({ ...keyedInput, audience: 'everyone' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.findByClientMessageId).not.toHaveBeenCalled();
    });

    it('refuses a key on a task someone else made with a 409', async () => {
      mockTaskRepo.findByClientMessageId.mockResolvedValue({
        ...baseTask,
        created_by: 'someone-else',
        client_message_id: KEY,
      });

      await expect(taskCreates.create(keyedInput)).rejects.toThrow(
        ConflictException,
      );
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('answers the loser of a race for one key with the winner', async () => {
      const made = { ...baseTask, id: 'task-winner', client_message_id: KEY };
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.findByClientMessageId
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(made);
      mockTaskRepo.create.mockRejectedValue(
        new CreateKeyTakenError('tasks', 'ch-1', KEY),
      );

      const result = await taskCreates.create(keyedInput);

      expect(result.id).toBe('task-winner');
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('links a task suggested from minutes to them by id (#5562)', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Book the bus',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        meeting_id: 'meeting-1',
      });
      expect(mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ meeting_id: 'meeting-1' }),
      );
    });

    it('should create task successfully', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);

      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        description: 'Test description',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        point_reward: 10,
      });

      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
      );
      expect(mockTaskRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        title: 'Test Task',
        description: 'Test description',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        due_at: null,
        status: TaskStatus.TODO,
        point_reward: 10,
        points_awarded: false,
        proof_kind: 'none',
        completed_at: null,
        confirmed_at: null,
      });
      expect(result).toEqual({
        ...baseTask,
        photos: [],
        followed_by_name: null,
      });
    });

    describe('with no due date (#5761)', () => {
      const create = (extra: Partial<CreateTaskInput> = {}) =>
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Plan the formal',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          ...extra,
        });

      beforeEach(() => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue({ ...baseTask, due_date: null });
      });

      it('stores a task with the due date omitted as undated', async () => {
        await create();

        expect(mockTaskRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ due_date: null, due_at: null }),
        );
      });

      it('stores a task sent with a null due date as undated', async () => {
        await create({ due_date: null });

        expect(mockTaskRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ due_date: null, due_at: null }),
        );
      });

      it('refuses a due time with no day, writing nothing', async () => {
        await expect(
          create({ due_at: '2099-03-15T21:00:00.000Z' }),
        ).rejects.toThrow('A due time needs a due date');
        expect(mockTaskRepo.create).not.toHaveBeenCalled();
      });

      it('tells the assignee who it is from without naming a day', async () => {
        mockTaskRepo.create.mockResolvedValue({
          ...baseTask,
          due_date: null,
          point_reward: 10,
        });
        mockUserRepo.findByIds.mockResolvedValue([
          userFixture({ id: 'admin-1', display_name: 'Paul Carlson' }),
        ]);

        await create({ point_reward: 10 });

        expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
          'user-1',
          'ch-1',
          expect.objectContaining({
            body: 'New task from Paul Carlson · 10 points',
          }),
        );
      });
    });

    it('adds the subtasks in order after the task (#4003)', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);

      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Clean the kitchen',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        subtasks: [' Wipe the counters ', '', 'Mop the floor'],
      });

      expect(mockTaskRepo.createSubtasks).toHaveBeenCalledWith([
        {
          task_id: 'task-1',
          chapter_id: 'ch-1',
          title: 'Wipe the counters',
          position: 0,
        },
        {
          task_id: 'task-1',
          chapter_id: 'ch-1',
          title: 'Mop the floor',
          position: 1,
        },
      ]);
    });

    describe('with a due time (#4003)', () => {
      const create = (due_date: string, due_at: string) =>
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Take out the trash',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date,
          due_at,
        });

      it('stores the instant beside the day', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue({
          ...baseTask,
          due_at: '2099-03-16T02:00:00.000Z',
        });
        (mockNotificationService as any).timeZoneFor = jest
          .fn()
          .mockResolvedValue('America/New_York');

        // 9 PM Central on Mar 15 is 02:00Z on Mar 16: still "on" Mar 15.
        await create('2099-03-15', '2099-03-15T21:00:00-05:00');

        expect(mockTaskRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            due_date: '2099-03-15',
            due_at: '2099-03-16T02:00:00.000Z',
          }),
        );
        // The assignee reads the time in their own zone.
        const payload = mockNotificationService.notifyUser.mock.calls[0][2];
        expect(
          payload.personalize!({
            userId: 'user-1',
            timeZone: 'America/Chicago',
          }).body,
        ).toContain('due Sunday, March 15, 2099, 9 PM');
      });

      it('refuses an instant that is not on the due day', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        await expect(
          create('2099-03-15', '2099-03-18T12:00:00.000Z'),
        ).rejects.toThrow('due_at must fall on due_date');
        expect(mockTaskRepo.create).not.toHaveBeenCalled();
      });
    });

    it('should reject create when assignee is not a chapter member', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Test Task',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date: '2099-03-15',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Test Task',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date: '2099-03-15',
        }),
      ).rejects.toThrow('Assignee must be a member of the chapter');

      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('should reject invalid due_date', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);

      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Test Task',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date: 'invalid-date',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('posts a server-originated task card when channel + client_message_id are set', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      mockUserRepo.findByIds.mockResolvedValue([
        {
          id: 'admin-1',
          display_name: 'Admin Alice',
        } as User,
        {
          id: 'user-1',
          display_name: 'Member Bob',
        } as User,
      ]);

      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        point_reward: 10,
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      });

      expect(mockChatService.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          chapter_id: 'ch-1',
          channel_id: 'channel-1',
          sender_id: 'admin-1',
          kind: 'task',
          system_originated: true,
          client_message_id: 'cmid-1',
          payload: expect.objectContaining({
            task_id: 'task-1',
            title: 'Test Task',
            assigner_name: 'Admin Alice',
            assignee_name: 'Member Bob',
            status: 'TODO',
            point_reward: 10,
          }),
        }),
      );
    });

    it('names an unnamed assigner and assignee by id prefix on the card (#2765)', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'admin-1', display_name: '' } as User,
        { id: 'user-1', display_name: '  ' } as User,
      ]);

      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        point_reward: 10,
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      });

      expect(mockChatService.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            assigner_name: 'Member admin-',
            assignee_name: 'Member user-1',
          }),
        }),
      );
    });

    it('does not post a card for a dashboard create (no channel)', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);

      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });

      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
    });

    it('returns the created task even if the card post fails (best-effort)', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue(baseTask);
      mockChatService.sendMessage.mockRejectedValue(new Error('chat down'));

      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      });

      expect(result).toEqual({
        ...baseTask,
        photos: [],
        followed_by_name: null,
        card_posted: false,
      });
    });

    // #1717: the client renders an optimistic `loading` placeholder keyed on
    // `client_message_id` and waits for the Realtime echo of the card to
    // reconcile it. A failed post means no echo ever arrives, so the caller
    // has to be told — otherwise the placeholder is permanent and an officer
    // cannot tell a committed create from a lost one.
    describe('card_posted (#1717)', () => {
      const chatInput = {
        chapter_id: 'ch-1',
        title: 'Test Task',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        point_reward: 10,
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      };

      it('reports card_posted: true when the card posts', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue(baseTask);
        mockUserRepo.findByIds.mockResolvedValue([
          {
            id: 'admin-1',
            display_name: 'Admin Alice',
          } as User,
          {
            id: 'user-1',
            display_name: 'Member Bob',
          } as User,
        ]);

        const result = await taskCreates.create(chatInput);

        expect(result).toEqual({
          ...baseTask,
          photos: [],
          followed_by_name: null,
          card_posted: true,
        });
      });

      it('reports card_posted: false when the card post throws', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue(baseTask);
        mockChatService.sendMessage.mockRejectedValue(new Error('chat down'));

        const result = await taskCreates.create(chatInput);

        expect(result).toEqual({
          ...baseTask,
          photos: [],
          followed_by_name: null,
          card_posted: false,
        });
      });

      it('omits card_posted entirely for a dashboard create', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue(baseTask);

        const result = await taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Test Task',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date: '2099-03-15',
        });

        expect(result).toEqual({
          ...baseTask,
          photos: [],
          followed_by_name: null,
        });
        expect('card_posted' in result).toBe(false);
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      });

      describe('the note sent with the card (#8187)', () => {
        const named = () => {
          mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
          mockTaskRepo.create.mockResolvedValue(baseTask);
          mockUserRepo.findByIds.mockResolvedValue([
            { id: 'admin-1', display_name: 'Admin Alice' } as User,
            { id: 'user-1', display_name: 'Member Bob' } as User,
          ]);
        };
        const picks = [{ user_id: 'user-1', label: 'Member Bob' }];

        it('posts the note as the text, with content_is_label false and its picks', async () => {
          named();
          await taskCreates.create({
            ...chatInput,
            content: '@Member Bob this one is yours',
            mention_picks: picks,
          });
          expect(mockChatService.sendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
              kind: 'task',
              content: '@Member Bob this one is yours',
              mention_picks: picks,
              payload: expect.objectContaining({
                task_id: 'task-1',
                content_is_label: false,
              }),
            }),
          );
        });

        it('keeps the card’s line, marked as the label, with no note (and drops stray picks)', async () => {
          named();
          await taskCreates.create({
            ...chatInput,
            content: '  ',
            mention_picks: picks,
          });
          expect(mockChatService.sendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
              content: 'Assigned "Test Task" to Member Bob (due 2099-03-15)',
              mention_picks: null,
              payload: expect.objectContaining({ content_is_label: true }),
            }),
          );
        });

        it('refuses a note with no channel, before anything is written', async () => {
          for (const extra of [{ content: 'hi' }, { mention_picks: picks }]) {
            await expect(
              taskCreates.create({
                chapter_id: 'ch-1',
                title: 'Test Task',
                assignee_id: 'user-1',
                created_by: 'admin-1',
                due_date: '2099-03-15',
                ...extra,
              }),
            ).rejects.toThrow('content and mention_picks go with channel_id');
          }
          expect(mockTaskRepo.create).not.toHaveBeenCalled();
        });
      });

      it('omits card_posted when only one half of the chat context is given', async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue(baseTask);

        const result = await taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Test Task',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date: '2099-03-15',
          channel_id: 'channel-1',
        });

        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
        expect('card_posted' in result).toBe(false);
      });
    });
  });

  describe('photos and proof kinds (#4565, #4635)', () => {
    const uploaded = (...paths: string[]) =>
      mockStorage.listFiles.mockResolvedValue(paths);

    describe('create', () => {
      const createWith = (extra: Partial<CreateTaskInput>) =>
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Clean',
          assignee_id: 'user-1',
          created_by: 'admin-1',
          due_date: '2099-03-15',
          ...extra,
        });

      beforeEach(() => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
        mockTaskRepo.create.mockResolvedValue(baseTask);
      });

      it('inserts checked, de-duplicated reference photos after the task, with the proof kind', async () => {
        const SECOND = 'chapters/ch-1/tasks/admin-1/p3/b.jpg';
        uploaded(REF, SECOND);
        const rows = [photo('ph-1', 'reference', REF)];
        mockTaskRepo.createPhotos.mockResolvedValue(rows);

        const result = await createWith({
          reference_photo_paths: [REF, ` ${REF} `, SECOND],
          proof_kind: 'photo',
        });

        expect(mockTaskRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ proof_kind: 'photo' }),
        );
        expect(mockTaskRepo.createPhotos).toHaveBeenCalledWith([
          expect.objectContaining({
            task_id: 'task-1',
            kind: 'reference',
            storage_path: REF,
            position: 0,
            created_by: 'admin-1',
          }),
          expect.objectContaining({ storage_path: SECOND, position: 1 }),
        ]);
        expect(mockTaskRepo.create.mock.invocationCallOrder[0]).toBeLessThan(
          mockTaskRepo.createPhotos.mock.invocationCallOrder[0],
        );
        expect(result.photos).toEqual(rows);
      });

      it('defaults the proof kind to none and inserts no photo rows', async () => {
        const result = await createWith({});
        expect(mockTaskRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ proof_kind: 'none' }),
        );
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
        expect(result.photos).toEqual([]);
      });

      it('keeps the task when the photo insert fails', async () => {
        uploaded(REF);
        mockTaskRepo.createPhotos.mockRejectedValue(new Error('db down'));
        const result = await createWith({ reference_photo_paths: [REF] });
        expect(result.id).toBe('task-1');
        expect(result.photos).toEqual([]);
      });

      it('refuses a 7th reference photo', async () => {
        const paths = Array.from(
          { length: 7 },
          (_, i) => `chapters/ch-1/tasks/admin-1/p${i}/x.jpg`,
        );
        uploaded(...paths);
        await expect(
          createWith({ reference_photo_paths: paths }),
        ).rejects.toThrow('at most 6');
        expect(mockTaskRepo.create).not.toHaveBeenCalled();
      });

      it.each([
        ['another chapter', 'chapters/ch-2/tasks/admin-1/p1/mess.jpg', []],
        [
          'a climb out of the prefix',
          'chapters/ch-1/tasks/../service/x.jpg',
          [],
        ],
        ['nothing uploaded', REF, []],
      ])('refuses a reference photo from %s', async (_, path, objects) => {
        uploaded(...objects);
        await expect(
          createWith({ reference_photo_paths: [path] }),
        ).rejects.toThrow(BadRequestException);
        expect(mockTaskRepo.create).not.toHaveBeenCalled();
      });

      it('refuses a path another photo already holds', async () => {
        uploaded(REF);
        mockTaskRepo.isPhotoPathInUse.mockResolvedValue(true);
        await expect(
          createWith({ reference_photo_paths: [REF] }),
        ).rejects.toThrow('already attached');
      });

      it("strips the photo's location in the tasks bucket before the task is written (#6470)", async () => {
        uploaded(REF);
        mockStorage.downloadFile = downloadsGeotaggedPhoto();
        mockTaskRepo.createPhotos.mockResolvedValue([]);

        await createWith({ reference_photo_paths: [REF] });

        expect(mockStorage.uploadFile).toHaveBeenCalledWith(
          'tasks',
          REF,
          CLEAN_PHOTO,
          'image/jpeg',
        );
        expect(mockStorage.uploadFile.mock.invocationCallOrder[0]).toBeLessThan(
          mockTaskRepo.create.mock.invocationCallOrder[0],
        );
      });

      it('does not rewrite a photo another task already holds (#6470)', async () => {
        uploaded(REF);
        mockStorage.downloadFile = downloadsGeotaggedPhoto();
        mockTaskRepo.isPhotoPathInUse.mockResolvedValue(true);

        await expect(
          createWith({ reference_photo_paths: [REF] }),
        ).rejects.toThrow('already attached');
        expect(mockStorage.uploadFile).not.toHaveBeenCalled();
        expect(mockTaskRepo.create).not.toHaveBeenCalled();
      });

      it.each([
        // Uploaded, not yet on any task, so not refused as taken (#6337).
        ["another member's", 'chapters/ch-1/tasks/user-2/p9/theirs.jpg'],
        // Minted before paths had a member folder: nobody's own now.
        ['a folderless', 'chapters/ch-1/tasks/p9/old.jpg'],
      ])('refuses %s uploaded, unsaved photo path', async (_, path) => {
        uploaded(path);
        await expect(
          createWith({ reference_photo_paths: [path] }),
        ).rejects.toThrow('must be a photo you uploaded in this chapter');
        expect(mockTaskRepo.create).not.toHaveBeenCalled();
        expect(mockTaskRepo.createPhotos).not.toHaveBeenCalled();
      });

      it("matches the uploader's folder whatever the case of their id", async () => {
        const upper = 'chapters/ch-1/tasks/admin-1/p1/mess.jpg';
        uploaded(upper);
        mockTaskRepo.createPhotos.mockResolvedValue([]);
        await createWith({
          created_by: 'ADMIN-1',
          reference_photo_paths: [upper],
        });
        expect(mockTaskRepo.createPhotos).toHaveBeenCalled();
      });
    });
  });

  describe('asking for more time and fixed deadlines (#6096)', () => {
    it('creates a task with a fixed deadline', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(baseMember);
      mockTaskRepo.create.mockResolvedValue({
        ...baseTask,
        fixed_deadline: true,
      });
      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Book the venue',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        fixed_deadline: true,
      });
      expect(mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ fixed_deadline: true }),
      );
    });
  });
});
