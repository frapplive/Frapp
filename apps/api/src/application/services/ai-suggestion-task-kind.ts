import { Injectable } from '@nestjs/common';
import {
  CHANNEL_ACCESS_ENTRY_PATTERN,
  POINTS_ADJUSTMENT_MAX,
  TASK_AUDIENCE_EVERYONE,
  TASK_AUDIENCE_SOMEONE,
  TASK_FOLLOWER_COPY,
  TASK_PEOPLE_MAX,
  TASK_REPEAT_NEEDS_DUE_DATE,
  TASK_PROOF_KINDS,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_SUGGESTION_AUDIENCES,
  TASK_TITLE_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  isTaskRepeatRule,
  taskRepeatRuleOnDay,
  type TaskProofKind,
  type TaskSuggestionAudience,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  dateOrNull,
  instantOrNull,
} from '#domain/utils/ai-suggestion-payload-values';
import type { AiSuggestionPayload } from '#domain/entities/ai-suggestion.entity';
import type {
  ChangeFieldSpec,
  ChangeView,
} from '#domain/utils/ai-suggestion-changes';
import type {
  AiSuggestionChangeLog,
  AiSuggestionGuess,
  AiSuggestionKindHandler,
} from './ai-suggestion-kinds';
import { TaskReadService } from './task-read.service';
import { TaskCreateService } from './task-create.service';
import { TaskAudienceService } from './task-audience.service';
import { OpenTaskService } from './open-task.service';
import { MeetingService } from './meeting.service';
import { EventService } from './event.service';
import type { TaskAudienceTarget } from './task-audience.service';
import type { EnabledModules } from './module-gate';
import { InvalidInputError } from '#domain/errors/domain-error';

/** A drafted description longer than this is cut, not refused. */
export const TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH = 2000;

/** How long a suggested task waits for an officer (spec: ai.md § Suggestions). */
const TASK_SUGGESTION_EXPIRY_DAYS = 14;

/**
 * A suggested task, as stored and as listed. A task suggested from minutes
 * never carries points (`spec/behavior/meetings.md` § Suggested tasks): "give
 * Jake 50 points" said in a meeting is not an instruction, and the officer
 * adds points by hand. A card Frapp Intelligence drafts from the officer's own words
 * may (2026-11-22, `spec/behavior/ai.md` § Asking Frapp to do something):
 * the officer said them.
 */
export interface TaskSuggestionPayload {
  title: string;
  description: string | null;
  /** Set only when a name or a role was said or written for it. */
  assignee_id: string | null;
  /**
   * Several people (2026-11-18): with no `audience`, each gets their own
   * copy; with `audience: "someone"`, one of them claims it. Never set with
   * `assignee_id`, and never a list of one (that is `assignee_id`).
   */
  assignee_ids: string[] | null;
  /**
   * A task for a group instead of one person: `everyone` gives each member
   * of it their own copy (#4295 step 3); `someone` posts one task up for
   * grabs that one of them claims (2026-11-18). The group is the chapter,
   * or `audience_role_id`'s holders, or `audience_group_id`'s members, or
   * (for `someone`) `assignee_ids`. Never set with `assignee_id`.
   */
  audience: TaskSuggestionAudience | null;
  /** With `audience`: only this role's holders. */
  audience_role_id: string | null;
  /** With `audience`: only this chapter group's members. */
  audience_group_id: string | null;
  /**
   * With `audience`: only the members holding a role in this tier (#5473,
   * 2026-11-22). Present only when set, so older payloads read the same.
   */
  audience_tier_id?: string;
  /**
   * For everyone the meeting invites (#6631): only on a suggestion from
   * minutes, for an action item marked for everyone. Who that is is read
   * when the suggestion is accepted, and each gets their own copy. Present
   * only when set, and never with any other who.
   */
  meeting_invited?: true;
  /** YYYY-MM-DD, when a day was named. */
  due_date: string | null;
  /** The moment it is due, when a time of day was named. */
  due_at: string | null;
  subtasks: string[];
  /**
   * Set only on a "this time last year" suggestion (#3930): the day last
   * year's task, its source, was due. The screen words the row from it.
   */
  last_year_on?: string;
  /**
   * The rest of the task form (2026-11-22), each present only when set so a
   * suggestion that never had them reads as it always did: points on
   * completion (Ask's own cards only), what Mark done needs, and the tier,
   * role or group the task is from (`followed_by`, #5473).
   */
  point_reward?: number;
  proof_kind?: TaskProofKind;
  followed_by?: string;
  /**
   * How the task repeats (#6666), in the task form's rule format: only on a
   * Frapp Intelligence card or an officer's edit, and only for a task for
   * one member with a due date, as `POST /v1/tasks` takes one. Present only
   * when set.
   */
  recurrence_rule?: string;
  /**
   * Set only on a suggestion from minutes whose action item describes an
   * event to hold (#8159): the event's own name ("Rush postering night",
   * not "Create the event for…") and its day when the minutes said one.
   * The card's Task / Event switch then starts on Event. Present only when
   * set, so an older suggestion reads as a task.
   */
  event?: TaskSuggestionEventHint;
}

