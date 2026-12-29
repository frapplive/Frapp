import { ApiProperty, getSchemaPath } from '@nestjs/swagger';
import {
  EVENT_TIMINGS,
  RUSH_BID_VOTE_START_MODES,
  type RushBidVoteStartMode,
  TASK_EXTENSION_NEEDS_OFFICER,
  TASK_PROOF_KINDS,
  type TaskProofKind,
} from '@repo/validation';
import type {
  TaskExtensionAiVerdict,
  TaskExtensionNeedsOfficer,
} from '#domain/entities/task-extension-request.entity';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { ACTIVITY_ITEM_KINDS } from '#domain/entities/activity-item-read.entity';
import type { ActivityItemKind } from '#domain/entities/activity-item-read.entity';
import type { ActivityItemRef } from '#domain/repositories/activity-item-read.repository.interface';
import { CHAT_LINK_MEMBER_STATES } from '#domain/entities/chat.entity';
import type { ChatLinkMemberStateValue } from '#domain/entities/chat.entity';
import type {
  ActivityLink,
  ChannelLink,
} from '../../application/services/activity-link.service';
import type {
  ActivityMinutes,
  ActivityMinutesDraft,
  ActivityMinutesToWrite,
  ActivityNoteTaking,
} from '../../application/services/activity-minutes.service';
import type {
  ActivityReminder,
  ChatMessageReminderRef,
} from '../../application/services/chat-reminder.service';
import { ChatMessageDto } from './chat.dto';
import { TaskStatus } from '#domain/entities/task.entity';
import { TaskGroupSummaryDto } from './task.dto';
import type { ChannelType } from '#domain/entities/chat.entity';
import type { RushBidVoteWaiting } from '#domain/entities/rush-bid-vote.entity';
import {
  ACTIVITY_SECTIONS,
  ACTIVITY_WEEK_PARTS,
} from '../../application/services/activity.service';
import { STANDING_SECTIONS } from '../../application/services/activity-standing.service';
import type {
  RequiredEventMark,
  RequiredEventOfMember,
} from '../../application/services/required-events';
import { EventResponseDto } from './event.dto';
import { StudyOwedDto } from './study-hours.dto';
import { RECAP_PARTS } from '../../application/services/activity-recap.service';
import type {
  ActivityRecap,
  RecapPart,
} from '../../application/services/activity-recap.service';
import type {
  ActivityStanding,
  StandingPoints,
  StandingRequiredEvents,
  StandingSection,
  StandingService,
  StandingStudy,
} from '../../application/services/activity-standing.service';
import type {
  ActivityCard,
  ActivityPoll,
  ActivityProgress,
} from '../../application/services/activity-chat-cards';
import type {
  NeedsYou,
  NeedsYouAsk,
  NeedsYouBilling,
  NeedsYouCouncilJobs,
} from '../../application/services/activity-needs-you.service';
import type {
  CouncilInvite,
  CouncilRequest,
} from '../../application/services/affiliation/council-ask.service';
import { CouncilAskerDto } from './affiliation.dto';
import {
  NEEDS_YOU_BILLING_KINDS,
  type NeedsYouBillingKind,
} from '@repo/validation';
import type {
  ActivityNow,
  ActivityEvent,
  ActivityHoursEntry,
  ActivitySection,
  ActivityTask,
  ActivityTaskExtension,
  ActivityTaskGroup,
  ActivityTaskItem,
  ActivityView,
  ActivityWeek,
  ActivityWeekCount,
  ActivityWeekPart,
} from '../../application/services/activity.service';

/**
 * Items one `POST /v1/activity/reads` may carry: every row Activity serves
 * that can be unread is at most 135, so a client marking a whole page read
 * sends two.
 */
const ACTIVITY_READ_BATCH_LIMIT = 100;

/** Every channel type, direct messages included: a poll can be posted in any. */
const ACTIVITY_EVENT_ATTENDANCE: ActivityEvent['attendance'][] = [
  'required',
  'optional',
];

const ACTIVITY_CHANNEL_TYPES: ChannelType[] = [
  'PUBLIC',
  'PRIVATE',
  'ROLE_GATED',
  'DM',
  'GROUP_DM',
];

export class ActivityTaskDto implements ActivityTask {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-11-20',
    description: 'Null for a task with no due date (#5761).',
  })
  due_date: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'The moment it is due, when it has a time of day.',
  })
  due_at: string | null;

  @ApiProperty({
    enum: TaskStatus,
    description: 'Display status: OVERDUE for an open task past its due date.',
  })
  status: TaskStatus;

  @ApiProperty({
    enum: TaskStatus,
    description:
      'The status actually stored, which the next transition is checked against.',
  })
  stored_status: TaskStatus;

  @ApiProperty({ format: 'uuid' })
  assignee_id: string;

  @ApiProperty({
    description: 'Empty when the member cannot be resolved (they have left).',
  })
  assignee_name: string;

  @ApiProperty({ format: 'uuid' })
  created_by: string;

  @ApiProperty({
    description: 'Empty when the member cannot be resolved (they have left).',
  })
  created_by_name: string;

  @ApiProperty({ type: Number, nullable: true })
  point_reward: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completed_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When an officer confirmed the completion; null until then. A completed task with no confirmation is still waiting on one.',
  })
  confirmed_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When an officer last sent the completion back to the assignee; null if never.',
  })
  sent_back_at: string | null;

  @ApiProperty({
    enum: TASK_PROOF_KINDS,
    description:
      'What Mark done needs (#4635). A completed task with no `point_reward` and `none` needed no sign-off: it reads Done.',
  })
  proof_kind: TaskProofKind;

  @ApiProperty({
    type: () => TaskGroupSummaryDto,
    nullable: true,
    description:
      'On a task for everyone, its group (#5492), as every task read carries it: each member’s copy has the same `id`, and the counts say how far the group is. Null for a one-person task.',
  })
  group: TaskGroupSummaryDto | null;

  @ApiProperty({
    description:
      'A fixed deadline (#6096): no extensions, and its assignee’s row reads more urgent.',
  })
  fixed_deadline: boolean;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    description:
      'Whether the caller hasn’t opened it from Activity since it started waiting on them: since it was assigned or last sent back, or for a confirmation since it was completed (`POST /v1/activity/reads`). Always false while `unread_since` is null, in `made_by_you`, and for a task the caller assigned to themselves that was never sent back.',
  })
  unread: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until when the caller snoozed it (`PUT /v1/activity/snoozes`), while the snooze lasts; null when it isn’t snoozed. A snoozed row is not counted in `needs_you_count`; a client lists it apart and brings it back at that time, unread unless opened since. Always null in `made_by_you`.',
  })
  snoozed_until: string | null;
}

