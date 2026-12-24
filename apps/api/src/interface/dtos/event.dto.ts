import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsIn,
  Matches,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  IsNotEmpty,
} from 'class-validator';
import { ChatCardNoteDto, MentionPickDto } from './chat.dto';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CHECK_IN_GRACE_MINUTES,
  DEFAULT_CHECK_IN_OPENS_MINUTES,
  MAX_CHECK_IN_OPENS_MINUTES,
  POINTS_ADJUSTMENT_MAX,
  LEGACY_CHILD_COUNT,
  MAX_REPEAT_INTERVAL,
  MAX_REPEAT_RULE_LENGTH,
  MAX_SERIES_MEETINGS,
  EVENT_AGENDA_ITEM_MAX,
  EVENT_AGENDA_MAX,
  FRAPP_LINKS_MAX,
  FRAPP_LINK_TITLE_MAX,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  EVENT_NOTES_MAX_LENGTH,
  tooLongRefusal,
  type EventAgendaItem,
  type EventAgendaSection,
  type EventAgendaFromMessage,
  type EventAgendaTabledFrom,
  type EventAttachment,
  type EventAttendancePicks,
  EVENT_ATTENDANCE_STATUSES,
  type EventAttendanceStatus,
  EVENT_TIMINGS,
  type EventTiming,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  MAX_MENTION_PICKS,
} from '@repo/validation';
import { IsRepeatRule } from '../decorators/is-repeat-rule.decorator';
import type { Event } from '#domain/entities/event.entity';
import type { GeofenceCoordinate } from '#domain/entities/geofence.entity';
import { GeofenceCoordinateDto } from './geofence.dto';
import { FrappLinkDto } from './frapp-link.dto';
import type { AssertNever } from './drift-guard';
import {
  EVENT_ROLE_ID_MAX_LENGTH,
  EVENT_ROLE_IDS_MAX,
  EVENT_USER_IDS_MAX,
  INT4_MAX,
} from '#domain/constants/field-limits';

/**
 * Swagger/validation description shared by the create and update zone fields.
 */
const CHECK_IN_ZONE_DESCRIPTION =
  'Optional check-in geofence: polygon vertices a member must stand inside to check in. At least 3 points; the closing edge is implicit. Omit for an event with no geofence.';

/**
 * Swagger description shared by the create and update rule fields. The format
 * is owned by `packages/validation/src/recurrence.ts`.
 */
const RECURRENCE_RULE_DESCRIPTION =
  `Repeat rule. Either a legacy token (WEEKLY, BIWEEKLY, MONTHLY: a fixed run of ${LEGACY_CHILD_COUNT.WEEKLY}, ${LEGACY_CHILD_COUNT.BIWEEKLY} or ${LEGACY_CHILD_COUNT.MONTHLY} meetings after the first, still accepted from older phone builds) ` +
  'or an iCalendar RRULE subset such as `FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TH;COUNT=20;TZID=America/New_York`: ' +
  `FREQ DAILY|WEEKLY|MONTHLY, INTERVAL 1-${MAX_REPEAT_INTERVAL}, ` +
  'BYDAY (weekly: the days, required; monthly: the nth weekday such as 2TU or -1FR), BYMONTHDAY (monthly by date: 1-31, not with BYDAY), ' +
  `exactly one of COUNT (2-${MAX_SERIES_MEETINGS} meetings, the first included) or UNTIL (YYYYMMDD, inclusive), ` +
  'and TZID (the zone whose wall clock the series keeps).';

/**
 * Where a tabled agenda item came from (#5534). Set only by the API, when a
 * suggested tabled item is added; a save keeps the stored value by the
 * item's id and ignores what is sent, so a client may send the item back
 * as it read it.
 */
export class EventAgendaTabledFromDto implements EventAgendaTabledFrom {
  @ApiProperty({
    description: 'The posted minutes that first tabled this matter.',
  })
  @IsString()
  @MaxLength(64)
  meeting_id: string;

  @ApiProperty({ description: 'That meeting’s start (ISO 8601).' })
  @IsString()
  @MaxLength(64)
  start_time: string;

  @ApiProperty({
    minimum: 1,
    description: 'How many meetings have tabled it so far.',
  })
  @IsInt()
  @Min(1)
  @Max(99)
  times: number;
}

/**
 * The chat message an agenda item was added from (#7689). Read-only on the
 * item, like `added_by`: the API sets it on `POST /v1/events/:id/agenda-items`
 * and a save keeps the stored value for the same item id.
 */
export class EventAgendaFromMessageDto implements EventAgendaFromMessage {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  channel_id: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  message_id: string;
}

/** One agenda item (#4934, `spec/behavior/events.md` § Agenda and attachments). */
export class EventAgendaItemDto implements EventAgendaItem {
  @ApiProperty({
    maxLength: 64,
    description:
      "The client's id for the item, so it keeps its place while the list is reordered or checked off. Unique within the event.",
  })
  @IsString()
  @MaxLength(64)
  id: string;

  @ApiProperty({ maxLength: EVENT_AGENDA_ITEM_MAX })
  @IsString()
  @MaxLength(EVENT_AGENDA_ITEM_MAX)
  text: string;

  @ApiProperty({ description: 'Checked off during the meeting.' })
  @IsStrictBoolean()
  done: boolean;

