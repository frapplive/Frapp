import { Task, TaskStatus } from '#domain/entities/task.entity';
import type { User } from '#domain/entities/user.entity';
import { TaskAudienceService } from './task-audience.service';
import { accessHolderFromRoles } from '#domain/utils/channel-access';
import { memberFixture, userFixture } from '#test/helpers/entity-fixtures';
import { BASE_ROLE, chapterInclusions } from '#test/helpers/inclusions.fixture';
import {
  asView,
  baseMember,
  noDetails,
  baseTask,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('A tier, role or group a task is from', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockUserRepo: TaskServices['mockUserRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let mockRbac: TaskServices['mockRbac'];
  let mockTierRepo: TaskServices['mockTierRepo'];
  let mockRoleRepo: TaskServices['mockRoleRepo'];
  let mockGroupRepo: TaskServices['mockGroupRepo'];
  let taskReads: TaskServices['taskReads'];
  let taskNotices: TaskServices['taskNotices'];
  let taskCompletions: TaskServices['taskCompletions'];
  let taskEdits: TaskServices['taskEdits'];
  let taskGroups: TaskServices['taskGroups'];
  let taskCreates: TaskServices['taskCreates'];
  let taskAudiences: TaskServices['taskAudiences'];

  beforeEach(async () => {
    ({
      mockTaskRepo,
      mockMemberRepo,
      mockUserRepo,
      mockNotificationService,
      mockRbac,
      mockTierRepo,
      mockRoleRepo,
      mockGroupRepo,
      taskReads,
      taskNotices,
      taskCompletions,
      taskEdits,
      taskGroups,
      taskCreates,
      taskAudiences,
    } = await taskServices());
  });

  describe('a task for a tier, and a group following a task (#5473)', () => {
    const EXEC = 'aaaaaaaa-0000-4000-8000-000000000001';
    const FOLLOWER = `tier:${EXEC}`;
    const execRole = {
      id: 'role-pres',
      chapter_id: 'ch-1',
      name: 'President',
      tier_id: EXEC,
      permissions: [],
      system_key: null,
    };
    const member = (userId: string, roleIds: string[]) =>
      memberFixture({ ...baseMember, user_id: userId, role_ids: roleIds });
    /** Who holds what: a and b in the Exec board, c a member, d an alum. */
    const holds: Record<string, string[]> = {
      'admin-1': [BASE_ROLE.actives, 'role-pres'],
      'exec-2': [BASE_ROLE.actives, 'role-pres'],
      'user-1': [BASE_ROLE.actives],
      'alum-1': [BASE_ROLE.alumni],
    };

    beforeEach(() => {
      mockMemberRepo.findByChapter.mockResolvedValue(
        Object.entries(holds).map(([id, roles]) => member(id, roles)),
      );
      mockMemberRepo.findByUserAndChapter.mockImplementation((userId) =>
        Promise.resolve(holds[userId] ? member(userId, holds[userId]) : null),
      );
      mockRbac.inclusions.mockResolvedValue(chapterInclusions());
      mockRbac.getChannelAccessHolder.mockImplementation((_c, m) =>
        Promise.resolve(
          accessHolderFromRoles(
            (m?.role_ids ?? []).map((id) =>
              id === 'role-pres'
                ? execRole
                : {
                    id,
                    tier_id: null,
                    permissions: [],
                    system_key: id === BASE_ROLE.alumni ? 'ALUMNI' : null,
                  },
            ),
          ),
        ),
      );
      mockRoleRepo.findByChapter.mockResolvedValue([execRole] as never);
      mockTierRepo.findByChapter.mockResolvedValue([
        { id: EXEC, name: 'Exec board' },
      ] as never);
    });

    it('keeps who can be given a task by name, or as one of a set, in the order given (#6449, #8816)', async () => {
      const asked = ['alum-1', 'user-1', 'not-a-member'];
      await expect(taskAudiences.membersAmong('ch-1', asked)).resolves.toEqual([
        'alum-1',
        'user-1',
      ]);
      await expect(taskAudiences.includedAmong('ch-1', asked)).resolves.toEqual(
        ['user-1'],
      );
      await expect(taskAudiences.membersAmong('ch-1', [])).resolves.toEqual([]);
      await expect(taskAudiences.includedAmong('ch-1', [])).resolves.toEqual(
        [],
      );
    });

    it('gives everyone holding a role in a tier a copy, named for the tier', async () => {
      mockTaskRepo.createGroup.mockResolvedValue([
        { ...baseTask, id: 'c1', assignee_id: 'admin-1', group_id: 'g1' },
        { ...baseTask, id: 'c2', assignee_id: 'exec-2', group_id: 'g1' },
      ]);
      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Plan the retreat',
        audience: 'everyone',
        audience_tier_id: EXEC,
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });
      expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
        expect.objectContaining({
          audience: 'tier',
          target_id: EXEC,
          target_name: 'Exec board',
          assignee_ids: ['admin-1', 'exec-2'],
          followed_by: null,
        }),
      );
      expect(result.group).toMatchObject({
        audience: 'tier',
        target_name: 'Exec board',
        total: 2,
      });
    });

    it('refuses a tier of another chapter, and a tier with a role and group', async () => {
      const base = {
        chapter_id: 'ch-1',
        title: 'Plan the retreat',
        audience: 'everyone' as const,
        created_by: 'admin-1',
        due_date: '2099-03-15',
      };
      await expect(
        taskCreates.create({ ...base, audience_tier_id: 'other-tier' }),
      ).rejects.toThrow("That tier isn't in this chapter");
      await expect(
        taskCreates.create({
          ...base,
          audience_tier_id: EXEC,
          audience_role_id: 'role-1',
        }),
      ).rejects.toThrow('Send one of audience_role_id');
      expect(mockTaskRepo.createGroup).not.toHaveBeenCalled();
    });

    it('keeps the group it is from when the creator is in it', async () => {
      mockTaskRepo.create.mockResolvedValue({
        ...baseTask,
        followed_by: FOLLOWER,
      });
      await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Book the venue',
        assignee_id: 'user-1',
        followed_by: FOLLOWER.toUpperCase().replace('TIER', 'tier'),
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });
      expect(mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ followed_by: FOLLOWER }),
      );
    });

    it('names who a new task is from in the create response, as reads do (#5654)', async () => {
      mockTaskRepo.create.mockResolvedValue({
        ...baseTask,
        followed_by: FOLLOWER,
      });
      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Book the venue',
        assignee_id: 'user-1',
        followed_by: FOLLOWER,
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });
      expect(result.followed_by_name).toBe('Exec board');
    });

    it("names who a group task's copies are from in the create response (#5654)", async () => {
      mockTaskRepo.createGroup.mockResolvedValue([
        {
          ...baseTask,
          id: 'c1',
          assignee_id: 'admin-1',
          group_id: 'g1',
          followed_by: FOLLOWER,
        },
        {
          ...baseTask,
          id: 'c2',
          assignee_id: 'exec-2',
          group_id: 'g1',
          followed_by: FOLLOWER,
        },
      ]);
      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Plan the retreat',
        assignee_ids: ['admin-1', 'exec-2'],
        followed_by: FOLLOWER,
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });
      expect(result.id).toBe('c1');
      expect(result.followed_by_name).toBe('Exec board');
    });

    it('keeps the create when the name of who it is from cannot be read (#5654)', async () => {
      mockTaskRepo.create.mockResolvedValue({
        ...baseTask,
        followed_by: FOLLOWER,
      });
      jest
        .spyOn(taskAudiences, 'liveNames')
        .mockRejectedValueOnce(new Error('read failed'));
      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Book the venue',
        assignee_id: 'user-1',
        followed_by: FOLLOWER,
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });
      expect(result.id).toBe(baseTask.id);
      expect(result.followed_by_name).toBeNull();
    });

    it('gives a task from no one a null name in the create response', async () => {
      mockTaskRepo.create.mockResolvedValue({ ...baseTask });
      const result = await taskCreates.create({
        chapter_id: 'ch-1',
        title: 'Book the venue',
        assignee_id: 'user-1',
        created_by: 'admin-1',
        due_date: '2099-03-15',
      });
      expect(result.followed_by_name).toBeNull();
    });

    it.each([
      ['a group the creator is not in', 'user-1', FOLLOWER, "you're in"],
      [
        'a tier of no chapter',
        'admin-1',
        'tier:bbbbbbbb-0000-4000-8000-000000000001',
        "can't be what a task is from",
      ],
      ['an entry that is not one', 'admin-1', 'exec board', 'followed_by is'],
    ])('refuses %s, writing nothing', async (_, creator, entry, message) => {
      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Book the venue',
          assignee_id: 'user-1',
          followed_by: entry,
          created_by: creator,
          due_date: '2099-03-15',
        }),
      ).rejects.toThrow(message);
      expect(mockTaskRepo.create).not.toHaveBeenCalled();
    });

    it('refuses a follower on a repeating task', async () => {
      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Take out the trash',
          assignee_id: 'user-1',
          followed_by: FOLLOWER,
          recurrence_rule: 'FREQ=WEEKLY',
          created_by: 'admin-1',
          due_date: '2099-03-15',
        }),
      ).rejects.toThrow(
        "A repeating task can't be from a tier, role or class yet.",
      );
    });

    it("lists a member's own tasks and the ones their groups follow, without the proof", async () => {
      const followed: Task = {
        ...baseTask,
        id: 'followed',
        assignee_id: 'user-1',
        followed_by: FOLLOWER,
        status: TaskStatus.COMPLETED,
        proof_kind: 'photo',
        proof_link: 'https://example.test/proof',
      };
      mockTaskRepo.findByChapter.mockResolvedValue([followed]);
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({
          photos: [
            {
              id: 'p-ref',
              task_id: 'followed',
              kind: 'reference',
              position: 0,
              storage_path: 'chapters/ch-1/tasks/user-1/ref.jpg',
            },
            {
              id: 'p-proof',
              task_id: 'followed',
              kind: 'proof',
              position: 0,
              storage_path: 'chapters/ch-1/tasks/user-1/proof.jpg',
            },
          ] as never,
          names: [{ id: EXEC, name: 'Exec board' }],
        }),
      );
      const follows = await taskAudiences.followEntriesOf('ch-1', 'exec-2');
      const [view] = await taskReads.list('ch-1', 'exec-2', false, {}, follows);

      expect(follows).toContain(FOLLOWER);
      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith(
        'ch-1',
        expect.objectContaining({
          assigneeId: 'exec-2',
          orFollowedBy: follows,
        }),
      );
      expect(view.proof_link).toBeNull();
      expect(view.photos?.map((photo) => photo.id)).toEqual(['p-ref']);
      expect(view.followed_by_name).toBe('Exec board');
    });

    it('reads who follows live: in the group now, never an alum or an outsider', async () => {
      const task = { assignee_id: 'user-1', followed_by: FOLLOWER };
      expect(await taskAudiences.mayRead(task, 'ch-1', 'exec-2', false)).toBe(
        true,
      );
      expect(await taskAudiences.mayRead(task, 'ch-1', 'user-1', false)).toBe(
        true,
      );
      expect(await taskAudiences.mayRead(task, 'ch-1', 'alum-1', false)).toBe(
        false,
      );
      expect(await taskAudiences.mayRead(task, 'ch-1', 'nobody', false)).toBe(
        false,
      );
      expect(
        await taskAudiences.mayRead(
          { ...task, followed_by: null },
          'ch-1',
          'exec-2',
          false,
        ),
      ).toBe(false);

      // exec-2 leaves the Exec board: the next read refuses them; a member
      // given its role since can read it.
      holds['exec-2'] = [BASE_ROLE.actives];
      holds['user-2'] = ['role-pres'];
      try {
        expect(await taskAudiences.mayRead(task, 'ch-1', 'exec-2', false)).toBe(
          false,
        );
        expect(await taskAudiences.mayRead(task, 'ch-1', 'user-2', false)).toBe(
          true,
        );
      } finally {
        holds['exec-2'] = [BASE_ROLE.actives, 'role-pres'];
        delete holds['user-2'];
      }
    });

    it('tells the following group when it is finished: an officer to review, the rest that it is done', async () => {
      const inProgress: Task = {
        ...baseTask,
        assignee_id: 'user-1',
        created_by: 'someone-else',
        followed_by: FOLLOWER,
        status: TaskStatus.IN_PROGRESS,
      };
      mockTaskRepo.findById.mockResolvedValue(inProgress);
      mockTaskRepo.updateIfMatches.mockResolvedValue({
        ...inProgress,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      });
      mockRbac.findUserIdsWithPermissions.mockResolvedValue(['admin-1']);
      mockUserRepo.findByIds.mockResolvedValue([
        userFixture({ id: 'user-1', display_name: 'Sam' }),
      ] as User[]);

      await taskCompletions.updateStatus(
        'task-1',
        'ch-1',
        'user-1',
        false,
        TaskStatus.COMPLETED,
      );

      const pushes = mockNotificationService.notifyUser.mock.calls;
      const to = (userId: string) => pushes.find(([id]) => id === userId)?.[2];
      expect(to('admin-1')).toMatchObject({
        title: 'Sam submitted: Test Task',
        data: { target: { view: 'review' } },
      });
      expect(to('exec-2')).toMatchObject({
        title: 'Sam finished: Test Task',
        body: 'From Exec board · Waiting on an officer',
        // Marked, so reopening the completion clears it (#5732).
        data: {
          about: 'task-completed',
          target: { screen: 'tasks', taskId: 'task-1' },
        },
      });
      // The assignee hears nothing about their own task.
      expect(pushes.filter(([id]) => id === 'user-1')).toHaveLength(0);
    });

    it("changes a group task's follower on every copy, and clears it", async () => {
      const copy: Task = {
        ...baseTask,
        group_id: 'g1',
        followed_by: null,
      };
      mockTaskRepo.findById.mockResolvedValue(copy);
      await taskGroups.updateGroup('task-1', 'ch-1', 'admin-1', {
        followed_by: FOLLOWER,
      });
      expect(mockTaskRepo.setGroupFollower).toHaveBeenCalledWith(
        'ch-1',
        'g1',
        FOLLOWER,
      );
      expect(mockTaskRepo.updateUnconfirmed).not.toHaveBeenCalled();

      mockTaskRepo.findById.mockResolvedValue({
        ...copy,
        followed_by: FOLLOWER,
      });
      await taskGroups.updateGroup('task-1', 'ch-1', 'user-1', {
        followed_by: null,
      });
      expect(mockTaskRepo.setGroupFollower).toHaveBeenLastCalledWith(
        'ch-1',
        'g1',
        null,
      );
    });

    it("lets any officer keep a task's follower, but only set one they are in", async () => {
      mockTaskRepo.findById.mockResolvedValue({
        ...baseTask,
        followed_by: FOLLOWER,
      });
      mockTaskRepo.updateUnconfirmed.mockResolvedValue({
        ...baseTask,
        title: 'New title',
        followed_by: FOLLOWER,
      });
      await taskEdits.update('task-1', 'ch-1', 'user-1', {
        title: 'New title',
        followed_by: FOLLOWER,
      });
      expect(mockTaskRepo.updateUnconfirmed).toHaveBeenCalledWith(
        'task-1',
        'ch-1',
        { title: 'New title' },
      );

      mockTaskRepo.findById.mockResolvedValue(baseTask);
      await expect(
        taskEdits.update('task-1', 'ch-1', 'user-1', { followed_by: FOLLOWER }),
      ).rejects.toThrow("you're in");
    });

    it('lets a group follow a task: its members read it live and hear when it is done', async () => {
      const GROUP = 'bbbbbbbb-0000-4000-8000-0000000000c1';
      const entry = `group:${GROUP}`;
      const inGroup = new Set(['user-2']);
      mockRbac.getChannelAccessHolder.mockImplementation((_c, m, withGroups) =>
        Promise.resolve(
          accessHolderFromRoles(
            [],
            withGroups && m && inGroup.has(m.user_id) ? [GROUP] : [],
          ),
        ),
      );
      holds['user-2'] = ['role-1'];
      mockMemberRepo.findByChapter.mockResolvedValue(
        Object.entries(holds).map(([id, roles]) => member(id, roles)),
      );
      mockGroupRepo.findById.mockResolvedValue({
        id: GROUP,
        name: 'Social committee',
        kind: 'pledge_class',
      } as never);
      mockGroupRepo.findMemberIds.mockImplementation(() =>
        Promise.resolve([...inGroup]),
      );
      try {
        const task = { assignee_id: 'user-1', followed_by: entry };
        expect(await taskAudiences.mayRead(task, 'ch-1', 'user-2', false)).toBe(
          true,
        );
        expect(
          await taskNotices.followerRecipients(
            { ...task, id: 't', created_by: 'admin-1' },
            'ch-1',
          ),
        ).toEqual(['user-2']);
        // Taken out of the group: no read, no push.
        inGroup.delete('user-2');
        expect(await taskAudiences.mayRead(task, 'ch-1', 'user-2', false)).toBe(
          false,
        );
        expect(
          await taskNotices.followerRecipients(
            { ...task, id: 't', created_by: 'admin-1' },
            'ch-1',
          ),
        ).toEqual([]);
        // A class year opens nothing, so it follows nothing.
        inGroup.add('user-2');
        mockGroupRepo.findById.mockResolvedValue({
          id: GROUP,
          name: 'Class of 2027',
          kind: 'class_year',
        } as never);
        expect(
          await taskNotices.followerRecipients(
            { ...task, id: 't', created_by: 'admin-1' },
            'ch-1',
          ),
        ).toEqual([]);
      } finally {
        delete holds['user-2'];
      }
    });

    it('neither pushes nor shows a followed task to a holder of a role with Tasks off, in the group or not (#8816)', async () => {
      const GROUP = 'bbbbbbbb-0000-4000-8000-0000000000c1';
      const off = {
        id: BASE_ROLE.alumni,
        chapter_id: 'ch-1',
        system_key: 'ALUMNI',
        included_in_tasks: false,
      };
      mockRoleRepo.findByChapter.mockResolvedValue([execRole, off] as never);
      mockGroupRepo.findById.mockResolvedValue({
        id: GROUP,
        name: 'Social committee',
        kind: 'pledge_class',
      } as never);
      mockGroupRepo.findMemberIds.mockResolvedValue(['exec-2', 'alum-exec']);
      holds['alum-exec'] = [BASE_ROLE.alumni, 'role-pres'];
      mockMemberRepo.findByChapter.mockResolvedValue(
        Object.entries(holds).map(([id, roles]) => member(id, roles)),
      );
      try {
        for (const followed_by of [FOLLOWER, `group:${GROUP}`]) {
          const task = {
            id: 't',
            assignee_id: 'user-1',
            created_by: 'admin-1',
            followed_by,
          };
          expect(await taskNotices.followerRecipients(task, 'ch-1')).toEqual([
            'exec-2',
          ]);
          expect(
            await taskAudiences.mayRead(task, 'ch-1', 'alum-exec', false),
          ).toBe(false);
        }
      } finally {
        delete holds['alum-exec'];
      }
    });

    it("pushes the tier's role holders only, as it reads, and refuses the Everyone tier", async () => {
      const MEMBERS = 'aaaaaaaa-0000-4000-8000-000000000009';
      mockRoleRepo.findByChapter.mockResolvedValue([
        execRole,
        {
          id: 'role-everyone',
          chapter_id: 'ch-1',
          name: 'Member',
          tier_id: MEMBERS,
          permissions: [],
          system_key: 'EVERYONE',
        },
      ] as never);
      mockTierRepo.findByChapter.mockResolvedValue([
        { id: EXEC, name: 'Exec board' },
        { id: MEMBERS, name: 'Members' },
      ] as never);
      expect(
        await taskNotices.followerRecipients(
          {
            id: 't',
            assignee_id: 'user-1',
            created_by: 'someone',
            followed_by: FOLLOWER,
          },
          'ch-1',
        ),
      ).toEqual(['admin-1', 'exec-2']);
      await expect(
        taskCreates.create({
          chapter_id: 'ch-1',
          title: 'Book the venue',
          assignee_id: 'user-1',
          followed_by: `tier:${MEMBERS}`,
          created_by: 'admin-1',
          due_date: '2099-03-15',
        }),
      ).rejects.toThrow("can't be what a task is from");
    });

    it('refuses a tier nobody holds a role in, and reads a tier holding Everyone as the chapter', async () => {
      const EMPTY = 'aaaaaaaa-0000-4000-8000-000000000008';
      const ALL = 'aaaaaaaa-0000-4000-8000-000000000007';
      mockRoleRepo.findByChapter.mockResolvedValue([
        execRole,
        { id: 'role-unheld', name: 'Historian', tier_id: EMPTY },
        {
          id: 'role-everyone',
          name: 'Member',
          tier_id: ALL,
          system_key: 'EVERYONE',
        },
      ] as never);
      mockTierRepo.findByChapter.mockResolvedValue([
        { id: EMPTY, name: 'Chairs' },
        { id: ALL, name: 'Members' },
      ] as never);
      const base = {
        chapter_id: 'ch-1',
        title: 'Fill out the form',
        audience: 'everyone' as const,
        created_by: 'admin-1',
        due_date: '2099-03-15',
      };
      await expect(
        taskCreates.create({ ...base, audience_tier_id: EMPTY }),
      ).rejects.toThrow('Nobody holds a role in that tier yet');
      mockTaskRepo.createGroup.mockResolvedValue([
        { ...baseTask, id: 'c1', assignee_id: 'admin-1', group_id: 'g1' },
      ]);
      await taskCreates.create({ ...base, audience_tier_id: ALL });
      expect(mockTaskRepo.createGroup).toHaveBeenCalledWith(
        expect.objectContaining({
          // Alumni left out; everyone else, holder or not.
          assignee_ids: expect.arrayContaining(['admin-1', 'exec-2', 'user-1']),
        }),
      );
      expect(
        mockTaskRepo.createGroup.mock.calls[0][0].assignee_ids,
      ).not.toContain('alum-1');
    });

    it('never tells the creator twice when they are in the following group', async () => {
      const inProgress: Task = {
        ...baseTask,
        assignee_id: 'user-1',
        created_by: 'admin-1',
        followed_by: FOLLOWER,
        status: TaskStatus.IN_PROGRESS,
      };
      mockTaskRepo.findById.mockResolvedValue(inProgress);
      mockTaskRepo.updateIfMatches.mockResolvedValue({
        ...inProgress,
        status: TaskStatus.COMPLETED,
        completed_at: '2026-02-26T18:30:00.000Z',
      });
      mockRbac.findUserIdsWithPermissions.mockResolvedValue(['admin-1']);
      await taskCompletions.updateStatus(
        'task-1',
        'ch-1',
        'user-1',
        false,
        TaskStatus.COMPLETED,
      );
      const to = mockNotificationService.notifyUser.mock.calls.map(
        ([id]) => id,
      );
      expect(to.filter((id) => id === 'admin-1')).toHaveLength(1);
      expect(to).toContain('exec-2');
    });

    it("keeps a follower's read free of the reply and the send-back reason", () => {
      const view = taskReads.asReadBy(
        {
          ...asView(baseTask),
          assignee_id: 'user-1',
          completion_note: 'Paid with my own card',
          sent_back_reason: 'Wrong vendor',
          proof_link: 'https://example.test/receipt',
          photos: [],
        },
        'exec-2',
        false,
      );
      expect(view).toMatchObject({
        completion_note: null,
        sent_back_reason: null,
        proof_link: null,
      });
    });

    it("refuses one copy's own follower, and changes nothing when a group edit is refused", async () => {
      const copy: Task = { ...baseTask, group_id: 'g1', followed_by: null };
      mockTaskRepo.findById.mockResolvedValue(copy);
      await expect(
        taskEdits.update('task-1', 'ch-1', 'admin-1', {
          followed_by: FOLLOWER,
        }),
      ).rejects.toThrow('scope "group"');

      // Every copy confirmed: the title can't change, so neither does who
      // it is from.
      mockTaskRepo.findGroupCopies.mockResolvedValue([
        { ...copy, points_awarded: true },
      ]);
      await expect(
        taskGroups.updateGroup('task-1', 'ch-1', 'admin-1', {
          followed_by: FOLLOWER,
          title: 'New title',
        }),
      ).rejects.toThrow('Every copy is already confirmed');
      expect(mockTaskRepo.setGroupFollower).not.toHaveBeenCalled();
    });
  });
});
