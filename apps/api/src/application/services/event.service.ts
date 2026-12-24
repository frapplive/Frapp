import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EVENT_CHECK_IN_SCREEN_REPOSITORY,
  type IEventCheckInScreenRepository,
} from '#domain/repositories/event-check-in-screen.repository.interface';
import { screensRequireCode } from '#domain/utils/check-in-screen';
import {
  ATTENDANCE_REPOSITORY,
  type IAttendanceRepository,
} from '#domain/repositories/attendance.repository.interface';
import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import type {
  ActivityEventReads,
  ActivityEventWindows,
  IEventRepository,
} from '#domain/repositories/event.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { Event } from '#domain/entities/event.entity';
import { RbacService } from './rbac.service';
import { assertModuleEnabled, type EnabledModules } from './module-gate';
import { EventSeriesService } from './event-series.service';
import { EventTypeService } from './event-type.service';
import {
  EventAnnouncementService,
  eventChangeOf,
  type EventCardSend,
} from './event-announcement.service';
import { assertCardNoteHasChannel } from '#domain/utils/card-note';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  isRefusal,
} from '#domain/errors/domain-error';
import { SystemPermissions } from '#domain/constants/permissions';
import type { RoleInclusions } from '#domain/utils/role-inclusions';
import { withoutUndefined } from '#domain/utils/without-undefined';
import {
  actingCreatorOf,
  eventOrganizerRole,
  filterVisibleEvents,
  isEventVisibleTo,
  isEventVisibleWith,
  isInvited,
  organizerTakesAttendance,
  type EventViewer,
} from './event-role-targeting';
import {
  DEFAULT_CHECK_IN_OPENS_MINUTES,
  AGENDA_LOCKED_COPY,
  AGENDA_STALE_COPY,
  agendaCheckOffOpen,
  agendaItemsChanged,
  normalizeAgendaOutline,
  checkInWindowBounds,
  checkSeriesLength,
  isRepeatRule,
  eventCarriesOfficerSettings,
  eventIsDated,
  eventOthersInvited,
  eventPersonAttendance,
  eventTakesAttendance,
  EVENT_CREATE_PERMISSIONS,
  canAll,
  type EventAttendanceFields,
} from '@repo/validation';
import {
  attendanceCreate,
  audienceOfEveryone,
  audienceUpdate,
  attendanceUpdate,
  calendarOnlyRolesProblem,
  calendarOnlyShape,
  normalizePeople,
  peopleNamed,
  peopleUpdate,
  type PeopleLists,
  keepAgendaServerFields,
  stampAgendaAddedBy,
  normalizeAgenda,
  normalizeCheckInZone,
} from './event-input';
import { resolveCreateTiming, resolveUpdateTiming } from './event-timing-input';
import {
  creatorEditRefusal,
  editMovesSeries,
  editMovesStudyHours,
  eventEditRefusal,
} from './event-edit-access';
import {
  keepUnseenLinks,
  normalizeFrappLinks,
} from './frapp-link/frapp-link-input';
import { FrappLinkChecker } from './frapp-link/frapp-link-checker.service';
import {
  EVENT_AGENDA_MAX,
  type EventAgendaItem,
  type EventAttachment,
} from '@repo/validation';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';
import { replayFor } from './create-replay';
import type {
  CreateEventInput,
  CreateEventResult,
  EventMutationScope,
  UpdateEventInput,
  SeriesUpdateInput,
} from './event-input';

/** Told when an event is created: its chapter and the event (a series' head). */
export type EventCreatedListener = (
  chapterId: string,
  event: Event,
) => Promise<void>;

/**
 * Event reads and single-row writes. Recurring-series writes
 * live in `EventSeriesService` and the pushes and chat card that follow a write
 * in `EventAnnouncementService` (#3270).
 */
/** How Invite names people on an event (#8279). */
export type EventInviteAs = 'optional' | 'required';

/**
 * The one people list an Invite sends: the chosen list with `userIds` added.
 * An update that sends one list takes whoever it names off the other two
 * (`peopleUpdate`), as any PATCH does.
 */
export function invitePatch(
  event: Pick<Event, 'required_user_ids' | 'optional_user_ids'>,
  userIds: readonly string[],
  as: EventInviteAs,
): Pick<UpdateEventInput, 'required_user_ids' | 'optional_user_ids'> {
  const named = new Set(userIds.map((userId) => userId.toLowerCase()));
  const key = as === 'required' ? 'required_user_ids' : 'optional_user_ids';
  const kept = (event[key] ?? []).filter(
    (userId) => !named.has(userId.toLowerCase()),
  );
  return { [key]: [...kept, ...named] };
}

/**
 * The fields that say who an event invites: an edit to any of them may leave
 * people out, and an event that does posts no card they could read (#8279).
 */
const AUDIENCE_KEYS = [
  'others_invited',
  'no_base_role',
  'required_role_ids',
  'optional_role_ids',
  'excluded_role_ids',
  'required_user_ids',
  'optional_user_ids',
  'excluded_user_ids',
] as const satisfies readonly (keyof UpdateEventInput)[];

@Injectable()
export class EventService {
  private readonly logger = new Logger(EventService.name);
  private readonly createdListeners: EventCreatedListener[] = [];

  constructor(
    @Inject(EVENT_REPOSITORY) private readonly eventRepo: IEventRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly rbac: RbacService,
    private readonly series: EventSeriesService,
    private readonly announcements: EventAnnouncementService,
    private readonly eventTypes: EventTypeService,
    @Inject(EVENT_CHECK_IN_SCREEN_REPOSITORY)
    private readonly screenRepo: IEventCheckInScreenRepository,
    private readonly links: FrappLinkChecker,
    @Inject(ATTENDANCE_REPOSITORY)
    private readonly attendanceRepo: IAttendanceRepository,
  ) {}

  /**
   * A request's attachments, normalized, with every newly attached record
   * this chapter's (#4934, `FrappLinkChecker`): a new id from another
   * chapter, or one already deleted, is a 400, so an event never starts
   * pointing at something its members can't open. One the meeting already
   * held (`stored`) passes unchecked: the list is sent whole, and a record
   * deleted since must not block every later save (`spec/behavior/events.md`
   * § Agenda and attachments).
   */
  private async attachmentsFor(
    input: CreateEventInput['attachments'],
    chapterId: string,
    stored: readonly EventAttachment[] = [],
  ): Promise<EventAttachment[] | undefined> {
    const attachments = normalizeFrappLinks(input, 'event', stored);
    if (!attachments) return attachments;
    return this.links.checked(chapterId, attachments, stored);
  }

