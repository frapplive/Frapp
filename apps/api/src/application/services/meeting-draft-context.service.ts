import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  STANDARDS_MEETING_TYPE,
  eventLimitsAudience,
  eventNamesPeople,
  eventNoBaseRoleAttendance,
  eventOthersInvited,
  agendaSectionOf,
  normalizeAgendaOutline,
  readAgendaTabledFrom,
  readEventAgenda,
  readMeetingContent,
} from '@repo/validation';
import type {
  Meeting,
  MeetingWithoutTranscript,
} from '#domain/entities/meeting.entity';
import type { Event } from '#domain/entities/event.entity';
import type { MeetingType } from '@repo/validation';
import {
  BACKGROUND_MEETINGS_MAX,
  CARRIED_ITEMS_MAX,
  TASK_OUTCOMES_PER_KIND_MAX,
  TOPICS_PER_MEETING_MAX,
  reportingOffices,
  standingReportsOf,
  stillOpenItems,
  topicLines,
  type MinutesBackground,
  type MinutesBackgroundMeeting,
  type MinutesCarriedItem,
  type MinutesTaskOutcome,
} from '#domain/utils/minutes-context';
import { taskProposalsFromMinutes } from '#domain/utils/minutes-task-proposals';
import { toldItemKeys, wasTold } from '#domain/utils/minutes-action-item-key';
import { actionItemWhoSplit } from '#domain/utils/minutes-action-item-who';
import {
  AI_SUGGESTION_REPOSITORY,
  type IAiSuggestionRepository,
} from '#domain/repositories/ai-suggestion.repository.interface';
import type {
  AiSuggestion,
  AiSuggestionChange,
} from '#domain/entities/ai-suggestion.entity';
import {
  MEETING_ACTION_ITEM_TASK_REPOSITORY,
  type IMeetingActionItemTaskRepository,
} from '#domain/repositories/meeting-action-item-task.repository.interface';
import {
  MEETING_ACTION_ITEM_MESSAGE_REPOSITORY,
  type IMeetingActionItemMessageRepository,
} from '#domain/repositories/meeting-action-item-message.repository.interface';
import { SystemPermissions } from '#domain/constants/permissions';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import type { MinutesAgendaItem } from '#domain/utils/minutes-draft';
import type { MinutesRosterMember } from '#domain/utils/minutes-sources';
import { MeetingService } from './meeting.service';
import { EventService } from './event.service';
import { RbacService } from './rbac.service';
import { NotFoundError } from '#domain/errors/domain-error';

/**
 * How many posted minutes of tonight's type before tonight are read to find
 * the few with the same audience: the most rows a draft's background loads.
 */
const EARLIER_MINUTES_READ = 25;

/**
 * Dismissals that say nothing about whether an item was a task: sent to the
 * next meeting's agenda, or dismissed as already being done or wrongly
 * filled in (`AiSuggestionDismissReasonCode`). The draft's background leaves
 * them out (#6492). One dismissed as already done is told apart, because it
 * says the job was over by the time it was suggested (#6500).
 */
const SAYS_NOTHING_OF_TASK: ReadonlySet<string> = new Set([
  'to_agenda',
  'already_doing',
  'wrong_details',
]);

/** What a draft is told from outside tonight's sources. */
export interface MeetingDraftContext {
  /**
   * Tonight's agenda, in order (#4934), each item with where it was first
   * tabled when it came from an earlier Tabled list (#5534). Empty when it
   * has none.
   */
  agenda: MinutesAgendaItem[];
  /** Undefined when no earlier minutes qualify. */
  background?: MinutesBackground;
}

/**
 * The context packet a minutes draft reads besides tonight's sources
 * (#5477, `spec/behavior/meetings.md` § Drafting from notes, "What the draft
 * knows from earlier meetings"): tonight's agenda, and a little of the last
 * few posted minutes of the same kind.
 *
 * Built when the draft is written, for the officer it acts for, and stored
 * nowhere. Which earlier minutes it reads:
 *
 * - only minutes that officer may read now (`MeetingService` read rule), and
 *   whose event they can still see;
 * - only posted minutes of the same type (and, for "other", the same label;
 *   with no label, only tonight's own series, of any type), never Standards;
 * - only meetings with the same audience as tonight's (the same roles
 *   required, invited and left out, and the same rule for everyone else), or
 *   one everyone could see before a role was switched out (`audienceCarries`),
 *   so nothing from an officers-only meeting reaches minutes the whole
 *   chapter reads once they are posted;
 * - earlier meetings of tonight's series first, then the rest, each newest
 *   first; at most three. The first is "last meeting".
 *
 * Last meeting's open action items are its own action items and the ones
 * its minutes carried over and still list as open (`stillOpenItems`), less
 * those told as messages when the minutes posted (#6693). Otherwise whether
 * one is done is never known from records: the draft reads it from
 * tonight's sources or asks.
 */