/**
 * A task for everyone as one row of `made_by_you.task_items` (#5492): the
 * group's `TaskGroupSummary`, plus what its copies share and enough of them to
 * draw and open the row.
 */
export class ActivityTaskGroupDto
  extends TaskGroupSummaryDto
  implements ActivityTaskGroup
{
  @ApiProperty({
    format: 'uuid',
    description:
      'A copy to open the group by (`GET /v1/tasks/{id}`, which carries the group): the caller’s own when they hold one, else an overdue copy, else one still open, else any.',
  })
  task_id: string;

  @ApiProperty({
    description:
      'What the copies share, read from one not yet confirmed: a group edit leaves a confirmed copy as it was.',
  })
  title: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-11-20',
    description: 'Null for a task with no due date (#5761).',
  })
  due_date: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'The moment it is due, when it has a time of day.',
  })
  due_at: string | null;

  @ApiProperty({ type: Number, nullable: true })
  point_reward: number | null;

  @ApiProperty({ enum: TASK_PROOF_KINDS })
  proof_kind: TaskProofKind;

  @ApiProperty({ description: 'Whether any copy is overdue.' })
  overdue: boolean;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: 5,
    description:
      'Up to 5 of the members it went to, for faces: those overdue first, then those still open, then the rest. `total` says how many there are in all.',
  })
  preview_assignee_ids: string[];

  @ApiProperty({ format: 'date-time', description: 'When the group was made.' })
  created_at: string;
}

/** A one-person task in `made_by_you.task_items`. */
export class ActivityTaskItemTaskDto {
  @ApiProperty({ enum: ['task'] })
  kind: 'task';

  @ApiProperty({ type: () => ActivityTaskDto })
  task: ActivityTaskDto;
}

/** A task for everyone, once, in `made_by_you.task_items`. */
export class ActivityTaskItemGroupDto {
  @ApiProperty({ enum: ['group'] })
  kind: 'group';

  @ApiProperty({ type: () => ActivityTaskGroupDto })
  group: ActivityTaskGroupDto;
}

export class ActivityHoursEntryDto implements ActivityHoursEntry {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    description: 'Empty when the member cannot be resolved (they have left).',
  })
  member_name: string;

  @ApiProperty({ format: 'date', example: '2026-11-08' })
  date: string;

  @ApiProperty()
  duration_minutes: number;

  @ApiProperty()
  description: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    description:
      'Whether the caller hasn’t opened it from Activity since it was submitted (`POST /v1/activity/reads`). Always false while `unread_since` is null.',
  })
  unread: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until when the caller snoozed it (`PUT /v1/activity/snoozes`), while the snooze lasts; null when it isn’t snoozed. A snoozed row is not counted in `needs_you_count`; a client lists it apart and brings it back at that time, unread unless opened since. Always null in `made_by_you`.',
  })
  snoozed_until: string | null;
}

export class ActivityProgressDto implements ActivityProgress {
  @ApiProperty({ description: 'How many have answered: voted, or checked in.' })
  done: number;

  @ApiProperty({
    description:
      'Of how many can answer. Never 0 (a row with nobody to answer has no progress) and never less than `done`.',
  })
  total: number;
}

export class ActivityPollDto implements ActivityPoll {
  @ApiProperty({
    format: 'uuid',
    description:
      'The chat message that is the poll card. It is served whole in `message`; this row carries no tallies by option. Its one count is `progress`, on an open poll the caller posted.',
  })
  message_id: string;

  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    description:
      'The channel’s name. A direct message’s is server-generated, so label those from `channel_type`.',
  })
  channel_name: string;

  @ApiProperty({ enum: ACTIVITY_CHANNEL_TYPES })
  channel_type: ChannelType;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sender_id: string | null;

  @ApiProperty()
  question: string;

  @ApiProperty()
  option_count: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When voting stops. Null for a card posted with no usable deadline, which stays open.',
  })
  closes_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Set when it was closed early, by its creator or a channels:manage holder.',
  })
  closed_at: string | null;

  @ApiProperty()
  is_closed: boolean;

  @ApiProperty()
  has_voted: boolean;

  @ApiProperty({
    type: ActivityProgressDto,
    nullable: true,
    description:
      'In `made_by_you`, on an open poll: how many of the other members who can read its channel have voted (#4792). Null everywhere else, when nobody else can read it, and when the count could not be read.',
  })
  progress: ActivityProgressDto | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    description:
      'Whether the caller hasn’t opened it from Activity since it was posted (`POST /v1/activity/reads`). Always false while `unread_since` is null, and in `made_by_you`.',
  })
  unread: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until when the caller snoozed it (`PUT /v1/activity/snoozes`), while the snooze lasts; null when it isn’t snoozed. A snoozed row is not counted in `needs_you_count`; a client lists it apart and brings it back at that time, unread unless opened since. Always null in `made_by_you`.',
  })
  snoozed_until: string | null;

  @ApiProperty({
    type: ChatMessageDto,
    description:
      'The poll’s chat message, as `GET /v1/channels/{id}/messages` serves it, for chat’s own poll card. Its votes are read from `chat_message_actions`, as chat reads them.',
  })
  message: ActivityPoll['message'];
}

export class ActivityCardDto implements ActivityCard {
  @ApiProperty({
    enum: ['signup', 'headcount', 'form'],
    description:
      '`signup` for a sign-up sheet of slots, `headcount` for a Going / Can’t make it sign-up, `form` for a form card. Its read is recorded as `signup` for the first two and `form` for a form.',
  })
  kind: ActivityCard['kind'];

  @ApiProperty({
    format: 'uuid',
    description:
      'The chat message that is the card. A client opens it in chat, where it is answered.',
  })
  message_id: string;

  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    description:
      'The channel’s name. A direct message’s is server-generated, so label those from `channel_type`.',
  })
  channel_name: string;

  @ApiProperty({ enum: ACTIVITY_CHANNEL_TYPES })
  channel_type: ChannelType;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sender_id: string | null;

  @ApiProperty()
  title: string;

  @ApiProperty({
    description:
      'How many slots a sign-up sheet has, or questions a form asks; 2 for a headcount.',
  })
  item_count: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When it stops taking answers. Null for a card with no end time.',
  })
  closes_at: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    description:
      'Whether the caller hasn’t opened it from Activity since it was posted (`POST /v1/activity/reads`). Always false while `unread_since` is null.',
  })
  unread: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until when the caller snoozed it (`PUT /v1/activity/snoozes`), while the snooze lasts; null when it isn’t snoozed. A snoozed row is not counted in `needs_you_count`; a client lists it apart and brings it back at that time, unread unless opened since. Always null in `made_by_you`.',
  })
  snoozed_until: string | null;
}