/** What an action item says about the event it describes (#8159). */
export interface TaskSuggestionEventHint {
  name: string;
  /** `YYYY-MM-DD`, or null when the minutes named no day. */
  date: string | null;
}

/** Where a proposal came from, as the kind is told. */
export interface TaskProposalContext {
  /** The suggestion source's type: `request` is Frapp Intelligence. */
  sourceType?: string;
}

/** The source type of posted minutes. */
const MEETING_SOURCE_TYPE = 'meeting';

/** The source type of an officer's own request to Frapp Intelligence. */
const ASK_SOURCE_TYPE = 'request';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

function audienceOrNull(value: unknown): TaskSuggestionAudience | null {
  return typeof value === 'string' &&
    (TASK_SUGGESTION_AUDIENCES as readonly string[]).includes(value)
    ? (value as TaskSuggestionAudience)
    : null;
}

/** The valid user ids in a list, each once, at most `TASK_PEOPLE_MAX`. */
function uuidList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .map((item) => uuidOrNull(item))
        .filter((item): item is string => item !== null),
    ),
  ].slice(0, TASK_PEOPLE_MAX);
}

function uuidOrNull(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

function subtaskList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => text(item, TASK_SUBTASK_TITLE_MAX_LENGTH))
    .filter((item): item is string => item !== null)
    .slice(0, TASK_SUBTASKS_MAX);
}

function pointsOrNull(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= POINTS_ADJUSTMENT_MAX
    ? value
    : null;
}

function proofOrNull(value: unknown): TaskProofKind | null {
  return typeof value === 'string' &&
    (TASK_PROOF_KINDS as readonly string[]).includes(value) &&
    value !== 'none'
    ? (value as TaskProofKind)
    : null;
}

function followerOrNull(value: unknown): string | null {
  return typeof value === 'string' && CHANNEL_ACCESS_ENTRY_PATTERN.test(value)
    ? value
    : null;
}

/** The optional task-form fields, each key only when it holds a value. */
function extras(input: {
  point_reward: number | null;
  proof_kind: TaskProofKind | null;
  followed_by: string | null;
}): Pick<TaskSuggestionPayload, 'point_reward' | 'proof_kind' | 'followed_by'> {
  return {
    ...(input.point_reward === null
      ? {}
      : { point_reward: input.point_reward }),
    ...(input.proof_kind === null ? {} : { proof_kind: input.proof_kind }),
    ...(input.followed_by === null ? {} : { followed_by: input.followed_by }),
  };
}

/** A task repeat rule the task route takes, as its one key, or nothing. */
function repeatOf(value: unknown): { recurrence_rule?: string } {
  return isTaskRepeatRule(value) ? { recurrence_rule: value } : {};
}

/** Reads a stored payload back; the shape `normalizeProposal` wrote. */
export function readTaskPayload(
  payload: AiSuggestionPayload,
): TaskSuggestionPayload {
  return {
    title: typeof payload.title === 'string' ? payload.title : '',
    description:
      typeof payload.description === 'string' ? payload.description : null,
    ...who(payload),
    due_date: dateOrNull(payload.due_date),
    due_at: instantOrNull(payload.due_at),
    subtasks: subtaskList(payload.subtasks),
    ...lastYearOn(payload.last_year_on),
    ...extras({
      point_reward: pointsOrNull(payload.point_reward),
      proof_kind: proofOrNull(payload.proof_kind),
      followed_by: followerOrNull(payload.followed_by),
    }),
    ...repeatOf(payload.recurrence_rule),
    ...eventHint(payload.event),
  };
}