@Injectable()
export class MeetingDraftContextService {
  private readonly logger = new Logger(MeetingDraftContextService.name);

  constructor(
    private readonly meetings: MeetingService,
    private readonly events: EventService,
    @Inject(AI_SUGGESTION_REPOSITORY)
    private readonly suggestions: IAiSuggestionRepository,
    @Inject(MEETING_ACTION_ITEM_TASK_REPOSITORY)
    private readonly itemTasks: IMeetingActionItemTaskRepository,
    private readonly rbac: RbacService,
    @Inject(MEETING_ACTION_ITEM_MESSAGE_REPOSITORY)
    private readonly itemMessages: IMeetingActionItemMessageRepository,
  ) {}

  async contextFor(
    chapterId: string,
    meeting: Meeting,
    userId: string,
    roster: readonly MinutesRosterMember[],
  ): Promise<MeetingDraftContext> {
    if (!meeting.event_id) return { agenda: [] };
    const tonight = await this.events
      .findById(meeting.event_id, chapterId, userId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      });
    if (!tonight) return { agenda: [] };
    // As an outline (#6478): sub-items under their item, New business last.
    const agenda = normalizeAgendaOutline(readEventAgenda(tonight.agenda))
      .map((item) => ({
        text: item.text.trim(),
        tabledFrom: readAgendaTabledFrom(item.tabled_from),
        ...(item.indented ? { subItem: true } : {}),
        ...(agendaSectionOf(item) === 'new_business'
          ? { newBusiness: true }
          : {}),
        ...(item.tabled ? { tabledOnAgenda: true } : {}),
      }))
      .filter((item) => item.text.length > 0);

    const earlier = await this.earlierMinutes(
      chapterId,
      meeting,
      tonight,
      userId,
    );
    if (earlier.length === 0) return { agenda };