export class ActivityEventDto implements ActivityEvent {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The chapter’s event type it was made as (`GET /v1/event-types`), or null. Clients draw the row in that type’s hue.',
  })
  event_type_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  location: string | null;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ format: 'date-time' })
  end_time: string;

  @ApiProperty({
    enum: EVENT_TIMINGS,
    description:
      'The event’s shape: `timed`, `all_day` or `time_tbd`. A dated event is drawn by `start_date` and `end_date`, never by the midnights in `start_time` and `end_time`.',
  })
  timing: ActivityEvent['timing'];

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'A dated event’s first day, `YYYY-MM-DD`, with no zone. Null for a timed event.',
  })
  start_date: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'A dated event’s last day, inclusive, `YYYY-MM-DD`. Null for a timed event.',
  })
  end_date: string | null;

  @ApiProperty({ description: 'Whether the event might not happen.' })
  is_tentative: boolean;

  @ApiProperty({
    description:
      'Whether the event is on the calendar only: nobody checks in, earns points or is marked absent.',
  })
  calendar_only: boolean;

  @ApiProperty({
    enum: ACTIVITY_EVENT_ATTENDANCE,
    description:
      'What the event asks of the caller, not the event’s default: read with `eventAttendanceFor` in `@repo/validation`.',
  })
  attendance: ActivityEvent['attendance'];

  @ApiProperty()
  point_value: number;

  @ApiProperty()
  check_in_opens_minutes: number;

  @ApiProperty({
    description:
      'Whether the caller can check in right now: the window is open and check-in would not refuse them.',
  })
  check_in_open: boolean;

  @ApiProperty({
    description:
      'Whether checking in needs the caller’s location: the event has a check-in zone. A surface that can’t supply one says to use the phone app instead of offering a check-in the server refuses.',
  })
  check_in_needs_location: boolean;

  @ApiProperty({
    description:
      'Whether checking in needs the code on an officer’s check-in screen: one has shown it and check-in is still open. A surface that can’t scan says to point the phone’s camera at the code instead of offering a check-in the server refuses. Read only while check-in is open; false otherwise.',
  })
  check_in_needs_code: boolean;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'Whether the caller has an attendance row for it. Read only while check-in is open; null otherwise, and when that read failed.',
  })
  checked_in: boolean | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the caller checked in, read with `checked_in`. Null when they have not, when it was not read, and when the attendance row has no time.',
  })
  checked_in_at: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Who made it. Null for an event made before makers were recorded (2026-11-11).',
  })
  created_by: string | null;

  @ApiProperty({
    type: ActivityProgressDto,
    nullable: true,
    description:
      'In `made_by_you`, once check-in has opened: how many of the other members the event invites, and who can check in, have checked in (#4792). Excused members are left out. Null before check-in opens, everywhere else, when it invites nobody else who can check in, and when the count could not be read.',
  })
  progress: ActivityProgressDto | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    description:
      'Whether the caller hasn’t opened it from Activity since it was made (`POST /v1/activity/reads`). Always false while `unread_since` is null, in `made_by_you`, and for an event the caller made.',
  })
  unread: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until when the caller snoozed it (`PUT /v1/activity/snoozes`), while the snooze lasts; null when it isn’t snoozed. A snoozed row is not counted in `needs_you_count`; a client lists it apart and brings it back at that time, unread unless opened since. Always null in `made_by_you`.',
  })
  snoozed_until: string | null;
}

export class ActivityLinkDto implements ActivityLink {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'The link as posted. Opens outside Frapp.' })
  url: string;

  @ApiProperty({
    description: 'The link’s host, lower-cased and without `www.`.',
    example: 'docs.google.com',
  })
  host: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The linked page’s own name (a form’s or sheet’s title), read in the background after the link was posted. Null when the page had none worth showing (a private file’s sign-in page, or a page that names only the product) or has not been read yet: title the row by its kind instead.',
    example: '5K volunteer shifts',
  })
  title: string | null;

  @ApiProperty({
    format: 'uuid',
    description: 'The chat message it was posted in, for “Open in chat”.',
  })
  message_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Set when the message is a thread reply, which the channel’s timeline doesn’t show: “Open in chat” opens this thread.',
  })
  thread_root_id: string | null;

  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    description:
      'The channel’s name. A direct message’s is server-generated, so label those from `channel_type`.',
  })
  channel_name: string;

  @ApiProperty({ enum: ACTIVITY_CHANNEL_TYPES })
  channel_type: ChannelType;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null for an imported author with no Frapp account.',
  })
  posted_by: string | null;

  @ApiProperty({
    description: 'Empty when the poster cannot be resolved.',
  })
  posted_by_name: string;

  @ApiProperty({ format: 'date-time' })
  posted_at: string;

  @ApiProperty({
    description:
      'Whether the caller hasn’t opened it from Activity since it was posted (`POST /v1/activity/reads`). Always false while `unread_since` is null.',
  })
  unread: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until when the caller snoozed it (`PUT /v1/activity/snoozes`), while the snooze lasts; null when it isn’t snoozed. A snoozed row is not counted in `needs_you_count`; a client lists it apart and brings it back at that time, unread unless opened since. Always null in `made_by_you`.',
  })
  snoozed_until: string | null;
}

/**
 * A reminder the caller set on a chat message (#4957), on their Activity
 * page. Private to them.
 */
export class ActivityReminderDto implements ActivityReminder {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The message it is about: opening the row opens chat at this message, and `PUT`/`DELETE /v1/reminders/messages/{message_id}` snooze and clear it.',
  })
  message_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Set when the message is a thread reply, which the channel’s timeline doesn’t show: opening the row opens this thread.',
  })
  thread_root_id: string | null;

  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The channel’s name; null when the caller can no longer read the channel. A direct message’s is server-generated, so label those from `channel_type`.',
  })
  channel_name: string | null;

  @ApiProperty({
    enum: ACTIVITY_CHANNEL_TYPES,
    nullable: true,
    description: 'Null when the caller can no longer read the channel.',
  })
  channel_type: ChannelType | null;

  @ApiProperty({
    description:
      'Who wrote the message. Empty when they can’t be named: unresolved, blocked by the caller, or in a channel the caller can no longer read.',
  })
  author_name: string;

  @ApiProperty({
    description:
      'What the message says, cut as a push quotes it. The blocked-member tombstone for a member the caller blocked, `[message deleted]` for a deleted message, and an unavailable line when the caller can no longer read the channel.',
  })
  preview: string;

  @ApiProperty({ format: 'date-time' })
  message_created_at: string;

  @ApiProperty({
    description:
      'False when the caller can no longer read the channel: the row can’t be opened, only cleared.',
  })
  message_available: boolean;

  @ApiProperty({ format: 'date-time' })
  remind_at: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the reminder’s push went out; null while it is still waiting.',
  })
  fired_at: string | null;

  @ApiProperty({
    description:
      'Whether `remind_at` has passed. A due reminder waits on the caller and is counted in `needs_you_count` until they clear it.',
  })
  due: boolean;
}

