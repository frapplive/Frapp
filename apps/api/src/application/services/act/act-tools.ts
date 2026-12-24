import { Injectable, Logger } from '@nestjs/common';
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
  REPEAT_DEFAULT_COUNT,
  TASK_PEOPLE_MAX,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_TITLE_MAX_LENGTH,
  WEEKDAY_CODES,
  addEventDays,
  attendanceFromEvent,
  attendanceInvitesNobody,
  attendanceOnCalendarOnly,
  attendanceSetApart,
  attendanceToWire,
  describeAttendance,
  EVENT_ATTENDANCE_LABELS,
  EVENT_ATTENDANCE_STATUSES,
  eventAttendanceFor,
  eventDatesProblem,
  eventSetsRolesApart,
  formatRepeatRule,
  formatTaskRepeatRule,
  isModuleEnabled,
  NO_BASE_ROLE_ENTRY,
  nextTaskRepeatDate,
  taskFollowerEntry,
  taskWhoSuggestionFields,
  withAttendanceOff,
  type EventAttendanceDraft,
  type EventAttendanceStatus,
  type TaskWho,
} from '@repo/validation';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import type { Event } from '#domain/entities/event.entity';
import type { EventType } from '#domain/entities/event-type.entity';
import {
  localDateIn,
  parseLocalDate,
  parseLocalTime,
  zonedTimeToUtc,
} from '#domain/utils/zoned-time';
import { POINTS_SUGGESTION_MAX_MEMBERS } from '../ai-suggestion-points-kind';
import { TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH } from '../ai-suggestion-task-kind';
import { INVITEES_SHOWN } from '../ai-suggestion-new-event-kind';
import type { MemberProfile } from '../member.service';
import { AttendanceService } from '../attendance.service';
import { EventService } from '../event.service';
import { TaskAudienceService } from '../task-audience.service';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { EventTypeService } from '../event-type.service';
import {
  ActAudienceResolver,
  attendanceKeyOf,
  entriesNamed,
  rosterOf,
  type AudienceEntry,
  type AudienceMember,
  type AudienceOptions,
} from './act-audience';
import { ActPeopleResolver } from './act-people';
import {
  AddAgendaItemsActTool,
  EditEventActTool,
} from './act-event-edit-tools';
import type { ActInvite, ActPlan, ActRepeat } from './act-prompt';
import type {
  ActDraft,
  ActEventChoice,
  ActNote,
  ActTool,
  ActToolContext,
} from './act-tool';

/**
 * The changes the acting agent ships with (#718): points, a task, an event.
 * Each mirrors one existing route; `act-tool.ts` has the rules.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** How far back "the event everyone came to" is looked for. */
const ATTENDED_EVENT_BACK_DAYS = 14;
/** Events offered when which one is not clear. */
const EVENT_CHOICES_MAX = 8;

function clean(value: string | null | undefined, max: number): string | null {
  const flat = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!flat) return null;
  return flat.length > max ? flat.slice(0, max).trimEnd() : flat;
}

/** A title as a title: "book the bus" reads "Book the bus" on the card. */
function titled(value: string | null): string | null {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && word !== 'the');
}

/** Every word of `want` begins, or is begun by, a word of `have`. */
function wordsFit(want: string[], have: string[]): boolean {
  return (
    want.length > 0 &&
    want.every((word) =>
      have.some((other) => other.startsWith(word) || word.startsWith(other)),
    )
  );
}

/** "chapter" fits "Chapter Meeting"; "formal" fits "Winter Formal". */
function eventNamed(typed: string, event: Event): boolean {
  return wordsFit(words(typed), words(event.name));
}

/** How far back an earlier event of the same name is looked for. */
const SAME_NAME_BACK_DAYS = 400;

/**
 * The chapter's event type this event is one of: the type of that exact
 * name, or the one type whose name the event's words fit ("Chapter" is a
 * "Chapter meeting"). None when two types fit.
 */
function matchingType(
  name: string,
  types: readonly EventType[],
): EventType | null {
  const lower = name.toLowerCase();
  const exact = types.find((type) => type.name.toLowerCase() === lower);
  if (exact) return exact;
  const typed = words(name);
  // Only the event's words fitting the type's, never the other way:
  // a one-word type such as "Chapter" would otherwise claim "Chapter
  // retreat planning call" and make it required (#5148 review).
  const fits = types.filter((type) => wordsFit(typed, words(type.name)));
  return fits.length === 1 ? fits[0] : null;
}

/** A type the loop named from the chapter's list, as written or near it. */
function typeNamed(
  typed: string,
  types: readonly EventType[],
): EventType | null {
  const lower = typed.trim().toLowerCase();
  const exact = types.filter(
    (type) => type.name.trim().toLowerCase() === lower,
  );
  if (exact.length === 1) return exact[0];
  const near = types.filter(
    (type) => words(type.name).join(' ') === words(typed).join(' '),
  );
  return near.length === 1 ? near[0] : null;
}

/** The one entry a name was resolved to, among those resolved. */
function resolveAudienceName(
  typed: string,
  entries: readonly AudienceEntry[],
): AudienceEntry | null {
  const found = entriesNamed(typed, entries);
  return found.length === 1 ? found[0] : null;
}

/**
 * The rule as a member without `events:update` may set it: nobody
 * required (`EventService.create` moves each required role to optional).
 * A role that comes to match everyone stays, so it still overrides its
 * tier in `attendanceByRole`, which drops it after.
 */