    const meetings: MinutesBackgroundMeeting[] = earlier.map(
      ({ row, sameSeries }) => {
        const content = readMeetingContent(row.content);
        return {
          startTime: row.event_start_time,
          name: row.event_name,
          sameSeries,
          reports: reportingOffices(content.officer_reports),
          topics: topicLines(content.discussion_log).slice(
            0,
            TOPICS_PER_MEETING_MAX,
          ),
        };
      },
    );
    const [taskOutcomes, sent] = await Promise.all([
      this.taskOutcomes(
        chapterId,
        userId,
        earlier.map((entry) => entry.row),
      ),
      this.sentAsMessages(chapterId, earlier[0].row.id),
    ]);
    return {
      agenda,
      background: {
        meetings,
        carried: carriedFrom(earlier[0].row, roster, sent),
        standingReports: standingReportsOf(meetings),
        ...(taskOutcomes.length > 0 ? { taskOutcomes } : {}),
      },
    };
  }

  /**
   * Last meeting's items told as messages at posting (#6693, `toldItemKeys`).
   * A read that fails leaves every item carried, never the background.
   */
  private async sentAsMessages(
    chapterId: string,
    meetingId: string,
  ): Promise<ReadonlySet<string>> {
    try {
      const rows = await this.itemMessages.listForMeeting(chapterId, meetingId);
      return toldItemKeys(rows);
    } catch (error: unknown) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'minutes-draft-sent-messages',
        message: 'sent action items not read; the draft carries every item',
        error,
      });
      return new Set();
    }
  }

  /**
   * What officers did with the action items of these earlier minutes that
   * Frapp suggested as tasks (2026-12-01, #6492; Paul picked building it
   * before dismiss reasons exist): made a task, reworded or given to someone
   * else, or dismissed. Only for a member who may manage tasks, since only
   * they see suggested tasks and the tasks made of them. The item's words
   * are its posted minutes', which the member may read. A decision counts
   * only while its change log record stands (codes only, never its sealed
   * words, and nothing says who decided), so a No on the AI sheet and the
   * record's 90 days end it. A task made from the item in the minutes
   * counts as made whatever its suggestion says; one dismissed as already
   * done is its own outcome; one sent to the next agenda, or dismissed as
   * being done or wrongly filled in, says nothing about whether it was a
   * task. Waiting and expired suggestions say nothing either. Newest meeting
   * first, each item once (its newest decision), at most
   * `TASK_OUTCOMES_PER_KIND_MAX` of each kind.
   * A read that fails leaves them out, never the background.
   */
  private async taskOutcomes(
    chapterId: string,
    userId: string,
    earlier: readonly MeetingWithoutTranscript[],
  ): Promise<MinutesTaskOutcome[]> {
    try {
      const allowed = await this.rbac.memberHasAnyPermission(
        chapterId,
        userId,
        [SystemPermissions.TASKS_MANAGE],
      );
      if (!allowed) return [];
      const newestFirst = [...earlier].sort((a, b) =>
        (b.event_start_time ?? '').localeCompare(a.event_start_time ?? ''),
      );
      const perMeeting = await Promise.all(
        newestFirst.map((row) =>
          Promise.all([
            this.suggestions.listKeyedForSource(
              chapterId,
              { type: 'meeting', id: row.id },
              'task',
            ),
            this.itemTasks.listForMeeting(chapterId, row.id),
          ]),
        ),
      );
      const decided = perMeeting
        .flatMap(([rows]) => rows)
        .filter(
          (row) => row.status === 'accepted' || row.status === 'dismissed',
        )
        .map((row) => row.id);
      const records = new Map(
        (await this.suggestions.listChangeCodes(chapterId, decided)).map(
          (record) => [record.suggestion_id, record],
        ),
      );
      const kept = { task: 0, dismissed: 0, already_done: 0 };
      const seen = new Set<string>();
      const out: MinutesTaskOutcome[] = [];
      newestFirst.forEach((row, index) => {
        const [rows, links] = perMeeting[index];
        const byKey = new Map<string, AiSuggestion>();
        for (const suggestion of rows) {
          if (suggestion.dedupe_key) {
            byKey.set(suggestion.dedupe_key, suggestion);
          }
        }
        const madeHere = new Set(
          links.flatMap((link) =>
            link.task_id || link.task_group_id ? [link.item_key] : [],
          ),
        );
        for (const { dedupeKey: key, quote: text } of taskProposalsFromMinutes(
          row.content,
        )) {
          if (seen.has(key)) continue;
          const suggestion = byKey.get(key);
          const record = suggestion ? records.get(suggestion.id) : undefined;
          const outcome = madeHere.has(key) ? 'task' : outcomeOf(record);
          if (!outcome) continue;
          seen.add(key);
          if (kept[outcome] >= TASK_OUTCOMES_PER_KIND_MAX) continue;
          kept[outcome] += 1;
          const changed = record?.decision === 'accepted' ? record.fields : {};
          out.push({
            text,
            outcome,
            reworded:
              outcome === 'task' && verdictOf(changed.title) === 'changed',
            // An item for everyone invited holds its who as an audience
            // (#6631), so narrowing it to a member shows there.
            reassigned:
              outcome === 'task' &&
              (reassignedIn(changed.assignee_ids) ||
                reassignedIn(changed.audience)),
          });
        }
      });
      return out;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'minutes-draft-task-outcomes',
        message:
          'earlier task outcomes not read; the draft goes on without them',
        error,
      });
      return [];
    }
  }

  /** The earlier minutes the background reads, tonight's series first. */
  private async earlierMinutes(
    chapterId: string,
    meeting: Meeting,
    tonight: Event,
    userId: string,
  ): Promise<{ row: MeetingWithoutTranscript; sameSeries: boolean }[]> {
    if ((meeting.meeting_type as string) === STANDARDS_MEETING_TYPE) return [];
    const found = await sameAudienceMinutes(this.meetings, this.events, {
      chapterId,
      userId,
      tonight,
      meetingType: meeting.meeting_type,
      otherLabel: meeting.other_label,
      excludeMeetingId: meeting.id,
    });
    const series = seriesOf(tonight);
    const kept = found.map(({ row, event }) => ({
      row,
      sameSeries: seriesOf(event) === series,
    }));
    return [
      ...kept.filter((entry) => entry.sameSeries),
      ...kept.filter((entry) => !entry.sameSeries),
    ].slice(0, BACKGROUND_MEETINGS_MAX);
  }
}