  @ApiPropertyOptional({
    type: EventAgendaTabledFromDto,
    nullable: true,
    description:
      'Set on an item added from an earlier meeting’s Tabled list (#5534): the agenda shows "Tabled from {day}". Read-only: a save keeps the stored value for the same item id and ignores this field.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventAgendaTabledFromDto)
  tabled_from?: EventAgendaTabledFromDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 64,
    description:
      'Who put the item on the agenda, a user id (#7283): the agenda shows "Added by {name}". Read-only: the API stamps it on an item id it has not stored before, a save keeps the stored value for the same item id, and whatever is sent is ignored.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  added_by?: string | null;

  @ApiPropertyOptional({
    type: EventAgendaFromMessageDto,
    nullable: true,
    description:
      'The chat message the item was added from (#7689), which the agenda links back to. Read-only: set by `POST /v1/events/:id/agenda-items`, kept by the item id on a save, and whatever is sent is ignored.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventAgendaFromMessageDto)
  from_message?: EventAgendaFromMessageDto | null;

  @ApiPropertyOptional({
    description:
      'A sub-item of the top-level item above it, one level deep (#6478). The first item of the agenda or of New business is never one. Taken from a save only with `agenda_outline: true`; otherwise kept by the item id.',
  })
  @IsOptional()
  @IsStrictBoolean()
  indented?: boolean;

  @ApiPropertyOptional({
    description:
      'Marked tabled during the meeting, in place of being checked off (#6478). The meeting’s minutes list it under Tabled. Taken from a save only with `agenda_outline: true`; otherwise kept by the item id.',
  })
  @IsOptional()
  @IsStrictBoolean()
  tabled?: boolean;

  @ApiPropertyOptional({
    enum: ['agenda', 'new_business'],
    description:
      'The part of the agenda the item is in (#6478): its own items (absent, or `agenda`) or New business, which stays open once the meeting starts. Stored with New business last. Taken from a save only with `agenda_outline: true`; otherwise kept by the item id.',
  })
  @IsOptional()
  @IsIn(['agenda', 'new_business'])
  section?: EventAgendaSection;
}

/**
 * One attachment (#4934): a Frapp link (`FrappLinkDto`), the object tasks
 * share. Named for events so the SDK's event types keep their name.
 */
export class EventAttachmentDto extends FrappLinkDto {
  @ApiProperty({
    required: true,
    maxLength: FRAPP_LINK_TITLE_MAX,
    description:
      'A web link\'s title. On a record it is the kind\'s own word ("Document", "Minutes", "Event", "Message"), which the API sets whatever is sent, so no record\'s name is stored where a member who can\'t open it would read it.',
  })
  title: string;
}

const AGENDA_DESCRIPTION = `This meeting's agenda, in order: at most ${EVENT_AGENDA_MAX} short items. Sent whole; it replaces the stored list, and \`[]\` clears it (null is refused). Belongs to this one meeting: with \`scope: 'series'\` it is still written to the addressed occurrence only (the response is the series head, as for any series save, so read the occurrence again), and a new occurrence starts with none.`;
const ATTACHMENTS_DESCRIPTION = `This meeting's attachments, in order: at most ${FRAPP_LINKS_MAX} Frapp links: titled web links, or Chapter Files documents, minutes, events or chat messages. Sent whole; it replaces the stored list, and \`[]\` clears it. Per meeting, like \`agenda\`. A record must be the chapter's when it is added; one the meeting already holds stays even if it was deleted since. A repeat of a record already in the list is dropped. On an update, send \`attachments_all_kinds: true\` with it; without it (phone builds from before Frapp links, which read only web links and documents) the stored minutes, event and message links are kept.`;

/** A calendar day as the API takes it (`YYYY-MM-DD`); the service checks it is real. */
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const TIMING_DESCRIPTION =
  "`timed` (a start and end time), `all_day` (whole days, `start_date` through `end_date`) or `time_tbd` (one day, time not set yet; no check-in until it is). A dated event's `start_time`/`end_time` are the server's local-midnight bounds of its days, in the `X-Time-Zone` zone; show its days, not those instants. A repeating event must be timed.";
const START_DATE_DESCRIPTION =
  'First day of an `all_day` or `time_tbd` event, `YYYY-MM-DD` with no zone (it reads as that day for everyone). Null on a timed event.';
const END_DATE_DESCRIPTION =
  "Last day, inclusive, of an `all_day` event (omitted: one day; at most 366 days); a `time_tbd` event's is its start_date. Null on a timed event.";
const TENTATIVE_DESCRIPTION =
  'The event might not happen. Shown as a status and sent to calendars as tentative.';
const CALENDAR_ONLY_DESCRIPTION =
  'On the calendar for information only: nobody checks in, earns points or is marked absent. Stored with 0 points, nobody required, and no Required or Optional roles (sending one is a 400); Not invited still hides it from a role.';

export class CreateEventDto {
  @ApiProperty({ maxLength: EVENT_NAME_MAX_LENGTH })
  @IsString()
  @MaxLength(EVENT_NAME_MAX_LENGTH, {
    message: tooLongRefusal("the event's name", EVENT_NAME_MAX_LENGTH),
  })
  name: string;

  @ApiPropertyOptional({ maxLength: EVENT_DESCRIPTION_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_DESCRIPTION_MAX_LENGTH, {
    message: tooLongRefusal('the description', EVENT_DESCRIPTION_MAX_LENGTH),
  })
  description?: string;

  @ApiPropertyOptional({ maxLength: EVENT_LOCATION_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_LOCATION_MAX_LENGTH, {
    message: tooLongRefusal('the location', EVENT_LOCATION_MAX_LENGTH),
  })
  location?: string;

  @ApiPropertyOptional({
    description:
      'When a timed event starts. Required unless `timing` is `all_day` or `time_tbd`, whose bounds the server writes from `start_date`/`end_date`.',
  })
  @ValidateIf((o: CreateEventDto) => !o.timing || o.timing === 'timed')
  @IsISO8601()
  start_time?: string;

  @ApiPropertyOptional({
    description:
      'When a timed event ends. Required unless `timing` is `all_day` or `time_tbd`.',
  })
  @ValidateIf((o: CreateEventDto) => !o.timing || o.timing === 'timed')
  @IsISO8601()
  end_time?: string;

  // No `default:` here or on the two flags below: openapi-typescript would
  // make a property with a default required in the clients' create type.
  @ApiPropertyOptional({
    enum: EVENT_TIMINGS,
    description: `${TIMING_DESCRIPTION} Omitted: timed.`,
  })
  @IsOptional()
  @IsIn(EVENT_TIMINGS)
  timing?: EventTiming;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: START_DATE_DESCRIPTION,
  })
  @IsOptional()
  @Matches(DAY_PATTERN, { message: 'start_date must be YYYY-MM-DD' })
  start_date?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: END_DATE_DESCRIPTION,
  })
  @IsOptional()
  @Matches(DAY_PATTERN, { message: 'end_date must be YYYY-MM-DD' })
  end_date?: string | null;

  @ApiPropertyOptional({
    description: `${TENTATIVE_DESCRIPTION} Omitted: false.`,
  })
  @IsOptional()
  @IsStrictBoolean()
  is_tentative?: boolean;

  @ApiPropertyOptional({
    description: `${CALENDAR_ONLY_DESCRIPTION} Omitted: false.`,
  })
  @IsOptional()
  @IsStrictBoolean()
  calendar_only?: boolean;

  @ApiPropertyOptional({
    default: 10,
    description:
      "Points for attending. On create, kept only when the caller holds `events:update`; anyone else's event is stored with 0, whatever is sent (#3709).",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  // Written to point_transactions.amount once per check-in, so it is a ledger
  // write and carries the same ceiling as a manual adjustment.
  @Max(POINTS_ADJUSTMENT_MAX)
  point_value?: number;

  @ApiPropertyOptional({
    default: false,
    description:
      "Whether everyone the event invites must attend. On create, kept only when the caller holds `events:update`; anyone else's event is stored as optional, with each role in `required_role_ids` moved to `optional_role_ids` (#3709).",
  })
  @IsOptional()
  @IsStrictBoolean()
  is_mandatory?: boolean;

  @ApiPropertyOptional({
    description: RECURRENCE_RULE_DESCRIPTION,
    maxLength: MAX_REPEAT_RULE_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPEAT_RULE_LENGTH)
  // Only rules the generator can step. Anything else was once accepted and
  // then silently generated nothing; on a series edit that meant deleting the
  // future occurrences and rebuilding none of them. `null` still clears a
  // series (@IsOptional short-circuits this).
  @IsRepeatRule()
  recurrence_rule?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_ROLE_IDS_MAX,
    description:
      'Roles that must attend, each a role id or a tier as `tier:<role tier id>` (every role in the tier, kept current until the event ends). See `others_invited` for members holding none of the listed roles.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_ROLE_IDS_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_ROLE_ID_MAX_LENGTH, { each: true })
  required_role_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_ROLE_IDS_MAX,
    description:
      'Roles invited but not required, each a role id or a tier as `tier:<role tier id>`.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_ROLE_IDS_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_ROLE_ID_MAX_LENGTH, { each: true })
  optional_role_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_ROLE_IDS_MAX,
    description:
      'Roles not invited, each a role id or a tier as `tier:<role tier id>`: their holders do not see the event and cannot check in, unless another role of theirs is listed as required or optional.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_ROLE_IDS_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_ROLE_ID_MAX_LENGTH, { each: true })
  excluded_role_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_USER_IDS_MAX,
    description:
      "Members who must attend, named one by one (#6304), each a `users.id` of a member of the chapter. A person's own answer beats every role's, so a member of an Optional role can be Required. Omitted, nobody is named.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  required_user_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_USER_IDS_MAX,
    description:
      'Members invited but not required, named one by one (#6304): one outside the invited roles is invited, one inside a Required role is only Optional. Omitted, nobody is named.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  optional_user_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_USER_IDS_MAX,
    description:
      'Members left out one by one (#6304), even when an invited role includes them: they do not see the event, cannot check in and are never marked absent. Omitted, nobody is named.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  excluded_user_ids?: string[];

  @ApiPropertyOptional({
    description:
      'Whether a member holding none of the listed roles is invited (then `is_mandatory` says whether they must attend). Omitted on create, it is stored as null, which reads as true unless `required_role_ids` is non-empty: the older "only these roles" meaning, for a caller that predates this field. Omitted on update, it is left as stored.',
  })
  @IsOptional()
  @IsStrictBoolean()
  others_invited?: boolean;

  @ApiPropertyOptional({
    enum: EVENT_ATTENDANCE_STATUSES,
    description:
      "What the event asks of members who hold none of the chapter's base roles, New Member, Actives and Alumni (#8816). Omitted, an event for everyone doesn't invite them, nor holders of a role whose `included_in_events` is off that no list names. `required` needs `events:update`; without it, it is written as `optional`.",
  })
  // Not `@IsOptional()`, which lets null through: omit it instead.
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(EVENT_ATTENDANCE_STATUSES)
  no_base_role?: EventAttendanceStatus;

  @ApiPropertyOptional({ maxLength: EVENT_NOTES_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_NOTES_MAX_LENGTH, {
    message: tooLongRefusal('the notes', EVENT_NOTES_MAX_LENGTH),
  })
  notes?: string;

  @ApiPropertyOptional({
    type: [EventAgendaItemDto],
    description: AGENDA_DESCRIPTION,
  })
  // Not `@IsOptional()`, which lets null through: omit the list to leave
  // it, send [] to clear it.
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(EVENT_AGENDA_MAX)
  @ValidateNested({ each: true })
  @Type(() => EventAgendaItemDto)
  agenda?: EventAgendaItemDto[];

  @ApiPropertyOptional({
    type: [EventAttachmentDto],
    description: ATTACHMENTS_DESCRIPTION,
  })
  // Not `@IsOptional()`, which lets null through: omit the list to leave
  // it, send [] to clear it.
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(FRAPP_LINKS_MAX)
  @ValidateNested({ each: true })
  @Type(() => EventAttachmentDto)
  attachments?: EventAttachmentDto[];

  @ApiPropertyOptional({
    type: [GeofenceCoordinateDto],
    description: CHECK_IN_ZONE_DESCRIPTION,
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(3)
  @ValidateNested({ each: true })
  @Type(() => GeofenceCoordinateDto)
  check_in_zone?: GeofenceCoordinateDto[];

  @ApiPropertyOptional({
    description:
      'Human-readable name for `check_in_zone`, shown on the mobile scanner ("Inside the Great Hall zone").',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  check_in_zone_name?: string;

  // No `default:` in the schema on purpose: `openapi-typescript` turns a
  // defaulted property required in the generated SDK type, which would break
  // every existing create and update call. The default is applied server-side.
  @ApiPropertyOptional({
    minimum: 0,
    maximum: MAX_CHECK_IN_OPENS_MINUTES,
    description: `Minutes before start_time that check-in opens. Omitted on create, it is ${DEFAULT_CHECK_IN_OPENS_MINUTES}; the window closes ${CHECK_IN_GRACE_MINUTES} minutes after end_time.`,
  })
  // Absent means the default; `null` is refused (400), never stored: the
  // column is not null, and `@IsOptional` alone would let null through to a
  // 500 from the database.
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_CHECK_IN_OPENS_MINUTES)
  check_in_opens_minutes?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "One of the chapter's event types (`GET /v1/event-types`), or null for none. The type only fills the form: the event's own `point_value` and `is_mandatory` are what count. An id that isn't the chapter's is a 400.",
  })
  @IsOptional()
  @IsUUID()
  event_type_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The chat channel whose header shows this event (#7689): the channel the event is made from, or an officer's pick. Omitted or null, the same people rule decides (the one channel whose readers are the people the event invites). A channel the caller can't read, a direct conversation, or one from another chapter is refused. Posts nothing to the channel, and shows the event there only to members who can read the event.",
  })
  @IsOptional()
  @IsUUID()
  shows_in_channel_id?: string | null;

  @ApiPropertyOptional({
    description:
      'When set with `client_message_id`, posts an interactive event card to this chat channel after the event is created (the `/event` slash command). Omit for dashboard creates. An event that leaves anyone out posts a mention of itself instead, which holds none of its details: the app draws the event for a reader it invites, and "Private event" for anyone else.',
  })
  @IsOptional()
  @IsUUID()
  channel_id?: string;

  @ApiPropertyOptional({
    description:
      'Client-generated idempotency key for the chat card, reconciling the optimistic loading placeholder. Required alongside `channel_id`. Also the idempotency key of the create itself (#3984): sent again in the same chapter by the member who made the event, it answers with the event already made and writes nothing new, posting no chat card again (`card_posted` absent); on an event another member made it answers `409`. A retry after a lost answer must reuse it; a new event needs a new one.',
  })
  @IsOptional()
  @IsUUID()
  client_message_id?: string;

  @ApiPropertyOptional({
    minLength: 0,
    maxLength: CHAT_MESSAGE_CONTENT_MAX_LENGTH,
    description:
      'The note the member typed to go with the event card (#8187), posted as the card message’s text with `content_is_label: false` in its payload. Empty or left out, the text is the card’s own line and the payload says `content_is_label: true`. Only with `channel_id`: sent without it is a 400. Its @mentions reach people as a message’s do.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CHAT_MESSAGE_CONTENT_MAX_LENGTH)
  content?: string;

  @ApiPropertyOptional({
    type: [MentionPickDto],
    description:
      'The members the `@` picker wrote into `content`. Only with `channel_id`: sent without it is a 400.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTION_PICKS)
  @ValidateNested({ each: true })
  @Type(() => MentionPickDto)
  mention_picks?: MentionPickDto[];
}

/** `Event.attendance_picks`: Who's coming as picked, tiers included. */
export class EventAttendancePicksDto implements EventAttendancePicks {
  @ApiProperty({
    type: [String],
    description: 'Role ids and `tier:<role tier id>` entries that must attend.',
  })
  required: string[];

  @ApiProperty({
    type: [String],
    description: 'Role ids and tier entries invited, not required.',
  })
  optional: string[];

  @ApiProperty({
    type: [String],
    description: 'Role ids and tier entries not invited.',
  })
  not_invited: string[];
}

/**
 * The event row as the API serves it: the shared body of the create, list and
 * read responses.
 *
 * These routes once declared no response schema, which openapi-typescript
 * renders as `content?: never` (or no content at all), so callers cast the
 * fields they read (#1717, #4867). Drift between this class and the event row
 * is caught the same way as `AdjustPointsResponseDto`: `implements Event` for
 * type drift, and the `AssertNever<Exclude<…>>` aliases at the end of this file for
 * key drift.
 */
export class EventResponseDto implements Event {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  location: string | null;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ format: 'date-time' })
  end_time: string;

  @ApiProperty({ enum: EVENT_TIMINGS, description: TIMING_DESCRIPTION })
  timing: EventTiming;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: START_DATE_DESCRIPTION,
  })
  start_date: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: END_DATE_DESCRIPTION,
  })
  end_date: string | null;

  @ApiProperty({ description: TENTATIVE_DESCRIPTION })
  is_tentative: boolean;

  @ApiProperty({ description: CALENDAR_ONLY_DESCRIPTION })
  calendar_only: boolean;

  @ApiProperty()
  point_value: number;

  @ApiProperty()
  is_mandatory: boolean;

  @ApiProperty({ type: String, nullable: true })
  recurrence_rule: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  parent_event_id: string | null;

  @ApiProperty({ type: [String], nullable: true })
  required_role_ids: string[] | null;

  @ApiProperty({ type: [String], nullable: true })
  optional_role_ids: string[] | null;

  @ApiProperty({ type: [String], nullable: true })
  excluded_role_ids: string[] | null;

  @ApiProperty({
    type: [String],
    description: 'Members required one by one (#6304); beats every role list.',
  })
  required_user_ids?: string[];

  @ApiProperty({
    type: [String],
    description: 'Members invited, not required, one by one (#6304).',
  })
  optional_user_ids?: string[];

  @ApiProperty({
    type: [String],
    description: 'Members left out one by one (#6304).',
  })
  excluded_user_ids?: string[];

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'Null on a row written without it: read it as true unless `required_role_ids` is non-empty (`eventOthersInvited` in `@repo/validation`).',
  })
  others_invited: boolean | null;

  @ApiPropertyOptional({
    enum: EVENT_ATTENDANCE_STATUSES,
    nullable: true,
    description:
      'What the event asks of a member holding none of `base_role_ids` (#8816); null asks what it asks of everyone else. Read who an event is for with `eventAttendanceFor` in `@repo/validation`.',
  })
  no_base_role?: EventAttendanceStatus | null;

  @ApiPropertyOptional({
    type: [String],
    nullable: true,
    description:
      "The chapter's New Member, Actives and Alumni roles when the event was made, or null when `no_base_role` is.",
  })
  base_role_ids?: string[] | null;

  @ApiPropertyOptional({
    type: [String],
    nullable: true,
    description:
      'Roles whose holders see this event for everyone but are never held to it: Alumni, on events made before roles had `included_in_events` (#8816). Empty on every later event.',
  })
  unheld_role_ids?: string[] | null;

  @ApiProperty({
    type: EventAttendancePicksDto,
    nullable: true,
    description:
      'What was picked when the event names a tier, else null. The three `*_role_ids` lists always hold the effective role ids (each tier read as the roles in it now), so only an editor reads this.',
  })
  attendance_picks: EventAttendancePicks | null;

  @ApiProperty({ type: String, nullable: true })
  notes: string | null;

  @ApiProperty({ type: [EventAgendaItemDto], description: AGENDA_DESCRIPTION })
  agenda: EventAgendaItem[];

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Moves by one each time `agenda` changes (#6483). An editor sends it back as `agenda_revision` with its next agenda save, so a save made from a stale copy is refused instead of dropping what another officer saved since.',
  })
  agenda_revision: number;

  @ApiProperty({
    type: [EventAttachmentDto],
    description: ATTACHMENTS_DESCRIPTION,
  })
  attachments: EventAttachment[];

  @ApiProperty({
    type: [GeofenceCoordinateDto],
    nullable: true,
    description:
      'Optional check-in geofence. `null` means the event has no zone.',
  })
  check_in_zone: GeofenceCoordinate[] | null;

  @ApiProperty({ type: String, nullable: true })
  check_in_zone_name: string | null;

  @ApiProperty({
    minimum: 0,
    maximum: MAX_CHECK_IN_OPENS_MINUTES,
    description: `Minutes before start_time that check-in opens; it closes ${CHECK_IN_GRACE_MINUTES} minutes after end_time.`,
  })
  check_in_opens_minutes: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The idempotency key of the `POST /v1/events` that made this row (#3984): sending that create again with this key answers with this row and writes nothing new. `null` when the create sent none.',
  })
  client_message_id?: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The chapter's event type this was made as, or null. Cleared when the type is deleted.",
  })
  event_type_id: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The chat channel an officer picked for this event to show in (#7689), or null when the same people rule decides. `GET /v1/events/channel-meetings` answers which channel each upcoming event shows in for the caller.',
  })
  shows_in_channel_id?: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Who made the event. Null for events made before it was recorded.',
  })
  created_by: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

