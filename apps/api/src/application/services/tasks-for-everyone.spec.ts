import { inclusionCases, OFFICE } from '#test/helpers/inclusion-cases.fixture';
import {
  BASE_ROLE,
  chapterInclusions,
  inclusionRole,
} from '#test/helpers/inclusions.fixture';
import {
  baseMember,
  baseTask,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import {
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';
import type { Meeting } from '#domain/entities/meeting.entity';
import type { OpenTask } from '#domain/entities/open-task.entity';
import type { CreateTaskInput } from './task-inputs';
import { TaskSuggestionKind } from './ai-suggestion-task-kind';
import { MeetingTaskSuggestionsService } from './meeting-task-suggestions.service';
import { OpenTaskService } from './open-task.service';

const CHAPTER = 'ch-1';
const OFFICER = '11111111-1111-4111-8111-111111111111';
const ACTIVE = '22222222-2222-4222-8222-222222222222';
/** The member each case is about. */
const MEMBER = '33333333-3333-4333-8333-333333333333';
const MEETING = '44444444-4444-4444-8444-444444444444';

const posting = (over: Partial<OpenTask> = {}): OpenTask => ({
  id: 'posting-1',
  chapter_id: CHAPTER,
  created_by: OFFICER,
  title: 'Drive to the store',
  description: null,
  due_date: '2099-11-21',
  due_at: null,
  point_reward: null,
  proof_kind: 'none',
  subtask_titles: [],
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

/**
 * Who a task for everyone reaches (#8816), whichever way it is made, read as
 * each member of `inclusionCases`. The task services are the real ones over
 * one chapter: an officer and an active, who are always included, and the
 * member the case is about.
 */
describe('a task for everyone (#8816)', () => {
  let services: TaskServices;
  let openTasks: OpenTaskService;
  let claim: jest.Mock;
  let postings: OpenTask[];

  /** The chapter's roles, and what the member the case is about holds. */
  const chapter = (
    inclusions: RoleInclusions,
    memberRoleIds: readonly string[],
    roles: readonly { id: string }[] = [],
  ) => {
    const members = [
      { user_id: OFFICER, role_ids: [BASE_ROLE.actives] },
      { user_id: ACTIVE, role_ids: [BASE_ROLE.actives] },
      { user_id: MEMBER, role_ids: [...memberRoleIds] },
    ].map((member) => ({ ...baseMember, ...member }));
    services.mockRbac.inclusions.mockResolvedValue(inclusions);
    services.mockMemberRepo.findByChapter.mockResolvedValue(members);
    services.mockMemberRepo.findByUserAndChapter.mockImplementation(
      async (userId) => members.find((m) => m.user_id === userId) ?? null,
    );
    services.mockRoleRepo.findByChapter.mockResolvedValue(
      roles.map((role) => ({ name: role.id, ...role })) as never,
    );
  };

  beforeEach(async () => {
    services = await taskServices();
    services.mockTaskRepo.createGroup.mockImplementation(async (input) =>
      input.assignee_ids.map((assignee_id) => ({
        ...baseTask,
        id: `copy-${assignee_id}`,
        group_id: 'group-1',
        assignee_id,
      })),
    );
    postings = [posting()];
    claim = jest.fn().mockResolvedValue({
      ok: true,
      task: { ...baseTask, assignee_id: MEMBER },
    });
    services.mockTaskRepo.findById.mockResolvedValue(baseTask);
    openTasks = new OpenTaskService(
      {
        findOpen: jest.fn(async () => postings),
        findById: jest.fn(async () => postings[0]),
        claim,
      } as never,
      services.mockTaskRepo,
      services.mockUserRepo as never,
      services.taskAudiences,
      services.taskReads,
      services.taskPhotos,
      services.taskNotices,
      services.mockNotificationService as never,
    );
  });

  const create = (over: Partial<CreateTaskInput>) =>
    services.taskCreates.create({
      chapter_id: CHAPTER,
      created_by: OFFICER,
      title: 'Submit your housing form',
      due_date: '2099-11-21',
      ...over,
    });
  /** Who got a copy. */
  const reached = () =>
    services.mockTaskRepo.createGroup.mock.calls[0]?.[0].assignee_ids;

  /** Frapp Intelligence's suggested task, accepted. */
  const accept = (
    who: Record<string, unknown>,
    source = { type: 'ask', id: 'ask-1' },
  ) => {
    const kind = new TaskSuggestionKind(
      services.taskReads,
      services.taskCreates,
      services.taskAudiences,
      openTasks,
      {
        invitedMemberIdsOf: jest.fn(async () => [OFFICER, ACTIVE, MEMBER]),
      } as never,
      {} as never,
    );
    const payload = kind.normalizeProposal(
      { title: 'Submit your housing form', due_date: '2099-11-21', ...who },
      { sourceType: source.type },
    )!;
    return kind.commit({
      chapterId: CHAPTER,
      userId: OFFICER,
      payload,
      source,
    });
  };

  /** Minutes posting with one action item for everyone the meeting invites. */
  const postMinutes = (item: Record<string, unknown>) => {
    const service = new MeetingTaskSuggestionsService(
      {
        invitedMemberIds: jest.fn(async () => [OFFICER, ACTIVE, MEMBER]),
      } as never,
      {} as never,
      {} as never,
      services.taskReads,
      services.taskEdits,
      services.taskCreates,
      services.taskAudiences,
      {} as never,
      {
        claim: jest.fn(async () => true),
        setTask: jest.fn(async () => undefined),
        release: jest.fn(async () => undefined),
      } as never,
      { memberHasAnyPermission: jest.fn(async () => true) } as never,
      {} as never,
      {} as never,
    );
    return service.makePostedTasks(
      {
        id: MEETING,
        chapter_id: CHAPTER,
        status: 'posted',
        content: {
          action_items: [
            {
              text: 'Submit your housing form',
              owner_user_id: null,
              due_date: null,
              ...item,
            },
          ],
        },
      } as unknown as Meeting,
      OFFICER,
      { tasks: true, meetings: true },
    );
  };

  /** Every way a task for everyone is made. */
  const WAYS: Record<string, () => Promise<unknown>> = {
    'the task form': () =>
      create({
        assignee_id: null,
        assignee_ids: null,
        audience: 'everyone',
        audience_role_id: null,
        audience_group_id: null,
        audience_also_role_ids: [],
        audience_also_no_base_role: false,
      }),
    // From before the switches: it sends neither of the fields that add
    // someone back.
    'an older app': () => create({ audience: 'everyone' }),
    'the Everyone role, named': () =>
      create({ audience: 'everyone', audience_role_id: 'role-everyone' }),
    'posted minutes': () => postMinutes({ audience: 'invited' }),
    'Frapp Intelligence, asked': () => accept({ audience: 'everyone' }),
    'Frapp Intelligence, from minutes': () =>
      accept(
        { audience: 'invited', meeting_invited: true },
        { type: 'meeting', id: MEETING },
      ),
  };

  describe.each(Object.keys(WAYS))('made by %s', (way) => {
    it.each(inclusionCases('tasks'))(
      'reads $who as included: $included',
      async ({ roles, roleIds, included }) => {
        chapter(new RoleInclusions(roles), roleIds, [
          { id: 'role-everyone', system_key: 'EVERYONE' } as { id: string },
        ]);
        await WAYS[way]();
        expect(reached()).toEqual(
          included ? [OFFICER, ACTIVE, MEMBER] : [OFFICER, ACTIVE],
        );
      },
    );
  });

  describe('up for grabs', () => {
    it.each(inclusionCases('tasks'))(
      'reads $who as offered one: $included, by its id too',
      async ({ roles, roleIds, included }) => {
        chapter(new RoleInclusions(roles), roleIds);
        const listed = await openTasks.list(CHAPTER, MEMBER, false);
        expect(listed.map((view) => view.id)).toEqual(
          included ? ['posting-1'] : [],
        );
        const taken = openTasks.claim(CHAPTER, 'posting-1', MEMBER);
        if (included) {
          await taken;
          expect(claim).toHaveBeenCalledTimes(1);
        } else {
          await expect(taken).rejects.toThrow(NotAllowedError);
          expect(claim).not.toHaveBeenCalled();
        }
      },
    );
  });

  describe('adding back who is left out', () => {
    const roles = [{ id: BASE_ROLE.alumni }, { id: OFFICE }];

    it('adds the holders of a role with audience_also_role_ids', async () => {
      chapter(chapterInclusions(), [BASE_ROLE.alumni], roles);
      await create({
        audience: 'everyone',
        audience_also_role_ids: [BASE_ROLE.alumni],
      });
      expect(reached()).toEqual([OFFICER, ACTIVE, MEMBER]);
    });

    it('adds members with no base role with audience_also_no_base_role', async () => {
      chapter(chapterInclusions([inclusionRole(OFFICE)]), [OFFICE], roles);
      await create({ audience: 'everyone', audience_also_no_base_role: true });
      expect(reached()).toEqual([OFFICER, ACTIVE, MEMBER]);
    });

    it('adds only whom each names', async () => {
      chapter(chapterInclusions(), [BASE_ROLE.alumni], roles);
      await create({ audience: 'everyone', audience_also_no_base_role: true });
      expect(reached()).toEqual([OFFICER, ACTIVE]);
    });

    it("refuses a role that isn't the chapter's", async () => {
      chapter(chapterInclusions(), [BASE_ROLE.alumni], roles);
      await expect(
        create({
          audience: 'everyone',
          audience_also_role_ids: ['role-elsewhere'],
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(services.mockTaskRepo.createGroup).not.toHaveBeenCalled();
    });

    it.each([
      { assignee_id: MEMBER, audience_also_no_base_role: true },
      {
        audience: 'everyone' as const,
        audience_role_id: OFFICE,
        audience_also_role_ids: [BASE_ROLE.alumni],
      },
    ])('refuses one beside a narrower answer: %j', async (input) => {
      chapter(chapterInclusions(), [BASE_ROLE.alumni], roles);
      await expect(create(input)).rejects.toThrow(InvalidInputError);
    });
  });

  describe('naming someone left out', () => {
    it.each([
      ['an Alumni holder', [BASE_ROLE.alumni]],
      ['a member with no role', []],
    ])('gives %s a task by name, alone or in a list', async (_who, held) => {
      chapter(chapterInclusions(), held);
      services.mockTaskRepo.create.mockResolvedValue({
        ...baseTask,
        assignee_id: MEMBER,
      });
      await create({ assignee_id: MEMBER });
      expect(services.mockTaskRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ assignee_id: MEMBER }),
      );
      await create({ assignee_ids: [ACTIVE, MEMBER] });
      expect(reached()).toEqual([ACTIVE, MEMBER]);
    });

    it('gives the Alumni role its task, named', async () => {
      chapter(
        chapterInclusions(),
        [BASE_ROLE.alumni],
        [{ id: BASE_ROLE.alumni }],
      );
      await create({
        audience: 'everyone',
        audience_role_id: BASE_ROLE.alumni,
      });
      expect(reached()).toEqual([MEMBER]);
    });

    it('keeps someone minutes name, and posted minutes show they have it', async () => {
      chapter(chapterInclusions(), [BASE_ROLE.alumni]);
      await postMinutes({ assignee_ids: [ACTIVE, MEMBER] });
      expect(reached()).toEqual([ACTIVE, MEMBER]);

      services.mockTaskRepo.findByIds.mockResolvedValue([
        { ...baseTask, id: 'task-1', assignee_id: MEMBER },
      ]);
      const marks = await services.taskReads.doneMarks(CHAPTER, ['task-1']);
      expect(marks.get('task-1')?.who.assignee_ids).toEqual([MEMBER]);
    });
  });
});