function withoutRequired(draft: EventAttendanceDraft): EventAttendanceDraft {
  const soften = (status: EventAttendanceStatus): EventAttendanceStatus =>
    status === 'required' ? 'optional' : status;
  const roles: Record<string, EventAttendanceStatus> = {};
  for (const [key, status] of Object.entries(draft.roles)) {
    roles[key] = soften(status);
  }
  // A person named Required is invited, never held to it (#6304).
  const people: Record<string, EventAttendanceStatus> = {};
  for (const [key, status] of Object.entries(draft.people ?? {})) {
    people[key] = soften(status);
  }
  return { ...draft, everyone: soften(draft.everyone), roles, people };
}

/**
 * `filled` with a tier's invitation reaching the roles in it that everyone
 * leaves out (#8816): naming the tier names them, as on the event itself,
 * unless `said` answers one on its own. A tier the card won't keep (it
 * matches everyone, or the event is on the calendar only) has its answer
 * given to those roles; one it keeps already speaks for them.
 */
function withTiersReachingOff(
  said: EventAttendanceDraft,
  filled: EventAttendanceDraft,
  tiers: AudienceOptions['tiers'],
  calendarOnly: boolean,
): EventAttendanceDraft {
  const roles = { ...filled.roles };
  // Lowest first, so a role in two tiers takes the stronger answer.
  for (const status of ['optional', 'required'] as const) {
    for (const tier of tiers) {
      if (said.roles[`tier:${tier.id}`] !== status) continue;
      for (const { id } of tier.roles) {
        if (!filled.off?.includes(id) || said.roles[id]) continue;
        if (calendarOnly || status === filled.everyone) roles[id] = status;
        else delete roles[id];
      }
    }
  }
  return { ...filled, roles };
}

interface ActDraftInvite {
  draft: EventAttendanceDraft;
}

/**
 * Who the invite brings in, as people (#6359): each answer set apart from
 * everyone else's, by how many and by name ("3 required: Alex Kim, Jordan
 * Pike, Sam Lee"). A role brings in everyone who holds it, which its name on
 * the card does not show; this does, before the member confirms. Null when
 * nobody is set apart, or only people the card's line already names in
 * full. `tierRoles` spells a tier out as its roles; `roster` is the
 * chapter's members with their roles.
 */
export function inviteesLine(
  attendance: EventAttendanceDraft,
  tierRoles: ReadonlyMap<string, readonly string[]>,
  roster: readonly AudienceMember[],
): string | null {
  // Whoever "everyone" leaves out anyway (#8816) isn't set apart by the card.
  const setApart = Object.entries(attendance.roles).filter(
    ([key, status]) =>
      status !== attendance.everyone &&
      !(status === 'not_invited' && attendance.off?.includes(key)),
  );
  // `describeAttendance` names up to two people in each answer in full; past
  // that it reads "A, B +1", and only this line names the rest.
  const named = Object.values(attendance.people ?? {});
  const namedInFull = EVENT_ATTENDANCE_STATUSES.every(
    (status) => named.filter((one) => one === status).length <= 2,
  );
  if (attendance.calendarOnly || (setApart.length === 0 && namedInFull)) {
    return null;
  }
  const wire = attendanceToWire(attendance);
  const asRoles = (keys: readonly string[]) => [
    ...new Set(keys.flatMap((key) => tierRoles.get(key) ?? [key])),
  ];
  const fields = {
    ...wire,
    required_role_ids: asRoles(wire.required_role_ids),
    optional_role_ids: asRoles(wire.optional_role_ids),
    excluded_role_ids: asRoles(wire.excluded_role_ids),
  };
  const parts: string[] = [];
  for (const status of ['required', 'optional'] as const) {
    if (status === attendance.everyone) continue;
    const names = roster
      .filter(
        (member) =>
          eventAttendanceFor(fields, member.roleIds, member.userId).status ===
          status,
      )
      .map((member) => member.name)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    if (names.length === 0) continue;
    const shown = names.slice(0, INVITEES_SHOWN).join(', ');
    const more = names.length - INVITEES_SHOWN;
    parts.push(
      `${names.length} ${EVENT_ATTENDANCE_LABELS[status].toLowerCase()}: ${shown}${more > 0 ? ` +${more}` : ''}`,
    );
  }
  return parts.length > 0 ? parts.join('; ') : null;
}

/**
 * Each role and tier by its attendance key, for the card's line, and the
 * roles in each tier by its key.
 */
function entryNames(options: AudienceOptions): {
  names: Map<string, string>;
  tierRoles: Map<string, string[]>;
  roleIds: string[];
} {
  const names = new Map<string, string>();
  const tierRoles = new Map<string, string[]>();
  for (const tier of options.tiers) {
    names.set(`tier:${tier.id}`, tier.name);
    tierRoles.set(
      `tier:${tier.id}`,
      tier.roles.map((role) => role.id),
    );
    for (const role of tier.roles) names.set(role.id, role.name);
  }
  for (const role of options.untiered) names.set(role.id, role.name);
  return {
    names,
    tierRoles,
    roleIds: [...names.keys()].filter((key) => !key.startsWith('tier:')),
  };
}

const ATTENDANCE_STRENGTH: Record<EventAttendanceStatus, number> = {
  not_invited: 0,
  optional: 1,
  required: 2,
};

/**
 * The draft as the event takes it. A `tier:<id>` entry is kept as it is, so
 * the event follows the tier as roles join or leave it (#5870), unless a
 * role in that tier is named on its own with a weaker answer ("Cabinet
 * required, not the President"): an event answers a role the strongest of
 * its own answer and its tier's, so that tier is spelled out as its roles
 * today, the role named on its own keeping its own answer (as is a tier
 * that holds no roles, so a list of only it still reads as nobody). A role the
 * chapter no longer has (one copied from an old event), and an entry that
 * matches everyone, are left out, except an invitation to a role everyone
 * doesn't reach (`off`). Null when a tier is not in `tierRoles`.
 */