/**
 * Response contract for `POST /v1/events`: the **parent** row, flattened at the
 * top level exactly as the route returns it. Recurring children are side
 * effects of create and are not in this body; do not invent an
 * `occurrences[]` field. `card_posted` is the one deliberate extra field.
 */
export class CreateEventResponseDto extends EventResponseDto {
  @ApiPropertyOptional({
    description:
      'Whether the accompanying chat card was posted. Only an explicit `false` is actionable: the event row committed and the card did not, so no Realtime echo will arrive to reconcile the caller’s optimistic placeholder — drop it and warn, without implying the create failed. Absent means the server reported no outcome (a dashboard create, or a request that did not attempt a card) — leave the placeholder for the echo. Full contract: `spec/behavior/chat/integrations.md` § Slash command dispatch.',
  })
  card_posted?: boolean;
}

/**
 * Response contract for `GET /v1/events/:id`: the row plus whether check-in
 * now needs the officer's code (#4808).
 */
export class EventDetailResponseDto extends EventResponseDto {
  @ApiProperty({
    description:
      "Whether checking in now needs the officer's rotating code, so a client says to scan rather than offering a Check in the server would refuse. False when it cannot be worked out; the check-in route stays the authority.",
  })
  check_in_needs_code: boolean;

  @ApiProperty({
    description:
      "Whether the viewer takes this event's attendance (Take attendance's marks): an officer who can edit events, or its creator while it carries no points, or whatever it carries when nobody in the chapter can edit events. False on an event that takes no attendance. The marks routes stay the authority.",
  })
  can_take_attendance: boolean;