/**
 * A meeting that ended in the last 30 days with no minutes (#5949): the
 * Write minutes row on the caller's To do.
 */
export class ActivityMinutesToWriteDto implements ActivityMinutesToWrite {
  @ApiProperty({
    format: 'uuid',
    description:
      'The meeting’s event: `POST /v1/meetings` with it starts the minutes, and `PUT /v1/events/{id}/no-minutes` marks it as having none.',
  })
  event_id: string;

  @ApiProperty({ description: 'The event’s name.' })
  name: string;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ format: 'date-time' })
  end_time: string;
}

/** Minutes the caller started and hasn't posted (#5949). */
export class ActivityMinutesDraftDto implements ActivityMinutesDraft {
  @ApiProperty({ format: 'uuid' })
  meeting_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Null for minutes started with no meeting, until one is linked.',
  })
  event_id: string | null;

  @ApiProperty({ description: 'The meeting’s name, as the minutes hold it.' })
  name: string;

  @ApiProperty({ format: 'date-time' })
  event_start_time: string;

  @ApiProperty({
    description:
      'Whether anything is in them yet: a written section, someone’s notes, or a recording. Without, they read "Not started".',
  })
  started: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Who is recording them on their phone right now, else null.',
  })
  recording_by: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The name of whoever is recording, when it isn’t the caller; else null.',
  })
  recording_by_name: string | null;
}

/**
 * Another officer's unposted minutes the caller takes notes on (#4935,
 * #5949): one they were added to, or joined by writing.
 */
export class ActivityNoteTakingDto implements ActivityNoteTaking {
  @ApiProperty({
    format: 'uuid',
    description: 'Their notes are `GET /v1/meetings/{id}/notes`.',
  })
  meeting_id: string;

  @ApiProperty({ format: 'uuid' })
  event_id: string;

  @ApiProperty({ description: 'The meeting’s name, as the minutes hold it.' })
  name: string;

  @ApiProperty({ format: 'date-time' })
  event_start_time: string;

  @ApiProperty({ description: 'Who is writing the minutes.' })
  author_name: string;

  @ApiProperty({ description: 'The caller has notes on it already.' })
  joined: boolean;

  @ApiProperty({ description: 'The author or an editor added the caller.' })
  added: boolean;
}

/** Minutes waiting on the caller (#5949), while the chapter has Meetings on. */
export class ActivityMinutesDto implements ActivityMinutes {
  @ApiProperty({
    type: [ActivityMinutesToWriteDto],
    description:
      'For a holder of `meetings:record`: events the caller can see that ended in the last 30 days, whose name reads as a meeting, with no minutes by anyone (a draft the caller can’t read included) and not marked "No minutes". Newest first, at most 25. Counted in `needs_you_count`.',
  })
  to_write: ActivityMinutesToWriteDto[];

  @ApiProperty({
    type: [ActivityMinutesDraftDto],
    description:
      'The caller’s own unposted minutes they may still read, newest meeting first, at most 25. Counted in `needs_you_count`.',
  })
  drafts: ActivityMinutesDraftDto[];

  @ApiProperty({
    type: [ActivityNoteTakingDto],
    description:
      'Other officers’ unposted minutes the caller takes notes on, added or joined, newest meeting first, at most 25. Empty on a server with AI off. Those with `joined` false are counted in `needs_you_count`.',
  })
  taking_notes: ActivityNoteTakingDto[];
}

/** `PUT /v1/reminders/messages/{messageId}`. */
export class SetChatReminderDto {
  @ApiProperty({
    format: 'date-time',
    description:
      'When to remind the caller: from now (a couple of minutes’ grace for clock drift) to 365 days ahead. Setting a reminder again moves it, and one already sent fires again at the new time.',
  })
  @IsISO8601({ strict: true })
  remind_at: string;
}

/** The caller’s reminder after `PUT /v1/reminders/messages/{messageId}`. */
export class ChatReminderRefDto implements ChatMessageReminderRef {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  message_id: string;

  @ApiProperty({ format: 'date-time' })
  remind_at: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Always null after a set: a new time is a new reminder.',
  })
  fired_at: string | null;
}

/**
 * A row of `GET /v1/activity/links` (#5809): a sign-up link in one channel's
 * own Links list, with the caller's Done or Hide on it.
 */
export class ChannelLinkDto extends ActivityLinkDto implements ChannelLink {
  @ApiProperty({
    type: String,
    enum: CHAT_LINK_MEMBER_STATES,
    nullable: true,
    description:
      'The caller’s Done or Hide on it (`PUT /v1/activity/links/{id}/state`); null when they marked neither. Such a link is still listed here, marked, though it has left their Activity.',
  })
  state: ChatLinkMemberStateValue | null;
}

/** `GET /v1/activity/links`. */
export class ChannelLinksQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel whose links to list.',
  })
  @IsUUID()
  channel_id: string;
}

/** `PUT /v1/activity/links/{id}/state`. */
export class SetActivityLinkStateDto {
  @ApiProperty({
    enum: CHAT_LINK_MEMBER_STATES,
    description:
      '`done`: the caller filled it in. `hidden`: not chapter business for them. Either takes it off their own list only.',
  })
  @IsIn(CHAT_LINK_MEMBER_STATES)
  state: ChatLinkMemberStateValue;
}

/** One item in `POST /v1/activity/reads`. */
export class ActivityItemRefDto implements ActivityItemRef {
  @ApiProperty({
    enum: ACTIVITY_ITEM_KINDS,
    description:
      'Which module’s id `item_id` is. `task` for a row in `tasks` or `task_confirmations`, `hours_entry` for `hours_approvals`, `poll` for a poll (its `message_id`), `event` for `coming_up`, `link` for `links`, `signup` for a sign-up or headcount card and `form` for a form card in `cards` (its `message_id`).',
  })
  @IsIn(ACTIVITY_ITEM_KINDS)
  kind: ActivityItemKind;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  item_id: string;
}

/** `PUT /v1/activity/snoozes`. */
export class SnoozeActivityItemDto extends ActivityItemRefDto {
  @ApiProperty({
    format: 'date-time',
    description:
      'When the row comes back. In the future and at most 90 days away.',
  })
  @IsISO8601({ strict: true })
  until: string;
}

