import { OpenTaskService } from './open-task.service';
import { TaskAudienceService } from './task-audience.service';
import type { OpenTask } from '#domain/entities/open-task.entity';
import { TaskStatus, type Task } from '#domain/entities/task.entity';
import type { IOpenTaskRepository } from '#domain/repositories/open-task.repository.interface';
import { memberFixture } from '#test/helpers/entity-fixtures';
import {
  ALL_OFF,
  BASE_ROLE,
  chapterInclusions,
} from '#test/helpers/inclusions.fixture';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

const CHAPTER = 'ch-1';
const OFFICER = 'officer-1';

const posting = (over: Partial<OpenTask> = {}): OpenTask => ({
  id: 'posting-1',
  chapter_id: CHAPTER,
  created_by: OFFICER,
  title: 'Drive to the store',
  description: null,
  due_date: '2099-11-21',
  due_at: null,
  point_reward: 10,
  proof_kind: 'none',
  subtask_titles: ['Get the list'],
  scope: 'chapter',
  scope_id: null,
  scope_name: null,
  scope_user_ids: null,
  also_role_ids: [],
  also_no_base_role: false,
  skips_role_ids: [],
  status: 'open',
  claimed_task_id: null,
  claimed_by: null,
  claimed_at: null,
  meeting_id: null,
  created_at: '2026-11-18T00:00:00.000Z',
  updated_at: '2026-11-18T00:00:00.000Z',
  ...over,
});

const task = (over: Partial<Task> = {}): Task => ({
  id: 'task-9',
  chapter_id: CHAPTER,
  title: 'Drive to the store',
  description: null,
  assignee_id: 'sam',
  created_by: OFFICER,
  due_date: '2099-11-21',
  due_at: null,
  status: TaskStatus.TODO,
  point_reward: 10,
  points_awarded: false,
  completed_at: null,
  completed_by: null,
  confirmed_at: null,
  sent_back_at: null,
  proof_kind: 'none',
  proof_link: null,
  sent_back_reason: null,
  completion_note: null,
  series_id: null,
  occurrence_date: null,
  group_id: null,
  meeting_id: null,
  followed_by: null,
  attachments: [],
  fixed_deadline: false,
  created_at: '2026-11-18T00:00:00.000Z',
  ...over,
});