/**
 * Posted minutes held before `tonight` that `userId` may read, of events
 * they can still see whose audience carries over to tonight's
 * (`audienceCarries`), newest first, with each one's event. At most
 * `EARLIER_MINUTES_READ` are read. Of one type (and, for "other", the same
 * label), or of every type but Standards when `meetingType` is null. Other
 * with no label says nothing about what kind of meeting it is, so it reads
 * only tonight's own series, of any type: a one-off "Ben Cunningham
 * Meeting" reads nothing, and a weekly "Sunday meeting" filed as Chapter
 * before keeps its history (Paul, 2026-11-19). Shared by the draft's
 * background (#5477) and the agenda's suggestions (#5534).
 */
export async function sameAudienceMinutes(
  meetings: Pick<MeetingService, 'listPostedBefore'>,
  events: Pick<EventService, 'findVisibleByIds'>,
  options: {
    chapterId: string;
    userId: string;
    tonight: Event;
    meetingType: MeetingType | null;
    otherLabel?: string | null;
    excludeMeetingId?: string;
  },
): Promise<{ row: MeetingWithoutTranscript; event: Event }[]> {
  const { chapterId, userId, tonight } = options;
  const seriesOnly =
    options.meetingType === 'other' && !(options.otherLabel ?? '').trim();
  const meetingType = seriesOnly ? null : options.meetingType;
  const rows = (
    await meetings.listPostedBefore(
      chapterId,
      userId,
      tonight.start_time,
      meetingType,
      EARLIER_MINUTES_READ,
    )
  ).filter(
    (row) =>
      row.id !== options.excludeMeetingId &&
      row.event_id !== null &&
      row.event_id !== tonight.id &&
      (row.meeting_type as string) !== STANDARDS_MEETING_TYPE &&
      (meetingType === null || row.meeting_type === meetingType) &&
      (meetingType !== 'other' ||
        sameLabel(row.other_label, options.otherLabel ?? null)),
  );
  if (rows.length === 0) return [];
  // The events themselves: their audience and series, which the read rule
  // above doesn't hand back, and only those this member still sees.
  const visible = new Map(
    (
      await events.findVisibleByIds(
        rows.map((row) => row.event_id as string),
        chapterId,
        userId,
      )
    ).map((event) => [event.id, event]),
  );
  return rows.flatMap((row) => {
    const event = visible.get(row.event_id as string);
    return event &&
      audienceCarries(event, tonight) &&
      (!seriesOnly || seriesOf(event) === seriesOf(tonight))
      ? [{ row, event }]
      : [];
  });
}

/** What a decision says about its item as a task, or null when nothing. */
function outcomeOf(
  record: Pick<AiSuggestionChange, 'decision' | 'reason'> | undefined,
): MinutesTaskOutcome['outcome'] | null {
  if (record?.decision === 'accepted') return 'task';
  if (record?.decision !== 'dismissed') return null;
  if (record.reason === 'already_done') return 'already_done';
  return SAYS_NOTHING_OF_TASK.has(record.reason ?? '') ? null : 'dismissed';
}

function verdictOf(field: unknown): string | null {
  return field && typeof field === 'object' && 'verdict' in field
    ? String(field.verdict)
    : null;
}

/**
 * The task went to someone other than the owner the minutes named. A person
 * Frapp only guessed (`guessed`, the minutes named nobody) doesn't count:
 * the minutes weren't wrong about them.
 */
function reassignedIn(field: unknown): boolean {
  const verdict = verdictOf(field);
  if (verdict !== 'changed' && verdict !== 'removed') return false;
  return (field as { guessed?: unknown }).guessed !== true;
}

/**
 * Last meeting's open action items: its own, then the ones its minutes
 * carried over and still list as open, each once. An item already sent as a
 * message (`sent`, by `actionItemKey`) was done at posting and is left out.
 */