/** `POST /v1/activity/reads`. */
export class MarkActivityReadDto {
  @ApiProperty({
    type: [ActivityItemRefDto],
    minItems: 1,
    maxItems: ACTIVITY_READ_BATCH_LIMIT,
    description: `The items the caller opened. At most ${ACTIVITY_READ_BATCH_LIMIT}.`,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ACTIVITY_READ_BATCH_LIMIT)
  @ValidateNested({ each: true })
  @Type(() => ActivityItemRefDto)
  items: ActivityItemRefDto[];
}

/** A request for more time the caller can decide (#6096). */
export class ActivityTaskExtensionDto implements ActivityTaskExtension {
  @ApiProperty({ format: 'uuid', description: 'The request’s id.' })
  id: string;

  @ApiProperty({ type: () => ActivityTaskDto })
  task: ActivityTaskDto;

  @ApiProperty({
    description: 'Empty when the member cannot be resolved (they have left).',
  })
  requester_name: string;

  @ApiProperty()
  reason: string;

  @ApiProperty({ format: 'date' })
  from_due_date: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  from_due_at: string | null;

  @ApiProperty({ format: 'date' })
  to_due_date: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  to_due_at: string | null;

  @ApiProperty({
    enum: TASK_EXTENSION_NEEDS_OFFICER,
    nullable: true,
    description:
      'Why it waits on an officer: more than a day, a second request on the task, a repeating task extended on its previous copy too, a reason AI judged invalid, or AI off or failing.',
  })
  needs_officer: TaskExtensionNeedsOfficer | null;

  @ApiProperty({
    enum: ['valid', 'invalid'],
    nullable: true,
    description: 'What AI made of the reason, when it was asked.',
  })
  ai_verdict: TaskExtensionAiVerdict | null;

  @ApiProperty({ type: String, nullable: true })
  ai_note: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class ActivityNeedsYouDto {
  @ApiProperty({
    type: [ActivityTaskDto],
    description: 'Open tasks assigned to the caller, soonest due first.',
  })
  tasks: ActivityTaskDto[];

  @ApiProperty({
    type: [ActivityTaskDto],
    description:
      'Finished tasks the caller can confirm (`tasks:manage`, never their own), longest waiting first.',
  })
  task_confirmations: ActivityTaskDto[];

  @ApiProperty({
    type: [ActivityTaskExtensionDto],
    description:
      'Requests for more time the caller can decide (#6096: `tasks:manage`, never their own), oldest first. Counted in `needs_you_count`; not snoozable.',
  })
  task_extensions: ActivityTaskExtensionDto[];

  @ApiProperty({
    type: [ActivityHoursEntryDto],
    description:
      'Pending service entries the caller can approve (`service:approve`, never their own), oldest first.',
  })
  hours_approvals: ActivityHoursEntryDto[];

  @ApiProperty({
    type: [ActivityPollDto],
    description:
      'Open polls from other members, in channels the caller can read, that the caller hasn’t voted on. Soonest closing first.',
  })
  polls: ActivityPollDto[];

  @ApiProperty({
    type: [ActivityCardDto],
    description:
      'Open sign-up sheets, headcounts and forms from other members, in channels the caller can read, that the caller hasn’t answered: no slot held on a sheet, neither answer on a headcount, no saved form response. Soonest closing first, then newest; one with no end time last.',
  })
  cards: ActivityCardDto[];
}

export class ActivityMadeByYouDto {
  @ApiProperty({
    type: [ActivityPollDto],
    description:
      'Poll cards the caller posted, newest first: up to 25 open and the 25 most recently posted closed ones, so closed polls never push an open one out of the read. A current client lists the open ones and finds the closed in `GET /v1/activity/archive` (#5127); the closed ones are served for phone builds from before it, which draw them as Archived polls (#4258).',
  })
  polls: ActivityPollDto[];

  @ApiProperty({
    type: [ActivityTaskDto],
    description:
      'Tasks the caller assigned, newest first, at most 25, each copy of a task for everyone its own row. A current client reads `task_items` instead, where a task for everyone is one row; this list is served unchanged for builds from before it, which list those not yet confirmed and find a confirmed one in `GET /v1/activity/archive` (#5127). Empty unless the caller still holds `tasks:manage`.',
  })
  tasks: ActivityTaskDto[];

  @ApiProperty({
    type: 'array',
    items: {
      oneOf: [
        { $ref: getSchemaPath(ActivityTaskItemTaskDto) },
        { $ref: getSchemaPath(ActivityTaskItemGroupDto) },
      ],
      discriminator: {
        propertyName: 'kind',
        mapping: {
          task: getSchemaPath(ActivityTaskItemTaskDto),
          group: getSchemaPath(ActivityTaskItemGroupDto),
        },
      },
    },
    description:
      'What the caller assigned that isn’t finished, newest first, at most 25, a task for everyone counted once (#5492): `kind: task`, a one-person task for someone else not yet confirmed (one the caller gave themselves is in `needs_you.tasks`, #6253); `kind: group`, a task for everyone with a copy not yet confirmed, as one row. A confirmed one is in `GET /v1/activity/archive`. Empty unless the caller still holds `tasks:manage`.',
  })
  task_items: ActivityTaskItem[];

  @ApiProperty({
    description:
      'How many things `task_items` would hold without its cap of 25. A client shows this as the count rather than counting rows (#6253). 0 unless the caller still holds `tasks:manage`.',
  })
  task_items_total: number;

  @ApiProperty({
    type: [ActivityEventDto],
    description:
      'Events the caller made that invite them and whose check-in has not closed, soonest first; a recurring series is one row, its next meeting. Events made before creators were recorded (#3897) are never here.',
  })
  events: ActivityEventDto[];
}

export class ActivityWeekCountDto implements ActivityWeekCount {
  @ApiProperty({ description: 'How many the caller has done this week.' })
  done: number;

  @ApiProperty({
    description: '`done` plus what is still open; never less than `done`.',
  })
  total: number;
}

export class ActivityWeekDto implements ActivityWeek {
  @ApiProperty({
    format: 'date-time',
    description:
      'Where the week begins: the `week_start` the client named, or last Sunday at midnight UTC when it named none or one out of range.',
  })
  start: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Seven days after `start`.',
  })
  end: string;

  @ApiProperty({
    type: ActivityWeekCountDto,
    nullable: true,
    description:
      'Events that start this week and invite the caller. Done: marked present or late. Still open: a required event not attended (ahead or missed), and an optional one whose check-in has not closed. An excused event, and an optional one the caller skipped, is left out. Null when Events is off or couldn’t be read.',
  })
  events: ActivityWeekCountDto | null;

