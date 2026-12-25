import { Test, TestingModule } from '@nestjs/testing';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  Task,
  TaskStatus,
  type TaskPhoto,
  type TaskPhotoKind,
  type TaskReadDetails,
} from '#domain/entities/task.entity';
import type { Member } from '#domain/entities/member.entity';
import { NotificationService } from '../../src/application/services/notification.service';
import { ChatSendService } from '../../src/application/services/chat-send.service';
import { RbacService } from '../../src/application/services/rbac.service';
import { TaskAudienceService } from '../../src/application/services/task-audience.service';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import { accessHolderFromRoles } from '#domain/utils/channel-access';
import { OPEN_TASK_REPOSITORY } from '#domain/repositories/open-task.repository.interface';
import { TASK_EXTENSION_REQUEST_REPOSITORY } from '#domain/repositories/task-extension-request.repository.interface';
import type { IOpenTaskRepository } from '#domain/repositories/open-task.repository.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { memberFixture } from './entity-fixtures';
import { everyoneIncluded } from './inclusions.fixture';
import { frappLinkRepoMocks } from './frapp-link-repos.fixture';
import { FrappLinkChecker } from '../../src/application/services/frapp-link/frapp-link-checker.service';
import { TaskReadService } from '../../src/application/services/task-read.service';
import { TaskViewService } from '../../src/application/services/task-view.service';
import { TaskPhotoService } from '../../src/application/services/task-photo.service';
import { TaskNoticeService } from '../../src/application/services/task-notice.service';
import { TaskCardService } from '../../src/application/services/task-card.service';
import { TaskCreateService } from '../../src/application/services/task-create.service';
import { TaskEditService } from '../../src/application/services/task-edit.service';
import { TaskCompletionService } from '../../src/application/services/task-completion.service';
import { TaskGroupService } from '../../src/application/services/task-group.service';
import { InvalidInputError } from '#domain/errors/domain-error';

/** What `task_read_details` returns for tasks with nothing attached (#5746). */
export function noDetails(
  over: Partial<TaskReadDetails> = {},
): TaskReadDetails {
  return {
    subtasks: [],
    photos: [],
    series: [],
    groups: [],
    copy_states: [],
    claimed_from: [],
    extensions: [],
    names: [],
    ...over,
  };
}

/** A send-back's caller: an officer who isn't the assignee (#5917). */
export const ADMIN = { actorUserId: 'admin-1' };

export const baseTask: Task = {
  id: 'task-1',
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
  created_at: '2026-02-26T00:00:00.000Z',
};

/**
 * A task as the read paths return it (#1051). `create` deliberately does not
 * go through `toDisplayStatus`, which is why its assertions still compare
 * against the bare entity.
 */
export const asView = (task: Task) => ({ ...task, stored_status: task.status });

export const baseMember: Member = memberFixture({
  role_ids: ['role-1'],
  has_completed_onboarding: true,
  created_at: '2026-02-01T00:00:00.000Z',
  updated_at: '2026-02-01T00:00:00.000Z',
});

/**
 * A photo path in its uploader's own folder (#6337): the officer who creates or
 * edits (`admin-1`).
 */
export const REF = 'chapters/ch-1/tasks/admin-1/p1/mess.jpg';

/** The same for the assignee who marks done (`user-1`). */
export const PROOF = 'chapters/ch-1/tasks/user-1/p2/done.jpg';

export const photo = (
  id: string,
  kind: TaskPhotoKind,
  storage_path: string,
  position = 0,
): TaskPhoto => ({
  id,
  task_id: 'task-1',
  chapter_id: 'ch-1',
  kind,
  storage_path,
  position,
  created_by: 'user-1',
  created_at: '2026-02-26T00:00:00.000Z',
});

export const inProgress = (overrides: Partial<Task> = {}): Task => ({
  ...baseTask,
  status: TaskStatus.IN_PROGRESS,
  ...overrides,
});

/** The body a refused (400) write answers with. */
export const refusalOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).getResponse();
};

/**
 * The shared fixture for the task service specs (#8763): one Nest testing
 * module wiring every part of the task service as `TaskModule` does, over the
 * same mocked repositories, so a case in any of their specs runs the real
 * parts together.
 */