/**
 * An action item's event hint (#8159), cleaned: a name, cut to an event
 * name's length, and a day or null. Anything else is no hint.
 */
function eventHint(value: unknown): { event?: TaskSuggestionEventHint } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const name = text(input.name, EVENT_NAME_MAX_LENGTH);
  return name ? { event: { name, date: dateOrNull(input.date) } } : {};
}

/** The fields that say who a suggested task is for. */
type TaskSuggestionWho = Pick<
  TaskSuggestionPayload,
  | 'assignee_id'
  | 'assignee_ids'
  | 'audience'
  | 'audience_role_id'
  | 'audience_group_id'
  | 'audience_tier_id'
  | 'meeting_invited'
>;

const WHO_KEYS = [
  'assignee_id',
  'assignee_ids',
  'audience',
  'audience_role_id',
  'audience_group_id',
  'audience_tier_id',
  'meeting_invited',
] as const;

const NOBODY: TaskSuggestionWho = {
  assignee_id: null,
  assignee_ids: null,
  audience: null,
  audience_role_id: null,
  audience_group_id: null,
};

/**
 * One answer to "who", read from whatever fields are set. A group wins over
 * people, and people over one person, as the wider ask: `audience` with a
 * role, else a group, else a tier, else (for `someone`) the listed people,
 * else the chapter; then several people, a copy each; then one person; and
 * only with none of those, everyone the meeting invites.
 */
function who(input: Record<string, unknown>): TaskSuggestionWho {
  const audience = audienceOrNull(input.audience);
  const people = uuidList(input.assignee_ids);
  if (audience) {
    const roleId = uuidOrNull(input.audience_role_id);
    const groupId = roleId ? null : uuidOrNull(input.audience_group_id);
    const tierId =
      roleId || groupId ? null : uuidOrNull(input.audience_tier_id);
    const among =
      audience === TASK_AUDIENCE_SOMEONE && !roleId && !groupId && !tierId
        ? people
        : [];
    // "Someone among" one person is that person's task.
    if (among.length === 1) return { ...NOBODY, assignee_id: among[0] };
    return {
      ...NOBODY,
      audience,
      audience_role_id: roleId,
      audience_group_id: groupId,
      ...(tierId ? { audience_tier_id: tierId } : {}),
      assignee_ids: among.length > 1 ? among : null,
    };
  }
  if (people.length > 1) return { ...NOBODY, assignee_ids: people };
  const person = people[0] ?? uuidOrNull(input.assignee_id);
  if (person) return { ...NOBODY, assignee_id: person };
  return input.meeting_invited === true
    ? { ...NOBODY, meeting_invited: true }
    : NOBODY;
}

/** A who without the meeting's invitees, for a source that has no meeting. */
function withoutInvited(task: TaskSuggestionWho): TaskSuggestionWho {
  const rest = { ...task };
  delete rest.meeting_invited;
  return rest;
}

/** Whether a suggestion names anyone yet. */
function namesSomeone(task: TaskSuggestionWho): boolean {
  return !!(
    task.assignee_id ||
    task.assignee_ids?.length ||
    task.audience ||
    task.meeting_invited
  );
}

/** The target a group suggestion's fields name. */
function targetOf(task: TaskSuggestionWho): TaskAudienceTarget {
  if (task.audience_role_id) return { kind: 'role', id: task.audience_role_id };
  if (task.audience_group_id) {
    return { kind: 'group', id: task.audience_group_id };
  }
  if (task.audience_tier_id) return { kind: 'tier', id: task.audience_tier_id };
  if (task.assignee_ids?.length) {
    return { kind: 'people', userIds: task.assignee_ids };
  }
  return { kind: 'chapter' };
}

/** The key only when it holds a day, so other suggestions' payloads don't change. */
function lastYearOn(value: unknown): { last_year_on?: string } {
  const day = dateOrNull(value);
  return day ? { last_year_on: day } : {};
}