  @ApiProperty({
    description:
      "Whether the viewer decides this event's excuses: an officer who can edit events, or its creator (never their own excuse). The excuse routes stay the authority.",
  })
  can_decide_excuses: boolean;
}

/**
 * Which occurrences of a recurring event a write applies to.
 *
 * Two values, not the calendar-app three: `spec/behavior/events.md` § Recurring
 * events allows individual edits and future-only series changes, and nothing
 * else. Omitting it means `instance`, so every pre-existing caller keeps its
 * current single-row behavior.
 */
const EVENT_SCOPE_DESCRIPTION =
  'Which occurrences this applies to. `instance` (default) affects only this event. `series` affects the whole recurring series from now forward — occurrences that have already started are never modified or deleted, so attendance history is preserved.';

export class UpdateEventDto {
  @ApiPropertyOptional({ maxLength: EVENT_NAME_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_NAME_MAX_LENGTH, {
    message: tooLongRefusal("the event's name", EVENT_NAME_MAX_LENGTH),
  })
  name?: string;

  @ApiPropertyOptional({ maxLength: EVENT_DESCRIPTION_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_DESCRIPTION_MAX_LENGTH, {
    message: tooLongRefusal('the description', EVENT_DESCRIPTION_MAX_LENGTH),
  })
  description?: string;

  @ApiPropertyOptional({ maxLength: EVENT_LOCATION_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_LOCATION_MAX_LENGTH, {
    message: tooLongRefusal('the location', EVENT_LOCATION_MAX_LENGTH),
  })
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  start_time?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  end_time?: string;

  @ApiPropertyOptional({
    enum: EVENT_TIMINGS,
    description: `${TIMING_DESCRIPTION} Omitted leaves it, except that times sent without it make the event timed (a build from before all-day events only ever edits a time).`,
  })
  @IsOptional()
  @IsIn(EVENT_TIMINGS)
  timing?: EventTiming;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: START_DATE_DESCRIPTION,
  })
  @IsOptional()
  @Matches(DAY_PATTERN, { message: 'start_date must be YYYY-MM-DD' })
  start_date?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: END_DATE_DESCRIPTION,
  })
  @IsOptional()
  @Matches(DAY_PATTERN, { message: 'end_date must be YYYY-MM-DD' })
  end_date?: string;

  @ApiPropertyOptional({ description: TENTATIVE_DESCRIPTION })
  @IsOptional()
  @IsStrictBoolean()
  is_tentative?: boolean;

  @ApiPropertyOptional({ description: CALENDAR_ONLY_DESCRIPTION })
  @IsOptional()
  @IsStrictBoolean()
  calendar_only?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  // Written to point_transactions.amount once per check-in, so it is a ledger
  // write and carries the same ceiling as a manual adjustment.
  @Max(POINTS_ADJUSTMENT_MAX)
  point_value?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsStrictBoolean()
  is_mandatory?: boolean;

  @ApiPropertyOptional({
    description: RECURRENCE_RULE_DESCRIPTION,
    maxLength: MAX_REPEAT_RULE_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPEAT_RULE_LENGTH)
  // Only rules the generator can step. Anything else was once accepted and
  // then silently generated nothing; on a series edit that meant deleting the
  // future occurrences and rebuilding none of them. `null` still clears a
  // series (@IsOptional short-circuits this).
  @IsRepeatRule()
  recurrence_rule?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_ROLE_IDS_MAX,
    description:
      'Roles that must attend, each a role id or a tier as `tier:<role tier id>` (every role in the tier, kept current until the event ends). See `others_invited` for members holding none of the listed roles.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_ROLE_IDS_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_ROLE_ID_MAX_LENGTH, { each: true })
  required_role_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_ROLE_IDS_MAX,
    description:
      'Roles invited but not required, each a role id or a tier as `tier:<role tier id>`.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_ROLE_IDS_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_ROLE_ID_MAX_LENGTH, { each: true })
  optional_role_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_ROLE_IDS_MAX,
    description:
      'Roles not invited, each a role id or a tier as `tier:<role tier id>`: their holders do not see the event and cannot check in, unless another role of theirs is listed as required or optional.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_ROLE_IDS_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_ROLE_ID_MAX_LENGTH, { each: true })
  excluded_role_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_USER_IDS_MAX,
    description:
      "Members who must attend, named one by one (#6304), each a `users.id` of a member of the chapter. A person's own answer beats every role's, so a member of an Optional role can be Required. Omitted, it is left as stored; `[]` clears it.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  required_user_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_USER_IDS_MAX,
    description:
      'Members invited but not required, named one by one (#6304): one outside the invited roles is invited, one inside a Required role is only Optional. Omitted, it is left as stored; `[]` clears it.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  optional_user_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: EVENT_USER_IDS_MAX,
    description:
      'Members left out one by one (#6304), even when an invited role includes them: they do not see the event, cannot check in and are never marked absent. Omitted, it is left as stored; `[]` clears it.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  excluded_user_ids?: string[];

  @ApiPropertyOptional({
    description:
      'Whether a member holding none of the listed roles is invited (then `is_mandatory` says whether they must attend). Omitted, it is left as stored. A stored null reads as true unless `required_role_ids` is non-empty, the older "only these roles" meaning.',
  })
  @IsOptional()
  @IsStrictBoolean()
  others_invited?: boolean;

  @ApiPropertyOptional({
    enum: EVENT_ATTENDANCE_STATUSES,
    description:
      "What the event asks of members who hold none of the chapter's base roles, New Member, Actives and Alumni (#8816). Omitted, it is left as stored, except that an event this edit opens to everyone starts as a new one does: they and holders of a role whose `included_in_events` is off are not invited unless the request says otherwise.",
  })
  // Not `@IsOptional()`, which lets null through: omit it instead.
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(EVENT_ATTENDANCE_STATUSES)
  no_base_role?: EventAttendanceStatus;

  @ApiPropertyOptional({ maxLength: EVENT_NOTES_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_NOTES_MAX_LENGTH, {
    message: tooLongRefusal('the notes', EVENT_NOTES_MAX_LENGTH),
  })
  notes?: string;

  @ApiPropertyOptional({
    type: [EventAgendaItemDto],
    description: `${AGENDA_DESCRIPTION} Once the meeting has started only check-offs (\`done\`) and tabling (\`tabled\`) change on the agenda's own items: adding, removing, moving, rewording or re-nesting one is a 409 \`event.agenda_locked\`. New business stays open (#6478).`,
  })
  // Not `@IsOptional()`, which lets null through: omit the list to leave
  // it, send [] to clear it.
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(EVENT_AGENDA_MAX)
  @ValidateNested({ each: true })
  @Type(() => EventAgendaItemDto)
  agenda?: EventAgendaItemDto[];

  @ApiPropertyOptional({
    type: [EventAttachmentDto],
    description: ATTACHMENTS_DESCRIPTION,
  })
  // Not `@IsOptional()`, which lets null through: omit the list to leave
  // it, send [] to clear it.
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(FRAPP_LINKS_MAX)
  @ValidateNested({ each: true })
  @Type(() => EventAttachmentDto)
  attachments?: EventAttachmentDto[];

  @ApiPropertyOptional({
    description:
      'Set with `attachments` by a build that sends every Frapp link kind, so the list replaces what is stored. Without it, the stored minutes, event and message links are kept, since phone builds from before Frapp links drop the kinds they cannot read.',
  })
  @IsOptional()
  @IsStrictBoolean()
  attachments_all_kinds?: boolean;

  @ApiPropertyOptional({
    description:
      "Set with `agenda` by a build that sends each item's outline (`indented`, `tabled`, `section`, #6478), so the sent values replace what is stored. Without it, each item keeps the stored outline of the item with its id, since phone builds from before the outline drop those fields.",
  })
  @IsOptional()
  @IsStrictBoolean()
  agenda_outline?: boolean;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: INT4_MAX,
    description:
      "Set with `agenda`: the event's `agenda_revision` the sent list was edited from (#6483). When another save has changed the agenda since, the save is a 409 `event.agenda_stale` and nothing in the request is written; read the event again, re-apply the change to its agenda and send that with the new revision. Without it the agenda is written as sent (phone builds from before it).",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(INT4_MAX)
  agenda_revision?: number;

  @ApiPropertyOptional({
    type: [GeofenceCoordinateDto],
    description: `${CHECK_IN_ZONE_DESCRIPTION} Send an empty array to clear an existing zone.`,
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GeofenceCoordinateDto)
  check_in_zone?: GeofenceCoordinateDto[];

  @ApiPropertyOptional({
    description:
      'Human-readable name for `check_in_zone`, shown on the mobile scanner ("Inside the Great Hall zone").',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  check_in_zone_name?: string;

  // No `default:` in the schema on purpose: `openapi-typescript` turns a
  // defaulted property required in the generated SDK type, which would break
  // every existing create and update call. The default is applied server-side.
  @ApiPropertyOptional({
    minimum: 0,
    maximum: MAX_CHECK_IN_OPENS_MINUTES,
    description: `Minutes before start_time that check-in opens; the window closes ${CHECK_IN_GRACE_MINUTES} minutes after end_time. Omitted leaves it unchanged; null is refused.`,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_CHECK_IN_OPENS_MINUTES)
  check_in_opens_minutes?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "One of the chapter's event types (`GET /v1/event-types`), or null to clear it; omitted leaves it. The type only fills the form: the event's own `point_value` and `is_mandatory` are what count. An id that isn't the chapter's is a 400.",
  })
  @IsOptional()
  @IsUUID()
  event_type_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The chat channel whose header shows this event (#7689); null goes back to the same people rule, omitted leaves it. With `scope: 'series'` it is set on every meeting the edit rewrites. Refused as on create.",
  })
  @IsOptional()
  @IsUUID()
  shows_in_channel_id?: string | null;

  // No `default:` here on purpose. `openapi-typescript` promotes any property
  // carrying a schema default to *required* in the generated SDK type (the same
  // reason `CreateEventDto.point_value` generates non-optional), which would
  // force every existing caller of the update hook to pass a scope. The default
  // is stated in the description and applied in the service signature instead.
  @ApiPropertyOptional({
    enum: ['instance', 'series'],
    description: EVENT_SCOPE_DESCRIPTION,
  })
  @IsOptional()
  @IsIn(['instance', 'series'])
  scope?: 'instance' | 'series';
}

/**
 * Query string for `DELETE /v1/events/:id`.
 *
 * A dedicated class rather than a bare `@Query('scope')` because the global
 * pipe runs `forbidNonWhitelisted`, so an undeclared query property is a 400 —
 * and because it is what puts the enum into the OpenAPI contract.
 */
export class DeleteEventQueryDto {
  @ApiPropertyOptional({
    enum: ['instance', 'series'],
    description: EVENT_SCOPE_DESCRIPTION,
  })
  @IsOptional()
  @IsIn(['instance', 'series'])
  scope?: 'instance' | 'series';
}

/**
 * Compile-time key-drift guards between {@link EventResponseDto} and the
 * event row it publishes. Each resolves to `never` while the two agree; when
 * they diverge the alias stops satisfying `AssertNever`'s constraint and the build
 * fails naming the field.
 */
/**
 * Event fields {@link EventResponseDto} forgot to declare. Must be `never`.
 * @driftguard
 */
export type EventResponseDtoMissingFields = AssertNever<
  Exclude<keyof Event, keyof EventResponseDto>
>;

/**
 * Fields {@link EventResponseDto} declares that the event row does not carry.
 * Must be `never`. Route-specific additions (`card_posted`,
 * `check_in_needs_code`) live on the subclasses, not here.
 * @driftguard
 */
export type EventResponseDtoExtraFields = AssertNever<
  Exclude<keyof EventResponseDto, keyof Event>
>;

/** `POST /v1/events/:id/agenda-items` (#7689). */
export class AddEventAgendaItemDto {
  @ApiProperty({
    maxLength: 64,
    description:
      "The new item's id, a UUID made by the client, so an Add sent twice adds one item. A UUID only, so a member can never claim an id the server makes for its own agenda writes (`s-…`, `n-…`, `a-…`).",
    format: 'uuid',
  })
  @IsUUID()
  id: string;

  @ApiProperty({ maxLength: EVENT_AGENDA_ITEM_MAX })
  @IsString()
  @IsNotEmpty()
  @MaxLength(EVENT_AGENDA_ITEM_MAX, {
    message: tooLongRefusal('an agenda item', EVENT_AGENDA_ITEM_MAX),
  })
  text: string;

  @ApiPropertyOptional({
    type: EventAgendaFromMessageDto,
    description:
      'The chat message the item comes from. It must be one the caller can read; the item then links back to it.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventAgendaFromMessageDto)
  from_message?: EventAgendaFromMessageDto;
}

/** One channel's next meeting, for the caller (#7689). */
export class ChannelMeetingDto {
  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    type: EventResponseDto,
    description:
      "The earliest event that hasn't ended, among those that show in the channel and that the caller can read.",
  })
  event: EventResponseDto;
}

/**
 * Post an existing event's card into a chat channel (#8187): the composer's
 * card for an event the member can already read, as a task's share
 * (`ShareTaskToChatDto`).
 */
export class ShareEventToChatDto extends ChatCardNoteDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel to post the card in.',
  })
  @IsUUID()
  channel_id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Client-generated idempotency key, reconciling the optimistic placeholder: a retry with the same key in the same channel posts nothing new.',
  })
  @IsUUID()
  client_message_id: string;
}