describe('OpenTaskService (2026-11-18)', () => {
  let repo: jest.Mocked<IOpenTaskRepository>;
  let taskRepo: { findPhotos: jest.Mock };
  let tasks: {
    findById: jest.Mock;
    notifyAssigned: jest.Mock;
    releasePhotos: jest.Mock;
  };
  let notifications: { notifyUser: jest.Mock; timeZoneFor: jest.Mock };
  let roleRepo: { findByChapter: jest.Mock; findByIds: jest.Mock };
  let groupRepo: { findByChapter: jest.Mock; findMemberIds: jest.Mock };
  let service: OpenTaskService;

  beforeEach(() => {
    repo = {
      findById: jest.fn().mockResolvedValue(posting()),
      findOpen: jest.fn().mockResolvedValue([]),
      findByIds: jest.fn().mockResolvedValue([]),
      create: jest.fn(async (data) => posting({ ...data, id: 'posting-1' })),
      updateOpen: jest.fn(),
      deleteOpen: jest.fn(),
      claim: jest.fn().mockResolvedValue({ ok: true, task: task() }),
      release: jest.fn(),
    };
    taskRepo = { findPhotos: jest.fn().mockResolvedValue([]) };
    tasks = {
      findById: jest.fn(async (id: string) => ({ ...task({ id }) })),
      notifyAssigned: jest.fn().mockResolvedValue(undefined),
      releasePhotos: jest.fn().mockResolvedValue(undefined),
    };
    notifications = {
      notifyUser: jest.fn().mockResolvedValue(undefined),
      timeZoneFor: jest.fn().mockResolvedValue(null),
    };
    const members = [
      memberFixture({ user_id: OFFICER, role_ids: [BASE_ROLE.actives] }),
      memberFixture({
        user_id: 'sam',
        role_ids: [BASE_ROLE.actives, 'role-phil'],
      }),
      memberFixture({
        user_id: 'alex',
        role_ids: [BASE_ROLE.actives, 'role-phil'],
      }),
      memberFixture({ user_id: 'jo', role_ids: [BASE_ROLE.actives] }),
      memberFixture({
        user_id: 'alum',
        role_ids: [BASE_ROLE.alumni, 'role-phil'],
      }),
      // Joined, and no officer has given them a base role yet.
      memberFixture({ user_id: 'new', role_ids: [] }),
    ];
    roleRepo = {
      findByChapter: jest.fn().mockResolvedValue([
        {
          id: 'role-phil',
          name: 'Philanthropy Chair',
          system_key: null,
          tier_id: 'tier-chairs',
        },
        { id: 'role-empty', name: 'Treasurer', system_key: null },
        {
          id: BASE_ROLE.alumni,
          name: 'Alumni',
          system_key: 'ALUMNI',
          ...ALL_OFF,
        },
      ]),
      findByIds: jest.fn().mockResolvedValue([]),
    };
    groupRepo = {
      findByChapter: jest
        .fn()
        .mockResolvedValue([{ id: 'grp-1', name: 'Fall 2026' }]),
      findMemberIds: jest.fn().mockResolvedValue(['jo', 'alum']),
    };
    const audiences = new TaskAudienceService(
      { findByChapter: jest.fn().mockResolvedValue(members) } as never,
      roleRepo as never,
      groupRepo as never,
      {
        findByChapter: jest
          .fn()
          .mockResolvedValue([{ id: 'tier-chairs', name: 'Chairs' }]),
      } as never,
      { inclusions: jest.fn().mockResolvedValue(chapterInclusions()) } as never,
    );
    service = new OpenTaskService(
      repo,
      taskRepo as never,
      {
        findByIds: jest.fn(async (ids: string[]) =>
          ids.map((id) => ({ id, display_name: id === 'sam' ? 'Sam' : 'X' })),
        ),
      } as never,
      audiences,
      tasks as never,
      tasks as never,
      tasks as never,
      notifications as never,
    );
  });

  const create = (
    target: Parameters<OpenTaskService['create']>[0]['target'],
    over: Partial<Parameters<OpenTaskService['create']>[0]> = {},
  ) =>
    service.create({
      chapter_id: CHAPTER,
      created_by: OFFICER,
      title: '  Drive to the store ',
      due_date: '2099-11-21',
      point_reward: 10,
      subtasks: ['Get the list', ' '],
      target,
      ...over,
    });

  describe('create', () => {
    it("posts one task for a role's holders, alumni too, and pushes them", async () => {
      const view = await create({ kind: 'role', id: 'role-phil' });

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Drive to the store',
          scope: 'role',
          scope_id: 'role-phil',
          scope_name: 'Philanthropy Chair',
          scope_user_ids: null,
          subtask_titles: ['Get the list'],
          point_reward: 10,
        }),
      );
      expect(view).toMatchObject({
        eligible_count: 3,
        viewer_can_claim: false,
      });
      const pushed = notifications.notifyUser.mock.calls.map((c) => c[0]);
      expect(pushed.sort()).toEqual(['alex', 'alum', 'sam']);
      expect(notifications.notifyUser.mock.calls[0][2]).toMatchObject({
        title: 'Up for grabs: Drive to the store',
        category: 'tasks',
        data: { target: { screen: 'tasks', openTaskId: 'posting-1' } },
      });
      expect(notifications.notifyUser.mock.calls[0][2].body).toMatch(
        /^10 points · Due /,
      );
    });

    it('keeps the minutes it was suggested from, by id (#5562)', async () => {
      await create({ kind: 'chapter' }, { meeting_id: 'meeting-1' });
      expect(repo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ meeting_id: 'meeting-1' }),
      );
      await create({ kind: 'chapter' });
      expect(repo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ meeting_id: null }),
      );
    });

    it('posts one for anyone in the chapter, the officer not pushed', async () => {
      const view = await create({ kind: 'chapter' });

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'chapter', scope_id: null }),
      );
      expect(view).toMatchObject({ eligible_count: 4, viewer_can_claim: true });
      const pushed = notifications.notifyUser.mock.calls.map((c) => c[0]);
      expect(pushed.sort()).toEqual(['alex', 'jo', 'sam']);
    });

    it("keeps a group's members, and the people listed", async () => {
      await create({ kind: 'group', id: 'grp-1' });
      expect(repo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: 'group', scope_name: 'Fall 2026' }),
      );
      await create({ kind: 'people', userIds: ['sam', 'jo', 'sam'] });
      expect(repo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          scope: 'people',
          scope_user_ids: ['sam', 'jo'],
        }),
      );
    });

    it("posts one for a tier's role holders, alumni left out (#5473)", async () => {
      const view = await create({ kind: 'tier', id: 'tier-chairs' });
      expect(repo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          scope: 'tier',
          scope_id: 'tier-chairs',
          scope_name: 'Chairs',
        }),
      );
      expect(view).toMatchObject({ eligible_count: 2 });
    });

    it.each([
      [{ kind: 'tier', id: 'tier-other' }, "That tier isn't in this chapter"],
      [{ kind: 'role', id: 'role-empty' }, 'Nobody holds that role yet'],
      [{ kind: 'people', userIds: ['sam', 'stranger'] }, 'must be a member'],
      [
        { kind: 'chapter', alsoRoleIds: ['role-of-another-chapter'] },
        "That role isn't in this chapter",
      ],
    ] as const)('refuses %j, writing nothing', async (target, message) => {
      await expect(
        create(target as Parameters<typeof create>[0]),
      ).rejects.toThrow(message);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it.each([
      ['the Alumni role', { kind: 'role', id: BASE_ROLE.alumni }, ['alum']],
      [
        'an alum',
        { kind: 'people', userIds: ['sam', 'alum'] },
        ['alum', 'sam'],
      ],
      ['someone new', { kind: 'people', userIds: ['new'] }, ['new']],
      [
        'everyone and the Alumni role',
        { kind: 'chapter', alsoRoleIds: [BASE_ROLE.alumni] },
        ['alex', 'alum', 'jo', 'sam'],
      ],
      [
        'everyone and those with no base role',
        { kind: 'chapter', alsoNoBaseRole: true },
        ['alex', 'jo', 'new', 'sam'],
      ],
    ] as const)('reaches %s when it says so', async (_who, target, reached) => {
      await create(target as unknown as Parameters<typeof create>[0]);
      const pushed = notifications.notifyUser.mock.calls.map((c) => c[0]);
      expect(pushed.sort()).toEqual(reached);
    });

    it('keeps whom it adds, and skips nobody a role or person names', async () => {
      await create({
        kind: 'chapter',
        alsoRoleIds: [BASE_ROLE.alumni, BASE_ROLE.alumni],
        alsoNoBaseRole: true,
      });
      expect(repo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          also_role_ids: [BASE_ROLE.alumni],
          also_no_base_role: true,
          skips_role_ids: [],
        }),
      );
    });

    it('checks the fields as a task does', async () => {
      await expect(
        create({ kind: 'chapter' }, { due_at: '2099-12-30T10:00:00Z' }),
      ).rejects.toThrow('due_at must fall on due_date');
      await expect(create({ kind: 'chapter' }, { title: ' ' })).rejects.toThrow(
        'A task needs a title',
      );
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    beforeEach(() => {
      repo.findOpen.mockResolvedValue([
        posting({ id: 'p-anyone' }),
        posting({
          id: 'p-phil',
          scope: 'role',
          scope_id: 'role-phil',
          scope_name: 'Philanthropy (old name)',
        }),
        posting({
          id: 'p-gone',
          scope: 'group',
          scope_id: 'grp-deleted',
          scope_name: 'Spring 2025',
        }),
      ]);
    });

    it("keeps one member's postings when asked, before who may claim each is read", async () => {
      repo.findOpen.mockResolvedValue([
        posting({ id: 'p-mine', created_by: OFFICER }),
        posting({ id: 'p-theirs', created_by: 'someone-else' }),
      ]);
      const views = await service.list(CHAPTER, OFFICER, true, {
        createdBy: OFFICER,
      });
      expect(views.map((v) => v.id)).toEqual(['p-mine']);
    });

    it('reads no audience when the member asked about has no postings', async () => {
      repo.findOpen.mockResolvedValue([
        posting({ id: 'p-theirs', created_by: 'someone-else' }),
      ]);
      expect(
        await service.list(CHAPTER, OFFICER, true, { createdBy: OFFICER }),
      ).toEqual([]);
    });

    it('gives a member only what they may claim', async () => {
      const views = await service.list(CHAPTER, 'jo', false);
      expect(views.map((v) => v.id)).toEqual(['p-anyone']);
    });

    it('gives an officer every open posting, with the live name or the old one', async () => {
      const views = await service.list(CHAPTER, OFFICER, true);
      expect(
        views.map((v) => [
          v.id,
          v.scope_name,
          v.eligible_count,
          v.viewer_can_claim,
        ]),
      ).toEqual([
        ['p-anyone', null, 4, true],
        ['p-phil', 'Philanthropy Chair', 3, false],
        ['p-gone', 'Spring 2025', 0, false],
      ]);
    });

    it('offers someone left out only what names them', async () => {
      // The alum holds the philanthropy role; nobody gave `new` any.
      expect(
        (await service.list(CHAPTER, 'alum', false)).map((view) => view.id),
      ).toEqual(['p-phil']);
      expect(await service.list(CHAPTER, 'new', false)).toEqual([]);
    });
  });

  describe('claim', () => {
    it('makes the task for the claimer and tells the poster', async () => {
      const view = await service.claim(CHAPTER, 'posting-1', 'sam');

      expect(repo.claim).toHaveBeenCalledWith(
        CHAPTER,
        'posting-1',
        'sam',
        OFFICER,
      );
      expect(view.id).toBe('task-9');
      expect(notifications.notifyUser).toHaveBeenCalledWith(
        OFFICER,
        CHAPTER,
        expect.objectContaining({
          title: 'Sam claimed: Drive to the store',
          data: { target: { screen: 'tasks', taskId: 'task-9' } },
        }),
      );
    });

    it("says the posting's due time in the poster's zone", async () => {
      repo.findById.mockResolvedValue(
        posting({ due_at: '2099-11-21T23:00:00.000Z' }),
      );
      notifications.timeZoneFor.mockResolvedValue('America/New_York');

      await service.claim(CHAPTER, 'posting-1', 'sam');

      expect(notifications.timeZoneFor).toHaveBeenCalledWith(OFFICER);
      const push = notifications.notifyUser.mock.calls[0]![2] as {
        body: string;
      };
      expect(push.body).toContain('6 PM');
    });

    it('tells nobody when the poster claims it', async () => {
      await service.claim(CHAPTER, 'posting-1', OFFICER);
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('answers 409 when another claim got there first', async () => {
      repo.claim.mockResolvedValue({ ok: false, reason: 'taken' });
      await expect(service.claim(CHAPTER, 'posting-1', 'sam')).rejects.toThrow(
        new ConflictError('Someone already claimed this'),
      );
      repo.findById.mockResolvedValue(posting({ status: 'claimed' }));
      await expect(service.claim(CHAPTER, 'posting-1', 'sam')).rejects.toThrow(
        ConflictError,
      );
    });

    it('refuses a member the posting is not for, with 403', async () => {
      repo.findById.mockResolvedValue(
        posting({ scope: 'role', scope_id: 'role-phil' }),
      );
      await expect(service.claim(CHAPTER, 'posting-1', 'jo')).rejects.toThrow(
        NotAllowedError,
      );
      expect(repo.claim).not.toHaveBeenCalled();
    });

    it.each(['alum', 'new'])(
      'refuses %s one for anyone, by its id too, with 403',
      async (userId) => {
        await expect(
          service.claim(CHAPTER, 'posting-1', userId),
        ).rejects.toThrow(NotAllowedError);
        expect(repo.claim).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['alum', { scope: 'role', scope_id: 'role-phil' }],
      ['alum', { scope: 'people', scope_user_ids: ['alum'] }],
      ['alum', { also_role_ids: [BASE_ROLE.alumni] }],
      ['new', { also_no_base_role: true }],
    ] as const)('lets %s claim one that says %j', async (userId, over) => {
      repo.findById.mockResolvedValue(posting(over as Partial<OpenTask>));
      await service.claim(CHAPTER, 'posting-1', userId);
      expect(repo.claim).toHaveBeenCalledTimes(1);
    });

    // Postings from before the switches keep who could claim them.
    it.each([
      { scope: 'role', scope_id: 'role-phil' },
      { scope: 'people', scope_user_ids: ['alum', 'sam'] },
    ] as const)(
      'still refuses an alum one from before the switches: $scope',
      async (over) => {
        repo.findById.mockResolvedValue(
          posting({
            ...(over as Partial<OpenTask>),
            skips_role_ids: [BASE_ROLE.alumni],
          }),
        );
        await expect(
          service.claim(CHAPTER, 'posting-1', 'alum'),
        ).rejects.toThrow(NotAllowedError);
        await service.claim(CHAPTER, 'posting-1', 'sam');
        expect(repo.claim).toHaveBeenCalledTimes(1);
      },
    );

    it('answers 404 for no such posting', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.claim(CHAPTER, 'nope', 'sam')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('assign', () => {
    it('hands it to any member, eligible or not, with the assignment push', async () => {
      repo.findById.mockResolvedValue(
        posting({ scope: 'role', scope_id: 'role-phil' }),
      );
      repo.claim.mockResolvedValue({
        ok: true,
        task: task({ assignee_id: 'jo' }),
      });

      await service.assign(CHAPTER, 'posting-1', OFFICER, 'jo');

      expect(repo.claim).toHaveBeenCalledWith(
        CHAPTER,
        'posting-1',
        'jo',
        OFFICER,
      );
      expect(tasks.notifyAssigned).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'task-9' }),
        OFFICER,
      );
    });

    it('hands it to an alum an officer names, and refuses a non-member', async () => {
      await service.assign(CHAPTER, 'posting-1', OFFICER, 'alum');
      expect(repo.claim).toHaveBeenCalledTimes(1);
      repo.claim.mockClear();
      await expect(
        service.assign(CHAPTER, 'posting-1', OFFICER, 'stranger'),
      ).rejects.toThrow(InvalidInputError);
      expect(repo.claim).not.toHaveBeenCalled();
    });
  });

  describe('release', () => {
    it('gives it back and drops the photos the task held', async () => {
      taskRepo.findPhotos.mockResolvedValue([
        { storage_path: 'chapters/ch-1/tasks/ref.jpg', kind: 'reference' },
      ]);
      repo.release.mockResolvedValue({ ok: true, posting: posting() });

      const view = await service.release(CHAPTER, 'task-9', 'sam');

      expect(repo.release).toHaveBeenCalledWith(CHAPTER, 'task-9', 'sam');
      expect(tasks.releasePhotos).toHaveBeenCalledWith(CHAPTER, [
        'chapters/ch-1/tasks/ref.jpg',
      ]);
      expect(view).toMatchObject({ id: 'posting-1', viewer_can_claim: true });
    });

    it.each([
      ['missing', NotFoundError],
      ['not_assignee', NotAllowedError],
      ['done', ConflictError],
    ] as const)('answers %s with its status', async (reason, error) => {
      repo.release.mockResolvedValue({ ok: false, reason });
      await expect(service.release(CHAPTER, 'task-9', 'sam')).rejects.toThrow(
        error,
      );
      expect(tasks.releasePhotos).not.toHaveBeenCalled();
    });
  });

  describe('update and delete', () => {
    it('edits an open posting', async () => {
      repo.updateOpen.mockResolvedValue(posting({ title: 'Drive to Costco' }));

      await service.update(CHAPTER, 'posting-1', OFFICER, {
        title: ' Drive to Costco ',
        point_reward: 0,
        subtasks: ['A', 'B'],
      });

      expect(repo.updateOpen).toHaveBeenCalledWith(CHAPTER, 'posting-1', {
        title: 'Drive to Costco',
        point_reward: null,
        subtask_titles: ['A', 'B'],
      });
    });

    it('changes who may claim it, and pushes only who newly may (#6302)', async () => {
      repo.findById.mockResolvedValue(
        posting({ scope: 'people', scope_user_ids: ['sam', 'jo'] }),
      );
      repo.updateOpen.mockImplementation(async (_c, _i, changes) =>
        posting({ ...changes }),
      );

      const view = await service.update(CHAPTER, 'posting-1', OFFICER, {
        target: { kind: 'role', id: 'role-phil' },
      });

      expect(repo.updateOpen).toHaveBeenCalledWith(CHAPTER, 'posting-1', {
        scope: 'role',
        scope_id: 'role-phil',
        scope_name: 'Philanthropy Chair',
        scope_user_ids: null,
        also_role_ids: [],
        also_no_base_role: false,
        skips_role_ids: [],
      });
      // Sam could already; Alex and the alum hold the role it names now.
      expect(notifications.notifyUser.mock.calls.map((c) => c[0])).toEqual([
        'alex',
        'alum',
      ]);
      expect(view).toMatchObject({ scope: 'role', eligible_count: 3 });
    });

    it('opens it to the chapter, the editor never pushed (#6302)', async () => {
      repo.findById.mockResolvedValue(
        posting({ scope: 'people', scope_user_ids: ['sam', 'alex'] }),
      );
      repo.updateOpen.mockImplementation(async (_c, _i, changes) =>
        posting({ ...changes }),
      );

      await service.update(CHAPTER, 'posting-1', OFFICER, {
        target: { kind: 'chapter' },
      });

      expect(repo.updateOpen).toHaveBeenCalledWith(
        CHAPTER,
        'posting-1',
        expect.objectContaining({ scope: 'chapter', scope_id: null }),
      );
      expect(notifications.notifyUser.mock.calls.map((c) => c[0])).toEqual([
        'jo',
      ]);
    });

    it('refuses a scope nobody is in, and pushes nobody when a claim wins (#6302)', async () => {
      await expect(
        service.update(CHAPTER, 'posting-1', OFFICER, {
          target: { kind: 'role', id: 'role-empty' },
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(repo.updateOpen).not.toHaveBeenCalled();

      repo.findById
        .mockResolvedValueOnce(
          posting({ scope: 'people', scope_user_ids: ['sam', 'jo'] }),
        )
        .mockResolvedValueOnce(posting({ status: 'claimed' }));
      repo.updateOpen.mockResolvedValue(null);
      await expect(
        service.update(CHAPTER, 'posting-1', OFFICER, {
          target: { kind: 'chapter' },
        }),
      ).rejects.toThrow(ConflictError);
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('refuses null proof or checklist with 400, never a failed write', async () => {
      await expect(
        service.update(CHAPTER, 'posting-1', OFFICER, {
          proof_kind: null as unknown as undefined,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        service.update(CHAPTER, 'posting-1', OFFICER, {
          subtasks: null as unknown as undefined,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(repo.updateOpen).not.toHaveBeenCalled();
    });

    it('refuses an edit or a delete once claimed, with 409', async () => {
      repo.findById.mockResolvedValue(posting({ status: 'claimed' }));
      await expect(
        service.update(CHAPTER, 'posting-1', OFFICER, { title: 'X' }),
      ).rejects.toThrow(ConflictError);
      repo.deleteOpen.mockResolvedValue(false);
      await expect(service.delete(CHAPTER, 'posting-1')).rejects.toThrow(
        ConflictError,
      );
    });

    it('answers 409 when a claim lands mid-edit', async () => {
      repo.updateOpen.mockResolvedValue(null);
      repo.findById
        .mockResolvedValueOnce(posting())
        .mockResolvedValueOnce(posting({ status: 'claimed' }));
      await expect(
        service.update(CHAPTER, 'posting-1', OFFICER, { title: 'X' }),
      ).rejects.toThrow(ConflictError);
    });

    it('deletes an open posting, and answers 404 for none', async () => {
      repo.deleteOpen.mockResolvedValue(true);
      await expect(
        service.delete(CHAPTER, 'posting-1'),
      ).resolves.toBeUndefined();
      repo.deleteOpen.mockResolvedValue(false);
      repo.findById.mockResolvedValue(null);
      await expect(service.delete(CHAPTER, 'posting-1')).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