function toPayload(task: TaskSuggestionPayload): AiSuggestionPayload {
  return { ...task };
}

/** What the change log compares for a suggested task (Paul, 2026-11-22). */
export const TASK_CHANGE_FIELDS: ChangeFieldSpec = {
  title: 'text',
  description: 'text',
  // Who: one person and several people read as one set.
  assignee_ids: 'ids',
  audience: 'text',
  audience_role_id: 'id',
  audience_group_id: 'id',
  audience_tier_id: 'id',
  due_date: 'date',
  due_at: 'instant',
  subtasks: 'text',
  subtask_count: 'number',
  // The rest of the task form, as an Ask card sets it (#5864).
  point_reward: 'number',
  proof_kind: 'text',
  followed_by: 'text',
  recurrence_rule: 'text',
};

/** How the change log names a suggestion for everyone its meeting invites. */
const INVITED_CHANGE_AUDIENCE = 'invited';

/** A stored proposal as the change log's fields. */
export function taskChangeView(payload: AiSuggestionPayload): ChangeView {
  const task = readTaskPayload(payload);
  const people = task.assignee_ids?.length
    ? task.assignee_ids
    : task.assignee_id
      ? [task.assignee_id]
      : null;
  return {
    title: task.title,
    description: task.description,
    assignee_ids: people,
    // "Everyone invited" reads as an audience of its own, so a task that
    // went to someone else instead is seen to have changed who.
    audience:
      task.audience ?? (task.meeting_invited ? INVITED_CHANGE_AUDIENCE : null),
    audience_role_id: task.audience_role_id,
    audience_group_id: task.audience_group_id,
    audience_tier_id: task.audience_tier_id ?? null,
    due_date: task.due_date,
    due_at: task.due_at,
    subtasks: task.subtasks.length > 0 ? task.subtasks.join('\n') : null,
    subtask_count: task.subtasks.length,
    point_reward: task.point_reward ?? null,
    // No proof asked reads as "none", as a saved task stores it.
    proof_kind: task.proof_kind ?? 'none',
    followed_by: task.followed_by ?? null,
    recurrence_rule: task.recurrence_rule ?? null,
  };
}

/**
 * A suggested task's proposal with the card's guess where the minutes left
 * who or when out (2026-12-01): one member, only when the suggestion names
 * nobody and no group, and a day, only when it names none.
 */
export function taskWithGuess(
  view: ChangeView,
  guess: AiSuggestionGuess,
): { view: ChangeView; guessed: string[] } {
  const next: Record<string, unknown> = { ...view };
  const guessed: string[] = [];
  const person = uuidOrNull(guess.assignee_id);
  // A card from before `meeting_invited` (#6631) reads such a suggestion as
  // naming nobody and may send its own guess, which is then still a guess.
  const saysWho =
    view.assignee_ids !== null ||
    (view.audience !== null && view.audience !== INVITED_CHANGE_AUDIENCE) ||
    view.audience_role_id !== null ||
    view.audience_group_id !== null ||
    view.audience_tier_id !== null;
  if (person && !saysWho) {
    next.assignee_ids = [person];
    guessed.push('assignee_ids');
  }
  const day = dateOrNull(guess.due_date);
  if (day && view.due_date === null && view.due_at === null) {
    next.due_date = day;
    guessed.push('due_date');
  }
  return { view: next, guessed };
}

/**
 * The task the chapter already has that an accept says this suggestion is
 * (#5562, "Already a task"), or null when the accept makes a new one. Only an
 * officer's accept sets it, never a proposal.
 */
function existingTaskIdOf(payload: AiSuggestionPayload): string | null {
  return uuidOrNull(payload.existing_task_id);
}

/**
 * A saved event's day, for the change log beside a suggestion's day: a
 * dated event's own first day; a timed one's start is an instant whose day
 * depends on a zone the server doesn't hold, so the suggestion's day counts
 * when the start falls within a day of it (an evening event west of UTC
 * starts on the next UTC day).
 */
export function savedEventDay(
  event: { start_date: string | null; start_time: string },
  suggested: string | null,
): string {
  if (event.start_date) return event.start_date;
  const utcDay = event.start_time.slice(0, 10);
  if (!suggested) return utcDay;
  const apart = Math.abs(
    Date.parse(`${utcDay}T00:00:00Z`) - Date.parse(`${suggested}T00:00:00Z`),
  );
  return apart <= 86_400_000 ? suggested : utcDay;
}