  /**
   * Undo `update`'s early write of a meeting's agenda and attachments when
   * the series edit after it refuses. A failed undo is reported rather than
   * thrown, so the caller still hears the series edit's own error. An agenda
   * is put back only while it is still the one written (`saved`'s revision,
   * #6483): if another save has changed it since, that save stands.
   */
  private async restoreMeetingOwn(
    before: Event,
    chapterId: string,
    written: Partial<Event>,
    saved: Event,
  ): Promise<void> {
    const back: Partial<Event> = {};
    if (written.agenda !== undefined) back.agenda = before.agenda;
    if (written.attachments !== undefined) {
      back.attachments = before.attachments;
    }
    try {
      if (back.agenda === undefined) {
        await this.eventRepo.update(before.id, chapterId, back);
      } else {
        await this.eventRepo.updateAtAgendaRevision(
          before.id,
          chapterId,
          back,
          saved.agenda_revision,
        );
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'event-series-agenda-restore',
        message: `A series edit of event ${before.id} was refused after its agenda or attachments were saved, and putting them back failed. Check that meeting's agenda and attachments.`,
        error,
      });
    }
  }

  /**
   * Whether a check-in without the code would be refused right now
   * (`screensRequireCode`, the rule behind `AttendanceService.checkIn`'s
   * `needs_code` refusal). Reads send it as `check_in_needs_code` so a client
   * that never sends a code (web) says to scan instead of offering a
   * check-in that fails (#4808). It can go stale the moment an officer opens
   * the screen, so the refusal copy stays the fallback. No screen location
   * leaves the server.
   *
   * Outside the check-in window no screen can be live (each row expires when
   * check-in closes), so nothing is read. A failed read says no, and the
   * event still reads: the field is advisory, and the server's refusal
   * explains itself, as it did before the field existed.
   *
   * Per viewer (2026-11-17): the officer whose own screen is live checks
   * themselves in with no code (`AttendanceService.checkIn`), so it is false
   * for them, and web offers them a plain Check in.
   */
  async checkInNeedsCode(
    event: Pick<
      Event,
      | 'id'
      | 'chapter_id'
      | 'start_time'
      | 'end_time'
      | 'check_in_opens_minutes'
      | 'timing'
      | 'calendar_only'
    >,
    viewerId: string,
    now: Date = new Date(),
  ): Promise<boolean> {
    // No check-in at all on an event that takes no attendance (#6098).
    if (!eventTakesAttendance(event)) return false;
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return false;
    }
    const { opensAt, closesAt } = checkInWindowBounds(
      start,
      end,
      event.check_in_opens_minutes,
    );
    if (now < opensAt || now > closesAt) return false;
    try {
      const screens = await this.screenRepo.findLive(
        event.id,
        event.chapter_id,
        now.toISOString(),
      );
      if (screens.some((screen) => screen.reported_by === viewerId)) {
        return false;
      }
      return screensRequireCode(screens);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'event-check-in-screen-read',
        message: `Could not read check-in screens for event ${event.id}`,
        error,
      });
      return false;
    }
  }

  /**
   * What the viewer may do as the event's organizer, for the event read
   * (#7000): `can_take_attendance` when Take attendance would let them in
   * (`organizerTakesAttendance`, on an event that takes attendance at all),
   * and `can_decide_excuses` when they decide its excuses (any organizer;
   * `EventExcuseService.canDecide`, which still keeps a creator off their
   * own). The client reads these rather than copying the rule, whose last
   * part (nobody in the chapter holds `events:update`) it cannot know. The
   * routes stay the authority, so like `checkInNeedsCode` this never fails
   * the read: a failed lookup is reported and answers no to both, and the
   * screen offers neither until the next read.
   *
   * The lookups are new on an event that invites everyone, where the
   * visibility check reads nothing; on one that limits its audience the
   * viewer is resolved a second time. Folding the two into
   * `visibleEventWithOrganizerRole` would save that read but let a failed
   * role lookup fail the whole read, so they stay apart. The chapter-wide
   * holders read runs only for a creator without `events:update` on a
   * points event, which a member's own event never is (#3709), or on a study
   * event (#8758).
   */
  async organizerPowers(
    event: Event,
    chapterId: string,
    viewerId: string,
    modules: Record<string, boolean> | null = null,
  ): Promise<{ can_take_attendance: boolean; can_decide_excuses: boolean }> {
    try {
      const [role, countsStudyHours] = await Promise.all([
        eventOrganizerRole(event, chapterId, viewerId, {
          rbac: this.rbac,
          memberRepo: this.memberRepo,
        }),
        this.eventTypes.countsStudyHours(
          event.event_type_id,
          chapterId,
          modules,
        ),
      ]);
      return {
        can_take_attendance:
          eventTakesAttendance(event) &&
          (await organizerTakesAttendance(
            {
              point_value: event.point_value,
              counts_study_hours: countsStudyHours,
            },
            { role, userId: viewerId },
            chapterId,
            this.rbac,
          )),
        can_decide_excuses: role !== null,
      };
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'event-organizer-powers-read',
        message: `Could not work out organizer powers for event ${event.id}`,
        error,
      });
      return { can_take_attendance: false, can_decide_excuses: false };
    }
  }

  /**
   * `spec/behavior/events.md` § Attendance by role: an event is visible only
   * to the members it invites (`isInvited`; an event that leaves nobody out is
   * visible chapter-wide) — **or** to members who
   * hold `events:update` (which covers the wildcard President role too, per
   * `RbacService.memberHasAnyPermission`). Without that exemption, an officer
   * who can `PATCH`/`DELETE` any event but doesn't hold the specific targeted
   * role would lose read access to events they are authorized to manage — an
   * authorization gap in the wrong direction. `viewerId` is omitted by every
   * internal caller (`update`, which also hands the row it reads to
   * `EventSeriesService` for a series edit) — those routes are already
   * gated on `events:update`/`events:delete`, a stronger authorization than
   * read visibility, so they must not be narrowed by it. Only the read-only
   * routes (`list`/`getOne`) pass a viewer.
   */
  private async isVisibleToViewer(
    event: Event,
    chapterId: string,
    viewerId: string,
  ): Promise<boolean> {
    return isEventVisibleTo(event, chapterId, viewerId, {
      rbac: this.rbac,
      memberRepo: this.memberRepo,
    });
  }

  async findById(
    id: string,
    chapterId: string,
    viewerId?: string,
  ): Promise<Event> {
    const event = await this.eventRepo.findById(id, chapterId);
    // A role-targeted event a viewer can't see 404s rather than 403 — the same
    // "not found" a nonexistent id gets, so the response never confirms a
    // role-targeted event exists to a caller who isn't cleared to see it.
    if (
      !event ||
      (viewerId && !(await this.isVisibleToViewer(event, chapterId, viewerId)))
    ) {
      throw new NotFoundError('Event not found');
    }
    return event;
  }

  /**
   * Post an event's card into a channel (#8187): `POST /v1/events/{id}/share`.
   * The sender must be able to read the event (a 404 otherwise, as a read
   * answers). An all-day, time-TBD or calendar-only one is refused, since
   * the card would misstate its times (#6098). An event that leaves anyone
   * out goes as its record mention, which each reader names for themselves
   * (#8279, `EventAnnouncementService.postEventCard`). The channel's own rules
   * apply as to any send.
   */
  async shareToChat(
    id: string,
    chapterId: string,
    senderId: string,
    card: Omit<EventCardSend, 'chapter_id' | 'sender_id'>,
  ): Promise<void> {
    const event = await this.findById(id, chapterId, senderId);
    if (eventIsDated(event) || event.calendar_only) {
      throw new InvalidInputError(
        "An all-day, time-TBD or calendar-only event can't be posted in chat yet.",
      );
    }
    await this.announcements.shareEventCard(event, {
      ...card,
      chapter_id: chapterId,
      sender_id: senderId,
    });
  }

  /**
   * `POST /v1/events/{id}/invite` (#8279): adds members to the event one by
   * one, as Invite in the composer does for the people a share would leave
   * out. `as` "optional" names them in `optional_user_ids`, "required" in
   * `required_user_ids`; either way they leave the other two lists, since a
   * member's own pick wins over their roles (#6304). Held to the same rule
   * as an edit that sends those lists (`assertMayUpdate`), after the read
   * gate (a 404 for an event the caller can't see). The members newly
   * named hear about it as the event's invitees did when it was made.
   */
  async invite(
    id: string,
    chapterId: string,
    actorId: string,
    userIds: readonly string[],
    as: EventInviteAs,
  ): Promise<Event> {
    const event = await this.findById(id, chapterId, actorId);
    const ids = [...new Set(userIds.map((userId) => userId.toLowerCase()))];
    const patch = invitePatch(event, ids, as);
    await this.assertMayUpdate(id, chapterId, actorId, patch);
    const updated = await this.update(
      id,
      chapterId,
      patch,
      'instance',
      actorId,
    );
    const named = new Set(
      [
        ...(event.required_user_ids ?? []),
        ...(event.optional_user_ids ?? []),
      ].map((userId) => userId.toLowerCase()),
    );
    await this.announcements.notifyInvited(
      chapterId,
      updated,
      ids.filter((userId) => !named.has(userId)),
      actorId,
    );
    return updated;
  }

  /**
   * Whether `actorId` may invite `userIds` to `event` as optional, and as
   * required (#8279), by the rule {@link invite} holds them to, so the
   * composer offers only what will be taken.
   */
  async inviteRights(
    event: Event,
    chapterId: string,
    actorId: string,
    userIds: readonly string[],
  ): Promise<{ optional: boolean; required: boolean }> {
    const may = async (as: EventInviteAs) => {
      try {
        await this.assertMayUpdate(
          event.id,
          chapterId,
          actorId,
          invitePatch(event, userIds, as),
        );
        return true;
      } catch (error) {
        if (isRefusal(error) && error.getStatus() === 403) return false;
        throw error;
      }
    };
    const [optional, required] = await Promise.all([
      may('optional'),
      may('required'),
    ]);
    return { optional, required };
  }

  async findByChapter(
    chapterId: string,
    viewerId?: string,
    window?: { endsAfter: string; startsBefore: string },
  ): Promise<Event[]> {
    const events = await this.eventRepo.findByChapter(chapterId, window);
    if (!viewerId) return events;
    return this.visibleOf(events, chapterId, viewerId);
  }

  /**
   * The events among `ids` that `viewerId` may read, by the same rule as the
   * list. One read however many ids, so a caller holding rows that point at
   * events (minutes) doesn't read the whole calendar to check a few.
   */
  async findVisibleByIds(
    ids: readonly string[],
    chapterId: string,
    viewerId: string,
  ): Promise<Event[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const events = await this.eventRepo.findByIds(unique, chapterId);
    return this.visibleOf(events, chapterId, viewerId);
  }

  /**
   * Whether `userId` may make events here, as `POST /v1/events` holds them:
   * Events on, and `events:create` with `members:view`
   * (`EVENT_CREATE_PERMISSIONS`). For a path that ties a record to an event
   * without going through the event routes (a suggested task made into an
   * event, #8159). Refused as those routes refuse.
   */
  async assertMayCreate(
    chapterId: string,
    userId: string,
    enabledModules: EnabledModules,
  ): Promise<void> {
    assertModuleEnabled(enabledModules, 'events');
    const held = await this.rbac.getEffectivePermissions(chapterId, userId);
    if (!canAll(EVENT_CREATE_PERMISSIONS, held)) {
      throw new NotAllowedError('You do not have permission to create events.');
    }
  }

  /**
   * Which of `ids` are events in this chapter, whoever may read them: for a
   * record that holds an id that may be an event's or a task's (an accepted
   * suggested task, #8159), told apart before anyone is shown anything.
   */
  async eventIdsAmong(
    ids: readonly string[],
    chapterId: string,
  ): Promise<Set<string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Set();
    const events = await this.eventRepo.findByIds(unique, chapterId);
    return new Set(events.map((event) => event.id));
  }

  /**
   * Of `ids`, the events every one of `viewers` may read, by the list's own
   * rule (`isEventVisibleWith`). An id that names no event in this chapter is
   * not in the answer. One read however many viewers: for a check made over
   * a whole audience, such as who in a channel could open what a Frapp Intelligence
   * answer drew on before it is posted there (#4713).
   */
  async visibleToAll(
    ids: readonly string[],
    chapterId: string,
    viewers: readonly EventViewer[],
  ): Promise<Set<string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Set();
    const events = await this.eventRepo.findByIds(unique, chapterId);
    return new Set(
      events
        .filter((event) =>
          viewers.every((viewer) => isEventVisibleWith(event, viewer)),
        )
        .map((event) => event.id),
    );
  }

  /**
   * Which of `ids` each of `viewers` may see, by user id: the per-member form
   * of {@link visibleToAll}, for who in a channel can open a file uploaded to
   * an event (#7974).
   */
  async visibleToEach(
    ids: readonly string[],
    chapterId: string,
    viewers: readonly (EventViewer & { user_id: string })[],
  ): Promise<Map<string, Set<string>>> {
    const unique = [...new Set(ids)];
    const events =
      unique.length === 0
        ? []
        : await this.eventRepo.findByIds(unique, chapterId);
    return new Map(
      viewers.map((viewer) => [
        viewer.user_id,
        new Set(
          events
            .filter((event) => isEventVisibleWith(event, viewer))
            .map((event) => event.id),
        ),
      ]),
    );
  }

  /**
   * Activity's event reads in one round trip (#6061): the events on each of
   * `windows` and the viewer's own attendance.
   * Each list is narrowed by the same visibility rule as the list read, and
   * so is the attendance, to the events left: making an event grants no read
   * of it, so a maker the rule leaves out who holds no `events:update` does
   * not get it here.
   */
  async activityReads(
    chapterId: string,
    viewerId: string,
    windows: ActivityEventWindows,
  ): Promise<ActivityEventReads> {
    const reads = await this.eventRepo.readActivityEvents(
      chapterId,
      viewerId,
      windows,
    );
    // One viewer for the three lists: the rule's lookups are read once per
    // request, so filtering them together costs nothing more than apart.
    const visible = new Set(
      (
        await this.visibleOf(
          [...reads.invited, ...reads.made, ...reads.ended],
          chapterId,
          viewerId,
        )
      ).map((event) => event.id),
    );
    const keep = (events: Event[]) =>
      events.filter((event) => visible.has(event.id));
    return {
      invited: keep(reads.invited),
      made: keep(reads.made),
      ended: keep(reads.ended),
      attendance: reads.attendance.filter((row) => visible.has(row.event_id)),
    };
  }

  /** `events` narrowed to those `viewerId` may read (see `isVisibleToViewer`). */
  private visibleOf(
    events: Event[],
    chapterId: string,
    viewerId: string,
  ): Promise<Event[]> {
    return filterVisibleEvents(events, chapterId, viewerId, {
      rbac: this.rbac,
      memberRepo: this.memberRepo,
    });
  }

  /**
   * Runs after an event (and, for a repeating one, its occurrences) is
   * created. A listener's failure is reported and never fails the create.
   * Used by Add to next meeting's agenda (#5790), whose waiting items go onto
   * the next matching meeting when it is created.
   */
  onCreated(listener: EventCreatedListener): void {
    this.createdListeners.push(listener);
  }

  /**
   * `requestZone` is the creating request's `x-time-zone`: a legacy repeat
   * token keeps that zone's wall clock (`EventSeriesService.legacyZoneFor`).
   */
  async create(
    rawInput: CreateEventInput,
    requestZone?: string | null,
  ): Promise<CreateEventResult> {
    assertCardNoteHasChannel(rawInput);
    // A dated event's bounds are the request zone's midnights (#6098).
    const when = resolveCreateTiming(rawInput, requestZone);
    const start = new Date(when.start_time);
    if (when.timing !== 'timed' && rawInput.recurrence_rule) {
      throw new InvalidInputError(
        "A repeating event needs a time for now; make it timed, or add each day's event on its own.",
      );
    }

    const setsRequirements = await this.canSetRequirements(rawInput);
    const input = calendarOnlyShape(
      setsRequirements ? rawInput : withoutRequirements(rawInput),
    );
    // Whom "everyone" leaves out (#8816), written here so that every way of
    // making an event starts from the same people.
    const inclusions = await this.rbac.inclusions(input.chapter_id);
    const audience = audienceOfEveryone(input, inclusions);

    // The DTO checks the rule's shape; whether it fits this first meeting (an
    // UNTIL that leaves no second meeting, or one past the series cap) needs
    // the start, so it is checked here, before anything is written.
    if (input.recurrence_rule) {
      const problem = checkSeriesLength(input.recurrence_rule, start);
      if (problem) throw new InvalidInputError(problem);
    }

    // An event that leaves anyone out posts its record mention rather than
    // the card (#8279, `EventAnnouncementService.postEventCard`), so its
    // details never reach a reader of the channel it doesn't invite.
    //
    // `others_invited` is stored as sent; omitted, it stays null and reads
    // with the older meaning of `required_role_ids` (`eventOthersInvited`).
    const others_invited = input.others_invited ?? null;
    const people = normalizePeople(input);
    if (input.created_by && !setsRequirements) {
      people.optional_user_ids =
        (await this.optionalWithMaker(
          { ...input, ...people, ...audience },
          input.created_by,
          input.chapter_id,
          inclusions,
        )) ?? people.optional_user_ids;
    }
    // A chat card is a snapshot of start and end times (#1717), which a
    // dated or calendar-only event would misstate; `/event` can make
    // neither, so only a direct POST reaches this (#6098).
    if (
      (when.timing !== 'timed' || input.calendar_only) &&
      (input.channel_id || input.client_message_id)
    ) {
      throw new InvalidInputError(
        'An all-day, time-TBD or calendar-only event cannot post a chat card yet. Create it without channel_id/client_message_id.',
      );
    }

    // A create sent again with its idempotency key, because its answer never
    // arrived, is answered with the event it made and writes nothing (#3984).
    // Looked up after the request's own checks above, so a request that may
    // not carry a key is still refused. Two creates with one key that both
    // miss this read meet the unique index at the insert below.
    const keyed = await this.keyedEvent(input);
    if (keyed) return keyed;

    // Before the write, so a stray id is a 400 rather than the composite
    // foreign key's 500.
    await this.eventTypes.assertBelongs(input.event_type_id, input.chapter_id);
    await this.assertPeopleAreMembers(input.chapter_id, people);
    const agenda = stampAgendaAddedBy(
      normalizeAgenda(input.agenda) ?? [],
      input.created_by,
    );
    const attachments =
      (await this.attachmentsFor(input.attachments, input.chapter_id)) ?? [];

    let parent: Event;
    try {
      parent = await this.eventRepo.create({
        chapter_id: input.chapter_id,
        name: input.name,
        description: input.description ?? null,
        location: input.location ?? null,
        ...when,
        is_tentative: input.is_tentative ?? false,
        calendar_only: input.calendar_only ?? false,
        // A member's is 0 already (`withoutRequirements`), and so is a
        // calendar-only event's (`calendarOnlyShape`).
        point_value: input.point_value ?? 10,
        is_mandatory: input.is_mandatory ?? false,
        recurrence_rule: input.recurrence_rule ?? null,
        parent_event_id: null,
        // A tier in a list is kept in `attendance_picks`; the database fills the
        // role lists from it, and `others_invited` is written out
        // (`attendanceCreate`).
        ...attendanceCreate({
          ...input,
          excluded_role_ids: audience.excluded_role_ids,
          others_invited: others_invited ?? undefined,
        }),
        no_base_role: audience.no_base_role,
        base_role_ids: audience.base_role_ids,
        unheld_role_ids: audience.unheld_role_ids,
        required_user_ids: people.required_user_ids ?? [],
        optional_user_ids: people.optional_user_ids ?? [],
        excluded_user_ids: people.excluded_user_ids ?? [],
        notes: input.notes ?? null,
        // This first meeting's own; the series' other meetings start with
        // none (#4934).
        agenda,
        attachments,
        check_in_zone: normalizeCheckInZone(input.check_in_zone) ?? null,
        check_in_zone_name: input.check_in_zone_name ?? null,
        check_in_opens_minutes:
          input.check_in_opens_minutes ?? DEFAULT_CHECK_IN_OPENS_MINUTES,
        event_type_id: input.event_type_id ?? null,
        // Only when the create names one, so a create never depends on
        // the column being there (#7689).
        ...(input.shows_in_channel_id
          ? { shows_in_channel_id: input.shows_in_channel_id }
          : {}),
        created_by: input.created_by ?? null,
        // The series head only: its occurrences are written with none.
        ...(input.client_message_id
          ? { client_message_id: input.client_message_id }
          : {}),
      });
    } catch (error) {
      // Two creates with one key raced past `keyedEvent`; the loser answers
      // with the winner's event. None readable means it was deleted between
      // the insert and the read, and the original error is the honest answer.
      if (!(error instanceof CreateKeyTakenError)) throw error;
      const raced = await this.keyedEvent(input);
      if (!raced) throw error;
      return raced;
    }

    if (parent.recurrence_rule) {
      // The occurrences go in as one insert. If it fails, take the whole
      // series back out: otherwise the request fails while a series head with
      // no occurrences stays behind, and a client retrying the 5xx creates a
      // second one (#3235). The rollback reads the parent's occurrences rather
      // than trusting the error, because an insert can commit and still report
      // a failure (a reset or timeout on the response), and deleting only the
      // parent would then leave every landed row as a standalone event
      // (`parent_event_id` is `on delete set null`). Occurrences go first, so a
      // failure partway leaves the series whole rather than orphaned.
      try {
        await this.series.generateRecurringInstances(parent, requestZone);
      } catch (error) {
        try {
          const landed = await this.eventRepo.findChildren(
            parent.id,
            parent.chapter_id,
          );
          if (landed.length > 0) {
            await this.eventRepo.deleteMany(
              landed.map((row) => row.id),
              parent.chapter_id,
            );
          }
          await this.eventRepo.delete(parent.id, parent.chapter_id);
        } catch (cleanupError) {
          reportCaughtFailure(this.logger, {
            level: 'error',
            site: 'event-create-series-rollback',
            message: `Creating the occurrences of recurring event ${parent.id} failed, and so did taking the series back out. Check that event and its occurrences, and delete them by hand.`,
            error: cleanupError,
          });
        }
        throw error;
      }
    }

    if (!input.silent) {
      await this.announcements.notifyEventCreated(
        input.chapter_id,
        parent,
        input.created_by,
      );
    }

    // The `/event` slash command asks us to surface an interactive event card
    // in chat. The card is server-originated (a client cannot forge
    // `kind:"event"` — see `SERVER_ONLY_KINDS` in chat-send.service.ts) and best-effort: the
    // event row is the source of truth, so a failed post is logged and never
    // rolls the event back — but the outcome is now REPORTED rather than
    // swallowed (#1717). `undefined` means no card was attempted (a dashboard
    // create, or a half-pair of chat keys), which is reported as an ABSENT
    // field rather than a `false` that would claim a card failed when none
    // was ever due.
    const cardPosted = await this.announcements.tryPostEventCard(input, parent);

    for (const listener of this.createdListeners) {
      try {
        await listener(input.chapter_id, parent);
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'event-created-listener',
          message: `A listener failed after event ${parent.id} was created`,
          error,
        });
      }
    }

    return cardPosted === undefined
      ? parent
      : { ...parent, card_posted: cardPosted };
  }

  /**
   * `event`'s Optional people with its maker added, when a switch on their own
   * roles (#8816) leaves them out of the event for everyone they are saving:
   * they couldn't open, change or delete it otherwise. It doesn't matter
   * whether the request named that role itself, since the form sends whom the
   * switches leave out. Null when nothing is to be added: the event reaches
   * them, is only for whom it names, or leaves them out by name. Asked for a
   * maker without `events:update` only, since a holder sees every event.
   */
  private async optionalWithMaker(
    event: EventAttendanceFields,
    maker: string,
    chapterId: string,
    inclusions: RoleInclusions,
  ): Promise<string[] | null> {
    if (
      !eventOthersInvited(event) ||
      eventPersonAttendance(event, maker) !== null
    ) {
      return null;
    }
    const roleIds =
      (await this.memberRepo.findByUserAndChapter(maker, chapterId))
        ?.role_ids ?? [];
    if (
      inclusions.includes('events', roleIds) ||
      isInvited(event, roleIds, maker)
    ) {
      return null;
    }
    return [...(event.optional_user_ids ?? []), maker];
  }

  /**
   * The event this request's idempotency key already made, or null; a 409
   * when the key is on an event someone else made (`replayFor`, #3984).
   * The answer to a repeat is that event alone: nobody is told again, no
   * listener runs, and no chat card is posted again, since the stored event
   * may limit its audience by now and the repeat may name another channel
   * (the #1463 gate the first create's checks enforced). `card_posted` is
   * absent, as on a points replay with no stored origin.
   */
  private async keyedEvent(input: CreateEventInput): Promise<Event | null> {
    if (!input.client_message_id) return null;
    return replayFor(
      await this.eventRepo.findByClientMessageId(
        input.chapter_id,
        input.client_message_id,
      ),
      (event) => event.created_by,
      input.created_by,
      'event',
    );
  }

  /**
   * Every person a request names (#6304) is a member of the chapter, else a
   * 400 naming the field, so an event never lists someone who can't see it.
   * Reads the roster only when someone new is named; one the event already
   * names passes, even after leaving the chapter.
   */
  private async assertPeopleAreMembers(
    chapterId: string,
    people: PeopleLists,
    stored?: PeopleLists,
  ): Promise<void> {
    const already = new Set(
      peopleNamed(stored ?? {}).map((id) => id.toLowerCase()),
    );
    const named = peopleNamed(people).filter((id) => !already.has(id));
    if (named.length === 0) return;
    const members = new Set(
      (await this.memberRepo.findByChapter(chapterId)).map((member) =>
        member.user_id.toLowerCase(),
      ),
    );
    if (named.some((id) => !members.has(id))) {
      throw new InvalidInputError(
        'required_user_ids, optional_user_ids and excluded_user_ids may name only members of this chapter.',
      );
    }
  }

  /**
   * `spec/behavior/events.md` § Event Creation (#3709): any member with
   * `events:create` makes an event, but only an `events:update` holder (the
   * officers who edit any event and take attendance, and the President's
   * `*`) makes anyone required or attaches points. Editing an event already
   * takes `events:update`, so what a create may set never exceeds what its
   * maker could later edit in.
   *
   * A create with no maker (no caller passes none today) is held to the
   * member rule, so a new internal caller can't grant points by omission.
   */
  private async canSetRequirements(input: CreateEventInput): Promise<boolean> {
    if (!input.created_by) return false;
    return this.rbac.memberHasAnyPermission(
      input.chapter_id,
      input.created_by,
      [SystemPermissions.EVENTS_UPDATE],
    );
  }

  /**
   * Refuses `PATCH /v1/events/:id` to anyone who may not make this edit
   * (`event-edit-access.ts`): an `events:update` holder passes as before,
   * with nothing read here. Anyone else passes only for an event they made
   * and can still act for (`actingCreatorOf`), and only while the edit
   * stays within what they may change (`creatorEditRefusal`): never the
   * points or who must come (403 `event.requirements_officers_only`), and
   * on an event an officer gave either, nothing else about who it reaches
   * (403 `event.officer_settings_locked`). An event that isn't there, one
   * they can't see, and one someone else made all answer the same 403
   * `event.edit_not_yours`, so the answer never confirms that a
   * role-limited event exists.
   *
   * A series edit writes the head and its meetings not yet begun
   * (`EventSeriesService.updateSeries`), so each of those rows is checked,
   * and one that moves the series' times, which rebuilds its upcoming
   * meetings, is refused while any of them carries an officer's settings.
   * Once attendance at a row has given study hours, moving or retyping it is
   * refused too (403 `event.study_hours_locked`), unless the creator manages
   * those (`editMovesStudyHours`).
   */
  async assertMayUpdate(
    id: string,
    chapterId: string,
    actorId: string,
    patch: UpdateEventInput,
    scope: EventMutationScope = 'instance',
  ): Promise<void> {
    if (
      await this.rbac.memberHasAnyPermission(chapterId, actorId, [
        SystemPermissions.EVENTS_UPDATE,
      ])
    ) {
      return;
    }
    const event = await this.creatorsOwn(id, chapterId, actorId);
    if (!event) throw eventEditRefusal('notYours');
    const rows =
      scope === 'series'
        ? await this.seriesRowsOf(event, chapterId, actorId)
        : [event];
    if (!rows) throw eventEditRefusal('notYours');
    for (const row of rows) {
      const refusal = creatorEditRefusal(patch, row);
      if (refusal) throw eventEditRefusal(refusal);
    }
    if (
      scope === 'series' &&
      editMovesSeries(patch) &&
      rows.some(eventCarriesOfficerSettings)
    ) {
      throw eventEditRefusal('officerSet');
    }
    const moved = rows.filter((row) => editMovesStudyHours(patch, row, scope));
    if (await this.holdsStudyHours(moved, chapterId, actorId)) {
      throw eventEditRefusal('gaveHours');
    }
  }

  /**
   * Whether a mark at any of `events` gave study hours that `actorId`, who
   * made them, doesn't manage (#8758).
   */
  private async holdsStudyHours(
    events: readonly Event[],
    chapterId: string,
    actorId: string,
  ): Promise<boolean> {
    if (events.length === 0) return false;
    return (
      (await this.attendanceRepo.anyStudyMinutes(events.map(({ id }) => id))) &&
      !(await this.rbac.memberHasAnyPermission(chapterId, actorId, [
        SystemPermissions.STUDY_HOURS_MANAGE,
      ]))
    );
  }

  /**
   * Refuses `DELETE /v1/events/:id` to anyone but an `events:delete` holder
   * or the event's creator who can still act for it, as
   * {@link assertMayUpdate} does for an edit. The creator can't delete an
   * event an officer gave points or made people required (403
   * `event.delete_officers_only`), since deleting it erases its attendance;
   * for `scope` series, no row the delete removes may carry them. The same
   * goes for one whose attendance gave study hours, unless the creator manages
   * those (403 `event.delete_study_hours_locked`). An
   * `events:delete` holder deleting an id that isn't there still gets the
   * no-op success.
   */
  async assertMayDelete(
    id: string,
    chapterId: string,
    actorId: string,
    scope: EventMutationScope = 'instance',
  ): Promise<void> {
    if (
      await this.rbac.memberHasAnyPermission(chapterId, actorId, [
        SystemPermissions.EVENTS_DELETE,
      ])
    ) {
      return;
    }
    const event = await this.creatorsOwn(id, chapterId, actorId);
    if (!event) throw eventEditRefusal('deleteNotYours');
    const rows =
      scope === 'series'
        ? await this.seriesRowsOf(event, chapterId, actorId, true)
        : [event];
    if (!rows) throw eventEditRefusal('deleteNotYours');
    if (rows.some(eventCarriesOfficerSettings)) {
      throw eventEditRefusal('deleteOfficerSet');
    }
    if (await this.holdsStudyHours(rows, chapterId, actorId)) {
      throw eventEditRefusal('deleteGaveHours');
    }
  }

  /** The event when `actorId` made it and can still act for it, else null. */
  private async creatorsOwn(
    id: string,
    chapterId: string,
    actorId: string,
  ): Promise<Event | null> {
    const event = await this.eventRepo.findById(id, chapterId);
    if (!event || event.created_by !== actorId) return null;
    const creator = await actingCreatorOf(event, chapterId, {
      rbac: this.rbac,
      memberRepo: this.memberRepo,
    });
    return creator === actorId ? event : null;
  }

  /**
   * Every row a series write may reach from `event`, as
   * `EventSeriesService` picks them: the head, and the head's meetings not
   * yet begun (a series write never touches one that has, so an officer's
   * Required on a past meeting doesn't hold the series back). A series
   * delete keeps a head that has begun, so `forDelete` leaves it out then.
   * Null when `actorId` didn't make the head: every meeting copies the
   * head's `created_by`, so the series isn't theirs.
   */
  private async seriesRowsOf(
    event: Event,
    chapterId: string,
    actorId: string,
    forDelete = false,
  ): Promise<Event[] | null> {
    const head = event.parent_event_id
      ? ((await this.eventRepo.findById(event.parent_event_id, chapterId)) ??
        event)
      : event;
    if (head.created_by !== actorId) return null;
    const now = Date.now();
    const upcoming = (row: Event) => new Date(row.start_time).getTime() > now;
    const children = await this.eventRepo.findChildren(head.id, chapterId);
    return [
      ...(forDelete && !upcoming(head) ? [] : [head]),
      ...children.filter((child) => child.id !== head.id && upcoming(child)),
    ];
  }

  async update(
    id: string,
    chapterId: string,
    rawInput: UpdateEventInput,
    scope: EventMutationScope = 'instance',
    actorId?: string,
    requestZone?: string | null,
  ): Promise<Event> {
    const touchesAudience = AUDIENCE_KEYS.some(
      (key) => rawInput[key] !== undefined,
    );
    // A series edit that moves its times replaces its upcoming meetings with
    // new rows, so the ones it had are read first: a card of a meeting it
    // deletes is judged with the series too.
    const formerIds =
      touchesAudience && scope === 'series'
        ? await this.seriesIdsOf(id, chapterId)
        : [];
    const updated = await this.applyUpdate(
      id,
      chapterId,
      rawInput,
      scope,
      actorId,
      requestZone,
    );
    if (touchesAudience) {
      await this.privatizeAfterEdit(chapterId, updated, scope, formerIds);
    }
    return updated;
  }

  /** A series' rows by id, head first; `[]` when they can't be read. */
  private async seriesIdsOf(id: string, chapterId: string): Promise<string[]> {
    try {
      const row = await this.eventRepo.findById(id, chapterId);
      if (!row) return [];
      const headId = row.parent_event_id ?? row.id;
      const children = await this.eventRepo.findChildren(headId, chapterId);
      return [headId, ...children.map((child) => child.id)];
    } catch {
      return [];
    }
  }

  /**
   * An edit that may have left people out (#8279): its posted cards stop
   * showing them its details. The rows the edit wrote are read back, the
   * series' too, so whatever the series path did is what is judged; a
   * meeting the edit replaced goes with its series. Best-effort: the edit
   * has landed, so a failed read here never fails it.
   */
  private async privatizeAfterEdit(
    chapterId: string,
    updated: Event,
    scope: EventMutationScope,
    formerIds: readonly string[],
  ): Promise<void> {
    let rows: Event[] = [updated];
    if (scope === 'series') {
      try {
        rows = [
          updated,
          ...(await this.eventRepo.findChildren(updated.id, chapterId)),
        ];
      } catch {
        // Judged by the head alone below.
      }
    }
    const current = new Set(rows.map((row) => row.id));
    const replaced = formerIds.filter((formerId) => !current.has(formerId));
    await this.announcements.privatizeCards(chapterId, rows, replaced);
  }

  private async applyUpdate(
    id: string,
    chapterId: string,
    rawInput: UpdateEventInput,
    scope: EventMutationScope,
    actorId?: string,
    requestZone?: string | null,
  ): Promise<Event> {
    let existing: Event | null = null;
    let input = rawInput;
    // When it happens (#6098): the shape, its days and its times resolve
    // together, so the row is always one consistent shape.
    if (
      rawInput.timing !== undefined ||
      rawInput.start_date !== undefined ||
      rawInput.end_date !== undefined ||
      rawInput.start_time !== undefined ||
      rawInput.end_time !== undefined
    ) {
      existing = await this.findById(id, chapterId);
      const when = resolveUpdateTiming(rawInput, existing, requestZone);
      if (when) {
        const repeats =
          scope === 'series' ||
          !!(rawInput.recurrence_rule !== undefined
            ? rawInput.recurrence_rule
            : existing.recurrence_rule);
        if (when.timing !== 'timed' && repeats) {
          throw new InvalidInputError(
            'A repeating event needs a time for now; change this one event, or make it timed.',
          );
        }
        // A time edit to a timed event goes through as sent, as before:
        // the series rules read which of start and end it names. Every
        // other change writes the shape whole.
        if (when.timing !== 'timed' || eventIsDated(existing)) {
          input = { ...rawInput, ...when };
        }
      }
    }

    // A repeat rule added on its own to a dated event is refused like one
    // sent with a dated timing above (#6098).
    if (rawInput.recurrence_rule && input === rawInput) {
      existing ??= await this.findById(id, chapterId);
      if (eventIsDated(existing) && rawInput.timing === undefined) {
        throw new InvalidInputError(
          'A repeating event needs a time for now; make it timed first.',
        );
      }
    }

    // On the calendar only is the whole series' or nothing (#6098): a series
    // edit spreads points and Required to every upcoming meeting, which one
    // calendar-only meeting among them couldn't hold.
    if (rawInput.calendar_only !== undefined && scope === 'instance') {
      existing ??= await this.findById(id, chapterId);
      if (
        rawInput.calendar_only !== existing.calendar_only &&
        (existing.parent_event_id !== null || !!existing.recurrence_rule)
      ) {
        throw new InvalidInputError(
          'Put a repeating event on the calendar only for all upcoming events, not for one of them.',
        );
      }
    }

    // On the calendar only (#6098): no points and nobody required, whether
    // the switch is turned on now or was on.
    if (
      input.calendar_only === true ||
      (input.calendar_only === undefined &&
        (input.point_value !== undefined ||
          input.is_mandatory !== undefined ||
          input.required_role_ids !== undefined ||
          input.no_base_role !== undefined ||
          input.required_user_ids !== undefined))
    ) {
      existing ??= await this.findById(id, chapterId);
      if (input.calendar_only ?? existing.calendar_only) {
        const problem = calendarOnlyRolesProblem({
          required_role_ids:
            input.required_role_ids !== undefined
              ? input.required_role_ids
              : existing.required_role_ids,
          no_base_role: input.no_base_role ?? existing.no_base_role,
          required_user_ids:
            input.required_user_ids !== undefined
              ? input.required_user_ids
              : existing.required_user_ids,
        });
        if (problem) throw new InvalidInputError(problem);
        input = { ...input, point_value: 0, is_mandatory: false };
      }
    }

    await this.eventTypes.assertBelongs(input.event_type_id, chapterId);
    const sentPeople = normalizePeople(input);
    if (Object.keys(sentPeople).length > 0) {
      existing ??= await this.findById(id, chapterId);
      const people = peopleUpdate(sentPeople, existing);
      // Someone the event already names passes even after leaving the
      // chapter, so a role edit never 400s on a person nobody touched.
      await this.assertPeopleAreMembers(chapterId, people, existing);
      input = { ...input, ...people };
    }

    // Opening an event to everyone, or saying what it asks of people with no
    // base role, settles whom everyone leaves out (#8816). A list it adds to
    // goes through the tier picks below with the rest.
    if (
      input.others_invited !== undefined ||
      input.required_role_ids !== undefined ||
      input.no_base_role !== undefined
    ) {
      existing ??= await this.findById(id, chapterId);
      input = {
        ...input,
        ...audienceUpdate(
          input,
          existing,
          await this.rbac.inclusions(chapterId),
        ),
      };
    }

    // A maker's own save never shuts them out of their event (#8816).
    if (actorId && AUDIENCE_KEYS.some((key) => input[key] !== undefined)) {
      existing ??= await this.findById(id, chapterId);
      if (
        existing.created_by === actorId &&
        !(await this.rbac.memberHasAnyPermission(chapterId, actorId, [
          SystemPermissions.EVENTS_UPDATE,
        ]))
      ) {
        const optional = await this.optionalWithMaker(
          { ...existing, ...withoutUndefined(input) },
          actorId,
          chapterId,
          await this.rbac.inclusions(chapterId),
        );
        if (optional) input = { ...input, optional_user_ids: optional };
      }
    }

    // A list that names a tier keeps the picks beside the role lists; a
    // series edit then carries both to every meeting it rewrites.
    let attendance = {};
    if (
      input.required_role_ids !== undefined ||
      input.optional_role_ids !== undefined ||
      input.excluded_role_ids !== undefined
    ) {
      existing ??= await this.findById(id, chapterId);
      attendance = attendanceUpdate(input, existing);
    }

    // A meeting's agenda and attachments are its own (#4934), validated here
    // and kept apart from the rest of the patch so no series path ever
    // copies them.
    const {
      agenda: rawAgenda,
      agenda_outline: outlineSent,
      agenda_revision: revisionSent,
      attachments: rawAttachments,
      attachments_all_kinds: allKinds,
      ...rest
    } = { ...input, ...attendance };
    const meetingOwn: Partial<Event> = {};
    const agenda = normalizeAgenda(rawAgenda);
    if (agenda !== undefined) {
      // Where a tabled item came from is the server's to say (#5534): it is
      // kept by the item's id from what is stored, never read from the
      // client, so a phone build that drops the key keeps it and none can
      // name another chapter's minutes. So is the outline (#6478) when the
      // save comes from a build that doesn't send it.
      existing ??= await this.findById(id, chapterId);
      // A list edited from an agenda that has changed since (#6483): judged
      // before anything else, so the editor re-reads and re-applies rather
      // than having a stale list read as a move or a removal.
      if (revisionSent !== undefined) {
        assertAgendaCurrent(revisionSent, existing.agenda_revision);
      }
      const merged = keepAgendaServerFields(
        agenda,
        existing.agenda,
        outlineSent === true,
        agendaCheckOffOpen(input.start_time ?? existing.start_time, new Date()),
        actorId,
      );
      // Judged on the list as it will be stored, so a build that drops the
      // outline isn't read as moving an item out of New business.
      if (
        agendaItemsChanged(
          merged,
          normalizeAgendaOutline(existing.agenda ?? []),
        )
      ) {
        assertAgendaOpen(input.start_time ?? existing.start_time);
      }
      meetingOwn.agenda = merged;
    }
    if (rawAttachments !== undefined) {
      // The stored list says which documents were attached already.
      existing ??= await this.findById(id, chapterId);
      const sent = await this.attachmentsFor(
        rawAttachments,
        chapterId,
        existing.attachments,
      );
      meetingOwn.attachments = allKinds
        ? sent
        : keepUnseenLinks(sent ?? [], existing.attachments ?? []);
    }
    const ownsSomething = Object.keys(meetingOwn).length > 0;
    const patch: SeriesUpdateInput = rest;
    // Only a save that sends the agenda is held to its revision; the stored
    // one was read above, and the write below lands only if no other save
    // moved it in between.
    const atRevision =
      meetingOwn.agenda !== undefined ? revisionSent : undefined;
    const write = async (data: Partial<Event>): Promise<Event> => {
      if (atRevision === undefined) {
        return this.eventRepo.update(id, chapterId, data);
      }
      const written = await this.eventRepo.updateAtAgendaRevision(
        id,
        chapterId,
        data,
        atRevision,
      );
      if (written) return written;
      // Nothing matched: a 404 if the event was deleted meanwhile, else the
      // agenda moved since it was read.
      await this.findById(id, chapterId);
      throw agendaStale();
    };

    if (scope === 'series') {
      // Hand on the row already read rather than reading it twice.
      const target = existing ?? (await this.findById(id, chapterId));
      if (!ownsSomething) {
        return this.series.updateSeries(
          target,
          chapterId,
          patch,
          actorId,
          requestZone,
        );
      }
      // Written to the occurrence addressed, never across the series, and
      // before the series edit so a rebuild carries it to the new meeting
      // (`delete_replaced_occurrences`).
      const withOwn = await write(meetingOwn);
      if (Object.keys(patch).length === 0) return withOwn;
      try {
        // The series head comes back, as for any series save.
        return await this.series.updateSeries(
          withOwn,
          chapterId,
          patch,
          actorId,
          requestZone,
        );
      } catch (error) {
        // The series edit refused (or failed) and wrote nothing, so neither
        // does this request: put the meeting's own lists back.
        await this.restoreMeetingOwn(target, chapterId, meetingOwn, withOwn);
        throw error;
      }
    }

    // The row as it was, to tell a real move from a round-tripped save
    // (`eventChangeOf`). Only an edit that names a time or place needs it.
    const before =
      existing ??
      (input.location !== undefined || input.recurrence_rule !== undefined
        ? await this.findById(id, chapterId)
        : null);

    // An instance edit writes the rule onto this row as it stands, with no
    // regenerate, so a rule that doesn't fit its start (an UNTIL before the
    // second meeting, or past the series cap) is refused here as on create.
    // Only when the rule or the start actually changes: a client that sends
    // the stored rule back must not have a rename judged on a rule nobody
    // touched. A start moved without the rule in the request is checked
    // against the stored rule, so a series head can't be moved past its own
    // end by a client that sends only what changed (#4515).
    const row = before;
    const ruleChanged =
      !!row &&
      input.recurrence_rule !== undefined &&
      input.recurrence_rule !== row.recurrence_rule;
    const startMoved =
      !!row &&
      input.start_time !== undefined &&
      new Date(input.start_time).getTime() !==
        new Date(row.start_time).getTime();
    const rule =
      input.recurrence_rule !== undefined
        ? input.recurrence_rule
        : (row?.recurrence_rule ?? null);
    // A stored rule this build can't read is left alone, as the series path
    // does: a row written before the format was checked must not refuse every
    // move of its start. (A rule in the request has passed the DTO already.)
    if (rule && isRepeatRule(rule) && row && (ruleChanged || startMoved)) {
      const problem = checkSeriesLength(
        rule,
        input.start_time ?? row.start_time,
      );
      if (problem) throw new InvalidInputError(problem);
    }

    const updated = await write({
      ...patch,
      ...meetingOwn,
      // Spread first, then overwrite: `normalizeCheckInZone` returns `undefined`
      // for an absent key, which the repository's partial update ignores, so an
      // update that never mentions the zone leaves it untouched.
      ...(input.check_in_zone !== undefined
        ? { check_in_zone: normalizeCheckInZone(input.check_in_zone) }
        : {}),
    });

    await this.announcements.notifyEventUpdated(
      chapterId,
      updated,
      before ? eventChangeOf(before, patch) : null,
      actorId,
    );

    return updated;
  }

  /**
   * Adds one item to the end of a meeting's agenda (#5534), as the API's own
   * write: a suggestion added from the Suggested list, the only way an item
   * gets its `tabled_from`. An item whose id the agenda already holds is not
   * added twice (an Add sent again); a full agenda is a 409. The caller has
   * checked the officer may edit the event. Returns the agenda as saved.
   */
  async appendAgendaItem(
    id: string,
    chapterId: string,
    item: EventAgendaItem,
    now: Date = new Date(),
  ): Promise<EventAgendaItem[]> {
    return this.rewriteAgenda(id, chapterId, (event) => {
      const agenda = event.agenda ?? [];
      if (agenda.some((entry) => entry.id === item.id)) return null;
      // New business stays open once the meeting has started (#6478).
      if (item.section !== 'new_business') {
        assertAgendaOpen(event.start_time, now);
      }
      if (agenda.length >= EVENT_AGENDA_MAX) {
        throw new ConflictError(
          `An agenda holds at most ${EVENT_AGENDA_MAX} items.`,
        );
      }
      // On the end of the agenda's own items, ahead of New business (#6478).
      return normalizeAgendaOutline([...agenda, item]);
    });
  }

  /**
   * Takes one item off an event's agenda by its id (Undo of Add to next
   * meeting's agenda, #5790). Returns the agenda as saved; an item already
   * gone changes nothing.
   */
  async removeAgendaItem(
    id: string,
    chapterId: string,
    itemId: string,
  ): Promise<EventAgendaItem[]> {
    return this.rewriteAgenda(id, chapterId, (event) => {
      const agenda = event.agenda ?? [];
      if (!agenda.some((entry) => entry.id === itemId)) return null;
      return agenda.filter((entry) => entry.id !== itemId);
    });
  }

  /**
   * One server-side change to an agenda as it stands (#6483): read the event,
   * apply `edit`, and write the result only at the revision read, so an
   * editor's save landing in between is never overwritten; on a moved
   * revision, read again and re-apply. `edit` returns `null` to leave the
   * agenda as it is. Returns the agenda as saved.
   */
  private async rewriteAgenda(
    id: string,
    chapterId: string,
    edit: (event: Event) => EventAgendaItem[] | null,
  ): Promise<EventAgendaItem[]> {
    for (let attempt = 1; ; attempt += 1) {
      const event = await this.findById(id, chapterId);
      const next = edit(event);
      if (next === null) return event.agenda ?? [];
      const written = await this.eventRepo.updateAtAgendaRevision(
        id,
        chapterId,
        { agenda: next },
        event.agenda_revision,
      );
      if (written) return next;
      if (attempt >= AGENDA_REWRITE_ATTEMPTS) throw agendaStale();
    }
  }

  async delete(
    id: string,
    chapterId: string,
    scope: EventMutationScope = 'instance',
  ): Promise<void> {
    // Deliberately the nullable repository read, not the throwing `findById`:
    // deleting an id that is not there has always been a no-op success, and the
    // series bookkeeping below must not turn that into a 404.
    const target = await this.eventRepo.findById(id, chapterId);
    if (!target) {
      await this.eventRepo.delete(id, chapterId);
      return;
    }

    if (scope === 'series') {
      await this.series.deleteSeries(target, chapterId);
      return;
    }

    await this.series.handOffSeriesHead(target, chapterId);

    await this.eventRepo.delete(id, chapterId);
  }
}

