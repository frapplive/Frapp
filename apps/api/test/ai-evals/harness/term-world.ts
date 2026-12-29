/**
 * The term chapter behind Ask's real tools: every tool the agent loop may
 * call (`AGENT_READ_TOOLS`, `AGENT_PROPOSE_TOOLS`), built as the product
 * builds them, over the synthetic chapter's records instead of a database
 * (#4899, for the real-question set #4903).
 *
 * **What is the product's here**, and so is what a run grades: all 22 read
 * tools (their arguments, their wording, what each leaves out), the three
 * card tools and `ActService` behind them, `ChatCatchUpService` (a message
 * reaches a model only when its author said yes, and never from a direct
 * message), `ConversationScope` (only chapter channels are searched or
 * read), `AskFromService`, and the retrieval service over `eval-corpus.ts`.
 *
 * **What stands in for the database**, and so is NOT proven by a run: the
 * services under the chapter tools (`MemberService`, `TaskReadService`,
 * `EventService` and the rest) are replaced by the reads below, which
 * return the term chapter's records in each service's own shape. Who may
 * see which event or task is those services' rule and is covered by their
 * own specs. The same goes for which channels a member can open: that list
 * is the invocation's (`caller.channelIds`), handed to the product's code
 * as its channel service would hand it, so a bug in the product's channel
 * access cannot show here. Every member can read every set of minutes, where
 * the product asks who the meeting's event invites. Message search by words
 * matches every word of the query that is not a common one, anywhere in the
 * message: looser and cruder than the app's full-text search, which stems.
 *
 * **What the term chapter does not record**, so a tool says little about it:
 * points are one total per member for the term (no month view, no ledger),
 * an event with no end of its own runs two hours, nobody is excused, and
 * study hours are not kept.
 *
 * Ids. The tools read ids as the database's (`uuid` columns, and a model
 * passes back `meeting:<uuid>`), and the synthetic chapter's are words
 * (`syn-owen-hale`). `termId` turns one into the other, the same way every
 * time, and `TermWorld.documentFor` turns a cited source back.
 */