export function attendanceByRole(
  draft: EventAttendanceDraft,
  tierRoles: ReadonlyMap<string, readonly string[]>,
  knownRoles: ReadonlySet<string>,
): EventAttendanceDraft | null {
  const roles: Record<string, EventAttendanceStatus> = {};
  const named = Object.entries(draft.roles).filter(
    ([key]) => !key.startsWith('tier:'),
  );
  for (const [key, status] of Object.entries(draft.roles)) {
    if (!key.startsWith('tier:')) continue;
    const inTier = tierRoles.get(key);
    if (!inTier) return null;
    const weakerInside = named.some(
      ([id, own]) =>
        inTier.includes(id) &&
        ATTENDANCE_STRENGTH[own] < ATTENDANCE_STRENGTH[status],
    );
    // A tier with no roles is kept only by its roles, so it invites nobody.
    if (!weakerInside && inTier.length > 0) {
      if (status !== draft.everyone) roles[key] = status;
      continue;
    }
    for (const id of inTier) roles[id] = status;
  }
  for (const [key, status] of named) roles[key] = status;
  for (const [key, status] of Object.entries(roles)) {
    if (key.startsWith('tier:')) continue;
    if (key === NO_BASE_ROLE_ENTRY) continue;
    if (
      !knownRoles.has(key) ||
      (status === draft.everyone && !draft.off?.includes(key))
    ) {
      delete roles[key];
    }
  }
  // People named one by one (#6304) pass through as they are.
  return {
    everyone: draft.everyone,
    ...(draft.off ? { off: draft.off } : {}),
    roles,
    people: draft.people ?? {},
  };
}

/**
 * The card's line for a draft that may name tiers. `describeAttendance`
 * leaves out a role that matches everyone, so a role named apart from its
 * tier ("not the President") is added after it.
 */
function attendanceLine(
  draft: EventAttendanceDraft,
  tierRoles: ReadonlyMap<string, readonly string[]>,
  names: ReadonlyMap<string, string>,
  personNames: ReadonlyMap<string, string> = new Map(),
): string {
  const line = describeAttendance(
    draft,
    (id) => names.get(id),
    (id) => personNames.get(id),
  );
  const inTiers = new Set(
    Object.keys(draft.roles).flatMap((key) => tierRoles.get(key) ?? []),
  );
  const apart = Object.entries(draft.roles)
    .filter(
      ([key, status]) =>
        status === draft.everyone &&
        inTiers.has(key) &&
        // It reads "everyone else and Alumni" already (#8816).
        (draft.everyone === 'not_invited' || !draft.off?.includes(key)),
    )
    .map(([key]) => names.get(key))
    .filter((name): name is string => Boolean(name));
  if (apart.length === 0) return line;
  return `${line}; ${apart.join(' and ')} ${EVENT_ATTENDANCE_LABELS[draft.everyone].toLowerCase()}`;
}

function holds(context: ActToolContext, permission: string): boolean {
  return (
    context.heldPermissions.has(WILDCARD) ||
    context.heldPermissions.has(permission)
  );
}

function choice(event: Event): ActEventChoice {
  return { id: event.id, name: event.name, start_time: event.start_time };
}

/** Members who came: present, or late. Excused and absent did not. */
const CAME = new Set(['PRESENT', 'LATE']);

/**
 * Give or take away points for members: named ones, the holders of a role,
 * or everyone who came to an event. Mirrors `POST /v1/points/adjust`.
 */
@Injectable()
export class GivePointsActTool implements ActTool {
  readonly name = 'give_points';
  readonly description =
    'Give points to, or take points away from, one or more members. Uses amount, title (the reason, in a few words) and either people, or everyone_who_attended with event_name and date.';
  readonly permission = SystemPermissions.POINTS_ADJUST;
  readonly module = 'points';
  readonly effect = 'propose' as const;
  readonly kind = 'points' as const;

  constructor(
    private readonly people: ActPeopleResolver,
    private readonly events: EventService,
    private readonly attendance: AttendanceService,
  ) {}

  async draft(plan: ActPlan, context: ActToolContext): Promise<ActDraft> {
    const amount = plan.amount;
    if (
      amount === null ||
      !Number.isInteger(amount) ||
      amount === 0 ||
      Math.abs(amount) > POINTS_ADJUSTMENT_MAX
    ) {
      return { status: 'unclear', missing: 'amount' };
    }
    const reason = titled(
      clean(plan.title ?? plan.details, POINTS_REASON_MAX_LENGTH),
    );

    if (plan.everyone_who_attended) {
      if (!this.maySeeAttendance(context)) {
        return { status: 'unclear', missing: 'attendance_access' };
      }
      const found = await this.findAttendedEvent(plan, context);
      if (!found.event) {
        return {
          status: 'needs_event',
          amount,
          // Named after the event once it is picked.
          reason: reason ?? '',
          events: found.choices,
        };
      }
      return this.draftForEvent(found.event, amount, reason, context);
    }

    if (plan.people.length === 0)
      return { status: 'unclear', missing: 'people' };
    if (!reason) return { status: 'unclear', missing: 'reason' };
    const resolved = await this.people.resolve(plan.people, context, {
      roles: true,
      // No model guesses who a name means on a tool-loop card (#6625).
      match: !context.lookupOnly,
    });
    return this.finish(
      amount,
      reason,
      resolved.userIds,
      resolved.notes,
      null,
      context,
    );
  }