/**
 * A create by a member who can't make anyone required or attach points
 * (#3709), as it is stored: worth 0 points, required for nobody, and open to
 * exactly the members the request invited.
 *
 * Lowered rather than refused. Every client sends a point value (the forms
 * and `/event` default to 10), and app builds already installed copy a
 * type's "required for everyone" into the form, so a refusal would leave a
 * member on one of them retrying a save that can never succeed. The current
 * forms hide points and stop a required choice before it is sent, so only an
 * older build or a hand-made request reaches this.
 *
 * - `is_mandatory` false: nobody is required by default.
 * - A required role becomes an optional one: still invited, never marked
 *   absent.
 * - `others_invited` is written out as the request meant it
 *   (`eventOthersInvited`), because a null with no required roles left would
 *   read as "everyone", and an event meant for some roles would open to the
 *   whole chapter.
 */
function withoutRequirements(input: CreateEventInput): CreateEventInput {
  const required = input.required_role_ids ?? [];
  const optional = [
    ...new Set([...(input.optional_role_ids ?? []), ...required]),
  ];
  return {
    ...input,
    point_value: 0,
    is_mandatory: false,
    required_role_ids: null,
    optional_role_ids: optional.length > 0 ? optional : null,
    ...(input.no_base_role === 'required'
      ? { no_base_role: 'optional' as const }
      : {}),
    // A required person is invited too, never held to it (#6304).
    required_user_ids: [],
    optional_user_ids: [
      ...(input.optional_user_ids ?? []),
      ...(input.required_user_ids ?? []),
    ],
    others_invited: eventOthersInvited({
      others_invited: input.others_invited,
      required_role_ids: input.required_role_ids,
    }),
  };
}