  @ApiProperty({
    type: ActivityWeekCountDto,
    nullable: true,
    description:
      'The caller’s own tasks. Done: marked done since the week began, confirmed or not. Still open: not done and due before the week ends, overdue ones included. Null when Tasks is off or couldn’t be read.',
  })
  tasks: ActivityWeekCountDto | null;

  @ApiProperty({
    type: ActivityWeekCountDto,
    nullable: true,
    description:
      'Other members’ polls the caller can read. Done: first voted on since the week began. Still open: every `needs_you.polls` row, counted before its cap. Null when Polls is off or couldn’t be read.',
  })
  polls: ActivityWeekCountDto | null;

  @ApiProperty({
    type: ActivityWeekCountDto,
    nullable: true,
    description:
      'Other members’ sign-up sheets, headcounts and forms. Done: first answered since the week began. Still open: every `needs_you.cards` row, counted before its cap. Null when the read failed.',
  })
  cards: ActivityWeekCountDto | null;

  @ApiProperty({
    enum: ACTIVITY_WEEK_PARTS,
    isArray: true,
    description:
      'Parts that could not be read this time. Each is served null, as a part whose module is off is; this list tells the two apart.',
  })
  unavailable: ActivityWeekPart[];
}

export class ActivityDto implements ActivityView {
  @ApiProperty({ type: ActivityNeedsYouDto })
  needs_you: ActivityNeedsYouDto;

  @ApiProperty({
    type: [ActivityEventDto],
    description:
      'Events that invite the caller and start within 14 days, or whose check-in is still open, soonest first. At most 10.',
  })
  coming_up: ActivityEventDto[];

  @ApiProperty({
    type: [ActivityLinkDto],
    description:
      'Sign-up links (forms, sheets, booking pages) posted in the last 30 days in channels the caller can read and an officer has not left out of Activity. Never the caller’s own, a blocked member’s, one an officer removed, or one the caller marked Done or Hidden. Newest first, at most 25. Not counted in `needs_you_count`.',
  })
  links: ActivityLinkDto[];

  @ApiProperty({
    type: [ActivityReminderDto],
    description:
      'Reminders the caller set on chat messages (#4957): those due that they haven’t cleared, newest first, then those still waiting, soonest first; at most 50 of each. Private to the caller. Due ones are counted in `needs_you_count` (so at most 50).',
  })
  reminders: ActivityReminderDto[];

  @ApiProperty({
    type: ActivityMinutesDto,
    description:
      'Minutes waiting on the caller (#5949): meetings to write minutes for, their own drafts, and drafts they take notes on. Empty lists while the chapter has Meetings off. No `unread` or `snoozed_until`: these rows have neither.',
  })
  minutes: ActivityMinutesDto;

  @ApiProperty({ type: ActivityMadeByYouDto })
  made_by_you: ActivityMadeByYouDto;

  @ApiProperty({
    description:
      'How many things wait on the caller: every `needs_you` row, counted before the 25-row cap on each list, plus events the caller can check in to now and hasn’t, plus due `reminders`, plus every `minutes.to_write` and `minutes.drafts` row and each `minutes.taking_notes` row not yet `joined`, less what the caller snoozed (`snoozed_until`).',
  })
  needs_you_count: number;

  @ApiProperty({
    enum: ACTIVITY_SECTIONS,
    isArray: true,
    description:
      'Sections that could not be read this time. Each is served empty; the others are unaffected.',
  })
  unavailable: ActivitySection[];

  @ApiProperty({
    type: ActivityWeekDto,
    description:
      'How the caller’s week is going, for the ring at the top of the page (`spec/behavior/activity.md` § Week): what they finished since the week began and what is still theirs to do in it, by kind. Their own things only; what waits on their review is not counted.',
  })
  week: ActivityWeekDto;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the caller’s unread dots began in this chapter. Null until a client that draws dots calls `PUT /v1/activity/unread-since`, and every `unread` is false until then. Nothing that appeared before it is unread. Also served null, with every row read, when the caller’s unread state couldn’t be loaded.',
  })
  unread_since: string | null;
}