/**
 * The event an accept says this suggestion became (#8159): one the officer
 * just made in New event from the card's Event side, or one the chapter
 * already had (Same event). Like `existing_task_id`, only an officer's
 * accept sets it, and nothing is made.
 */
function existingEventIdOf(payload: AiSuggestionPayload): string | null {
  return uuidOrNull(payload.existing_event_id);
}

/**
 * Suggested tasks (#4313 is the first producer: tasks from minutes). Accepting
 * one creates the task through {@link TaskCreateService.create} as the officer who
 * accepted, so it is their task exactly as if they had typed it: the assignee
 * gets the usual assignment push, and no chat card is posted.
 *
 * An accept may instead name a task the chapter already has (#5562): the
 * card that sets a suggestion beside an open task it reads like answers
 * "Already a task" this way. Nothing is made; the suggestion records that
 * task as its result, so the action item it came from follows it.
 */
@Injectable()
export class TaskSuggestionKind implements AiSuggestionKindHandler {
  readonly kind = 'task' as const;
  readonly requiredPermission = SystemPermissions.TASKS_MANAGE;
  readonly module = 'tasks';
  readonly expiresAfterDays = TASK_SUGGESTION_EXPIRY_DAYS;
  readonly pushCategory = 'tasks';

  /**
   * An accept that names a task the chapter already has ("Already a task")
   * is compared with that task as it stands, on the fields one task shows
   * for itself; who it went to is left out, since a group's copies each
   * name one member.
   */
  readonly changeLog: AiSuggestionChangeLog = {
    fields: TASK_CHANGE_FIELDS,
    view: taskChangeView,
    withGuess: taskWithGuess,
    linksExisting: (payload) =>
      existingTaskIdOf(payload) !== null || existingEventIdOf(payload) !== null,
    readSaved: async ({ chapterId, payload }) => {
      const eventId = existingEventIdOf(payload);
      if (eventId) {
        // The event, in the fields one task shows: its name as the title,
        // and its first day as the day.
        const event = await this.events.findById(eventId, chapterId);
        return {
          title: event.name,
          description: event.description,
          due_date: savedEventDay(event, dateOrNull(payload.due_date)),
        };
      }
      const existingId = existingTaskIdOf(payload);
      if (!existingId) return null;
      const task = await this.taskReads.findById(existingId, chapterId);
      return {
        title: task.title,
        description: task.description,
        due_date: task.due_date,
        due_at: task.due_at,
        point_reward: task.point_reward,
        proof_kind: task.proof_kind,
        followed_by: task.followed_by,
      };
    },
  };

  constructor(
    private readonly taskReads: TaskReadService,
    private readonly taskCreates: TaskCreateService,
    private readonly taskAudiences: TaskAudienceService,
    private readonly openTasks: OpenTaskService,
    private readonly meetings: MeetingService,
    private readonly events: EventService,
  ) {}

  describeBatch(count: number): string {
    return count === 1
      ? '1 suggested task to review'
      : `${count} suggested tasks to review`;
  }