/**
 * How many times a server-side agenda change (`rewriteAgenda`) reads and
 * writes before it gives up on an agenda other saves keep moving.
 */
const AGENDA_REWRITE_ATTEMPTS = 3;

/**
 * A save whose agenda was edited from an older `agenda_revision` than the
 * stored one (#6483): another save changed the agenda since, so writing this
 * list whole would drop what it added or marked. The editor reads the event
 * again, re-applies its own change and saves with the new revision.
 */
function agendaStale(): ConflictError {
  return new ConflictError({
    code: 'event.agenda_stale',
    message: AGENDA_STALE_COPY,
  });
}

function assertAgendaCurrent(sent: number, stored: number): void {
  if (sent !== stored) throw agendaStale();
}

/**
 * Once a meeting has started its agenda takes check-offs only (Paul
 * 2026-11-20, "lock agenda edits once the meeting has started";
 * `spec/behavior/events.md` § Agenda and attachments): adding, removing,
 * moving or rewording an item is a 409. `start` is the meeting's start as
 * this write leaves it, so a meeting moved later is open again.
 */
export function assertAgendaOpen(start: string, now: Date = new Date()): void {
  if (!agendaCheckOffOpen(start, now)) return;
  throw new ConflictError({
    code: 'event.agenda_locked',
    message: AGENDA_LOCKED_COPY,
  });
}