/** The query of both Activity reads: where the caller's week begins. */
export class ActivityWeekQueryDto {
  @ApiProperty({
    required: false,
    format: 'date-time',
    description:
      'Where the caller’s week begins, in their own time zone (Sunday at midnight). Between eight days ago and a day from now: outside that, the recap answers 400 and `GET /v1/activity` counts the default week. Omitted: last Sunday at midnight UTC.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  week_start?: string;
}

/** `GET /v1/activity/standing`'s query, which the read no longer uses. */
export class StandingQueryDto {
  @ApiProperty({
    required: false,
    format: 'date-time',
    deprecated: true,
    description:
      'Ignored: the week is worked out from `X-Time-Zone`. Still accepted from builds that send it.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  week_start?: string;
}

/**
 * `GET /v1/activity`'s query: the week, and whether the client draws the
 * Minutes run (#5949). A build from before it gets no `minutes` rows and no
 * count of them, so its badge never counts a row it can't show.
 */
export class ActivityQueryDto extends ActivityWeekQueryDto {
  @ApiProperty({
    required: false,
    enum: ['true'],
    description:
      '`true` asks for the Minutes run (`minutes`) and counts it in `needs_you_count`. Omitted, `minutes` is served empty and not counted, for builds from before it (#5949).',
  })
  @IsOptional()
  @IsIn(['true'])
  minutes?: 'true';

  @ApiProperty({
    required: false,
    enum: ['true'],
    description:
      '`true` asks for the requests for more time (`needs_you.task_extensions`) and counts them in `needs_you_count`. Omitted, they are served empty and not counted, for builds from before them (#6096).',
  })
  @IsOptional()
  @IsIn(['true'])
  extensions?: 'true';
}

/**
 * The recap's week, named by the client's clock (#4983). Only `week_start`
 * is the standing's; the two below let the client say where its last week
 * began and on which day, which the server can't work out across a clock
 * change or east of UTC+12.
 */
export class ActivityRecapQueryDto extends ActivityWeekQueryDto {
  @ApiProperty({
    required: false,
    format: 'date-time',
    description:
      'Where the caller’s last week began, in their own time zone (the Sunday before `week_start`, at midnight). Used when it is within three hours of seven days before `week_start` (a clock change moves it by an hour); otherwise, or omitted, seven days before `week_start`.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  last_week_start?: string;

  @ApiProperty({
    required: false,
    example: '2026-11-08',
    description:
      'The calendar date of the last week’s first day in the caller’s time zone, for service entries, which are dated by day. Used when it is within a day of the day the server works out; otherwise, or omitted, the server’s day.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  first_day?: string;
}

export class StandingPointsDto implements StandingPoints {
  @ApiProperty({ description: 'Points earned this semester.' })
  total: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Place on this semester’s board, equal totals sharing a place. Null when the caller is not on the board.',
  })
  rank: number | null;

  @ApiProperty({
    description:
      'How many members share that place, the caller included: 1 when they hold it alone, 0 when they are not on the board (#5579).',
  })
  tied: number;

  @ApiProperty({ description: 'How many members the board ranks.' })
  ranked: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The caller’s points goal this semester (#1062), or null when the chapter sets none for them.',
  })
  goal: number | null;
}

export class StandingRequiredEventsDto implements StandingRequiredEvents {
  @ApiProperty({
    description:
      'Required events since the semester began (or the caller joined), excused ones left out. An event counts once its check-in closes, or as soon as the caller checks in.',
  })
  required: number;

  @ApiProperty({ description: 'Of `required`, those marked present or late.' })
  attended: number;

  @ApiProperty({ description: 'Required events the caller was excused from.' })
  excused: number;
}

export class RequiredEventDto implements RequiredEventOfMember {
  @ApiProperty({ type: () => EventResponseDto })
  event: EventResponseDto;

  @ApiProperty({
    type: String,
    enum: ['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'],
    nullable: true,
    description:
      'How the event went for the caller. Present, late and excused stand as soon as they are written. `ABSENT` is a miss: check-in has closed and they were not marked present, late or excused. Null while the event is not held against them yet: it has not happened, its check-in is still open, or their excuse is still pending (`excuse_pending`).',
  })
  status: RequiredEventMark;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Who set the mark, when a person did: an officer marking by hand, or whoever decided the caller’s excuse. Null for the caller’s own check-in, for the absence sweep, and while `status` is null.',
  })
  marked_by: string | null;

  @ApiProperty({
    description:
      'Whether the caller asked to be excused and nobody has decided yet. While true and nothing says they came, `status` is null even after check-in closes: it is not a miss until the excuse is decided.',
  })
  excuse_pending: boolean;
}

export class StandingServiceDto implements StandingService {
  @ApiProperty({ description: 'Approved service minutes this semester.' })
  approved_minutes: number;

  @ApiProperty({ description: 'Service minutes waiting for approval.' })
  pending_minutes: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The caller’s service goal this semester in minutes (#1062), or null for none.',
  })
  goal_minutes: number | null;
}

export class StandingStudyDto implements StandingStudy {
  @ApiProperty({
    description:
      'Study minutes that count this week, Sunday to Saturday where the caller is.',
  })
  minutes: number;

  @ApiProperty({ format: 'date-time' })
  week_start: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'What the caller owes every week in minutes, or null. `owed` also says what is owed once.',
  })
  goal_minutes: number | null;

  @ApiProperty({ description: 'Study minutes that count this semester.' })
  semester_minutes: number;

  @ApiProperty({
    type: StudyOwedDto,
    nullable: true,
    description: 'What the caller owes now (#8758), or null for nothing.',
  })
  owed: StudyOwedDto | null;
}

export class ActivityStandingDto implements ActivityStanding {
  @ApiProperty({
    type: StandingPointsDto,
    nullable: true,
    description: 'Null when Points is off or couldn’t be read.',
  })
  points: StandingPointsDto | null;

  @ApiProperty({
    type: StandingRequiredEventsDto,
    nullable: true,
    description: 'Null when Events is off or couldn’t be read.',
  })
  required_events: StandingRequiredEventsDto | null;

  @ApiProperty({
    type: StandingServiceDto,
    nullable: true,
    description: 'Null when Hours is off or couldn’t be read.',
  })
  service: StandingServiceDto | null;

  @ApiProperty({
    type: StandingStudyDto,
    nullable: true,
    description: 'Null when Hours is off or couldn’t be read.',
  })
  study: StandingStudyDto | null;

  @ApiProperty({
    enum: STANDING_SECTIONS,
    isArray: true,
    description:
      'Parts that could not be read this time. Each is served null; the others are unaffected.',
  })
  unavailable: StandingSection[];
}

export class ActivityRecapDto implements ActivityRecap {
  @ApiProperty({
    format: 'date-time',
    description:
      'Where last week began: seven days before the `week_start` sent (the start of the caller’s current week).',
  })
  start: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Where last week ended: the `week_start` sent.',
  })
  end: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Events that started last week, among those the caller can see, where they were marked present or late. Null when Events is off or couldn’t be read.',
  })
  events_attended: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The caller’s own tasks they marked done last week, confirmed or not; one sent back since is not counted. Null when Tasks is off or couldn’t be read.',
  })
  tasks_done: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Points awarded to the caller last week less points taken, from the ledger. Null when Points is off or couldn’t be read.',
  })
  points: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Service minutes the caller logged for last week’s days, approved or waiting. Null when Hours is off or couldn’t be read.',
  })
  service_minutes: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Minutes from the caller’s study sessions that started last week and have ended. Null when Hours is off or couldn’t be read.',
  })
  study_minutes: number | null;

  @ApiProperty({
    enum: RECAP_PARTS,
    isArray: true,
    description:
      'Parts that could not be read this time. Each is served null; the others are unaffected.',
  })
  unavailable: RecapPart[];
}

export class ActivityNowDto implements ActivityNow {
  @ApiProperty({
    type: [ActivityEventDto],
    description:
      'Events on right now (from when check-in opens until the end, whether or not the caller checked in) that are the caller’s to see as on: invited and required of them, checked in to, or made by them, and every event on for a holder of `events:update`; never one the caller is excused from. `checked_in` and `checked_in_at` come from their attendance row: present or late counts as checked in. The one they checked in to first, then the latest start, at most 5. Empty while the chapter has Events off.',
  })
  events: ActivityEventDto[];
}

export class NeedsYouBillingDto implements NeedsYouBilling {
  @ApiProperty({
    enum: NEEDS_YOU_BILLING_KINDS,
    description:
      '`free_ending`: the free days are ending with no card. `free_ended`: they ended. `card_failed`: a charge was declined. `plan_ending`: the plan was canceled and is about to end.',
  })
  kind: NeedsYouBillingKind;

  @ApiProperty({
    format: 'date',
    description:
      'The last free or paid day; for `free_ended` and `card_failed`, the day the chapter goes chat only.',
  })
  on: string;
}

export class NeedsYouAskDto implements NeedsYouAsk {
  @ApiProperty({
    enum: ['poll', 'signup', 'headcount', 'form'],
    description:
      '`signup` for a sign-up sheet of slots, `headcount` for a Going / Can’t make it sign-up. Hidden as `poll`, `signup` (the two sign-ups) or `form` on `PUT /v1/activity/snoozes`.',
  })
  kind: NeedsYouAsk['kind'];