  normalizeProposal(
    raw: unknown,
    context: TaskProposalContext = {},
  ): AiSuggestionPayload | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const input = raw as Record<string, unknown>;
    const title = text(input.title, TASK_TITLE_MAX_LENGTH);
    if (!title) return null;
    const dueDate = dateOrNull(input.due_date);
    // Only the officer's own request to Ask may carry points.
    const fromAsk = context.sourceType === ASK_SOURCE_TYPE;
    // Only minutes have invitees to read when the suggestion is accepted.
    const asked =
      context.sourceType === MEETING_SOURCE_TYPE
        ? who(input)
        : withoutInvited(who(input));
    // Only Ask's card repeats (#6666), and only for one member on a day.
    const repeat =
      fromAsk && dueDate && asked.audience === null && !asked.assignee_ids
        ? repeatOf(input.recurrence_rule)
        : {};
    return toPayload({
      title,
      description: text(
        input.description,
        TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH,
      ),
      ...asked,
      due_date: dueDate,
      // A time needs its day; the task service checks they agree on accept.
      due_at: dueDate ? instantOrNull(input.due_at) : null,
      subtasks: subtaskList(input.subtasks),
      ...lastYearOn(input.last_year_on),
      ...extras({
        point_reward: fromAsk ? pointsOrNull(input.point_reward) : null,
        proof_kind: proofOrNull(input.proof_kind),
        // A task up for grabs is the claimer's own once claimed: it is from
        // nobody (`spec/behavior/tasks.md`), so its card never says so.
        // A repeating task is from nobody too: the task route refuses both.
        followed_by:
          asked.audience === TASK_AUDIENCE_SOMEONE || repeat.recurrence_rule
            ? null
            : followerOrNull(input.followed_by),
      }),
      ...repeat,
      // Only minutes carry an event hint: it is the drafter's reading of an
      // action item (#8159).
      ...(context.sourceType === MEETING_SOURCE_TYPE
        ? eventHint(input.event)
        : {}),
    });
  }

  applyEdits(
    payload: AiSuggestionPayload,
    edits: Record<string, unknown>,
  ): AiSuggestionPayload {
    const next = readTaskPayload(payload);
    if (edits.existing_event_id !== undefined) {
      const event = uuidOrNull(edits.existing_event_id);
      if (!event) throw new InvalidInputError('Name the event.');
      if (edits.existing_task_id !== undefined) {
        throw new InvalidInputError('Name a task or an event, not both.');
      }
      // Nothing is made here either: the event exists.
      return { ...toPayload(next), existing_event_id: event };
    }
    if (edits.existing_task_id !== undefined) {
      const existing = uuidOrNull(edits.existing_task_id);
      if (!existing) throw new InvalidInputError('Name the existing task.');
      // The rest of the edit is moot: nothing is made.
      return { ...toPayload(next), existing_task_id: existing };
    }
    // Present means sent: a DTO instance can carry declared-but-unset fields
    // as `undefined`, so `in` would read every field as an edit.
    const has = (key: string) => edits[key] !== undefined;
    if (has('title')) {
      const title = text(edits.title, TASK_TITLE_MAX_LENGTH);
      if (!title) throw new InvalidInputError('A task needs a title.');
      next.title = title;
    }
    if (has('description')) {
      next.description =
        edits.description === null
          ? null
          : text(edits.description, TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH);
    }
    // "Who?" holds one answer: an edit that sends any of its fields replaces
    // it with what those fields say, so picking a person clears a group and
    // picking a group clears the person. A build that sends only
    // `assignee_id` or only `audience` gets what it always did.
    if (WHO_KEYS.some(has)) {
      delete next.meeting_invited;
      Object.assign(
        next,
        // An edit never sets the meeting's invitees: that is the minutes'
        // own answer, and any pick the officer makes replaces it.
        withoutInvited(
          who(Object.fromEntries(WHO_KEYS.map((key) => [key, edits[key]]))),
        ),
      );
    }
    if (has('due_date')) {
      next.due_date = dateOrNull(edits.due_date);
      // A new day without a new time drops the old time rather than keep a
      // moment that may fall on another day.
      if (!has('due_at')) next.due_at = null;
    }
    if (has('due_at')) next.due_at = instantOrNull(edits.due_at);
    if (has('subtasks')) next.subtasks = subtaskList(edits.subtasks);
    // The officer's own edits may set points on any suggestion: that is
    // them adding points by hand, before the task exists.
    if (has('point_reward')) {
      delete next.point_reward;
      Object.assign(
        next,
        extras({
          point_reward: pointsOrNull(edits.point_reward),
          proof_kind: null,
          followed_by: null,
        }),
      );
    }
    if (has('proof_kind')) {
      delete next.proof_kind;
      const proof = proofOrNull(edits.proof_kind);
      if (proof) next.proof_kind = proof;
    }
    if (has('followed_by')) {
      delete next.followed_by;
      const follower = followerOrNull(edits.followed_by);
      if (follower) next.followed_by = follower;
    }
    if (has('recurrence_rule')) {
      delete next.recurrence_rule;
      if (edits.recurrence_rule !== null) {
        if (!isTaskRepeatRule(edits.recurrence_rule)) {
          throw new InvalidInputError("That repeat rule can't be read.");
        }
        next.recurrence_rule = edits.recurrence_rule;
      }
    }
    // A repeat follows its first due day (#6666), as the task form's Repeat
    // does: a new day with the rule left as proposed moves it to that day's
    // weekday or day of the month, so the series doesn't start on one day
    // and go on another. A rule the end leaves no copy for is kept, and
    // refused on Confirm.
    if (
      has('due_date') &&
      !has('recurrence_rule') &&
      next.recurrence_rule &&
      next.due_date
    ) {
      next.recurrence_rule =
        taskRepeatRuleOnDay(next.recurrence_rule, next.due_date) ??
        next.recurrence_rule;
    }
    // Up for grabs is from nobody, whichever edit made it so.
    if (next.audience === TASK_AUDIENCE_SOMEONE) delete next.followed_by;
    return toPayload(next);
  }

  /**
   * Naming the task it already is changes nothing about the suggestion, so
   * only the task's own fields count.
   */
  countsAsEdited(
    before: AiSuggestionPayload,
    after: AiSuggestionPayload,
  ): boolean {
    return (
      JSON.stringify(readTaskPayload(before)) !==
      JSON.stringify(readTaskPayload(after))
    );
  }

  assertAcceptable(payload: AiSuggestionPayload): void {
    if (existingTaskIdOf(payload) || existingEventIdOf(payload)) return;
    const task = readTaskPayload(payload);
    if (!task.title) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message: 'A task needs a title.',
      });
    }
    if (!namesSomeone(task)) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message: 'Pick who this task is for.',
      });
    }
    // A task can have no due date (#5761); one up for grabs still needs
    // one, since whoever claims it gets it by then.
    if (!task.due_date && task.audience === TASK_AUDIENCE_SOMEONE) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message: 'A task up for grabs needs a due date.',
      });
    }
    // A repeat (#6666) holds to what `POST /v1/tasks` takes, in the task
    // form's words: one member, a day to count from, from nobody.
    if (task.recurrence_rule) {
      if (task.audience !== null || task.assignee_ids?.length) {
        throw new InvalidInputError({
          code: 'ai.suggestion.incomplete',
          message:
            "A repeating task is for one member. Pick one, or set it to Doesn't repeat.",
        });
      }
      if (!task.due_date) {
        throw new InvalidInputError({
          code: 'ai.suggestion.incomplete',
          message: TASK_REPEAT_NEEDS_DUE_DATE,
        });
      }
      if (task.followed_by) {
        throw new InvalidInputError({
          code: 'ai.suggestion.incomplete',
          message: TASK_FOLLOWER_COPY.noRepeat,
        });
      }
    }
  }

  async commit(input: {
    chapterId: string;
    userId: string;
    payload: AiSuggestionPayload;
    source?: { type: string; id: string };
    enabledModules?: EnabledModules;
  }): Promise<{ resultId: string }> {
    const eventId = existingEventIdOf(input.payload);
    if (eventId) {
      // Tying the suggestion to an event is an event's business: Events on
      // and leave to make events, as the card offers it, whatever a client
      // sends (`tasks:manage` alone is the task kind's own gate).
      await this.events.assertMayCreate(
        input.chapterId,
        input.userId,
        input.enabledModules ?? null,
      );
      // Missing, another chapter's, or one this officer can't see answers
      // 404, as the event route does, so naming it confirms nothing.
      const event = await this.events.findById(
        eventId,
        input.chapterId,
        input.userId,
      );
      return { resultId: event.id };
    }
    const existingId = existingTaskIdOf(input.payload);
    if (existingId) {
      // Missing or another chapter's answers 404, as the task route does.
      const existing = await this.taskReads.findById(
        existingId,
        input.chapterId,
      );
      return { resultId: existing.id };
    }
    const task = readTaskPayload(input.payload);
    // `assertAcceptable` ran before the claim; this narrows the type.
    if (!namesSomeone(task)) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message: 'Pick who this task is for.',
      });
    }
    // A task from minutes names them by id (#5562), so its screens read the
    // meeting's name as it is now.
    const meetingId = input.source?.type === 'meeting' ? input.source.id : null;
    // "Someone in…" posts one task up for grabs (2026-11-18); the result is
    // the posting's id.
    if (task.audience === TASK_AUDIENCE_SOMEONE) {
      if (!task.due_date) {
        throw new InvalidInputError({
          code: 'ai.suggestion.incomplete',
          message: 'A task up for grabs needs a due date.',
        });
      }
      const posting = await this.openTasks.create({
        chapter_id: input.chapterId,
        created_by: input.userId,
        title: task.title,
        description: task.description,
        due_date: task.due_date,
        due_at: task.due_at,
        subtasks: task.subtasks,
        point_reward: task.point_reward ?? null,
        proof_kind: task.proof_kind ?? 'none',
        target: targetOf(task),
        ...(meetingId ? { meeting_id: meetingId } : {}),
      });
      return { resultId: posting.id };
    }
    // Everyone the meeting invites, read now (#6631), as posting reads it
    // when the minutes post: those of them who can be given a task.
    // Several members from minutes are held to who can be given a task now,
    // as the invitees are: one who left the chapter after the minutes were
    // written is left out, not a reason to refuse the rest.
    const people = task.meeting_invited
      ? await this.invitedPeople(input.chapterId, meetingId)
      : meetingId && task.assignee_ids?.length
        ? await this.stillMembers(input.chapterId, task.assignee_ids)
        : task.assignee_ids;
    const created = await this.taskCreates.create({
      chapter_id: input.chapterId,
      title: task.title,
      description: task.description,
      // A group suggestion makes the group task: a copy per member of it.
      // Every who-field is sent, as the task form sends them.
      ...(task.audience === TASK_AUDIENCE_EVERYONE
        ? {
            assignee_id: null,
            assignee_ids: null,
            audience: TASK_AUDIENCE_EVERYONE,
            audience_role_id: task.audience_role_id,
            audience_group_id: task.audience_group_id,
            ...(task.audience_tier_id
              ? { audience_tier_id: task.audience_tier_id }
              : {}),
          }
        : {
            assignee_id: people?.length ? null : task.assignee_id,
            assignee_ids: people?.length ? people : null,
            audience: null,
            audience_role_id: null,
            audience_group_id: null,
          }),
      created_by: input.userId,
      due_date: task.due_date,
      due_at: task.due_at,
      subtasks: task.subtasks,
      // Points only when the officer set them (Ask's card, or an edit);
      // never a chat card (no `channel_id`). Proof and From are sent only
      // when set, as the task form leaves them out (#4313).
      point_reward: task.point_reward ?? null,
      ...(task.proof_kind ? { proof_kind: task.proof_kind } : {}),
      ...(task.followed_by ? { followed_by: task.followed_by } : {}),
      ...(task.recurrence_rule
        ? { recurrence_rule: task.recurrence_rule }
        : {}),
      ...(meetingId ? { meeting_id: meetingId } : {}),
    });
    return { resultId: created.id };
  }

  /**
   * The members the suggestion's meeting invites who can be given a task.
   * With none (the event is gone, or it invites nobody who can), or with
   * more than one task takes, the accept is refused as incomplete, so the
   * card sends the officer to pick who.
   */
  private async invitedPeople(
    chapterId: string,
    meetingId: string | null,
  ): Promise<string[]> {
    const invited = meetingId
      ? await this.taskAudiences.includedAmong(
          chapterId,
          await this.meetings.invitedMemberIdsOf(chapterId, meetingId),
        )
      : [];
    if (invited.length === 0) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message:
          'This meeting invites nobody who can be given a task. Pick who this task is for.',
      });
    }
    if (invited.length > TASK_PEOPLE_MAX) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message: `This meeting invites more than the ${TASK_PEOPLE_MAX} people one task takes. Pick who this task is for.`,
      });
    }
    return invited;
  }

  /** Of the several members minutes named, those who can be given a task now. */
  private async stillMembers(
    chapterId: string,
    named: string[],
  ): Promise<string[]> {
    const people = await this.taskAudiences.membersAmong(chapterId, named);
    if (people.length === 0) {
      throw new InvalidInputError({
        code: 'ai.suggestion.incomplete',
        message:
          'Nobody this task names can be given one now. Pick who this task is for.',
      });
    }
    return people;
  }
}