function carriedFrom(
  last: MeetingWithoutTranscript,
  roster: readonly MinutesRosterMember[],
  sent: ReadonlySet<string>,
): MinutesCarriedItem[] {
  const content = readMeetingContent(last.content);
  const names = new Map(roster.map((member) => [member.userId, member.name]));
  const byName = (name: string | null) => {
    if (!name) return null;
    const matches = roster.filter(
      (member) => member.name.toLowerCase() === name.toLowerCase(),
    );
    return matches.length === 1 ? matches[0].userId : null;
  };
  const items = [
    ...content.action_items.map((item) => {
      // One member is the item's owner, as always; several, or everyone the
      // meeting invited, are carried in words (#6631).
      const who = actionItemWhoSplit(item);
      return {
        text: item.text.trim(),
        ownerUserId: who.one,
        ownerUserIds: who.several,
        forInvited: who.invited,
        dueDate: item.due_date,
      };
    }),
    ...[
      ...stillOpenItems(content.old_business),
      ...stillOpenItems(content.discussion_log),
    ].map((item) => ({
      text: item.text,
      ownerUserId: byName(item.ownerName),
      ownerUserIds: [] as string[],
      forInvited: false,
      dueDate: null,
    })),
  ]
    // Told as a message at posting (#6693): done, from any section.
    .filter((item) => item.text.length > 0 && !wasTold(item.text, sent));
  const seen = new Set<string>();
  return items
    .filter((item) => {
      const key = item.text.toLowerCase().replace(/[.\s]+$/, '');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, CARRIED_ITEMS_MAX)
    .map((item, index) => {
      const ownerNames = item.ownerUserIds.flatMap((userId) => {
        const name = names.get(userId);
        return name ? [name] : [];
      });
      return {
        id: `F${index + 1}`,
        text: item.text,
        ownerUserId: item.ownerUserId,
        ownerName: item.ownerUserId
          ? (names.get(item.ownerUserId) ?? null)
          : null,
        ...(ownerNames.length > 0 ? { ownerNames } : {}),
        ...(item.forInvited ? { forInvited: true as const } : {}),
        dueDate: item.dueDate,
        fromStartTime: last.event_start_time,
      };
    });
}

/** A series is its first occurrence; a one-off event is its own. */
function seriesOf(event: Event): string {
  return event.parent_event_id ?? event.id;
}

function sameLabel(a: string | null, b: string | null): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

function roleSet(ids: readonly string[] | null): string {
  return [...new Set(ids ?? [])].sort().join(',');
}

/**
 * Who an event invites, as one string: the roles required, invited and
 * left out, the people named one by one (#6304), and the answer for members
 * holding none of them, or no base role (#8816). Two events with the same key
 * invite the same people by the same rule, and show to the same members. Stored on a suggestion (#5534), so a row is only ever read for an
 * event that invites the same people as when it was written. The people
 * parts are added only when the event names someone, so an event that names
 * nobody keeps the key it had before people existed.
 */
export function audienceKey(event: Event): string {
  const parts = [
    `r:${roleSet(event.required_role_ids)}`,
    `o:${roleSet(event.optional_role_ids)}`,
    `x:${roleSet(event.excluded_role_ids)}`,
    `e:${eventOthersInvited(event) ? 1 : 0}`,
  ];
  // Only where the event sets members with no base role apart (#8816), so one
  // from before that keeps the key it had.
  const noBaseRole = eventNoBaseRoleAttendance(event);
  if (noBaseRole) parts.push(`n:${noBaseRole}`);
  if (eventNamesPeople(event)) {
    parts.push(
      `pr:${roleSet(event.required_user_ids ?? null)}`,
      `po:${roleSet(event.optional_user_ids ?? null)}`,
      `px:${roleSet(event.excluded_user_ids ?? null)}`,
    );
  }
  return parts.join(';');
}

/**
 * Whether what was said at `source` may be carried to `target`: into its
 * minutes' background, its agenda and its suggestions. Either both invite
 * the same people by the same rule (`audienceKey`), or everyone could see
 * `source` and `target` is the same meeting for everyone, with the same roles
 * required, less whom it leaves out (#8816): nobody reads there what they
 * couldn't read before, so a chapter's first meeting after a role is switched
 * out still follows the last one. Never the other way round, which would show
 * a meeting to someone it left out.
 */
export function audienceCarries(source: Event, target: Event): boolean {
  if (audienceKey(source) === audienceKey(target)) return true;
  return (
    !eventLimitsAudience(source) &&
    eventOthersInvited(target) &&
    roleSet(source.required_role_ids) === roleSet(target.required_role_ids)
  );
}