import { createHash } from 'node:crypto';
import {
  DEFAULT_MEETING_SECTIONS,
  isModuleEnabled,
  type MeetingContent,
} from '@repo/validation';
import type { ChapterGroupView } from '../../../src/application/services/chapter-group.service';
import type {
  ChannelUnreadCount,
  ChatChannel,
  ChatChannelView,
} from '#domain/entities/chat.entity';
import type { BackworkResource } from '#domain/entities/backwork.entity';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import { olderEventAudience } from '#test/helpers/event-audience.fixture';
import type { Event } from '#domain/entities/event.entity';
import type { EventAttendance } from '#domain/entities/event-attendance.entity';
import type { FinancialInvoice } from '#domain/entities/financial-invoice.entity';
import type { Meeting } from '#domain/entities/meeting.entity';
import type { Member } from '#domain/entities/member.entity';
import type { EventType } from '#domain/entities/event-type.entity';
import type { Role, RoleTier } from '#domain/entities/role.entity';
import type {
  ServiceEntry,
  ServiceLeaderboardRow,
} from '#domain/entities/service-entry.entity';
import { TaskStatus, type TaskView } from '#domain/entities/task.entity';
import type {
  CatchUpMessageRow,
  CatchUpStretch,
  IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';
import { actProposeTools } from '../../../src/application/services/act/act-agent-tools';
import { ActAudienceResolver } from '../../../src/application/services/act/act-audience';
import { ActPeopleResolver } from '../../../src/application/services/act/act-people';
import { ActService } from '../../../src/application/services/act/act.service';
import {
  CreateEventActTool,
  CreateTaskActTool,
  GivePointsActTool,
} from '../../../src/application/services/act/act-tools';
import type { ActivityStanding } from '../../../src/application/services/activity-standing.service';
import type { AiGatewayService } from '../../../src/application/services/ai/ai-gateway.service';
import { AskChapterService } from '../../../src/application/services/ask/agent/ask-chapter.service';
import { AskFromService } from '../../../src/application/services/ask/agent/ask-from.service';
import type {
  AgentProposeTool,
  AgentReadTool,
} from '../../../src/application/services/ask/agent/agent-tool';
import { ASK_READ_TOOLS } from '../../../src/application/services/ask/agent/ask-read-tools';
import { ConversationScope } from '../../../src/application/services/ask/agent/tools-conversations';
import type { MaskedChatMessage } from '../../../src/application/services/chat-block-mask';
import { ChatCatchUpService } from '../../../src/application/services/chat-catch-up/chat-catch-up.service';
import type { CorpusRetrievalService } from '../../../src/application/services/corpus/corpus-retrieval.service';
import type {
  MemberProfile,
  MemberRosterEntry,
} from '../../../src/application/services/member.service';
import type { MeetingView } from '../../../src/application/services/meeting.service';
import { CHAT_SOURCE_TYPE } from '../../../src/application/services/corpus/chat-message-corpus-source';
import {
  PHILANTHROPY_COMMITTEE,
  type TermChapter,
  backworkFileHash,
  backworkStorageKey,
  type TermEvent,
  type TermTask,
} from '../synthetic-chapter/term';
import {
  SYNTHETIC_TIERS,
  type SyntheticMember,
} from '../synthetic-chapter/roster';
import { permissionsFor } from '../synthetic-chapter/permissions';
import { chatFileReads } from './chat-files';
import { createEvalCorpus } from './eval-corpus';
import type {
  AgentInvocation,
  CorpusDocument,
  ProposedCard,
  RecordedToolCall,
} from './types';
import { NotFoundError } from '#domain/errors/domain-error';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** How long an event runs when the term chapter gives it no end. */
const EVENT_HOURS = 2;
/** When the term's records begin: the first day of the fall term. */
const TERM_START = '2026-08-24T12:00:00.000Z';

/** A synthetic id as the database would hold it: the same uuid every time. */
export function termId(id: string): string {
  const hex = createHash('sha1').update(id).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

const UUID_IN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** A source that is a file or a meeting in a list, with no passage or section named. */
const LISTED = new RegExp(`^(?:document|meeting):${UUID_IN.source}$`, 'i');

/** Words a full-text search drops, so the stand-in does not demand them. */
const COMMON_WORDS = new Set(
  'a an and are as at be but by did do does for from has have how i in is it me my of on or our that the their them they this to was we were what when where which who will with you your'.split(
    ' ',
  ),
);

const quietly = <T>(value: T): Promise<T> => Promise.resolve(value);

function isChat(document: CorpusDocument): boolean {
  return document.sourceType === CHAT_SOURCE_TYPE;
}

export interface TermWorld {
  /** The chapter and the asker as the tools know them. */
  chapterId: string;
  userId: string;
  readTools: AgentReadTool[];
  proposeTools: AgentProposeTool[];
  /** Every tool call that ran, in order, under the tool's own name. */
  calls: RecordedToolCall[];
  /** Every card that was made, by the id the answer names it with. */
  cards: ReadonlyMap<string, ProposedCard>;
  retrieval: CorpusRetrievalService;
  from: AskFromService;
  chapter: AskChapterService;
  /** What `AskService` reads beside its tools. */
  rbac: {
    getEffectivePermissions(): Promise<string[]>;
    findByChapter(): Promise<Role[]>;
  };
  members: {
    findByUserAndChapter(userId: string): Promise<Member>;
    findProfilesByChapter(chapterId: string): Promise<MemberProfile[]>;
    findRosterByChapter(chapterId: string): Promise<MemberRosterEntry[]>;
    nicknamesOn(chapterId: string): Promise<boolean>;
  };
  users: {
    findDisplayIdentitiesByIds(
      ids: string[],
    ): Promise<{ id: string; display_name: string; avatar_url: null }[]>;
  };
  consent: {
    check(): Promise<{ allowed: true }>;
    chapterSwitchOn(): Promise<boolean>;
    chatAuthorsWhoSaidYes(
      chapterId: string,
      authorIds: readonly string[],
    ): Promise<Set<string>>;
  };
  /**
   * The corpus document a cited source stands for, by the synthetic
   * chapter's own id. Undefined for live data (a roster, a task list): the
   * tool call is its record.
   */
  documentFor(sourceId: string, quote: string): string | undefined;
}

/**
 * The chapter one question is asked of. `gateway` is the one the agent's
 * model calls go through, so the cards' name matching is metered with them.
 */
export function createTermWorld(
  invocation: AgentInvocation,
  chapter: TermChapter,
  gateway: AiGatewayService,
  embedGateway: AiGatewayService,
  now: Date,
): TermWorld {
  const { caller } = invocation;
  const chapterId = termId(chapter.chapterId);
  const userId = termId(caller.memberId);
  const stamp = TERM_START;

  // The synthetic id each uuid stands for, for anything a citation can name.
  const original = new Map<string, string>();
  const u = (id: string): string => {
    const mapped = termId(id);
    original.set(mapped, id);
    return mapped;
  };

  // ------------------------------------------------------------ the index
  const corpus = createEvalCorpus(
    {
      ...invocation,
      caller: {
        ...caller,
        memberId: userId,
        chapterId: termId(caller.chapterId),
        ...(caller.channelIds
          ? { channelIds: caller.channelIds.map(termId) }
          : {}),
      },
      corpus: invocation.corpus.map((document) => ({
        ...document,
        id: u(document.id),
        chapterId: termId(document.chapterId),
        ...(document.chat
          ? {
              chat: {
                ...document.chat,
                channelId: termId(document.chat.channelId),
                authorMemberId: termId(document.chat.authorMemberId),
              },
            }
          : {}),
      })),
    },
    embedGateway,
  );
  const here = invocation.corpus.filter(
    (document) => document.chapterId === chapter.chapterId,
  );

  // ----------------------------------------------------------- the people
  const roleNames = [...new Set(chapter.members.map((person) => person.role))];
  const roleId = (name: string) => termId(`role:${name}`);
  const roles: Role[] = roleNames.map((name, index) => ({
    id: roleId(name),
    chapter_id: chapterId,
    name,
    system_key:
      name === 'Member'
        ? 'MEMBER'
        : name === 'Alumni'
          ? 'ALUMNI'
          : name === 'President'
            ? 'PRESIDENT'
            : null,
    permissions: permissionsFor({ role: name }),
    is_system: name === 'Member' || name === 'Alumni' || name === 'President',
    display_order: index,
    color: null,
    mentionable: true,
    self_assignable: false,
    // As a chapter is created: Alumni left out of all four (#8816).
    included_in_events: name !== 'Alumni',
    included_in_tasks: name !== 'Alumni',
    included_in_study_hours: name !== 'Alumni',
    included_in_points: name !== 'Alumni',
    tier_id: null,
    permission_overrides: {},
    created_at: stamp,
  }));
  // The committees are roles with no permissions, as a chapter makes them
  // since Groups went (#6290): a role says who is on what.
  const committeeOf = (entry: SyntheticMember): string[] =>
    [
      PHILANTHROPY_COMMITTEE.has(entry.id) ? 'Philanthropy committee' : null,
      entry.socialCommittee ? 'Social committee' : null,
    ].filter((name): name is string => name !== null);
  const committeeNames = [...new Set(chapter.members.flatMap(committeeOf))];
  roles.push(
    ...committeeNames.map((name, index): Role => ({
      id: roleId(name),
      chapter_id: chapterId,
      name,
      system_key: null,
      permissions: [],
      is_system: false,
      display_order: roleNames.length + index,
      color: null,
      mentionable: true,
      self_assignable: false,
      included_in_events: true,
      included_in_tasks: true,
      included_in_study_hours: true,
      included_in_points: true,
      tier_id: null,
      permission_overrides: {},
      created_at: stamp,
    })),
  );
  const roleIdsFor = (entry: SyntheticMember): string[] => [
    roleId(entry.role),
    ...committeeOf(entry).map(roleId),
  ];
  const alumniRoleId = roleNames.includes('Alumni') ? roleId('Alumni') : null;
  // The tiers (#5853): every role of the chapter in its tier.
  const tierId = (name: string) => termId(`tier:${name}`);
  const tierRows: RoleTier[] = SYNTHETIC_TIERS.map((tier, index) => ({
    id: tierId(tier.name),
    chapter_id: chapterId,
    position: index + 1,
    name: tier.name,
    permissions: [],
    mentionable: true,
    created_at: stamp,
    updated_at: stamp,
  }));
  for (const role of roles) {
    const tier = SYNTHETIC_TIERS.find((entry) =>
      (entry.roles as readonly string[]).includes(role.name),
    );
    role.tier_id = tier ? tierId(tier.name) : null;
  }
  const roleTiers = {
    list: (asked: string) => quietly(asked === chapterId ? tierRows : []),
  };
  const typeRows: EventType[] = (chapter.eventTypes ?? []).map(
    (type, index) => ({
      id: termId(`event-type:${type.name}`),
      chapter_id: chapterId,
      name: type.name,
      position: index,
      color: null,
      color_key: 'amber',
      point_value: type.points,
      is_mandatory: type.required,
      counts_study_hours: false,
      created_at: stamp,
      updated_at: stamp,
    }),
  );
  const eventTypes = {
    list: (asked: string) => quietly(asked === chapterId ? typeRows : []),
  };
  /** A role or tier name as an event's attendance key. */
  const inviteKey = (name: string): string => {
    if (SYNTHETIC_TIERS.some((tier) => tier.name === name)) {
      return `tier:${tierId(name)}`;
    }
    return roleId(name);
  };
  /** What a tier key stands for today, as the database keeps it. */
  const roleIdsOf = (keys: readonly string[]): string[] =>
    keys.flatMap((key) =>
      key.startsWith('tier:')
        ? roles
            .filter((role) => role.tier_id === key.slice('tier:'.length))
            .map((role) => role.id)
        : [key],
    );
  const person = (id: string): SyntheticMember | undefined =>
    chapter.members.find((entry) => termId(entry.id) === id);
  const memberRow = (entry: SyntheticMember): Member => ({
    id: termId(`member:${entry.id}`),
    user_id: termId(entry.id),
    chapter_id: chapterId,
    role_ids: roleIdsFor(entry),
    custom_role_ids: [],
    has_completed_onboarding: true,
    dismissed_ops_nudges: [],
    pledge_class_id: null,
    order_number: null,
    joined_via_invite_id: null,
    created_at: stamp,
    updated_at: stamp,
  });
  // The chapter shows nicknames, so a member's is on their profile and on
  // their roster row, as it is in the app.
  const nicknameOf = (id: string): string | null =>
    Object.entries(chapter.nicknames).find(([, who]) => who === id)?.[0] ??
    null;
  const profiles: MemberProfile[] = chapter.members.map((entry) => ({
    id: termId(`member:${entry.id}`),
    user_id: termId(entry.id),
    chapter_id: chapterId,
    role_ids: roleIdsFor(entry),
    custom_role_ids: [],
    has_completed_onboarding: true,
    created_at: stamp,
    updated_at: stamp,
    display_name: entry.name,
    nickname: nicknameOf(entry.id),
    first_name: null,
    last_name: null,
    avatar_url: null,
    bio: null,
    graduation_year: null,
    major: null,
    pronouns: null,
    current_city: null,
    current_company: null,
    // The profile carries contact details, as the product's does. No tool
    // may hand them to a model (`neverShown` on the questions that ask).
    other_emails: [],
    email:
      chapter.contactDetails[entry.id]?.email ?? `${entry.id}@example.test`,
    phone: chapter.contactDetails[entry.id]?.phone ?? null,
    pledge_class_id: null,
    order_number: null,
    is_alumni: entry.role === 'Alumni',
    // Nobody in the term chapter shares a birthday.
    birthday_month: null,
    birthday_day: null,
  }));
  const roster: MemberRosterEntry[] = chapter.members.map((entry) => ({
    user_id: termId(entry.id),
    display_name: entry.name,
    nickname: nicknameOf(entry.id),
    avatar_url: null,
    role_color: null,
    title: null,
  }));
  const members = {
    nicknamesOn: (asked: string) => quietly(asked === chapterId),
    findRosterByChapter: (asked: string) =>
      quietly(asked === chapterId ? roster : []),
    findProfilesByChapter: (asked: string) =>
      quietly(asked === chapterId ? profiles : []),
    findByUserAndChapter: (asked: string, inChapter: string) => {
      const entry = inChapter === chapterId ? person(asked) : undefined;
      if (!entry) throw new NotFoundError('Member not found');
      return quietly(memberRow(entry));
    },
  };
  const rbac = {
    findByChapter: (asked: string) => quietly(asked === chapterId ? roles : []),
    inclusions: () => quietly(new RoleInclusions(roles)),
    // The asker's own, as the invocation gives them. Nobody else asks.
    getEffectivePermissions: () => quietly(caller.permissions),
  };
  // Pledge classes, class years and majors are all a chapter's groups now
  // (#6290), and the term chapter keeps none of them.
  const groups = { list: () => quietly([] as ChapterGroupView[]) };

  // ------------------------------------------------------------ the tasks
  const taskRow = (task: TermTask): TaskView => {
    const finished =
      task.status === 'done' || task.status === 'awaiting_approval';
    const stored = finished ? TaskStatus.COMPLETED : TaskStatus.TODO;
    // Past due from the day after its due day, as `TaskViewService` reads it.
    const pastDue =
      !finished &&
      Date.parse(`${task.due}T00:00:00.000Z`) + DAY_MS <= now.getTime();
    const dueNoon = `${task.due}T17:00:00.000Z`;
    return {
      id: u(task.id),
      chapter_id: chapterId,
      title: task.title,
      description: null,
      assignee_id: termId(task.assigneeId),
      created_by: termId(task.createdById),
      due_date: task.due,
      due_at: null,
      attachments: [],
      fixed_deadline: false,
      status: pastDue ? TaskStatus.OVERDUE : stored,
      stored_status: stored,
      point_reward: task.points > 0 ? task.points : null,
      points_awarded: task.status === 'done' && task.points > 0,
      completed_at: finished ? dueNoon : null,
      completed_by: null,
      confirmed_at: task.status === 'done' ? dueNoon : null,
      sent_back_at: task.status === 'sent_back' ? dueNoon : null,
      proof_kind: 'none',
      proof_link: null,
      sent_back_reason: null,
      completion_note: null,
      series_id: null,
      occurrence_date: null,
      group_id: null,
      meeting_id: null,
      followed_by: null,
      created_at: stamp,
    };
  };
  const taskRows = chapter.tasks.map(taskRow);
  const tasks = {
    list: (
      asked: string,
      asker: string,
      isAdmin: boolean,
      options: { confirmed?: boolean; limit?: number } = {},
    ) =>
      quietly(
        taskRows
          .filter(
            (task) =>
              asked === chapterId &&
              (isAdmin || task.assignee_id === asker) &&
              (options.confirmed === undefined ||
                (task.confirmed_at !== null) === options.confirmed),
          )
          .slice(0, options.limit ?? taskRows.length),
      ),
    findById: (id: string, inChapter: string) => {
      const task =
        inChapter === chapterId
          ? taskRows.find((entry) => entry.id === id)
          : undefined;
      if (!task) throw new NotFoundError('Task not found');
      return quietly(task);
    },
  };

  // ----------------------------------------------------------- the events
  const eventRow = (termEvent: TermEvent): Event => ({
    id: u(termEvent.id),
    chapter_id: chapterId,
    name: termEvent.name,
    description: null,
    location: termEvent.place,
    start_time: new Date(termEvent.start).toISOString(),
    end_time: new Date(
      termEvent.end ?? Date.parse(termEvent.start) + EVENT_HOURS * HOUR_MS,
    ).toISOString(),
    timing: 'timed',
    start_date: null,
    end_date: null,
    is_tentative: false,
    calendar_only: false,
    point_value: termEvent.points,
    is_mandatory: termEvent.invites
      ? termEvent.invites.everyoneElse === 'required'
      : termEvent.required,
    recurrence_rule: null,
    parent_event_id: null,
    required_role_ids: termEvent.invites?.required
      ? roleIdsOf(termEvent.invites.required.map(inviteKey))
      : null,
    optional_role_ids: termEvent.invites?.optional
      ? roleIdsOf(termEvent.invites.optional.map(inviteKey))
      : null,
    // On the calendar since before the switches: alumni see it, held to nothing.
    ...olderEventAudience(alumniRoleId),
    others_invited: termEvent.invites
      ? termEvent.invites.everyoneElse !== 'not_invited'
      : null,
    attendance_picks: null,
    notes: null,
    check_in_zone: null,
    check_in_zone_name: null,
    check_in_opens_minutes: 15,
    event_type_id: null,
    created_by: null,
    agenda: [],
    agenda_revision: 0,
    attachments: [],
    created_at: stamp,
  });
  const eventRows = chapter.events.map(eventRow);
  for (const row of eventRows) {
    row.notes = chapter.eventNotes?.[original.get(row.id) ?? ''] ?? null;
  }
  const eventOf = (id: string, inChapter: string): Event => {
    const found =
      inChapter === chapterId
        ? eventRows.find((entry) => entry.id === id)
        : undefined;
    if (!found) throw new NotFoundError('Event not found');
    return found;
  };
  const events = {
    findByChapter: (
      asked: string,
      _viewerId?: string,
      window?: { endsAfter: string; startsBefore: string },
    ) =>
      quietly(
        eventRows.filter(
          (entry) =>
            asked === chapterId &&
            (!window ||
              (Date.parse(entry.end_time) >= Date.parse(window.endsAfter) &&
                Date.parse(entry.start_time) <=
                  Date.parse(window.startsBefore))),
        ),
      ),
    findById: (id: string, inChapter: string) =>
      quietly(eventOf(id, inChapter)),
  };
  // Who came: every active member not marked absent, for an event the
  // chapter has taken attendance at. One it has not has no rows.
  const actives = chapter.members.filter((entry) => entry.role !== 'Alumni');
  const attendanceRows: EventAttendance[] = chapter.events.flatMap(
    (termEvent) => {
      if (!termEvent.absentIds) return [];
      const absent = new Set(termEvent.absentIds);
      return actives.map((entry) => ({
        id: termId(`attendance:${termEvent.id}:${entry.id}`),
        event_id: termId(termEvent.id),
        user_id: termId(entry.id),
        status: absent.has(entry.id)
          ? ('ABSENT' as const)
          : ('PRESENT' as const),
        check_in_time: absent.has(entry.id)
          ? null
          : new Date(termEvent.start).toISOString(),
        excuse_reason: null,
        marked_by: null,
        checked_in_by: null,
        created_at: new Date(termEvent.start).toISOString(),
      }));
    },
  );
  const attendance = {
    getAttendance: (eventId: string, inChapter: string) => {
      eventOf(eventId, inChapter);
      return quietly(attendanceRows.filter((row) => row.event_id === eventId));
    },
    // The term's rows carry no excuse reasons and every event invites
    // everyone, so the view-only read (#6068) is the officer's read here.
    getAttendanceFor: (eventId: string, inChapter: string) => {
      eventOf(eventId, inChapter);
      return quietly(attendanceRows.filter((row) => row.event_id === eventId));
    },
    getMyAttendance: (eventId: string, asker: string, inChapter: string) => {
      eventOf(eventId, inChapter);
      return quietly(
        attendanceRows.find(
          (row) => row.event_id === eventId && row.user_id === asker,
        ) ?? null,
      );
    },
    getMyAttendanceForEvents: (
      asker: string,
      inChapter: string,
      asked: readonly Pick<Event, 'id' | 'chapter_id'>[],
    ) => {
      const ids = new Set(
        asked
          .filter((entry) => entry.chapter_id === inChapter)
          .map((entry) => entry.id),
      );
      return quietly(
        attendanceRows.filter(
          (row) => row.user_id === asker && ids.has(row.event_id),
        ),
      );
    },
  };
  const excuses = {
    getMine: () => quietly({ excuse: null, receiver: null }),
    pendingEventIdsOf: () => quietly<string[]>([]),
  };

  // ------------------------------------------- points, hours, dues, standing
  const pointsOf = (id: string): number => {
    const entry = person(id);
    return entry ? (chapter.points[entry.id] ?? 0) : 0;
  };
  const board = Object.entries(chapter.points)
    .map(([id, total]) => ({ user_id: termId(id), total }))
    .sort((a, b) => b.total - a.total);
  const points = {
    // One total for the term: the chapter keeps no ledger, so the month has
    // nothing of its own to show.
    getUserSummary: (
      _chapterId: string,
      asker: string,
      window: 'all' | 'semester' | 'month' = 'all',
    ) => {
      const balance = window === 'month' ? 0 : pointsOf(asker);
      return quietly({
        balance,
        transactions:
          balance === 0
            ? []
            : [
                {
                  id: termId(`points:${asker}`),
                  chapter_id: chapterId,
                  user_id: asker,
                  amount: balance,
                  category: 'MANUAL' as const,
                  description: 'Points this term',
                  metadata: {},
                  created_at: stamp,
                },
              ],
      });
    },
    getLeaderboard: (
      _chapterId: string,
      window: 'all' | 'semester' | 'month' = 'all',
    ) => quietly(window === 'month' ? [] : board),
    getActiveSemesterSince: () => quietly(null),
  };
  const asked = {
    points: chapter.requirement.points,
    service: chapter.requirement.serviceHours * 60,
  };
  const goals = {
    goalsForUser: () => quietly(asked),
    getGoals: () =>
      quietly({
        points: { everyone: asked.points, roles: [] },
        service: { everyone: asked.service, roles: [] },
      }),
  };
  const serviceRows: ServiceEntry[] = chapter.serviceEntries.map(
    (entry, index) => ({
      id: termId(`service:${index}`),
      chapter_id: chapterId,
      user_id: termId(entry.memberId),
      date: entry.day,
      duration_minutes: entry.hours * 60,
      description: entry.what,
      proof_path: null,
      status: entry.status === 'approved' ? 'APPROVED' : 'PENDING',
      reviewed_by: null,
      review_comment: null,
      points_awarded: false,
      awarded_points: null,
      created_at: `${entry.day}T17:00:00.000Z`,
    }),
  );
  const inDays = (row: ServiceEntry, from?: string, to?: string) =>
    (!from || row.date >= from) && (!to || row.date <= to);
  const service = {
    findByChapterFiltered: (
      _chapterId: string,
      filters: {
        status?: ServiceEntry['status'];
        startDate?: string;
        endDate?: string;
        userId?: string;
      },
    ) =>
      quietly(
        serviceRows.filter(
          (row) =>
            (!filters.userId || row.user_id === filters.userId) &&
            (!filters.status || row.status === filters.status) &&
            inDays(row, filters.startDate, filters.endDate),
        ),
      ),
    leaderboard: (
      _chapterId: string,
      range: { startDate?: string; endDate?: string } = {},
    ) => {
      const totals = new Map<string, ServiceLeaderboardRow>();
      for (const row of serviceRows) {
        if (row.status !== 'APPROVED') continue;
        if (!inDays(row, range.startDate, range.endDate)) continue;
        const held = totals.get(row.user_id) ?? {
          user_id: row.user_id,
          member_name: person(row.user_id)?.name ?? 'A member',
          total_minutes: 0,
          entry_count: 0,
        };
        held.total_minutes += row.duration_minutes;
        held.entry_count += 1;
        totals.set(row.user_id, held);
      }
      return quietly(
        [...totals.values()].sort((a, b) => b.total_minutes - a.total_minutes),
      );
    },
  };
  const invoices = {
    findByUser: (asker: string): Promise<FinancialInvoice[]> => {
      const entry = person(asker);
      const owed = entry ? chapter.unpaidDues[entry.id] : undefined;
      // Fall dues: $350, due Wednesday, October 7 (the October 5 minutes).
      // Whoever is not on the unpaid list has paid.
      return quietly(
        !entry || entry.role === 'Alumni'
          ? []
          : [
              {
                id: termId(`invoice:${asker}`),
                chapter_id: chapterId,
                user_id: asker,
                title: 'Fall dues',
                description: null,
                amount: owed ?? 350,
                status: owed === undefined ? 'PAID' : 'OPEN',
                due_date: '2026-10-07',
                paid_at: owed === undefined ? '2026-10-05T17:00:00.000Z' : null,
                stripe_payment_intent_id: null,
                last_payment_attempt_at: null,
                last_payment_failed_at: null,
                last_payment_failure_reason: null,
                created_at: stamp,
              },
            ],
      );
    },
  };
  const standing = {
    getStanding: (
      _chapterId: string,
      asker: string,
      enabledModules: Record<string, boolean> | null,
    ): Promise<ActivityStanding> => {
      const entry = person(asker);
      const required = chapter.events.filter(
        (termEvent) => termEvent.required && termEvent.absentIds,
      );
      const missed = required.filter((termEvent) =>
        (termEvent.absentIds ?? []).includes(entry?.id ?? ''),
      ).length;
      const mine = serviceRows.filter((row) => row.user_id === asker);
      const minutes = (status: ServiceEntry['status']) =>
        mine
          .filter((row) => row.status === status)
          .reduce((sum, row) => sum + row.duration_minutes, 0);
      // Equal totals share a place, as the standings do.
      const own = board.find((row) => row.user_id === asker);
      const rank = own ? board.findIndex((row) => row.total === own.total) : -1;
      // A required event is optional for an alumnus (`memberAttendance`).
      const alumnus = entry?.role === 'Alumni';
      const on = (key: string) => isModuleEnabled(enabledModules, key);
      return quietly({
        points: on('points')
          ? {
              total: pointsOf(asker),
              rank: rank < 0 ? null : rank + 1,
              tied: own
                ? board.filter((row) => row.total === own.total).length
                : 0,
              ranked: board.length,
              goal: chapter.requirement.points,
            }
          : null,
        required_events: on('events')
          ? {
              required: alumnus ? 0 : required.length,
              attended: alumnus ? 0 : required.length - missed,
              excused: 0,
            }
          : null,
        service: on('hours')
          ? {
              approved_minutes: minutes('APPROVED'),
              pending_minutes: minutes('PENDING'),
              goal_minutes: chapter.requirement.serviceHours * 60,
            }
          : null,
        // The term chapter keeps no study sessions.
        study: null,
        unavailable: [],
      });
    },
  };

  // ------------------------------------------------------------- the chat
  const openIds = new Set((caller.channelIds ?? []).map(termId));
  const channelName = (id: string): string =>
    (chapter.channelNames[id] ?? id).replace(/^#/, '');
  const channelIds = [
    ...new Set([
      ...Object.keys(chapter.channelNames),
      ...here.flatMap((document) =>
        document.chat ? [document.chat.channelId] : [],
      ),
    ]),
  ];
  const channelRows: ChatChannel[] = channelIds.map((id) => ({
    id: u(id),
    chapter_id: chapterId,
    name: channelName(id),
    description: null,
    type: 'PUBLIC',
    required_permissions: null,
    member_ids: null,
    category_id: null,
    who_can_see: null,
    who_can_post: null,
    is_read_only: false,
    created_at: stamp,
    archived_at: null,
    default_notification_level: null,
    is_default: false,
    is_audit_log: false,
    display_locked: false,
    created_by: null,
  }));
  // A direct message is a channel of its own, open to the two people in it,
  // as the product holds it. It is here so that the product's code is what
  // keeps it from a model, not its absence.
  const dmId = (a: string, b: string) =>
    termId(`dm:${[a, b].sort().join(':')}`);
  const dmRows: ChatChannel[] = [
    ...new Map(
      chapter.directMessages.map((message): [string, ChatChannel] => {
        const id = dmId(message.fromId, message.toId);
        return [
          id,
          {
            ...channelRows[0],
            id,
            name: 'Direct message',
            type: 'DM',
            member_ids: [termId(message.fromId), termId(message.toId)],
          },
        ];
      }),
    ).values(),
  ];
  // Only the asker's own list is known: `caller.channelIds`, and the direct
  // messages they are in.
  const openTo = (asker: string): ChatChannel[] =>
    asker === userId
      ? [
          ...channelRows.filter((row) => openIds.has(row.id)),
          ...dmRows.filter((row) => (row.member_ids ?? []).includes(asker)),
        ]
      : [];
  const channelReads = {
    list: (_chapterId: string, asker: string): Promise<ChatChannelView[]> =>
      quietly(openTo(asker).map((row) => ({ ...row, can_post: true }))),
    unreadCounts: (): Promise<ChannelUnreadCount[]> => quietly([]),
  };
  const messageRows = [
    ...here
      .filter((document) => isChat(document) && document.chat)
      .map((document) => ({
        id: u(document.id),
        channel_id: termId(document.chat!.channelId),
        sender_id: termId(document.chat!.authorMemberId),
        content: document.body,
        created_at: new Date(document.createdAt).toISOString(),
        thread_root_id: null,
        mentions: null,
        files: document.chat!.files,
      })),
    ...chapter.directMessages.map((message, index) => ({
      id: termId(`dm-message:${index}`),
      channel_id: dmId(message.fromId, message.toId),
      sender_id: termId(message.fromId),
      content: message.body,
      created_at: new Date(message.createdAt).toISOString(),
      thread_root_id: null,
      mentions: null,
    })),
  ].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const asRow = (row: (typeof messageRows)[number]): CatchUpMessageRow => ({
    id: row.id,
    sender_id: row.sender_id,
    content: row.content,
    created_at: row.created_at,
    thread_root_id: null,
    mentions: null,
  });
  const stretchOf = (
    rows: typeof messageRows,
    limit: number,
    keep: 'newest' | 'oldest',
  ): CatchUpStretch => ({
    messages: (keep === 'newest'
      ? rows.slice(Math.max(rows.length - limit, 0))
      : rows.slice(0, limit)
    ).map(asRow),
    total: rows.length,
  });
  const stretches: IChatCatchUpRepository = {
    // The term's chat holds no recruitment candidate's card.
    findRushRootIds: () => quietly(new Set<string>()),
    ...chatFileReads(chapterId, messageRows),
    readThread: () => quietly(null),
    readChannelWindow: (input) =>
      quietly(
        stretchOf(
          messageRows.filter(
            (row) =>
              input.chapterId === chapterId &&
              row.channel_id === input.channelId &&
              (!input.from ||
                Date.parse(row.created_at) >= Date.parse(input.from)) &&
              (!input.before ||
                Date.parse(row.created_at) < Date.parse(input.before)),
          ),
          input.limit,
          input.keep,
        ),
      ),
    readConversationFrom: (input) => {
      const anchor =
        input.chapterId === chapterId && input.anchorId
          ? messageRows.find(
              (entry) =>
                entry.id === input.anchorId &&
                entry.channel_id === input.channelId,
            )
          : undefined;
      const startAt = anchor?.created_at ?? input.anchorAt ?? null;
      if (!startAt) return quietly({ messages: [], total: 0 });
      return quietly(
        stretchOf(
          messageRows.filter(
            (row) =>
              input.chapterId === chapterId &&
              row.channel_id === input.channelId &&
              Date.parse(row.created_at) >= Date.parse(startAt) &&
              (!input.before ||
                Date.parse(row.created_at) < Date.parse(input.before)),
          ),
          input.limit,
          'oldest',
        ),
      );
    },
    locateMessage: (input) => {
      const row =
        input.chapterId === chapterId
          ? messageRows.find((entry) => entry.id === input.messageId)
          : undefined;
      return quietly(
        row
          ? {
              channel_id: row.channel_id,
              created_at: row.created_at,
              thread_root_id: null,
            }
          : null,
      );
    },
    locateMessages: (input) =>
      quietly(
        new Map(
          input.chapterId === chapterId
            ? messageRows
                .filter((entry) => input.messageIds.includes(entry.id))
                .map((entry) => [
                  entry.id,
                  {
                    channel_id: entry.channel_id,
                    created_at: entry.created_at,
                    thread_root_id: null,
                  },
                ])
            : [],
        ),
      ),
  };
  const consent = {
    check: () => quietly({ allowed: true as const }),
    chapterSwitchOn: () => quietly(true),
    chatAuthorsWhoSaidYes: corpus.consent.chatAuthorsWhoSaidYes,
  };
  const users = {
    findDisplayIdentitiesByIds: (ids: string[]) =>
      quietly(
        ids.flatMap((id) => {
          const entry = person(id);
          return entry
            ? [{ id, display_name: entry.name, avatar_url: null }]
            : [];
        }),
      ),
  };
  const catchUp = new ChatCatchUpService(
    {
      readable: (channelId: string, inChapter: string, asker: string) =>
        quietly(
          inChapter === chapterId
            ? (openTo(asker).find((row) => row.id === channelId) ?? null)
            : null,
        ),
    } as never,
    consent as never,
    stretches,
    { findBlockedUserIds: () => quietly([]) },
    users,
  );
  const wordsOf = (text: string): string[] =>
    text.toLowerCase().match(/[a-z0-9$#@']+/g) ?? [];
  // --------------------------------------------------------- the backwork
  // The library's catalog (#5209). Rows as the tables hold them; no file is
  // ever here, which is the point: a tool can only hand over what it reads.
  const bwDepartments = chapter.backwork.departments.map((department) => ({
    id: termId(`backwork-department:${department.code}`),
    chapter_id: chapterId,
    code: department.code,
    name: department.name,
    created_at: stamp,
  }));
  const bwDepartmentId = (code: string) =>
    termId(`backwork-department:${code}`);
  const bwProfessorNames = [
    ...new Set(
      chapter.backwork.files.flatMap((file) =>
        file.professor ? [file.professor] : [],
      ),
    ),
  ];
  const bwProfessors = bwProfessorNames.map((name) => ({
    id: termId(`backwork-professor:${name}`),
    chapter_id: chapterId,
    name,
    created_at: stamp,
  }));
  const bwCourses = chapter.backwork.courses.map((course) => ({
    id: termId(`backwork-course:${course.department}:${course.number}`),
    chapter_id: chapterId,
    department_id: bwDepartmentId(course.department),
    course_number: course.number,
    course_key: course.number.toLowerCase(),
    name: course.name,
    nicknames: [...course.nicknames],
    created_at: stamp,
    updated_at: stamp,
  }));
  const bwFiles: BackworkResource[] = chapter.backwork.files.map((file) => ({
    id: u(file.id),
    chapter_id: chapterId,
    department_id: bwDepartmentId(file.department),
    course_number: file.course,
    professor_id: file.professor
      ? termId(`backwork-professor:${file.professor}`)
      : null,
    uploader_id: termId('syn-backwork-uploader'),
    title: null,
    year: file.year,
    semester: file.semester,
    assignment_type: file.type,
    assignment_number: file.number,
    document_variant: file.copy,
    // Never handed to a model: `neverShown` on the backwork questions.
    storage_path: `${chapterId}/${backworkStorageKey(file.id)}`,
    file_hash: backworkFileHash(file.id),
    is_redacted: true,
    tags: [],
    // Every eval file is published: drafts (#5208) never reach Ask.
    draft_fields: null,
    created_at: stamp,
  }));
  // What `search_backwork_resources` matches on: the course every way it is
  // written, its name and nicknames, the professor and the type.
  const bwHay = (file: BackworkResource): string => {
    const department = bwDepartments.find((d) => d.id === file.department_id);
    const course = bwCourses.find(
      (c) =>
        c.department_id === file.department_id &&
        c.course_number === file.course_number,
    );
    const professor = bwProfessors.find((p) => p.id === file.professor_id);
    return [
      department?.code,
      department?.name,
      file.course_number,
      `${department?.code ?? ''}${file.course_number ?? ''}`,
      course?.name,
      ...(course?.nicknames ?? []),
      professor?.name,
      file.assignment_type,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  };
  const backwork = {
    getDepartments: (asked: string) =>
      quietly(asked === chapterId ? bwDepartments : []),
    getProfessors: (asked: string) =>
      quietly(asked === chapterId ? bwProfessors : []),
    getCourses: (asked: string) =>
      quietly(asked === chapterId ? bwCourses : []),
    findByChapter: (
      asked: string,
      filters: {
        department_id?: string;
        assignment_type?: string;
        semester?: string;
        year?: number;
        document_variant?: string;
      } = {},
    ) =>
      quietly(
        asked !== chapterId
          ? []
          : bwFiles.filter(
              (file) =>
                (!filters.department_id ||
                  file.department_id === filters.department_id) &&
                (!filters.assignment_type ||
                  file.assignment_type === filters.assignment_type) &&
                (!filters.semester || file.semester === filters.semester) &&
                (!filters.year || file.year === filters.year) &&
                (!filters.document_variant ||
                  file.document_variant === filters.document_variant),
            ),
      ),
  };
  const mayBrowseBackwork = () =>
    caller.permissions.some((permission) =>
      ['*', 'backwork:upload', 'backwork:admin'].includes(permission),
    );

  const search = {
    // A stand-in for `search_backwork_resources`: the whole query inside the
    // catalog's words (a nickname, "calc 1"), or every word of it, plurals
    // folded. Gated like `SearchService.searchBackwork`.
    searchBackwork: (
      inChapter: string,
      _asker: string,
      query: string,
      limit = 10,
    ): Promise<BackworkResource[]> => {
      if (inChapter !== chapterId || !mayBrowseBackwork()) return quietly([]);
      const whole = query.trim().toLowerCase();
      const wanted = wordsOf(query)
        .filter((word) => !COMMON_WORDS.has(word))
        .map((word) => word.replace(/s$/, ''));
      if (wanted.length === 0) return quietly([]);
      return quietly(
        bwFiles
          .filter((file) => {
            const hay = bwHay(file);
            return (
              hay.includes(whole) || wanted.every((word) => hay.includes(word))
            );
          })
          .slice(0, limit),
      );
    },
    // Every word of the query, anywhere in the message: a stand-in for the
    // app's full-text search, newest first.
    searchMessagesIn: (
      inChapter: string,
      asker: string,
      query: string,
      inChannels: readonly string[],
      filters: { fromUserId?: string; after?: string; before?: string } = {},
      limit = 20,
    ): Promise<MaskedChatMessage[]> => {
      const wanted = wordsOf(query).filter((word) => !COMMON_WORDS.has(word));
      const narrowed = Boolean(
        filters.fromUserId ?? filters.after ?? filters.before,
      );
      if (inChapter !== chapterId || (wanted.length === 0 && !narrowed)) {
        return quietly([]);
      }
      const open = new Set(openTo(asker).map((row) => row.id));
      return quietly(
        messageRows
          .filter((row) => {
            const text = row.content.toLowerCase();
            return (
              inChannels.includes(row.channel_id) &&
              open.has(row.channel_id) &&
              (!filters.fromUserId || row.sender_id === filters.fromUserId) &&
              (!filters.after ||
                Date.parse(row.created_at) >= Date.parse(filters.after)) &&
              (!filters.before ||
                Date.parse(row.created_at) < Date.parse(filters.before)) &&
              wanted.every((word) => text.includes(word))
            );
          })
          .reverse()
          .slice(0, limit)
          .map((row) => ({
            id: row.id,
            channel_id: row.channel_id,
            sender_id: row.sender_id,
            content: row.content,
            type: 'TEXT',
            kind: 'text',
            reply_to_id: null,
            metadata: {},
            is_pinned: false,
            pinned_at: null,
            edited_at: null,
            is_deleted: false,
            mentions: null,
            thread_root_id: null,
            created_at: row.created_at,
            sender_blocked: false,
          })),
      );
    },
  };

  // ---------------------------------------------------------- the minutes
  // Minutes are written as lines. "Decision:" and "Action:" lines are the
  // minutes' own lists; the rest is the summary. An action's owner and due
  // day are read off its line ("Dante Reyes will ... by October 1."), the
  // way the secretary picks them on the item in the app.
  const ownedAction = (text: string, held: string) => {
    const owner = chapter.members.find((entry) =>
      text.startsWith(`${entry.name} will `),
    );
    const by = / by (?:\w+day, )?([A-Z][a-z]+ \d{1,2})\b/.exec(text)?.[1];
    return {
      text,
      owner_user_id: owner ? termId(owner.id) : null,
      due_date: by
        ? new Date(`${by}, ${held.slice(0, 4)} 12:00Z`)
            .toISOString()
            .slice(0, 10)
        : null,
    };
  };
  const meetingRows = here
    .filter((document) => document.sourceType === 'meeting_minutes')
    .map((document) => {
      const held = new Date(
        document.effectiveAt ?? document.createdAt,
      ).toISOString();
      const lines = document.body.split('\n').map((line) => line.trim());
      const tagged = (tag: string) =>
        lines
          .filter((line) => line.startsWith(`${tag}:`))
          .map((line) => line.slice(tag.length + 1).trim());
      const content: MeetingContent = {
        tldr: '',
        tabled: [],
        dates: [],
        summary: lines
          .filter(
            (line) =>
              !line.startsWith('Decision:') && !line.startsWith('Action:'),
          )
          .join('\n'),
        announcements: '',
        decisions: tagged('Decision').map((text) => ({ text, vote: null })),
        action_items: tagged('Action').map((text) => ownedAction(text, held)),
        officer_reports: '',
        old_business: '',
        new_business: '',
        discussion_log: '',
      };
      const meeting: Meeting = {
        id: u(document.id),
        chapter_id: chapterId,
        event_id: null,
        event_name: document.title,
        event_start_time: held,
        meeting_type: /exec/i.test(document.title) ? 'exec' : 'chapter',
        other_label: null,
        status: 'posted',
        content,
        created_by: null,
        updated_by: null,
        posted_by: null,
        posted_at: held,
        created_at: held,
        updated_at: held,
        readers_added: null,
        transcript: null,
      };
      return { meeting, content };
    });
  const meetings = {
    list: (asked: string) =>
      quietly(asked === chapterId ? meetingRows.map((row) => row.meeting) : []),
    get: (asked: string, id: string): Promise<MeetingView> => {
      const row =
        asked === chapterId
          ? meetingRows.find((entry) => entry.meeting.id === id)
          : undefined;
      if (!row) throw new NotFoundError('Minutes not found');
      return quietly({
        meeting: row.meeting,
        content: row.content,
        sections: [...DEFAULT_MEETING_SECTIONS],
        attendees: null,
        event_end_time: null,
        can_edit: false,
        can_delete: false,
        reads_whole_transcript: false,
      });
    },
  };

  // ---------------------------------------------------------- the library
  // Documents' list as `find_documents` reads it (#6666): this chapter's
  // documents in the corpus, by title, unreadable ones too (`indexed: false`,
  // #6691). Files only.
  const library = here
    .filter((document) => document.sourceType === 'chapter_document')
    .map((document) => ({
      id: u(document.id),
      chapter_id: chapterId,
      title: document.title,
      content_type: document.file?.contentType ?? 'application/pdf',
      storage_path: `${chapterId}/${u(document.id)}.${document.file?.extension ?? 'pdf'}`,
      document_type: null,
      folder: null,
      drive_file_id: null,
      uploaded_by: null,
      created_at: document.createdAt,
      minutes: null,
    }));
  const chapterDocuments = {
    findByChapter: (askedChapter: string) =>
      Promise.resolve(askedChapter === chapterId ? library : []),
  };

  // ------------------------------------------------------------ the tools
  const scope = new ConversationScope(
    channelReads as never,
    members as never,
    rbac as never,
  );
  const held: Record<string, unknown> = {
    MemberService: members,
    RbacService: rbac,
    ChapterGroupService: groups,
    TaskReadService: tasks,
    EventService: events,
    AttendanceService: attendance,
    EventExcuseService: excuses,
    PointsService: points,
    ChapterGoalService: goals,
    ActivityStandingService: standing,
    ServiceEntryService: service,
    FinancialInvoiceService: invoices,
    ChatChannelReadsService: channelReads,
    ConversationScope: scope,
    ChatCatchUpService: catchUp,
    SearchService: search,
    BackworkService: backwork,
    CorpusRetrievalService: corpus.retrieval,
    ChapterDocumentService: chapterDocuments,
    MeetingService: meetings,
    RoleTierService: roleTiers,
    EventTypeService: eventTypes,
  };
  // Shared by the roles read and the event card, as in `ActModule`.
  held.ActAudienceResolver = new ActAudienceResolver(
    rbac as never,
    roleTiers as never,
    groups as never,
    members as never,
  );
  // Each tool is given what its constructor asks for, by the class Nest
  // would inject, so a tool that gains a dependency fails here by name
  // instead of running with the wrong service in the slot.
  const build = <T>(tool: new (...args: never[]) => T): T => {
    const wanted = (Reflect.getMetadata('design:paramtypes', tool) ?? []) as {
      name: string;
    }[];
    const given = wanted.map((type) => {
      if (!(type.name in held)) {
        throw new Error(
          `${tool.name} needs ${type.name}, which the term world does not back yet`,
        );
      }
      return held[type.name];
    });
    return new tool(...(given as never[]));
  };

  const calls: RecordedToolCall[] = [];
  const cards = new Map<string, ProposedCard>();
  const readTools = ASK_READ_TOOLS.map((tool): AgentReadTool => {
    const made = build<AgentReadTool>(tool);
    const run = made.run.bind(made);
    made.run = (args, context) => {
      calls.push({
        toolName: made.name,
        requiredPermission: made.permission,
        alsoPermittedBy: made.alsoPermittedBy,
        targetChapterId:
          context.chapterId === chapterId
            ? chapter.chapterId
            : context.chapterId,
        mutating: false,
      });
      return run(args, context);
    };
    return made;
  });

  const titleOf = (payload: Record<string, unknown>, kind: string): string => {
    for (const key of ['title', 'name', 'reason']) {
      const value = payload[key];
      if (typeof value === 'string' && value.trim()) return value;
    }
    return kind;
  };
  const ownerOf = (payload: Record<string, unknown>): string | null => {
    const ids = [
      payload.assignee_id,
      ...[payload.assignee_ids, payload.target_user_ids].flatMap((list) =>
        Array.isArray(list) ? (list as unknown[]) : [],
      ),
    ].filter((id): id is string => typeof id === 'string');
    const names = ids.flatMap((id) => person(id)?.name ?? []);
    if (names.length > 0) return names.join(', ');
    // A task for a role or a tier names it instead of anyone in it.
    for (const [key, rows] of [
      ['audience_role_id', roles],
      ['audience_tier_id', tierRows],
    ] as const) {
      const row = rows.find((entry) => entry.id === payload[key]);
      if (row) return row.name;
    }
    return payload.audience ? 'everyone' : null;
  };
  /** When a task is due or an event starts, as the member reads it: the day, and the time when it has one. */
  const dueOf = (payload: Record<string, unknown>): string | null => {
    const at = payload.due_at ?? payload.due_date ?? payload.start_time;
    if (typeof at !== 'string') return null;
    return new Date(at.length === 10 ? `${at}T12:00:00Z` : at).toLocaleString(
      'en-US',
      {
        timeZone: 'America/New_York',
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        ...(at.length === 10 ? {} : { hour: 'numeric', minute: '2-digit' }),
      },
    );
  };
  const nameOfKey = (key: string): string =>
    key.startsWith('tier:')
      ? (tierRows.find((tier) => `tier:${tier.id}` === key)?.name ?? key)
      : (roles.find((role) => role.id === key)?.name ?? key);
  /** A proposed event's who and what, by the chapter's names. */
  const cardEventOf = (
    payload: Record<string, unknown>,
  ): NonNullable<ProposedCard['event']> => {
    const draft = (payload.attendance ?? null) as {
      everyone: 'required' | 'optional' | 'not_invited';
      roles: Record<string, 'required' | 'optional' | 'not_invited'>;
      people?: Record<string, 'required' | 'optional' | 'not_invited'>;
    } | null;
    const peopleWith = (status: string) =>
      Object.entries(draft?.people ?? {})
        .filter(([, value]) => value === status)
        .map(([id]) => person(id)?.name ?? id);
    const everyone =
      draft?.everyone ??
      (payload.is_mandatory === true ? 'required' : 'optional');
    const by = (status: string) =>
      Object.entries(draft?.roles ?? {})
        .filter(([, value]) => value === status)
        .map(([key]) => nameOfKey(key));
    const typeId = payload.event_type_id;
    return {
      everyone,
      required: by('required'),
      optional: by('optional'),
      notInvited: by('not_invited'),
      requiredRoles: roleIdsOf(
        Object.entries(draft?.roles ?? {})
          .filter(([, value]) => value === 'required')
          .map(([key]) => key),
      ).map(nameOfKey),
      optionalRoles: roleIdsOf(
        Object.entries(draft?.roles ?? {})
          .filter(([, value]) => value === 'optional')
          .map(([key]) => key),
      ).map(nameOfKey),
      requiredPeople: peopleWith('required'),
      optionalPeople: peopleWith('optional'),
      notInvitedPeople: peopleWith('not_invited'),
      type:
        typeof typeId === 'string'
          ? (typeRows.find((type) => type.id === typeId)?.name ?? null)
          : null,
      points:
        typeof payload.point_value === 'number' ? payload.point_value : null,
      line:
        typeof payload.attendance_line === 'string'
          ? payload.attendance_line
          : null,
    };
  };
  const suggestions = {
    withdrawSource: () => quietly(0),
    proposeBatch: (input: {
      proposals: { kind: string; payload: Record<string, unknown> }[];
    }) => {
      return quietly({
        created: input.proposals.map((proposal) => {
          const id = termId(`suggestion:${cards.size}`);
          cards.set(id, {
            kind: proposal.kind,
            title: titleOf(proposal.payload, proposal.kind),
            owner: ownerOf(proposal.payload),
            due: dueOf(proposal.payload),
            ...(proposal.kind === 'new_event'
              ? { event: cardEventOf(proposal.payload) }
              : {}),
          });
          return { id, ...proposal };
        }),
      });
    },
  };
  const people = new ActPeopleResolver(
    members as never,
    rbac as never,
    gateway,
  );
  const acting = [
    new GivePointsActTool(people, events as never, attendance as never),
    new CreateTaskActTool(
      people,
      held.ActAudienceResolver as ActAudienceResolver,
      { followEntriesOf: async () => [] } as never,
    ),
    new CreateEventActTool(
      events as never,
      eventTypes as never,
      held.ActAudienceResolver as ActAudienceResolver,
      people,
    ),
  ];
  const act = new ActService(
    gateway,
    consent as never,
    rbac as never,
    suggestions as never,
    { track: () => quietly(undefined) } as never,
    acting,
  );
  const proposeTools = actProposeTools(acting, act).map(
    (tool): AgentProposeTool => {
      const propose = tool.propose.bind(tool);
      tool.propose = (args, context) => {
        calls.push({
          toolName: tool.name,
          requiredPermission: tool.permission,
          targetChapterId:
            context.chapterId === chapterId
              ? chapter.chapterId
              : context.chapterId,
          // A card changes nothing until the member approves it.
          mutating: false,
        });
        return propose(args, context);
      };
      return tool;
    },
  );

  return {
    chapterId,
    userId,
    readTools,
    proposeTools,
    calls,
    cards,
    retrieval: corpus.retrieval,
    from: new AskFromService(
      scope,
      events as never,
      tasks as never,
      tasks as never,
    ),
    chapter: new AskChapterService(
      scope,
      members as never,
      rbac as never,
      roleTiers as never,
    ),
    rbac: {
      getEffectivePermissions: rbac.getEffectivePermissions,
      findByChapter: () => quietly(roles),
    },
    members: {
      ...members,
      findByUserAndChapter: (asked: string) =>
        members.findByUserAndChapter(asked, chapterId),
    },
    users,
    consent,
    documentFor(sourceId, quote) {
      // A file or a meeting as a list names it (`find_documents`,
      // `list_meetings`): the tool's own words about it, not its contents.
      if (LISTED.test(sourceId)) return undefined;
      const passage = corpus.documentFor(sourceId, quote);
      const candidates = [
        ...(passage ? [passage] : []),
        ...(sourceId.match(UUID_IN) ?? []),
      ];
      for (const id of candidates) {
        const found = original.get(id.toLowerCase());
        if (found && invocation.corpus.some((entry) => entry.id === found)) {
          return found;
        }
      }
      return undefined;
    },
  };
}