  @ApiProperty({
    format: 'uuid',
    description: 'The chat message that is the card, where it is answered.',
  })
  message_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Set when the card is a thread reply, which the channel’s timeline doesn’t show: opening the row opens this thread.',
  })
  thread_root_id: string | null;

  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    description:
      'The channel’s name. A direct message’s is server-generated, so label those from `channel_type`.',
  })
  channel_name: string;

  @ApiProperty({ enum: ACTIVITY_CHANNEL_TYPES })
  channel_type: ChannelType;

  @ApiProperty({ description: 'The poll’s question, or the card’s title.' })
  title: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When it stops taking answers. Null for a card with no end time.',
  })
  closes_at: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class NeedsYouCouncilInviteDto implements CouncilInvite {
  @ApiProperty({
    format: 'uuid',
    description:
      'The link `PATCH /v1/chapter/affiliations/councils/{linkId}` answers.',
  })
  link_id: string;

  @ApiProperty()
  council_name: string;

  @ApiProperty({
    description:
      'Whether the council would see who fills out the chapter’s interest form, its bids given and who joins: it runs recruitment, and the chapter has a form.',
  })
  recruits: boolean;

  @ApiProperty({ type: CouncilAskerDto, nullable: true })
  asked_by: CouncilAskerDto | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class NeedsYouCouncilRequestDto implements CouncilRequest {
  @ApiProperty({
    format: 'uuid',
    description: 'The link `PATCH /v1/council/chapters/{linkId}` answers.',
  })
  link_id: string;

  @ApiProperty()
  chapter_name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What its mark shows; null for its initials.',
  })
  mark_text: string | null;

  @ApiProperty({ description: "The chapter's own color, `#RRGGBB`." })
  color: string;

  @ApiProperty({ type: CouncilAskerDto, nullable: true })
  asked_by: CouncilAskerDto | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class NeedsYouCouncilJobsDto implements NeedsYouCouncilJobs {
  @ApiProperty()
  council_name: string;

  @ApiProperty({ description: 'How many jobs have no answer.' })
  left: number;
}

export class NeedsYouBidVoteDto implements RushBidVoteWaiting {
  @ApiProperty({ format: 'uuid' })
  vote_id: string;

  @ApiProperty({ enum: RUSH_BID_VOTE_START_MODES })
  mode: RushBidVoteStartMode;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When a day vote closes. Null for a vote in the room.',
  })
  closes_at: string | null;

  @ApiProperty({
    description:
      'How many names are open that the caller may answer and hasn’t: 1 or more.',
  })
  left: number;
}

export class NeedsYouDto implements NeedsYou {
  @ApiProperty({
    type: [NeedsYouAskDto],
    description:
      'The chat cards waiting on the caller’s answer, soonest to close first and those with no closing time last, at most 25.',
  })
  asks: NeedsYouAskDto[];

  @ApiProperty({
    type: [NeedsYouCouncilInviteDto],
    description:
      'Councils that invited this chapter and wait on its answer, newest first. Only for a caller with `chapter-config:manage`; empty for everyone else, and while the council is pending approval.',
  })
  council_invites: NeedsYouCouncilInviteDto[];

  @ApiProperty({
    type: NeedsYouCouncilJobsDto,
    nullable: true,
    description:
      "The jobs the chapter's council looks for that no role is matched to, answered on `PUT /v1/chapter/council-officers`. Only for a caller with `chapter-config:manage` in an approved council's chapter; null otherwise, once all are answered, and when it could not be read.",
  })
  council_jobs: NeedsYouCouncilJobsDto | null;

  @ApiProperty({
    type: [NeedsYouCouncilRequestDto],
    description:
      'In a council: the chapters asking to join it, newest first. Only for a caller with `council:chapters_manage`; empty for everyone else.',
  })
  council_requests: NeedsYouCouncilRequestDto[];

  @ApiProperty({
    type: [ActivityReminderDto],
    description:
      'The caller’s message reminders: due ones newest first, then waiting ones soonest first.',
  })
  reminders: ActivityReminderDto[];

  @ApiProperty({
    type: NeedsYouBidVoteDto,
    nullable: true,
    description:
      'The running vote on bids while names in it wait on the caller’s answer. Null otherwise, with Recruitment off, for a council, and when it could not be read.',
  })
  bid_vote: NeedsYouBidVoteDto | null;

  @ApiProperty({
    type: NeedsYouBillingDto,
    nullable: true,
    description:
      "What the chapter's plan waits on an officer for, to whoever can see billing (`billing:view`). Null otherwise, and when it could not be read.",
  })
  billing: NeedsYouBillingDto | null;
}

/**
 * The sections `unavailable` could name on `GET /v1/activity/archive`. The
 * Archive was taken out (Paul, 2026-12-18); the list is kept as the retired
 * route's contract names it.
 */
const ARCHIVE_SECTIONS = ['events', 'tasks', 'polls'] as const;
type ArchiveSection = (typeof ARCHIVE_SECTIONS)[number];

/**
 * The shape `GET /v1/activity/archive` answered. Kept so the retired route
 * still matches the contract the shipped mobile builds were made against;
 * every list is now empty.
 */
export class ActivityArchiveDto {
  @ApiProperty({
    type: [ActivityEventDto],
    description:
      'Events that invited the caller whose check-in has closed (15 minutes after the end), ending in the last 30 days and starting after the caller joined, newest first, at most 25. Each meeting of a series is its own row. `checked_in` says whether the caller was marked present or late; `check_in_open` is always false.',
  })
  events: ActivityEventDto[];

  @ApiProperty({
    type: [ActivityTaskDto],
    description:
      'The caller’s own tasks marked done in the last 30 days, confirmed or still waiting on an officer, and, while the caller holds `tasks:manage`, the tasks they assigned that are confirmed. Most recently finished (confirmed or marked done) first, at most 25, from the 100 most recently made of each kind.',
  })
  tasks: ActivityTaskDto[];

  @ApiProperty({
    type: [ActivityPollDto],
    description:
      'Closed polls the caller posted, and closed polls from other members they voted in, from the chapter’s 100 newest poll cards and the caller’s own 100, in channels they can read. Most recently closed first, at most 25.',
  })
  polls: ActivityPollDto[];

  @ApiProperty({
    enum: ARCHIVE_SECTIONS,
    isArray: true,
    description:
      'Sections that could not be read this time. Each is served empty; the others are unaffected.',
  })
  unavailable: ArchiveSection[];
}