  /**
   * The follow-up to `needs_event`: the member picked which event. No model
   * is involved; the amount and the reason are what the first answer carried
   * back, and they are validated again like any proposal.
   */
  async draftFromEvent(
    input: { eventId: string; amount: number; reason: string | null },
    context: ActToolContext,
  ): Promise<ActDraft> {
    if (
      !Number.isInteger(input.amount) ||
      input.amount === 0 ||
      Math.abs(input.amount) > POINTS_ADJUSTMENT_MAX
    ) {
      return { status: 'unclear', missing: 'amount' };
    }
    if (!this.maySeeAttendance(context)) {
      return { status: 'unclear', missing: 'attendance_access' };
    }
    // The same read as `GET /v1/events/:id`: an event of another chapter, or
    // one this member cannot see, is not found.
    const event = await this.events.findById(
      input.eventId,
      context.chapterId,
      context.userId,
    );
    return this.draftForEvent(
      event,
      input.amount,
      clean(input.reason, POINTS_REASON_MAX_LENGTH),
      context,
    );
  }

  /** `GET /v1/events/:eventId/attendance` needs `events:update` and the module. */
  private maySeeAttendance(context: ActToolContext): boolean {
    return (
      holds(context, SystemPermissions.EVENTS_UPDATE) &&
      isModuleEnabled(context.enabledModules, 'events')
    );
  }

  private async draftForEvent(
    event: Event,
    amount: number,
    reason: string | null,
    context: ActToolContext,
  ): Promise<ActDraft> {
    const rows = await this.attendance.getAttendance(
      event.id,
      context.chapterId,
    );
    const came = [
      ...new Set(
        rows.filter((row) => CAME.has(row.status)).map((row) => row.user_id),
      ),
    ];
    if (came.length === 0)
      return { status: 'unclear', missing: 'nobody_attended' };
    return this.finish(
      amount,
      reason ??
        clean(`Attended ${event.name}`, POINTS_REASON_MAX_LENGTH) ??
        'Attended',
      came,
      [],
      event,
      context,
    );
  }

  private finish(
    amount: number,
    reason: string,
    userIds: readonly string[],
    notes: readonly ActNote[],
    event: Event | null,
    context: ActToolContext,
  ): ActDraft {
    // Nobody adjusts their own points (`PointsService.adjustPoints`), so the
    // officer is taken out here and the card says so.
    const targets = userIds.filter((id) => id !== context.userId);
    const out: ActNote[] = [...notes];
    if (targets.length < userIds.length) out.push({ type: 'self_left_out' });
    if (targets.length > POINTS_SUGGESTION_MAX_MEMBERS) {
      return { status: 'unclear', missing: 'too_many_members' };
    }
    const open = out.some(
      (note) =>
        note.type === 'unmatched_name' || note.type === 'ambiguous_name',
    );
    // Nobody at all, and nothing for the officer to fix on the card.
    if (targets.length === 0 && !open) {
      return { status: 'unclear', missing: 'people' };
    }
    return {
      status: 'draft',
      payload: {
        amount,
        reason,
        target_user_ids: targets,
        event_id: event?.id ?? null,
        event_name: event?.name ?? null,
        event_start_time: event?.start_time ?? null,
      },
      notes: out,
    };
  }

  /**
   * The event "everyone who came" refers to, among the events this member
   * can see that have started in the last two weeks. Picked only when what
   * was said leaves one candidate; otherwise the member chooses.
   */
  private async findAttendedEvent(
    plan: ActPlan,
    context: ActToolContext,
  ): Promise<{ event: Event | null; choices: ActEventChoice[] }> {
    const nowIso = context.now.toISOString();
    const events = (
      await this.events.findByChapter(context.chapterId, context.userId, {
        endsAfter: new Date(
          context.now.getTime() - ATTENDED_EVENT_BACK_DAYS * DAY_MS,
        ).toISOString(),
        startsBefore: nowIso,
      })
    )
      .filter((event) => event.start_time <= nowIso)
      .sort((a, b) => b.start_time.localeCompare(a.start_time));

    const date = parseLocalDate(plan.date) ? plan.date : null;
    const name = clean(plan.event_name, EVENT_NAME_MAX_LENGTH);
    const onDate = date
      ? events.filter(
          (event) =>
            localDateIn(new Date(event.start_time), context.timeZone) === date,
        )
      : events;
    const named = name
      ? onDate.filter((event) => eventNamed(name, event))
      : onDate;

    if ((date || name) && named.length === 1) {
      return { event: named[0], choices: [] };
    }
    // A day was named, no event was, and one event was on it: "everyone who
    // came tonight" is that event. A name that matches nothing is never
    // swapped for whatever else was on that day; the member picks.
    if (date && !name && onDate.length === 1) {
      return { event: onDate[0], choices: [] };
    }
    const pool = named.length > 0 ? named : onDate.length > 0 ? onDate : events;
    return {
      event: null,
      choices: pool.slice(0, EVENT_CHOICES_MAX).map(choice),
    };
  }
}

/** A set name that means the whole chapter rather than a role or group. */
const CHAPTER_NAMES = new Set([
  'everyone',
  'everybody',
  'chapter',
  'the chapter',
  'all members',
  'every member',
  'the whole chapter',
  'whole chapter',
]);

/**
 * Create a task: for one member, several, or a role, tier or group (each
 * of them doing it, or one claiming it), with its points, proof, steps and
 * who it is from (2026-11-22). Mirrors `POST /v1/tasks`.
 */