/** Whether the shared event's card posted. */
export class ShareEventToChatResponseDto {
  @ApiProperty({
    description:
      'True once the card is in the channel. The route answers 4xx instead of `false` when it could not post.',
  })
  card_posted: boolean;
}

/** `GET /v1/events/{id}/channel-reach`'s query (#8279). */
export class EventChannelReachQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel or DM the event would be shared in.',
  })
  @IsUUID()
  channel_id: string;
}

/**
 * Who in a conversation an event leaves out, before it is shared there
 * (#8279), so the composer can say so before Send and offer Invite.
 */
export class EventChannelReachDto {
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Everyone who reads the conversation, the caller included.',
  })
  members: number;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'The readers someone left out of the event, by user id: shared there, it reads to them as a private event. Never the caller, nor a reader the Events switches or having no base role leave out of every event for everyone (#8816), unless the event names them Not invited.',
  })
  left_out: string[];

  @ApiProperty({
    type: Boolean,
    description:
      'Whether the caller may invite them as optional (`POST /v1/events/{id}/invite`).',
  })
  can_invite: boolean;

  @ApiProperty({
    type: Boolean,
    description: 'Whether the caller may invite them as required.',
  })
  can_require: boolean;
}

/** `POST /v1/events/{id}/invite`'s body (#8279). */
export class InviteToEventDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: EVENT_USER_IDS_MAX,
    description: 'The members to invite, by user id.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(EVENT_USER_IDS_MAX)
  @IsUUID('all', { each: true })
  user_ids: string[];

  @ApiProperty({
    enum: ['optional', 'required'],
    description:
      'Whether the event asks them to come (`required`) or only invites them (`optional`).',
  })
  @IsIn(['optional', 'required'])
  as: 'optional' | 'required';
}
