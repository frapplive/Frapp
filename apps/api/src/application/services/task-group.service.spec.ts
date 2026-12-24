import { Task, TaskStatus } from '#domain/entities/task.entity';
import { memberFixture } from '#test/helpers/entity-fixtures';
import { BASE_ROLE, chapterInclusions } from '#test/helpers/inclusions.fixture';
import type { CreateTaskInput } from './task-inputs';
import {
  baseMember,
  noDetails,
  baseTask,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';
import { InvalidInputError } from '#domain/errors/domain-error';

describe('TaskGroupService', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let mockRbac: TaskServices['mockRbac'];
  let mockRoleRepo: TaskServices['mockRoleRepo'];
  let mockGroupRepo: TaskServices['mockGroupRepo'];
  let mockOpenTaskRepo: TaskServices['mockOpenTaskRepo'];
  let mockStorage: TaskServices['mockStorage'];
  let taskReads: TaskServices['taskReads'];
  let taskGroups: TaskServices['taskGroups'];
  let taskCreates: TaskServices['taskCreates'];

  beforeEach(async () => {
    ({
      mockTaskRepo,
      mockMemberRepo,
      mockNotificationService,
      mockRbac,
      mockRoleRepo,
      mockGroupRepo,
      mockOpenTaskRepo,
      mockStorage,
      taskReads,
      taskGroups,
      taskCreates,
    } = await taskServices());
  });

  describe('tasks for everyone (#4295 step 3)', () => {
    const member = (userId: string, roleIds: string[] = [BASE_ROLE.actives]) =>
      memberFixture({ ...baseMember, user_id: userId, role_ids: roleIds });
    const copyOf = (assigneeId: string, over: Partial<Task> = {}): Task => ({
      ...baseTask,
      id: `copy-${assigneeId}`,
      assignee_id: assigneeId,
      group_id: 'group-1',
      ...over,
    });
    const createForEveryone = (extra: Partial<CreateTaskInput> = {}) =>
      taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Fill out the form',
        audience: 'everyone',
        created_by: 'admin-1',
        due_date: '2099-03-15',
        subtasks: ['Open it'],
        point_reward: 5,
        ...extra,
      });

    beforeEach(() => {
      mockMemberRepo.findByChapter.mockResolvedValue([
        member('admin-1'),
        member('user-1'),
        member('user-2'),
        member('alum-1', [BASE_ROLE.alumni]),
      ]);
      mockRbac.inclusions.mockResolvedValue(chapterInclusions());
      mockTaskRepo.createGroup.mockResolvedValue([
        copyOf('user-1'),
        copyOf('admin-1'),
        copyOf('user-2'),
      ]);
    });

    it('gives each member everyone includes a copy, alumni left out, in one write', async () => {
      const result = await createForEveryone();

      expect(mockTaskRepo.createGroup).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        created_by: 'admin-1',
        audience: 'everyone',
        target_id: null,
        target_name: null,
        assignee_ids: ['admin-1', 'user-1', 'user-2'],
        title: 'Fill out the form',
        description: null,
        due_date: '2099-03-15',
        due_at: null,
        point_reward: 5,
        proof_kind: 'none',
        subtask_titles: ['Open it'],
        followed_by: null,
        attachments: [],
        fixed_deadline: false,
      });
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
      expect(mockTaskRepo.createSubtasks).not.toHaveBeenCalled();
      // The officer's own copy comes back, with the group's count.
      expect(result.id).toBe('copy-admin-1');
      expect(result.group).toEqual({
        id: 'group-1',
        audience: 'everyone',
        target_id: null,
        target_name: null,
        total: 3,
        done: 0,
        confirmed: 0,
      });
    });

    it('links every copy to the minutes it was suggested from (#5562)', async () => {
      await createForEveryone({ meeting_id: 'meeting-1' });
      expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
        expect.objectContaining({ meeting_id: 'meeting-1' }),
      );
    });

    it('pushes every member but the officer who made it', async () => {
      await createForEveryone();

      const pushed = mockNotificationService.notifyUser.mock.calls.map(
        (call) => call[0],
      );
      expect(pushed.sort()).toEqual(['user-1', 'user-2']);
    });

    it.each([
      [
        'repeats',
        { recurrence_rule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;TZID=UTC' },
      ],
      [
        'carries photos',
        { reference_photo_paths: ['chapters/ch-1/tasks/p/a.jpg'] },
      ],
      ['posts to chat', { channel_id: 'c-1', client_message_id: 'm-1' }],
      ['also names an assignee', { assignee_id: 'user-1' }],
    ])('refuses one that %s, writing nothing', async (_label, extra) => {
      await expect(createForEveryone(extra)).rejects.toThrow(InvalidInputError);
      expect(mockTaskRepo.createGroup).not.toHaveBeenCalled();
    });

    it('refuses a chapter where everyone includes nobody', async () => {
      mockMemberRepo.findByChapter.mockResolvedValue([
        member('alum-1', [BASE_ROLE.alumni]),
      ]);

      await expect(createForEveryone()).rejects.toThrow(
        'Everyone is left out of tasks right now',
      );
      expect(mockTaskRepo.createGroup).not.toHaveBeenCalled();
    });

    it('refuses a task with neither an assignee nor an audience', async () => {
      await expect(createForEveryone({ audience: null })).rejects.toThrow(
        'A task needs an assignee',
      );
    });

    it('reads a copy with how far its group is', async () => {
      mockTaskRepo.findById.mockResolvedValue(copyOf('user-1'));
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({
          groups: [
            {
              id: 'group-1',
              chapter_id: 'ch-1',
              created_by: 'admin-1',
              audience: 'everyone',
              target_id: null,
              target_name: null,
              created_at: '2026-11-17T00:00:00.000Z',
            },
          ],
          // Counted from the copies' states, not their whole rows (#5492).
          copy_states: [
            copyOf('user-1'),
            copyOf('user-2', { status: TaskStatus.COMPLETED }),
            copyOf('admin-1', {
              status: TaskStatus.COMPLETED,
              points_awarded: true,
            }),
          ],
        }),
      );

      const view = await taskReads.findById('copy-user-1', 'ch-1');

      expect(view.group).toEqual({
        id: 'group-1',
        audience: 'everyone',
        target_id: null,
        target_name: null,
        total: 3,
        done: 2,
        confirmed: 1,
      });
      // One request for everything the read attaches (#5746).
      expect(mockTaskRepo.readTaskDetails).toHaveBeenCalledWith('ch-1', [
        'copy-user-1',
      ]);
      expect(mockTaskRepo.findGroups).not.toHaveBeenCalled();
      expect(mockTaskRepo.findGroupCopyStates).not.toHaveBeenCalled();
    });

    describe('for a role, a group or several people (2026-11-18)', () => {
      const ROLE = {
        id: 'role-rush',
        chapter_id: 'ch-1',
        name: 'Recruitment Committee',
        system_key: null,
      };
      beforeEach(() => {
        mockMemberRepo.findByChapter.mockResolvedValue([
          member('admin-1'),
          member('user-1', [BASE_ROLE.actives, 'role-rush']),
          member('user-2', [BASE_ROLE.actives, 'role-rush']),
          // An alum who still holds the committee role: "everyone" leaves
          // them out, and naming a role of theirs reaches them (#8816).
          member('alum-1', [BASE_ROLE.alumni, 'role-rush']),
        ]);
        mockRoleRepo.findByChapter.mockResolvedValue([
          ROLE,
          {
            id: 'role-everyone',
            chapter_id: 'ch-1',
            name: 'Everyone',
            system_key: 'EVERYONE',
          },
          {
            id: BASE_ROLE.alumni,
            chapter_id: 'ch-1',
            name: 'Alumni',
            system_key: 'ALUMNI',
          },
          {
            id: 'role-empty',
            chapter_id: 'ch-1',
            name: 'Treasurer',
            system_key: null,
          },
        ] as never);
        mockGroupRepo.findByChapter.mockResolvedValue([
          { id: 'grp-1', chapter_id: 'ch-1', name: 'Fall 2026' },
          { id: 'grp-empty', chapter_id: 'ch-1', name: 'Nobody' },
        ] as never);
        mockGroupRepo.findMemberIds.mockImplementation(async (_c, id) =>
          id === 'grp-1' ? ['user-2', 'alum-1', 'gone-1'] : [],
        );
      });

      it("gives each of a role's holders a copy, alumni too, naming the role", async () => {
        const result = await createForEveryone({
          audience_role_id: 'role-rush',
        });

        expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
          expect.objectContaining({
            audience: 'role',
            target_id: 'role-rush',
            target_name: 'Recruitment Committee',
            assignee_ids: ['user-1', 'user-2', 'alum-1'],
          }),
        );
        expect(result.group).toMatchObject({
          audience: 'role',
          target_id: 'role-rush',
          target_name: 'Recruitment Committee',
        });
      });

      it("gives each of a group's members a copy, less a holder of a role with Tasks off", async () => {
        await createForEveryone({ audience_group_id: 'grp-1' });

        expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
          expect.objectContaining({
            audience: 'group',
            target_id: 'grp-1',
            target_name: 'Fall 2026',
            assignee_ids: ['user-2'],
          }),
        );
      });

      it('gives the Alumni role a task that names it', async () => {
        await createForEveryone({ audience_role_id: BASE_ROLE.alumni });

        expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
          expect.objectContaining({
            audience: 'role',
            target_id: BASE_ROLE.alumni,
            assignee_ids: ['alum-1'],
          }),
        );
      });

      it('reads the Everyone role as the chapter', async () => {
        await createForEveryone({ audience_role_id: 'role-everyone' });

        expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
          expect.objectContaining({
            audience: 'everyone',
            target_id: null,
            assignee_ids: ['admin-1', 'user-1', 'user-2'],
          }),
        );
      });

      it.each([
        [
          'a role nobody holds',
          { audience_role_id: 'role-empty' },
          'Nobody holds that role yet',
        ],
        [
          'an empty group',
          { audience_group_id: 'grp-empty' },
          'Nobody is in that class or major yet',
        ],
        [
          'a role of another chapter',
          { audience_role_id: 'role-x' },
          "That role isn't in this chapter",
        ],
        [
          'a role and a group',
          { audience_role_id: 'role-rush', audience_group_id: 'grp-1' },
          'Send one of audience_role_id',
        ],
      ])('refuses %s, writing nothing', async (_label, extra, message) => {
        await expect(createForEveryone(extra)).rejects.toThrow(message);
        expect(mockTaskRepo.createGroup).not.toHaveBeenCalled();
      });

      it('refuses a role without audience', async () => {
        await expect(
          createForEveryone({
            audience: null,
            assignee_id: 'user-1',
            audience_role_id: 'role-rush',
          }),
        ).rejects.toThrow('go with audience');
      });

      const forPeople = (assigneeIds: string[]) =>
        createForEveryone({ audience: null, assignee_ids: assigneeIds });

      it('gives several people a copy each, each once', async () => {
        await forPeople(['user-1', 'user-2', 'user-1']);

        expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
          expect.objectContaining({
            audience: 'people',
            target_id: null,
            target_name: null,
            assignee_ids: ['user-1', 'user-2'],
          }),
        );
      });

      it("makes one person's task from a list of one", async () => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(member('user-1'));
        mockTaskRepo.create.mockResolvedValue({ ...baseTask });

        await forPeople(['user-1']);

        expect(mockTaskRepo.createGroup).not.toHaveBeenCalled();
        expect(mockTaskRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ assignee_id: 'user-1' }),
        );
      });

      it('gives an alum named beside others a copy', async () => {
        await forPeople(['user-1', 'alum-1']);

        expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
          expect.objectContaining({
            audience: 'people',
            assignee_ids: ['user-1', 'alum-1'],
          }),
        );
      });

      it.each([
        ['someone outside the chapter', ['user-1', 'stranger']],
        ['only someone outside it', ['stranger']],
      ])('refuses a list with %s', async (_label, ids) => {
        await expect(forPeople(ids)).rejects.toThrow(
          'Everyone you pick must be a member of the chapter',
        );
        expect(mockTaskRepo.createGroup).not.toHaveBeenCalled();
      });

      it('refuses people beside an assignee', async () => {
        await expect(
          createForEveryone({
            audience: null,
            assignee_id: 'user-1',
            assignee_ids: ['user-2', 'admin-1'],
          }),
        ).rejects.toThrow('Send one of assignee_id, assignee_ids or audience');
      });

      it("reads a role group with the role's name now, or as it was once deleted", async () => {
        mockTaskRepo.findById.mockResolvedValue(copyOf('user-1'));
        const roleGroup = {
          id: 'group-1',
          chapter_id: 'ch-1',
          created_by: 'admin-1',
          audience: 'role' as const,
          target_id: 'role-rush',
          target_name: 'Rush Committee',
          created_at: '2026-11-17T00:00:00.000Z',
        };
        const details = noDetails({
          groups: [roleGroup],
          copy_states: [copyOf('user-1')],
        });
        mockTaskRepo.readTaskDetails.mockResolvedValue({
          ...details,
          names: [{ id: ROLE.id, name: ROLE.name }],
        });

        const renamed = await taskReads.findById('copy-user-1', 'ch-1');
        expect(renamed.group).toMatchObject({
          target_id: 'role-rush',
          target_name: 'Recruitment Committee',
        });
        expect(mockRoleRepo.findByIds).not.toHaveBeenCalled();

        mockTaskRepo.readTaskDetails.mockResolvedValue(details);
        const deleted = await taskReads.findById('copy-user-1', 'ch-1');
        expect(deleted.group?.target_name).toBe('Rush Committee');
      });
    });

    it('reads which posting a task was claimed from, in one lookup', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        { ...baseTask, id: 'task-1' },
        { ...baseTask, id: 'task-2' },
      ]);
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({
          claimed_from: [{ id: 'posting-1', claimed_task_id: 'task-2' }],
        }),
      );

      const tasks = await taskReads.list('ch-1', 'admin-1', true);

      expect(mockTaskRepo.readTaskDetails).toHaveBeenCalledTimes(1);
      expect(mockTaskRepo.readTaskDetails).toHaveBeenCalledWith('ch-1', [
        'task-1',
        'task-2',
      ]);
      expect(tasks.map((task) => task.open_task_id)).toEqual([
        null,
        'posting-1',
      ]);
    });

    it("marks the minutes' checkbox for a task for everyone only once every copy is done (doneMarks)", async () => {
      const group = {
        id: 'group-1',
        chapter_id: 'ch-1',
        created_by: 'admin-1',
        audience: 'everyone' as const,
        target_id: null,
        target_name: null,
        created_at: '2026-11-17T00:00:00.000Z',
      };
      mockTaskRepo.findByIds.mockResolvedValue([
        copyOf('user-1', { status: TaskStatus.COMPLETED }),
        { ...baseTask, id: 'solo', status: TaskStatus.COMPLETED },
      ]);
      mockTaskRepo.findGroups.mockResolvedValue([group]);
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1', { status: TaskStatus.COMPLETED }),
        copyOf('user-2', { status: TaskStatus.COMPLETED }),
      ]);

      const marks = await taskReads.doneMarks('ch-1', ['copy-user-1', 'solo']);

      expect(marks.get('copy-user-1')).toEqual({
        done: true,
        overdue: false,
        group: { done: 2, total: 2 },
        // Everyone is said by its name, not by 150 ids (#6051).
        who: { audience: 'everyone', audience_name: null, assignee_ids: [] },
      });
      expect(marks.get('solo')).toEqual({
        done: true,
        overdue: false,
        group: null,
        who: { audience: null, audience_name: null, assignee_ids: ['user-1'] },
      });

      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1', { status: TaskStatus.COMPLETED }),
        copyOf('user-2'),
      ]);
      const partway = await taskReads.doneMarks('ch-1', ['copy-user-1']);
      expect(partway.get('copy-user-1')).toMatchObject({
        done: false,
        group: { done: 1, total: 2 },
      });
    });

    it('follows a task up for grabs on the minutes: its claimed task, or an unticked box of its own while open (followPostings, #5508)', async () => {
      const posting = (over: Record<string, unknown>) => ({
        id: 'posting',
        status: 'open',
        claimed_task_id: null,
        due_date: '2999-01-01',
        due_at: null,
        ...over,
      });
      mockOpenTaskRepo.findByIds.mockResolvedValue([
        posting({ id: 'open' }),
        posting({ id: 'open-late', due_date: '2020-01-01' }),
        posting({ id: 'claimed', status: 'claimed', claimed_task_id: 't-1' }),
        posting({ id: 'deleted', status: 'claimed', claimed_task_id: null }),
      ] as never);

      const follows = await taskReads.followPostings('ch-1', [
        'open',
        'open-late',
        'claimed',
        'deleted',
        'a-task-id',
      ]);

      expect(follows.get('open')).toEqual({
        open: {
          done: false,
          overdue: false,
          group: null,
          who: { audience: null, audience_name: null, assignee_ids: [] },
        },
      });
      // Its own due is the posting's, not the minutes' to tell.
      expect(follows.get('open-late')).toMatchObject({
        open: { overdue: false },
      });
      expect(follows.get('claimed')).toEqual({ taskId: 't-1' });
      expect(follows.get('deleted')).toBeNull();
      // An id that names no posting (a task's) is left out.
      expect(follows.has('a-task-id')).toBe(false);

      mockOpenTaskRepo.findByIds.mockClear();
      await expect(taskReads.followPostings('ch-1', [])).resolves.toEqual(
        new Map(),
      );
      expect(mockOpenTaskRepo.findByIds).not.toHaveBeenCalled();
    });

    it('marks a task overdue past its due until it is done, a group until every copy is (doneMarks, #6245)', async () => {
      const past = { due_date: '2020-01-01', due_at: null };
      mockTaskRepo.findByIds.mockResolvedValue([
        { ...baseTask, id: 'late', ...past },
        { ...baseTask, id: 'late-done', ...past, status: TaskStatus.COMPLETED },
        { ...baseTask, id: 'soon' },
        copyOf('user-1', { ...past, status: TaskStatus.COMPLETED }),
      ]);
      mockTaskRepo.findGroups.mockResolvedValue([
        {
          id: 'group-1',
          chapter_id: 'ch-1',
          created_by: 'admin-1',
          audience: 'everyone' as const,
          target_id: null,
          target_name: null,
          created_at: '2026-11-17T00:00:00.000Z',
        },
      ]);
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1', { ...past, status: TaskStatus.COMPLETED }),
        copyOf('user-2', past),
      ]);

      const marks = await taskReads.doneMarks('ch-1', [
        'late',
        'late-done',
        'soon',
        'copy-user-1',
      ]);

      expect(marks.get('late')?.overdue).toBe(true);
      expect(marks.get('late-done')?.overdue).toBe(false);
      expect(marks.get('soon')?.overdue).toBe(false);
      // Its own copy is done, but the group isn't: still overdue.
      expect(marks.get('copy-user-1')).toMatchObject({
        done: false,
        overdue: true,
      });

      // Overdue follows the open copies' dues, not the linked copy's: the
      // linked copy is late but confirmed, the open one was given more time.
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1', { ...past, status: TaskStatus.COMPLETED }),
        copyOf('user-2'),
      ]);
      const extended = await taskReads.doneMarks('ch-1', ['copy-user-1']);
      expect(extended.get('copy-user-1')).toMatchObject({
        done: false,
        overdue: false,
      });
      // And the other way round: the linked copy is open and not yet due,
      // another open copy is past its own.
      mockTaskRepo.findByIds.mockResolvedValue([copyOf('user-1')]);
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2', past),
      ]);
      const late = await taskReads.doneMarks('ch-1', ['copy-user-1']);
      expect(late.get('copy-user-1')?.overdue).toBe(true);
    });

    it('finds one live copy of a group whose linked copy is gone (copyOfGroups, #6062)', async () => {
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-2'),
        copyOf('user-3'),
      ]);
      await expect(
        taskReads.copyOfGroups('ch-1', ['group-1', 'group-1']),
      ).resolves.toEqual(new Map([['group-1', 'copy-user-2']]));
      await expect(taskReads.copyOfGroups('ch-1', [])).resolves.toEqual(
        new Map(),
      );
    });

    it('names the people of a task for several, for an officer’s minutes row (doneMarks, #6051)', async () => {
      mockTaskRepo.findByIds.mockResolvedValue([copyOf('user-1')]);
      mockTaskRepo.findGroups.mockResolvedValue([
        {
          id: 'group-1',
          chapter_id: 'ch-1',
          created_by: 'admin-1',
          audience: 'people' as const,
          target_id: null,
          target_name: null,
          created_at: '2026-11-17T00:00:00.000Z',
        },
      ]);
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2', { status: TaskStatus.COMPLETED }),
      ]);

      const marks = await taskReads.doneMarks('ch-1', ['copy-user-1']);

      expect(marks.get('copy-user-1')?.who).toEqual({
        audience: 'people',
        audience_name: null,
        assignee_ids: ['user-1', 'user-2'],
      });
    });

    describe("editing everyone's copy", () => {
      beforeEach(() => {
        const copies = [
          copyOf('user-1'),
          copyOf('user-2'),
          copyOf('admin-1', {
            status: TaskStatus.COMPLETED,
            points_awarded: true,
          }),
        ];
        mockTaskRepo.findById.mockImplementation(
          async (id: string) => copies.find((copy) => copy.id === id) ?? null,
        );
        mockTaskRepo.findGroupCopies.mockResolvedValue(copies);
        mockTaskRepo.updateUnconfirmed.mockImplementation(
          async (id: string, _chapterId: string, patch: Partial<Task>) => ({
            ...copies.find((copy) => copy.id === id)!,
            ...patch,
          }),
        );
      });

      it('edits every copy not yet confirmed and leaves the confirmed one', async () => {
        await taskGroups.updateGroup('copy-user-1', 'ch-1', 'admin-1', {
          title: 'Fill out the new form',
          due_date: '2099-03-20',
        });

        const edited = mockTaskRepo.updateUnconfirmed.mock.calls.map(
          (call) => call[0],
        );
        expect(edited.sort()).toEqual(['copy-user-1', 'copy-user-2']);
        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
          'copy-user-2',
          'ch-1',
          { title: 'Fill out the new form', due_date: '2099-03-20' },
        );
        // A new due re-arms each copy's reminders.
        expect(mockTaskRepo.releaseReminderClaims).toHaveBeenCalledTimes(2);
      });

      it.each([
        ['a new assignee', { assignee_id: 'user-2' }],
        ['photos', { reference_photo_paths: [] }],
      ])('refuses %s for everyone at once', async (_label, input) => {
        await expect(
          taskGroups.updateGroup('copy-user-1', 'ch-1', 'admin-1', input),
        ).rejects.toThrow(InvalidInputError);
        expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();
      });

      it('keeps going when another copy is confirmed mid-edit', async () => {
        mockTaskRepo.updateUnconfirmed.mockImplementation(
          async (id: string, _chapterId: string, patch: Partial<Task>) =>
            id === 'copy-user-2' ? null : { ...copyOf('user-1'), ...patch },
        );

        const view = await taskGroups.updateGroup(
          'copy-user-1',
          'ch-1',
          'admin-1',
          { title: 'Renamed' },
        );

        expect(view.id).toBe('copy-user-1');
        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledTimes(2);
      });

      it('refuses the edit when the copy it was asked on is confirmed mid-edit', async () => {
        mockTaskRepo.updateUnconfirmed.mockImplementation(
          async (id: string, _chapterId: string, patch: Partial<Task>) =>
            id === 'copy-user-1' ? null : { ...copyOf('user-2'), ...patch },
        );

        await expect(
          taskGroups.updateGroup('copy-user-1', 'ch-1', 'admin-1', {
            title: 'Renamed',
          }),
        ).rejects.toThrow('confirmed while you were editing');
        // The other copy still took it.
        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
          'copy-user-2',
          'ch-1',
          { title: 'Renamed' },
        );
      });

      it('edits the other copies when one fails, then says it failed', async () => {
        const down = new Error('connection reset');
        mockTaskRepo.updateUnconfirmed.mockImplementation(
          async (id: string, _chapterId: string, patch: Partial<Task>) => {
            if (id === 'copy-user-1') throw down;
            return { ...copyOf('user-2'), ...patch };
          },
        );

        await expect(
          taskGroups.updateGroup('copy-user-1', 'ch-1', 'admin-1', {
            title: 'Renamed',
          }),
        ).rejects.toBe(down);
        expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
          'copy-user-2',
          'ch-1',
          { title: 'Renamed' },
        );
      });

      it('refuses a task that is not for a group', async () => {
        mockTaskRepo.findById.mockResolvedValue(baseTask);

        await expect(
          taskGroups.updateGroup('task-1', 'ch-1', 'admin-1', { title: 'X' }),
        ).rejects.toThrow("This task isn't for a group");
      });
    });

    it("deletes everyone's copy and the group, then their photos", async () => {
      mockTaskRepo.findById.mockResolvedValue(copyOf('user-1'));
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2'),
      ]);
      mockTaskRepo.findPhotos.mockResolvedValue([
        {
          id: 'photo-1',
          task_id: 'copy-user-2',
          chapter_id: 'ch-1',
          kind: 'proof',
          storage_path: 'chapters/ch-1/tasks/p1/a.jpg',
          position: 0,
          created_by: 'user-2',
          created_at: '2026-11-17T00:00:00.000Z',
        },
      ]);

      await taskGroups.deleteGroup('copy-user-1', 'ch-1');

      expect(mockTaskRepo.findPhotos).toHaveBeenCalledWith('ch-1', [
        'copy-user-1',
        'copy-user-2',
      ]);
      expect(mockTaskRepo.deleteGroup).toHaveBeenCalledWith('ch-1', 'group-1');
      expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [
        'chapters/ch-1/tasks/p1/a.jpg',
      ]);
    });
  });

  describe('removeFromGroup (#5492)', () => {
    const copyOf = (assigneeId: string, over: Partial<Task> = {}): Task => ({
      ...baseTask,
      id: `copy-${assigneeId}`,
      assignee_id: assigneeId,
      group_id: 'group-1',
      ...over,
    });
    const group = {
      id: 'group-1',
      chapter_id: 'ch-1',
      created_by: 'admin-1',
      audience: 'everyone' as const,
      target_id: null,
      target_name: null,
      created_at: '2026-11-17T00:00:00.000Z',
    };

    beforeEach(() => {
      mockTaskRepo.findById.mockResolvedValue(copyOf('user-1'));
      mockTaskRepo.findGroups.mockResolvedValue([group]);
    });

    it("deletes the picked members' copies and their photos, and returns the group as it stands", async () => {
      mockTaskRepo.findGroupCopies
        .mockResolvedValueOnce([
          copyOf('user-1'),
          copyOf('user-2'),
          copyOf('user-3', { status: TaskStatus.COMPLETED }),
        ])
        .mockResolvedValueOnce([
          copyOf('user-1'),
          copyOf('user-3', { status: TaskStatus.COMPLETED }),
        ]);
      mockTaskRepo.deleteGroupCopies.mockResolvedValue(['copy-user-2']);
      mockTaskRepo.findPhotos.mockResolvedValue([
        {
          id: 'photo-1',
          task_id: 'copy-user-2',
          chapter_id: 'ch-1',
          kind: 'proof',
          storage_path: 'chapters/ch-1/tasks/p1/a.jpg',
          position: 0,
          created_by: 'user-2',
          created_at: '2026-11-17T00:00:00.000Z',
        },
      ]);

      const result = await taskGroups.removeFromGroup('copy-user-1', 'ch-1', [
        'user-2',
        'not-in-group',
      ]);

      expect(mockTaskRepo.deleteGroupCopies).toHaveBeenCalledWith(
        'ch-1',
        'group-1',
        ['copy-user-2'],
      );
      expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [
        'chapters/ch-1/tasks/p1/a.jpg',
      ]);
      expect(result).toEqual({
        removed: ['user-2'],
        group: {
          id: 'group-1',
          audience: 'everyone',
          target_id: null,
          target_name: null,
          total: 2,
          done: 1,
          confirmed: 0,
        },
      });
    });

    it('leaves out of the answer, and keeps the photos of, a copy confirmed before the delete reached it', async () => {
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2'),
        copyOf('user-3'),
      ]);
      // user-3's copy was confirmed between the read and the delete, whose
      // own filter left it.
      mockTaskRepo.deleteGroupCopies.mockResolvedValue(['copy-user-2']);
      const photo = (taskId: string, path: string) => ({
        id: `photo-${taskId}`,
        task_id: taskId,
        chapter_id: 'ch-1',
        kind: 'proof' as const,
        storage_path: path,
        position: 0,
        created_by: 'member',
        created_at: '2026-11-17T00:00:00.000Z',
      });
      mockTaskRepo.findPhotos.mockResolvedValue([
        photo('copy-user-2', 'chapters/ch-1/tasks/p2/a.jpg'),
        photo('copy-user-3', 'chapters/ch-1/tasks/p3/a.jpg'),
      ]);

      const result = await taskGroups.removeFromGroup('copy-user-1', 'ch-1', [
        'user-2',
        'user-3',
      ]);

      expect(result.removed).toEqual(['user-2']);
      expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [
        'chapters/ch-1/tasks/p2/a.jpg',
      ]);
    });

    it('refuses a confirmed copy, deleting nothing', async () => {
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2', { points_awarded: true }),
      ]);

      await expect(
        taskGroups.removeFromGroup('copy-user-1', 'ch-1', ['user-2']),
      ).rejects.toThrow('A confirmed copy stays');
      expect(mockTaskRepo.deleteGroupCopies).not.toHaveBeenCalled();
    });

    it('refuses taking out everyone, which is deleting the task', async () => {
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2'),
      ]);

      await expect(
        taskGroups.removeFromGroup('copy-user-1', 'ch-1', ['user-1', 'user-2']),
      ).rejects.toThrow('delete the task for everyone instead');
      expect(mockTaskRepo.deleteGroupCopies).not.toHaveBeenCalled();
    });

    it("refuses a task that isn't for a group", async () => {
      mockTaskRepo.findById.mockResolvedValue({ ...baseTask, group_id: null });

      await expect(
        taskGroups.removeFromGroup('task-1', 'ch-1', ['user-2']),
      ).rejects.toThrow("This task isn't for a group");
    });

    it('is a 404 for a task not in the chapter', async () => {
      mockTaskRepo.findById.mockResolvedValue(null);

      await expect(
        taskGroups.removeFromGroup('task-1', 'ch-1', ['user-2']),
      ).rejects.toThrow('Task not found');
    });
  });

  describe('addToGroup (#5905)', () => {
    const member = (userId: string, roleIds: string[] = [BASE_ROLE.actives]) =>
      memberFixture({ ...baseMember, user_id: userId, role_ids: roleIds });
    const copyOf = (assigneeId: string, over: Partial<Task> = {}): Task => ({
      ...baseTask,
      id: `copy-${assigneeId}`,
      assignee_id: assigneeId,
      group_id: 'group-1',
      ...over,
    });
    const group = {
      id: 'group-1',
      chapter_id: 'ch-1',
      created_by: 'admin-1',
      audience: 'people' as const,
      target_id: null,
      target_name: null,
      created_at: '2026-11-17T00:00:00.000Z',
    };

    beforeEach(() => {
      mockMemberRepo.findByChapter.mockResolvedValue([
        member('admin-1'),
        member('user-1'),
        member('user-2'),
        member('user-3'),
        member('alum-1', [BASE_ROLE.alumni]),
      ]);
      mockRbac.inclusions.mockResolvedValue(chapterInclusions());
      mockTaskRepo.findById.mockResolvedValue(copyOf('user-1'));
      mockTaskRepo.findGroups.mockResolvedValue([group]);
    });

    it('gives each new member a copy made from the one asked on, pushes them, and counts them in the group', async () => {
      mockTaskRepo.findGroupCopies
        .mockResolvedValueOnce([
          copyOf('user-1', { status: TaskStatus.COMPLETED }),
        ])
        .mockResolvedValueOnce([
          copyOf('user-1', { status: TaskStatus.COMPLETED }),
          copyOf('user-2'),
          copyOf('user-3'),
        ]);
      mockTaskRepo.addGroupCopies.mockResolvedValue([
        copyOf('user-2'),
        copyOf('user-3'),
      ]);

      const result = await taskGroups.addToGroup(
        'copy-user-1',
        'ch-1',
        'admin-1',
        ['user-2', 'user-3', 'user-2'],
      );

      expect(mockTaskRepo.addGroupCopies).toHaveBeenCalledWith(
        'ch-1',
        'group-1',
        'copy-user-1',
        ['user-2', 'user-3'],
      );
      const pushed = mockNotificationService.notifyUser.mock.calls.map(
        ([id]) => id,
      );
      expect(pushed).toEqual(expect.arrayContaining(['user-2', 'user-3']));
      // The group is counted after the copies are written, so the answer
      // includes them.
      expect(
        mockTaskRepo.findGroupCopyStates.mock.invocationCallOrder[0],
      ).toBeGreaterThan(
        mockTaskRepo.addGroupCopies.mock.invocationCallOrder[0],
      );
      expect(result).toEqual({
        added: ['user-2', 'user-3'],
        group: {
          id: 'group-1',
          audience: 'people',
          target_id: null,
          target_name: null,
          total: 3,
          done: 1,
          confirmed: 0,
        },
      });
    });

    it('skips a member who already has a copy, writing nothing when that is everyone asked', async () => {
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1'),
        copyOf('user-2'),
      ]);

      const result = await taskGroups.addToGroup(
        'copy-user-1',
        'ch-1',
        'admin-1',
        ['user-2'],
      );

      expect(mockTaskRepo.addGroupCopies).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
      expect(result.added).toEqual([]);
      expect(result.group.total).toBe(2);
    });

    it('makes the copies from an open copy when the one asked on is confirmed', async () => {
      mockTaskRepo.findById.mockResolvedValue(
        copyOf('user-1', { points_awarded: true }),
      );
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        copyOf('user-1', { points_awarded: true }),
        copyOf('user-2'),
      ]);

      await taskGroups.addToGroup('copy-user-1', 'ch-1', 'admin-1', ['user-3']);

      expect(mockTaskRepo.addGroupCopies).toHaveBeenCalledWith(
        'ch-1',
        'group-1',
        'copy-user-2',
        ['user-3'],
      );
    });

    it.each([
      [
        'one of two was given more time',
        ['2026-12-20', '2026-12-18'],
        'copy-user-2',
      ],
      [
        'one was moved earlier than the rest',
        ['2026-12-16', '2026-12-18', '2026-12-18'],
        'copy-user-2',
      ],
      [
        'the one asked on is as the rest',
        ['2026-12-18', '2026-12-18', '2026-12-20'],
        'copy-user-1',
      ],
    ])(
      'gives a new member the due most have, asked on user-1: %s (#8303)',
      async (_case, dues, from) => {
        const copies = dues.map((due_date, index) =>
          copyOf(`user-${index + 1}`, { due_date }),
        );
        mockTaskRepo.findById.mockResolvedValue(copies[0]);
        mockTaskRepo.findGroupCopies.mockResolvedValue(copies);

        await taskGroups.addToGroup('copy-user-1', 'ch-1', 'admin-1', [
          'admin-1',
        ]);

        expect(mockTaskRepo.addGroupCopies).toHaveBeenCalledWith(
          'ch-1',
          'group-1',
          from,
          ['admin-1'],
        );
      },
    );

    it('makes them from the copy confirmed last when every copy is confirmed', async () => {
      const paid = (id: string, at: string) =>
        copyOf(id, { points_awarded: true, confirmed_at: at });
      mockTaskRepo.findById.mockResolvedValue(
        paid('user-1', '2026-11-20T00:00:00.000Z'),
      );
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        paid('user-1', '2026-11-20T00:00:00.000Z'),
        paid('user-2', '2026-11-22T00:00:00.000Z'),
      ]);

      await taskGroups.addToGroup('copy-user-1', 'ch-1', 'admin-1', ['user-3']);

      expect(mockTaskRepo.addGroupCopies).toHaveBeenCalledWith(
        'ch-1',
        'group-1',
        'copy-user-2',
        ['user-3'],
      );
    });

    it('gives an alum named a copy, as naming them on a new task does', async () => {
      mockTaskRepo.findGroupCopies.mockResolvedValue([copyOf('user-1')]);

      await taskGroups.addToGroup('copy-user-1', 'ch-1', 'admin-1', ['alum-1']);

      expect(mockTaskRepo.addGroupCopies).toHaveBeenCalledWith(
        'ch-1',
        'group-1',
        'copy-user-1',
        ['alum-1'],
      );
    });

    it('refuses a list with someone outside the chapter, writing nothing', async () => {
      await expect(
        taskGroups.addToGroup('copy-user-1', 'ch-1', 'admin-1', [
          'user-3',
          'stranger',
        ]),
      ).rejects.toThrow('Everyone you pick must be a member of the chapter');
      expect(mockTaskRepo.addGroupCopies).not.toHaveBeenCalled();
    });

    it("refuses a task that isn't for a group", async () => {
      mockTaskRepo.findById.mockResolvedValue({ ...baseTask, group_id: null });

      await expect(
        taskGroups.addToGroup('task-1', 'ch-1', 'admin-1', ['user-2']),
      ).rejects.toThrow("This task isn't for a group");
    });

    it('is a 404 for a task not in the chapter', async () => {
      mockTaskRepo.findById.mockResolvedValue(null);

      await expect(
        taskGroups.addToGroup('task-1', 'ch-1', 'admin-1', ['user-2']),
      ).rejects.toThrow('Task not found');
    });
  });
});