export async function taskServices() {
  const mockTaskRepo: jest.Mocked<ITaskRepository> = {
    findById: jest.fn(),
    findByClientMessageId: jest.fn().mockResolvedValue(null),
    recordReminder: jest.fn().mockResolvedValue(false),
    recordNudge: jest.fn().mockResolvedValue(true),
    findByIds: jest.fn().mockResolvedValue([]),
    findByChapter: jest.fn(),
    findSince: jest.fn(),
    countByChapter: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateIfMatches: jest.fn(),
    confirmCompletionAtomic: jest.fn(),
    reopenCompletion: jest.fn(),
    delete: jest.fn(),
    findSubtasks: jest.fn().mockResolvedValue([]),
    createSubtasks: jest.fn().mockResolvedValue([]),
    setSubtaskDone: jest.fn(),
    deleteSubtask: jest.fn(),
    updateUnconfirmed: jest.fn(),
    releaseReminderClaims: jest.fn().mockResolvedValue(undefined),
    isPhotoPathInUse: jest.fn().mockResolvedValue(false),
    findPhotos: jest.fn().mockResolvedValue([]),
    createPhotos: jest.fn().mockResolvedValue([]),
    deletePhotos: jest.fn().mockResolvedValue([]),
    createSeries: jest.fn(),
    findSeries: jest.fn().mockResolvedValue([]),
    findLatestSeriesCopy: jest.fn(),
    updateSeriesIfNext: jest.fn(),
    hasCheckedSubtask: jest.fn().mockResolvedValue(false),
    createGroup: jest.fn(),
    findGroups: jest.fn().mockResolvedValue([]),
    findGroupCopies: jest.fn().mockResolvedValue([]),
    readActivityTasks: jest.fn(),
    readTaskDetails: jest.fn().mockResolvedValue(noDetails()),
    // A projection of the copies: whatever `findGroupCopies` is serving.
    findGroupCopyStates: jest.fn((chapterId: string, ids: string[]) =>
      mockTaskRepo.findGroupCopies(chapterId, ids),
    ),
    deleteGroup: jest.fn().mockResolvedValue(undefined),
    deleteGroupCopies: jest.fn().mockResolvedValue([]),
    addGroupCopies: jest.fn().mockResolvedValue([]),
    setGroupFollower: jest.fn().mockResolvedValue(undefined),
  };
  const mockRbac: jest.Mocked<
    Pick<
      RbacService,
      'inclusions' | 'getChannelAccessHolder' | 'findUserIdsWithPermissions'
    >
  > = {
    // Nobody left out unless a spec gives the chapter roles that do (#8816).
    inclusions: jest.fn().mockResolvedValue(everyoneIncluded()),
    getChannelAccessHolder: jest
      .fn()
      .mockResolvedValue(accessHolderFromRoles([])),
    findUserIdsWithPermissions: jest.fn().mockResolvedValue([]),
  };
  const mockTierRepo: jest.Mocked<Pick<IRoleTierRepository, 'findByChapter'>> =
    {
      findByChapter: jest.fn().mockResolvedValue([]),
    };
  const mockRoleRepo: jest.Mocked<
    Pick<IRoleRepository, 'findByChapter' | 'findByIds'>
  > = {
    findByChapter: jest.fn().mockResolvedValue([]),
    findByIds: jest.fn().mockResolvedValue([]),
  };
  const mockGroupRepo: jest.Mocked<
    Pick<
      IChapterGroupRepository,
      'findByChapter' | 'findMemberIds' | 'findById'
    >
  > = {
    findByChapter: jest.fn().mockResolvedValue([]),
    findMemberIds: jest.fn().mockResolvedValue([]),
    findById: jest.fn().mockResolvedValue(null),
  };
  const mockOpenTaskRepo: jest.Mocked<Pick<IOpenTaskRepository, 'findByIds'>> =
    {
      findByIds: jest.fn().mockResolvedValue([]),
    };

  const mockMemberRepo: jest.Mocked<IMemberRepository> = {
    completeOnboarding: jest.fn(),
    clearChatTimeout: jest.fn(),
    findEndedChatTimeouts: jest.fn(),
    findById: jest.fn(),
    findByUserAndChapter: jest.fn(),
    findByChapter: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findByUser: jest.fn(),
    findChapterMemberIdentities: jest.fn(),
    transferPresidencyAtomic: jest.fn(),
    claimPresidencyAtomic: jest.fn(),
    setRoleIds: jest.fn(),
    setSelfAssignedRole: jest.fn(),
    countByChapter: jest.fn(),
    findShownNicknames: jest.fn().mockResolvedValue(new Map()),
  };

  const mockUserRepo: jest.Mocked<Pick<IUserRepository, 'findByIds'>> = {
    findByIds: jest.fn().mockResolvedValue([]),
  };

  const mockNotificationService: jest.Mocked<
    Pick<
      NotificationService,
      'notifyUser' | 'notifyChapter' | 'retractTaskCompletion' | 'timeZonesFor'
    >
  > = {
    notifyUser: jest.fn().mockResolvedValue(undefined),
    notifyChapter: jest.fn().mockResolvedValue(undefined),
    retractTaskCompletion: jest.fn().mockResolvedValue(undefined),
    timeZonesFor: jest.fn().mockResolvedValue(new Map()),
  };

  const mockStorage: jest.Mocked<
    Pick<
      IStorageProvider,
      | 'getSignedUploadUrl'
      | 'getSignedDownloadUrl'
      | 'getSignedDownloadUrls'
      | 'listFiles'
      | 'deleteFiles'
      | 'downloadFile'
      | 'uploadFile'
    >
  > = {
    getSignedUploadUrl: jest.fn().mockResolvedValue('https://upload'),
    getSignedDownloadUrl: jest.fn().mockResolvedValue('https://view'),
    getSignedDownloadUrls: jest.fn((_bucket: string, paths: string[]) =>
      Promise.resolve(
        Object.fromEntries(paths.map((path) => [path, `https://view/${path}`])),
      ),
    ),
    listFiles: jest.fn().mockResolvedValue([]),
    deleteFiles: jest.fn().mockResolvedValue(undefined),
    downloadFile: jest.fn().mockResolvedValue(null),
    uploadFile: jest.fn().mockResolvedValue(undefined),
  };

  const mockChatService: jest.Mocked<Pick<ChatSendService, 'sendMessage'>> = {
    sendMessage: jest.fn().mockResolvedValue({
      message: { id: 'msg-1' },
      deduplicated: false,
    }),
  };

  const mockExtensionRepo: Record<string, jest.Mock> = {
    standing: jest.fn().mockResolvedValue(null),
    withdrawPending: jest.fn().mockResolvedValue(undefined),
    listPending: jest.fn().mockResolvedValue([]),
  };
  const linkRepos: ReturnType<typeof frappLinkRepoMocks> = frappLinkRepoMocks();
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      TaskReadService,
      TaskViewService,
      TaskPhotoService,
      TaskNoticeService,
      TaskCardService,
      TaskCreateService,
      TaskEditService,
      TaskCompletionService,
      TaskGroupService,
      { provide: TASK_REPOSITORY, useValue: mockTaskRepo },
      { provide: MEMBER_REPOSITORY, useValue: mockMemberRepo },
      { provide: USER_REPOSITORY, useValue: mockUserRepo },
      { provide: NotificationService, useValue: mockNotificationService },
      { provide: ChatSendService, useValue: mockChatService },
      { provide: STORAGE_PROVIDER, useValue: mockStorage },
      { provide: RbacService, useValue: mockRbac },
      TaskAudienceService,
      { provide: ROLE_REPOSITORY, useValue: mockRoleRepo },
      { provide: CHAPTER_GROUP_REPOSITORY, useValue: mockGroupRepo },
      { provide: ROLE_TIER_REPOSITORY, useValue: mockTierRepo },
      { provide: OPEN_TASK_REPOSITORY, useValue: mockOpenTaskRepo },
      {
        provide: TASK_EXTENSION_REQUEST_REPOSITORY,
        useValue: mockExtensionRepo,
      },
      FrappLinkChecker,
      ...linkRepos.providers,
    ],
  }).compile();

  return {
    linkRepos,
    mockTaskRepo,
    mockMemberRepo,
    mockUserRepo,
    mockNotificationService,
    mockChatService,
    mockRbac,
    mockTierRepo,
    mockRoleRepo,
    mockGroupRepo,
    mockExtensionRepo,
    mockOpenTaskRepo,
    mockStorage,
    taskReads: module.get(TaskReadService),
    taskViews: module.get(TaskViewService),
    taskPhotos: module.get(TaskPhotoService),
    taskNotices: module.get(TaskNoticeService),
    taskCards: module.get(TaskCardService),
    taskCreates: module.get(TaskCreateService),
    taskEdits: module.get(TaskEditService),
    taskCompletions: module.get(TaskCompletionService),
    taskGroups: module.get(TaskGroupService),
    taskAudiences: module.get(TaskAudienceService),
  };
}

export type TaskServices = Awaited<ReturnType<typeof taskServices>>;