@Injectable()
export class CreateTaskActTool implements ActTool {
  readonly name = 'create_task';
  readonly description =
    'Create a task for members to do. Uses title, people (the members it is for), date (the day it is due; null when none was said, since a task may have no due date, though one claimed by one of several needs a day), start_time (the time it is due, when one was said) and details.';
  readonly permission = SystemPermissions.TASKS_MANAGE;
  readonly module = 'tasks';
  readonly effect = 'propose' as const;
  readonly kind = 'task' as const;

  constructor(
    private readonly people: ActPeopleResolver,
    private readonly audience: ActAudienceResolver,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async draft(plan: ActPlan, context: ActToolContext): Promise<ActDraft> {
    const title = titled(clean(plan.title, TASK_TITLE_MAX_LENGTH));
    if (!title) return { status: 'unclear', missing: 'title' };
    const task = plan.task ?? null;

    const read = await this.whoOf(plan, context);
    // A role, tier or group that is none of the chapter's is sent back, so
    // the loop reads the list again rather than a card asking about a
    // "member" that was never one.
    if (read === null) return { status: 'unclear', missing: 'audience' };
    const { who, notes } = read;

    // A time with no day is today's, as the task form reads it ("by 9pm").
    const dueDate = parseLocalDate(plan.date)
      ? plan.date
      : parseLocalTime(plan.start_time)
        ? localDateIn(context.now, context.timeZone)
        : null;
    // A task up for grabs needs a day, since whoever claims it gets it by
    // then (`spec/behavior/tasks.md`): sent back for one rather than a card
    // Confirm would refuse.
    if (!dueDate && who?.kind === 'someone') {
      return { status: 'unclear', missing: 'date' };
    }
    const dueAt =
      dueDate && parseLocalTime(plan.start_time)
        ? (zonedTimeToUtc(
            dueDate,
            plan.start_time ?? '',
            context.timeZone,
          )?.toISOString() ?? null)
        : null;
    const points =
      task?.points !== null &&
      task?.points !== undefined &&
      Number.isInteger(task.points) &&
      task.points > 0 &&
      task.points <= POINTS_ADJUSTMENT_MAX
        ? task.points
        : null;
    const steps = (task?.steps ?? [])
      .map((step) => clean(step, TASK_SUBTASK_TITLE_MAX_LENGTH))
      .filter((step): step is string => !!step)
      .slice(0, TASK_SUBTASKS_MAX);
    // A repeat (#6666) is for one member, or for whoever the officer picks
    // on the card, and counts from the task's day, as the task route
    // requires (`TaskCreateService.checkedRepeat`). Only Ask's tool loop asks for
    // one (`plan.task`), and it refuses the rest before drafting
    // (`act-agent-tools.ts`); the one-shot planner's `repeats` is an
    // event's.
    const recurrenceRule =
      task && plan.repeats && dueDate && (who === null || who.kind === 'person')
        ? proposedTaskRepeatRule(
            plan.repeats,
            dueDate,
            task?.repeat_until ?? null,
            context.timeZone,
          )
        : null;
    // Up for grabs is from nobody (`spec/behavior/tasks.md`), and so is a
    // repeating task (the task route refuses both).
    const followedBy =
      task?.from && who?.kind !== 'someone' && recurrenceRule === null
        ? await this.fromOf(task.from, context)
        : null;
    return {
      status: 'draft',
      payload: {
        title,
        description: clean(
          plan.details,
          TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH,
        ),
        ...taskWhoSuggestionFields(who),
        due_date: dueDate,
        due_at: dueAt,
        subtasks: steps,
        ...(points !== null ? { point_reward: points } : {}),
        ...(task?.proof && task.proof !== 'none'
          ? { proof_kind: task.proof }
          : {}),
        ...(followedBy ? { followed_by: followedBy } : {}),
        ...(recurrenceRule ? { recurrence_rule: recurrenceRule } : {}),
      },
      notes,
    };
  }

  /**
   * A role, tier or group when one was named, else the people: one is the
   * assignee, several each get a copy or one of them claims it. People who
   * can't be placed leave "Who?" for the officer to pick on the card; a set
   * name that is none of the chapter's, or could be two, is null.
   */
  private async whoOf(
    plan: ActPlan,
    context: ActToolContext,
  ): Promise<{ who: TaskWho | null; notes: ActNote[] } | null> {
    const task = plan.task ?? null;
    const kind = task?.who_does === 'one' ? 'someone' : 'each';
    const set = task?.for_set?.replace(/\s+/g, ' ').trim();
    if (set) {
      if (CHAPTER_NAMES.has(set.toLowerCase())) {
        return { who: { kind, target: { kind: 'chapter' } }, notes: [] };
      }
      const resolved = await this.audience.resolve([set], context.chapterId, [
        'role',
        'tier',
        'group',
      ]);
      if (resolved.entries.length !== 1) return null;
      const entry = resolved.entries[0];
      return {
        who: { kind, target: { kind: entry.kind, id: entry.id } },
        notes: [],
      };
    }
    const resolved = await this.people.resolve(plan.people, context, {
      roles: false,
      // No model guesses who a name means on a tool-loop card (#6625).
      match: !context.lookupOnly,
    });
    const ids = resolved.userIds.slice(0, TASK_PEOPLE_MAX);
    const who: TaskWho | null =
      ids.length === 0
        ? null
        : ids.length === 1
          ? { kind: 'person', userId: ids[0] }
          : { kind, target: { kind: 'people', userIds: ids } };
    return { who, notes: resolved.notes };
  }

  /**
   * "From the Recruitment Committee": a tier, role or group the member
   * asking is in, as the task form offers it (`TaskAudienceService
   * .checkedFollower`). Any other name is left off; the officer can still
   * set it on the card's Edit.
   */
  private async fromOf(
    typed: string,
    context: ActToolContext,
  ): Promise<string | null> {
    const resolved = await this.audience.resolve([typed], context.chapterId, [
      'role',
      'tier',
      'group',
    ]);
    if (resolved.entries.length !== 1) return null;
    const entry = resolved.entries[0];
    const stored = taskFollowerEntry(entry.kind, entry.id);
    const mine = await this.taskAudience.followEntriesOf(
      context.chapterId,
      context.userId,
    );
    return mine.includes(stored) ? stored : null;
  }
}

/**
 * The repeat rule for a proposed series, in the event form's own format and
 * with its own default lengths (`REPEAT_DEFAULT_COUNT`): what the form's
 * Weekly, Weekly every 2, and Monthly make when the officer changes nothing
 * else (13, 13 and 7 meetings). It keeps the wall clock of `timeZone`, the member's, and
 * meets on the first meeting's weekday or day of the month. How long it runs
 * is the form's to change (the card's Edit).
 */
export function proposedRepeatRule(
  repeats: ActRepeat,
  date: string,
  timeZone: string,
): string {
  const pattern = repeatPatternOn(repeats, date, timeZone);
  return formatRepeatRule({
    ...pattern,
    end: { kind: 'count', count: REPEAT_DEFAULT_COUNT[pattern.freq] },
  });
}

/**
 * What "weekly", "every other week" and "monthly" mean from a first day
 * (`YYYY-MM-DD`), for an event series and a task alike: that day's
 * weekday, or its day of the month, read from the date itself, kept in
 * `timeZone`, the member's.
 */
function repeatPatternOn(repeats: ActRepeat, date: string, timeZone: string) {
  const [year, month, day] = date.split('-').map(Number);
  const weekday =
    WEEKDAY_CODES[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return repeats === 'monthly'
    ? {
        freq: 'MONTHLY' as const,
        interval: 1,
        byDay: [],
        nthWeekday: null,
        monthDay: day,
        timeZone,
      }
    : {
        freq: 'WEEKLY' as const,
        interval: repeats === 'every_other_week' ? 2 : 1,
        byDay: [weekday],
        nthWeekday: null,
        monthDay: null,
        timeZone,
      };
}

/**
 * The repeat rule for a proposed task (#6666), in the task form's format:
 * weekly or every other week on the first copy's weekday, or monthly on its
 * day of the month, in `timeZone`, the member's. It runs until `until`, the
 * last day a copy may be due, or with no end, as the task form's Repeat
 * does by default. Null when `until` leaves no copy after the first, which
 * the tool loop refuses before drafting (`act-agent-tools.ts`).
 */
export function proposedTaskRepeatRule(
  repeats: ActRepeat,
  dueDate: string,
  until: string | null,
  timeZone: string,
): string | null {
  const end =
    until && parseLocalDate(until)
      ? { kind: 'until' as const, until }
      : { kind: 'never' as const };
  const rule = formatTaskRepeatRule({
    ...repeatPatternOn(repeats, dueDate, timeZone),
    end,
  });
  return nextTaskRepeatDate(rule, dueDate, dueDate) ? rule : null;
}

/**
 * When a proposed event is (#6099). A timed one: its start in the member's
 * zone, and its end, or an hour after the start when none was said, marked
 * guessed so the card says so (an end before the start, "9 to 1", is the
 * next day). A dated one: its days, and as instants the member's midnights
 * around them, as `POST /v1/events` stores them.
 */
function proposedWhen(
  plan: ActPlan,
  timing: 'timed' | 'all_day' | 'time_tbd',
  lastDay: string | null,
  context: ActToolContext,
):
  | {
      start: Date;
      end: Date;
      startDate: string | null;
      endDate: string | null;
      endGuessed: boolean;
    }
  | { missing: 'date' | 'time' } {
  const date = plan.date as string;
  if (timing === 'timed') {
    const start = plan.start_time
      ? zonedTimeToUtc(date, plan.start_time, context.timeZone)
      : null;
    if (!start) return { missing: 'time' };
    let end = plan.end_time
      ? zonedTimeToUtc(date, plan.end_time, context.timeZone)
      : null;
    const endGuessed = !end;
    if (!end) end = new Date(start.getTime() + HOUR_MS);
    else if (end <= start) end = new Date(end.getTime() + DAY_MS);
    return { start, end, startDate: null, endDate: null, endGuessed };
  }
  const endDate =
    timing === 'all_day' && lastDay && lastDay !== date ? lastDay : date;
  if (eventDatesProblem(timing, date, endDate)) return { missing: 'date' };
  const start = zonedTimeToUtc(date, '00:00', context.timeZone);
  const dayAfter = addEventDays(endDate, 1);
  const end = dayAfter
    ? zonedTimeToUtc(dayAfter, '00:00', context.timeZone)
    : null;
  if (!start || !end) return { missing: 'date' };
  return { start, end, startDate: date, endDate, endGuessed: false };
}

/** Put one event, or a series, on the calendar. Mirrors `POST /v1/events`. */
@Injectable()
export class CreateEventActTool implements ActTool {
  readonly name = 'create_event';
  readonly description =
    'Put one event, or a repeating series, on the chapter calendar. Uses title (its name), date (its first day), start_time, end_time, location, details, required (whether members must attend), amount (the points it is worth, when said) and repeats (how often it happens again, when said).';
  readonly permission = SystemPermissions.EVENTS_CREATE;
  readonly module = 'events';
  readonly effect = 'propose' as const;
  readonly kind = 'new_event' as const;

  private readonly logger = new Logger(CreateEventActTool.name);

  constructor(
    private readonly events: EventService,
    private readonly eventTypes: EventTypeService,
    private readonly audience: ActAudienceResolver,
    private readonly people: ActPeopleResolver,
  ) {}

  async draft(plan: ActPlan, context: ActToolContext): Promise<ActDraft> {
    const name = titled(clean(plan.title, EVENT_NAME_MAX_LENGTH));
    if (!name) return { status: 'unclear', missing: 'title' };
    if (!plan.date || !parseLocalDate(plan.date)) {
      return { status: 'unclear', missing: 'date' };
    }
    // How it happens (#6099): a typed request's plan has no shape, and is
    // timed as before.
    const shape = plan.event_shape ?? null;
    const timing = shape?.timing ?? 'timed';
    const calendarOnly = shape?.calendar_only === true;
    const when = proposedWhen(plan, timing, shape?.end_date ?? null, context);
    if ('missing' in when) return { status: 'unclear', missing: when.missing };
    const { start, end } = when;

    const said =
      plan.amount !== null &&
      Number.isInteger(plan.amount) &&
      plan.amount >= 0 &&
      plan.amount <= POINTS_ADJUSTMENT_MAX
        ? plan.amount
        : null;
    // Only a member who may change events sets an event's points or makes
    // it required; anyone else's is made with none and optional
    // (`EventService.create`), so their card says so and asks nothing.
    const setsRequirements = holds(context, SystemPermissions.EVENTS_UPDATE);
    const types = await this.typesOf(context);
    let type: EventType | null;
    if (plan.event_type) {
      // Named by the loop from the chapter's own list: a name that is not
      // one is sent back, never matched to something else.
      const named = typeNamed(plan.event_type, types ?? []);
      if (!named && types !== null) {
        return { status: 'unclear', missing: 'event_type' };
      }
      type = named;
    } else {
      type = types ? matchingType(name, types) : null;
    }

    // The chapter's roster, read at most once for this card: to place the
    // people named, and to say who the roles bring in (#6359).
    let profiles: Promise<MemberProfile[]> | null = null;
    const roster = () =>
      (profiles ??= this.audience.profiles(context.chapterId));
    let invite: ActDraftInvite | null = null;
    if (plan.invite) {
      const read = await this.inviteOf(plan.invite, type, context, roster);
      if (!read) return { status: 'unclear', missing: 'invitees' };
      invite = read;
    }
    // Points the member did not say are copied from the chapter's own
    // records, and the card says from where (Paul, 2026-11-16: never "the
    // chapter's usual amount"). With nothing to copy they stay empty, and
    // the card asks for them before it can be confirmed. Who is invited,
    // when nobody chose, is copied the same way from the last event of the
    // same name (#5853: last year's reception invites last year's list).
    const copiesInvite = !invite && plan.required == null;
    const earlier =
      setsRequirements && ((said === null && !type) || copiesInvite)
        ? await this.earlierNamed(name, context)
        : null;
    // An event on the calendar only is worth nothing (`calendarOnlyShape`).
    const points =
      setsRequirements && !calendarOnly
        ? (said ?? type?.point_value ?? earlier?.point_value ?? null)
        : 0;
    const pointsFrom =
      !setsRequirements || calendarOnly || said !== null
        ? null
        : type
          ? { kind: 'type' as const, name: type.name }
          : earlier
            ? { kind: 'event' as const, name: earlier.name }
            : null;

    // Whom an event for everyone leaves out (#8816): the server does it to
    // whatever this card creates, so the card says it, and one of them the
    // member asked for is kept as invited.
    const options = await this.audience.options(context.chapterId, {
      groups: false,
    });
    const off = options.leftOut.events;
    let attendance: EventAttendanceDraft;
    let attendanceFrom: { kind: 'event'; name: string } | null = null;
    if (invite) {
      attendance = invite.draft;
    } else if (copiesInvite && earlier && eventSetsRolesApart(earlier, off)) {
      // Who it invites. Whether it is on the calendar only is this card's
      // own (#6099): the loop says so, never last year's event.
      attendance = {
        ...attendanceFromEvent(earlier, off),
        calendarOnly: false,
      };
      attendanceFrom = { kind: 'event', name: earlier.name };
    } else {
      // Attendance not said follows the type, as the event form does.
      attendance = {
        everyone:
          (plan.required ?? type?.is_mandatory ?? false)
            ? 'required'
            : 'optional',
        roles: {},
      };
    }
    if (!setsRequirements) attendance = withoutRequired(attendance);
    attendance = withTiersReachingOff(
      attendance,
      withAttendanceOff(attendance, off),
      options.tiers,
      calendarOnly,
    );
    if (calendarOnly) attendance = attendanceOnCalendarOnly(attendance);
    if (attendanceInvitesNobody(attendanceToWire(attendance))) {
      return { status: 'unclear', missing: 'invitees' };
    }
    // People named, or copied from an earlier event, read by name (#6304);
    // the roster also says who the roles bring in (#6359).
    const setsRoles =
      attendance.everyone === 'not_invited' ||
      Object.entries(attendance.roles).some(
        ([key, status]) => status !== 'not_invited' || !off.includes(key),
      );
    const setsApart =
      Object.keys(attendance.people ?? {}).length > 0 || setsRoles;
    const members = setsApart ? rosterOf(await roster()) : [];
    const personNames = new Map(
      members.map((member) => [member.userId, member.name]),
    );
    if (attendance.people) {
      // Someone who has left since isn't carried over: the create would
      // refuse a name that is no longer a member.
      attendance = {
        ...attendance,
        people: Object.fromEntries(
          Object.entries(attendance.people).filter(([id]) =>
            personNames.has(id),
          ),
        ),
      };
    }
    let line = describeAttendance(
      attendance,
      () => undefined,
      (id) => personNames.get(id),
    );
    let tierRoles = new Map<string, string[]>();
    if (setsRoles) {
      const read = entryNames(options);
      tierRoles = read.tierRoles;
      line = attendanceLine(
        attendance,
        read.tierRoles,
        read.names,
        personNames,
      );
      const byRole = attendanceByRole(
        attendance,
        read.tierRoles,
        new Set(read.roleIds),
      );
      if (!byRole || attendanceInvitesNobody(attendanceToWire(byRole))) {
        return { status: 'unclear', missing: 'invitees' };
      }
      attendance = calendarOnly ? attendanceOnCalendarOnly(byRole) : byRole;
    }
    return {
      status: 'draft',
      payload: {
        name,
        description: clean(plan.details, EVENT_DESCRIPTION_MAX_LENGTH),
        location: clean(plan.location, EVENT_LOCATION_MAX_LENGTH),
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        timing,
        start_date: when.startDate,
        end_date: when.endDate,
        is_tentative: shape?.tentative === true,
        calendar_only: calendarOnly,
        end_guessed: when.endGuessed,
        time_zone: context.timeZone,
        point_value: points,
        points_from: pointsFrom,
        event_type_id: type?.id ?? null,
        is_mandatory: attendance.everyone === 'required',
        attendance: attendanceSetApart(attendance),
        attendance_line: line,
        invitees_line: inviteesLine(attendance, tierRoles, members),
        attendance_from: attendanceFrom,
        recurrence_rule: plan.repeats
          ? proposedRepeatRule(plan.repeats, plan.date, context.timeZone)
          : null,
      },
      notes: [],
    };
  }

  /**
   * The invite list the loop wrote, as the chapter's roles and tiers and the
   * people it names one by one (#6359). Null when a role name is none of
   * them, or could be two, or a person's name is no member or could be two:
   * the model is told to read the list, or ask, and try again, rather than
   * a card guessing.
   */
  private async inviteOf(
    invite: ActInvite,
    type: EventType | null,
    context: ActToolContext,
    roster: () => Promise<MemberProfile[]>,
  ): Promise<ActDraftInvite | null> {
    const byStatus = [
      ['not_invited', invite.not_invited],
      ['optional', invite.optional],
      ['required', invite.required],
    ] as const;
    const all = byStatus.flatMap(([, names]) => names);
    const resolved = await this.audience.resolve(all, context.chapterId, [
      'role',
      'tier',
    ]);
    if (resolved.notes.length > 0) return null;
    // A person named is invited as a person, never through a role they hold,
    // which would bring in everyone else holding it too (#6359). Only a name
    // the roster lookup places counts: no model guesses who is meant, since
    // an event card shows no "check this match" note, and one the lookup
    // can't place, or could be two members, sends the card back to ask.
    const people: Record<string, EventAttendanceStatus> = {};
    // Lowest first, so a person named twice keeps the stronger status.
    for (const status of ['not_invited', 'optional', 'required'] as const) {
      const names = invite.people?.[status] ?? [];
      if (names.length === 0) continue;
      const found = await this.people.resolve(names, context, {
        roles: false,
        profiles: await roster(),
        match: false,
      });
      if (found.notes.length > 0) return null;
      for (const id of found.userIds) people[id] = status;
    }
    const everyone: EventAttendanceStatus =
      invite.everyone_else ?? (type?.is_mandatory ? 'required' : 'optional');
    const roles: Record<string, EventAttendanceStatus> = {};
    // Lowest first, so a name given twice keeps the stronger status.
    for (const [status, names] of byStatus) {
      for (const typed of names) {
        const one = resolveAudienceName(typed, resolved.entries);
        const key = one ? attendanceKeyOf(one) : null;
        // Kept even when it matches everyone: it may set a role apart from
        // its tier ("the Cabinet, not the President").
        if (key) roles[key] = status;
      }
    }
    return { draft: { everyone, roles, people } };
  }

  /** The chapter's event types, or null when they cannot be read. */
  private async typesOf(context: ActToolContext): Promise<EventType[] | null> {
    try {
      return await this.eventTypes.list(context.chapterId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-event-type-match',
        message: `Ask could not read event types for chapter ${context.chapterId}; the card asks for points instead`,
        error,
      });
      return null;
    }
  }

  /**
   * The latest event this member can see with the same name, in the last
   * 400 days (a yearly event a little late still counts), for its points
   * and who it invited.
   */
  private async earlierNamed(
    name: string,
    context: ActToolContext,
  ): Promise<Event | null> {
    const lower = name.toLowerCase();
    const nowIso = context.now.toISOString();
    let events: Event[];
    try {
      events = await this.events.findByChapter(
        context.chapterId,
        context.userId,
        {
          endsAfter: new Date(
            context.now.getTime() - SAME_NAME_BACK_DAYS * DAY_MS,
          ).toISOString(),
          startsBefore: nowIso,
        },
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-event-same-name',
        message: `Ask could not read recent events for chapter ${context.chapterId}; the card asks for points instead`,
        error,
      });
      return null;
    }
    return (
      events
        .filter((event) => event.name.trim().toLowerCase() === lower)
        .sort((a, b) => b.start_time.localeCompare(a.start_time))[0] ?? null
    );
  }
}

/**
 * Every action tool class registered in `ActModule` and fingerprinted by
 * `ai-structured-schemas.ts`. Add a new action here so both stay in lockstep.
 */
export const ACT_TOOL_CLASSES = [
  GivePointsActTool,
  CreateTaskActTool,
  CreateEventActTool,
  AddAgendaItemsActTool,
  EditEventActTool,
] as const;
