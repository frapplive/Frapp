import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { IsExpoPushToken } from '../decorators/is-expo-push-token.decorator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  isSupportedTimeZone,
  MAX_TIME_ZONE_LENGTH,
  PHONE_OPENS,
} from '@repo/validation';
import {
  NOTIFICATION_ACTION_STATES,
  NOTIFICATION_ACTION_TYPES,
  type NotificationActionState,
  type NotificationActionType,
} from '#domain/utils/notification-action';
import {
  ISO_INSTANT_MESSAGE,
  ISO_INSTANT_PATTERN,
  ISO_INSTANT_REGEX,
} from '#domain/constants/iso-instant';
import {
  CUSTOM_STATUS_MAX_LENGTH,
  MEMBER_STATUSES,
  SHAPES,
  THEMES,
  type MemberStatus,
  type Shape,
  type Theme,
  type UserSettingsValues,
} from '#domain/entities/notification.entity';
import {
  LIST_QUERY_LIMIT_DEFAULT,
  LIST_QUERY_LIMIT_MAX,
  LIST_QUERY_LIMIT_MIN,
} from '#domain/constants/list-query-limits';

/**
 * Trims a string field and maps a now-empty one to `null`.
 *
 * Both clients bind these inputs to `""` rather than removing the key, so a
 * cleared field arrives as an empty string. Treating that as a validation error
 * rejects the whole payload and takes the member's unrelated edits with it —
 * and, for someone whose stored value is already unusable, removes the only way
 * to switch quiet hours off.
 */
function normalizeBlankToNull(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Rejects a `quiet_hours_tz` this system will not accept. The stored value is fed
 * to `Intl.DateTimeFormat` during push delivery, so an unknown zone written here
 * used to cost that member every notification — push and in-app row alike —
 * until someone edited the field. `@MaxLength` alone never caught it.
 *
 * The rule itself lives in `@repo/validation` so the clients can show a
 * field-level message instead of surfacing a bare 400. This server-side check is
 * the authority, though: a client's `Intl` may know fewer zones than the
 * server's, so clients must never treat their own verdict as final.
 */
@ValidatorConstraint({ name: 'supportedTimeZone', async: false })
class SupportedTimeZoneConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    // `null` clears the field, and the @Transform below has already turned blank
    // input into `null` — so any string reaching here is a real candidate zone.
    if (value === undefined || value === null) return true;
    return isSupportedTimeZone(value);
  }

  defaultMessage(): string {
    return 'quiet_hours_tz must be a named time zone the server can resolve (e.g. America/New_York), not a UTC offset such as -05:00';
  }
}

export class RegisterPushTokenDto {
  @ApiProperty({ description: 'Expo push token', maxLength: 255 })
  @IsString()
  @MaxLength(255)
  @IsExpoPushToken()
  token: string;

  @ApiPropertyOptional({
    description:
      "The device's platform, OS version and model, such as `ios 26.1 · iPhone 16`. Never the name the member gave the device. A re-register with a different value replaces the stored one.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  device_name?: string;

  @ApiPropertyOptional({
    description:
      "Whether the phone lets Frapp's notifications show right now (the OS permission, and on Android the app's notification channel). Sent on every register so officers can see who a push reaches. Omitted by older builds, which leaves the stored value as it was.",
  })
  @IsOptional()
  @IsStrictBoolean()
  notifications_enabled?: boolean;

  @ApiPropertyOptional({
    description:
      "Whether this build draws chat pushes itself, as a message from the sender with their photo (Android builds with the app's own notification receiver). The API then sends this token its chat pushes as data-only messages. Omitted means no, and is stored as false.",
  })
  @IsOptional()
  @IsStrictBoolean()
  draws_chat_pushes?: boolean;

  @ApiPropertyOptional({
    description:
      'Whether this build can open a conversation between chapters. Only a token that says so is pushed about one. Omitted means no, and is stored as false.',
  })
  @IsOptional()
  @IsStrictBoolean()
  opens_shared_chats?: boolean;

  @ApiPropertyOptional({
    description:
      'Whether this build can open a conversation with one person at another chapter. Only a token that says so is pushed about one, and someone whose phones all say no can not be found by other chapters. Omitted means no, and is stored as false.',
  })
  @IsOptional()
  @IsStrictBoolean()
  opens_shared_direct?: boolean;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    example: [...PHONE_OPENS],
    description:
      'What else this build has a screen for, by its own names. Someone whose phones all lack `requests` can not be sent one, and only a token that has it is pushed about one. A name the API does not know is kept. Omitted means none.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  opens?: string[];
}

export class ListNotificationPreferencesQueryDto {
  @ApiProperty({
    description: 'Chapter to read preferences for',
    format: 'uuid',
  })
  // Reaches `.eq('chapter_id', …)` on a uuid column; an unvalidated string
  // fails in Postgres as a 500 rather than here as a 400.
  @IsUUID()
  chapterId: string;
}

export class ListNotificationsQueryDto {
  @ApiPropertyOptional({
    description:
      'Max notifications of each kind to return: up to this many chat notifications and, apart, up to this many of every other kind, merged newest first, so the page can hold twice this many (#7080). Integers outside 1–200 are rejected; omitted defaults to 50 after clamp.',
    minimum: LIST_QUERY_LIMIT_MIN,
    maximum: LIST_QUERY_LIMIT_MAX,
    default: LIST_QUERY_LIMIT_DEFAULT,
    example: LIST_QUERY_LIMIT_DEFAULT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(LIST_QUERY_LIMIT_MIN)
  @Max(LIST_QUERY_LIMIT_MAX)
  limit?: number;
}

/**
 * A notification's `data.target.screen`, as the API's senders write it:
 * lowercase words joined by underscores (`chat`, `chat_reports`).
 */
const NOTIFICATION_SCREEN_REGEX = /^[a-z][a-z_]{0,39}$/;

/** Most screens one "seen" call may name; a client screen covers one or two. */
const MARK_READ_SCREENS_MAX = 10;

/**
 * Most rows one read or clear may name: one inbox entry's, and a client lists
 * 50 (#3948).
 */
const ENTRY_IDS_MAX = 100;

export class NotificationActionDto {
  @ApiProperty({
    enum: NOTIFICATION_ACTION_TYPES,
    description:
      'What the row asks its reader to answer. service_hours: a member logged service hours, answered with PATCH /v1/service-entries/{entry_id}/review. excuse: a member asked to be excused from an event, answered with PATCH /v1/events/{event_id}/excuses/{user_id}.',
  })
  type: NotificationActionType;

  @ApiProperty({
    enum: NOTIFICATION_ACTION_STATES,
    description:
      'Where the ask stands now, read from the entry or the excuse itself each time the list is served. Offer Approve and Decline only on waiting. gone: nothing is left to answer (the entry was deleted, the excuse withdrawn or its event removed, or the member came to the event after all). It does not say whether this reader may still answer: the PATCH is the gate.',
  })
  state: NotificationActionState;

  @ApiProperty({
    format: 'uuid',
    description:
      'Who asks: the member who logged the hours or sent the excuse.',
  })
  user_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The service entry; null on an excuse.',
  })
  entry_id: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The event; null on service hours.',
  })
  event_id: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Who answered it. Null while waiting, when gone, or once their account is deleted.',
  })
  answered_by: string | null;
}

export class NotificationDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  body: string;

  @ApiProperty({
    type: Object,
    additionalProperties: true,
    description:
      'What the sender attached: `target` (the screen and ids a tap opens), and per kind `senderId`, `chatKind`, `channelName`, `mentioned`, `priority` and more (spec/behavior/notifications.md, Deep Linking).',
  })
  data: Record<string, unknown>;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The chat message a single-message chat row quotes; null on every other row.',
  })
  chat_message_id?: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  read_at: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    type: NotificationActionDto,
    nullable: true,
    description:
      'Set on a row its reader can answer in place (Approve, Decline); null on a row that only opens something.',
  })
  action: NotificationActionDto | null;
}

export class MarkNotificationsReadDto {
  @ApiPropertyOptional({
    description:
      'Mark read only the notifications that point at one of these screens (`data.target.screen`). An ask to join a council (`members`, view `invited`) is never among them: the list that shows it names it in `ids`. Omit to mark every unread notification read.',
    type: [String],
    maxItems: MARK_READ_SCREENS_MAX,
    example: ['events'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MARK_READ_SCREENS_MAX)
  @Matches(NOTIFICATION_SCREEN_REGEX, { each: true })
  screens?: string[];

  @ApiPropertyOptional({
    description:
      "Mark read only these notifications (the caller's own, in the active chapter): the rows one inbox entry stands for. Combined with `screens`, a row must match both.",
    type: [String],
    format: 'uuid',
    maxItems: ENTRY_IDS_MAX,
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ENTRY_IDS_MAX)
  @IsUUID('all', { each: true })
  ids?: string[];
}

/** A chat conversation, as an inbox entry groups it (#3948). */
export class NotificationConversationDto {
  @ApiProperty({
    description: 'The chat channel (`data.target.channelId`)',
    format: 'uuid',
  })
  @IsUUID()
  channelId: string;

  @ApiPropertyOptional({
    description:
      "A thread's root message (`data.target.threadRootId`). Omit for the channel's own rows, which never include its threads'.",
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  threadRootId?: string;
}

export class ClearNotificationsDto {
  @ApiProperty({
    description:
      "The notifications to clear: the caller's own, in the active chapter. Ids that aren't are skipped.",
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: ENTRY_IDS_MAX,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ENTRY_IDS_MAX)
  @IsUUID('all', { each: true })
  ids: string[];

  @ApiPropertyOptional({
    description:
      'Also clear every other row of this conversation the caller has in the chapter, created by now, except rows that mention them (each its own entry): rows past the page a client lists, or read rows its Unread filter hid.',
    type: NotificationConversationDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationConversationDto)
  conversation?: NotificationConversationDto;
}

export class ClearNotificationsResultDto {
  @ApiProperty({ description: 'How many notifications this call cleared' })
  cleared: number;
}

export class MarkNotificationsReadResultDto {
  @ApiProperty({
    description: 'The instant written to `read_at` on every row this call read',
    format: 'date-time',
  })
  read_at: string;

  @ApiProperty({ description: 'How many notifications this call marked read' })
  updated: number;
}

export class UpdateNotificationPreferenceDto {
  @ApiProperty({ description: 'Chapter ID' })
  @IsUUID()
  chapter_id: string;

  @ApiProperty({ description: 'Notification category (e.g. chat, events)' })
  @IsString()
  @MaxLength(100)
  category: string;

  @ApiProperty({
    description: 'Whether notifications for this category are enabled',
  })
  @IsStrictBoolean()
  is_enabled: boolean;
}

/**
 * A custom status line (#3845): at most {@link CUSTOM_STATUS_MAX_LENGTH} code
 * points, on one line.
 *
 * Counts code points, as the column's `char_length` check does, and not
 * class-validator's `@MaxLength`, which discounts a variation selector after a
 * character: forty-one "❤️" pass `@MaxLength(80)` as 41 and reach Postgres as
 * 82, which the check rejects as a 500. "One line" refuses every control
 * character and the Unicode line and paragraph separators, not only CR and LF.
 */
@ValidatorConstraint({ name: 'customStatusLine', async: false })
class CustomStatusLineConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      [...value].length <= CUSTOM_STATUS_MAX_LENGTH &&
      !/[\p{Cc}\u2028\u2029]/u.test(value)
    );
  }

  defaultMessage(): string {
    return `custom_status must be a single line of at most ${CUSTOM_STATUS_MAX_LENGTH} characters`;
  }
}

export class UpdateUserSettingsDto {
  @ApiPropertyOptional({
    description:
      'Quiet hours start (HH:mm format, e.g. 22:00). Pass null or an empty string to clear.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeBlankToNull(value))
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, {
    message: 'quiet_hours_start must be in HH:mm or HH:mm:ss format',
  })
  quiet_hours_start?: string | null;

  @ApiPropertyOptional({
    description:
      'Quiet hours end (HH:mm format, e.g. 08:00). Pass null or an empty string to clear.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeBlankToNull(value))
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, {
    message: 'quiet_hours_end must be in HH:mm or HH:mm:ss format',
  })
  quiet_hours_end?: string | null;

  @ApiPropertyOptional({
    description:
      'Time zone for quiet hours — must be a named zone this server can resolve (e.g. America/New_York). A fixed UTC offset such as -05:00 is rejected as a format on every runtime; DST-free zone names such as Etc/GMT+5 or UTC are accepted. Pass null or an empty string to clear.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  // Trim before anything else sees the value: validation probes the trimmed
  // form, so storing the raw one would let `"America/New_York "` pass here and
  // then throw at delivery — the unusable stored row this validation exists to
  // prevent. Blank then falls out as `null`, which is a clear, not an error:
  // the web panel binds this field to `""`, so rejecting blank would leave a
  // member holding a bad zone unable to turn quiet hours off.
  @Transform(({ value }) => normalizeBlankToNull(value))
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(MAX_TIME_ZONE_LENGTH)
  @Validate(SupportedTimeZoneConstraint)
  quiet_hours_tz?: string | null;

  @ApiPropertyOptional({
    description: 'Theme preference',
    enum: THEMES,
  })
  @IsOptional()
  @IsIn(THEMES, { message: `theme must be one of: ${THEMES.join(', ')}` })
  theme?: Theme;

  @ApiPropertyOptional({
    description:
      'The status the member picks (#3845). Sending it replaces `status_expires_at` with the value sent alongside it (absent: no end time). `online` never carries an end time.',
    enum: MEMBER_STATUSES,
  })
  // Not `@IsOptional`, which also skips `null`: a null status would pass and
  // change nothing behind a 200. Absent is fine; null is refused.
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(MEMBER_STATUSES, {
    message: `status must be one of: ${MEMBER_STATUSES.join(', ')}`,
  })
  status?: MemberStatus;

  @ApiPropertyOptional({
    description:
      'When `status` reverts to `online`, as an ISO 8601 instant in the future. Accepted only together with `status`; null, blank or absent means no end time (and alone is ignored).',
    nullable: true,
    type: String,
    format: 'date-time',
    pattern: ISO_INSTANT_PATTERN,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeBlankToNull(value))
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(ISO_INSTANT_REGEX, { message: `$property ${ISO_INSTANT_MESSAGE}` })
  status_expires_at?: string | null;

  @ApiPropertyOptional({
    description: `One short custom status line (at most ${CUSTOM_STATUS_MAX_LENGTH} characters, no line breaks). Trimmed; null or an empty string clears it, and its end time with it. Sending it replaces \`custom_status_expires_at\` with the value sent alongside it.`,
    nullable: true,
    type: String,
    maxLength: CUSTOM_STATUS_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeBlankToNull(value))
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Validate(CustomStatusLineConstraint)
  custom_status?: string | null;

  @ApiPropertyOptional({
    description:
      'When the custom status line clears, as an ISO 8601 instant in the future. Accepted only together with `custom_status`; null, blank or absent means no end time (and alone is ignored).',
    nullable: true,
    type: String,
    format: 'date-time',
    pattern: ISO_INSTANT_PATTERN,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeBlankToNull(value))
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(ISO_INSTANT_REGEX, { message: `$property ${ISO_INSTANT_MESSAGE}` })
  custom_status_expires_at?: string | null;

  @ApiPropertyOptional({
    description:
      "Read receipts on direct messages (#5519). Off is two-way: the member's reads are not reported to anyone, and they are told about no one's. Null or absent leaves it as it is.",
    type: Boolean,
  })
  @IsOptional()
  @IsStrictBoolean()
  read_receipts?: boolean;

  @ApiPropertyOptional({
    description:
      "Play GIFs automatically. On, GIFs loop in chat and the GIF picker whatever the device's reduced-motion setting; off, each holds its first frame until hovered, focused or tapped. Null or absent leaves it as it is.",
    type: Boolean,
  })
  @IsOptional()
  @IsStrictBoolean()
  autoplay_gifs?: boolean;

  @ApiPropertyOptional({
    description:
      "The member's density in the new look (#7947): how much room panes, rows and the screen's edge get, each a step tighter than the last (shown as Comfortable, Standard and Compact); `soft` is the look as drawn. Kept on the account, so it follows the member to every device. Null or absent leaves it as it is.",
    enum: SHAPES,
  })
  @IsOptional()
  @IsIn(SHAPES, { message: `shape must be one of: ${SHAPES.join(', ')}` })
  shape?: Shape;

  @ApiPropertyOptional({
    description:
      'The member uses the Windows desktop app. The app sets it the first time it runs for them. Null or absent leaves it as it is.',
    type: Boolean,
  })
  @IsOptional()
  @IsStrictBoolean()
  desktop_app_windows?: boolean;

  @ApiPropertyOptional({
    description:
      'The member uses the Mac desktop app. The app sets it the first time it runs for them. Null or absent leaves it as it is.',
    type: Boolean,
  })
  @IsOptional()
  @IsStrictBoolean()
  desktop_app_mac?: boolean;

  @ApiPropertyOptional({
    description:
      'The version of the desktop app the member is running, such as `0.1.3061`. The web app inside the desktop app sends it with `desktop_app_platform` each time it loads, so installs can be counted; the API records when. Both or neither. Never answered by `GET /v1/settings`.',
    type: String,
    example: '0.1.3061',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,5}\.\d{1,5}\.\d{1,7}$/)
  desktop_app_version?: string;

  @ApiPropertyOptional({
    description:
      'The kind of computer that desktop app runs on. Sent with `desktop_app_version`.',
    enum: ['windows', 'mac', 'linux'],
  })
  @IsOptional()
  @IsIn(['windows', 'mac', 'linux'])
  desktop_app_platform?: 'windows' | 'mac' | 'linux';
}

/**
 * `GET` and `PATCH /v1/settings`: the caller's settings. Always a full object.
 * A member who has never saved gets the defaults, not an empty body (#2885).
 */
export class UserSettingsDto implements UserSettingsValues {
  @ApiProperty({
    description:
      'Quiet hours start, as Postgres returns a `time` (HH:mm:ss). Null when no window is set; quiet hours are enforced only while start and end are both set.',
    nullable: true,
    type: String,
    example: '22:00:00',
  })
  quiet_hours_start: string | null;

  @ApiProperty({
    description: 'Quiet hours end (HH:mm:ss). Null when no window is set.',
    nullable: true,
    type: String,
    example: '08:00:00',
  })
  quiet_hours_end: string | null;

  @ApiProperty({
    description:
      'Time zone the window is evaluated in. Null means UTC while a window is set.',
    nullable: true,
    type: String,
    example: 'America/New_York',
  })
  quiet_hours_tz: string | null;

  @ApiProperty({
    description: 'Theme preference. `system` until the member saves one.',
    enum: THEMES,
  })
  theme: Theme;

  @ApiProperty({
    description:
      'The status in force now (#3845). `online` until the member picks another, and once a picked status reaches its end time.',
    enum: MEMBER_STATUSES,
  })
  status: MemberStatus;

  @ApiProperty({
    description:
      'When `status` reverts to `online`. Null: until the member changes it.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  status_expires_at: string | null;

  @ApiProperty({
    description:
      'The custom status line in force now, or null for none (also once it has reached its end time).',
    nullable: true,
    type: String,
    example: 'At practice till 6',
  })
  custom_status: string | null;

  @ApiProperty({
    description:
      'When the custom status line clears. Null: until the member clears it.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  custom_status_expires_at: string | null;

  @ApiProperty({
    description:
      'Read receipts on direct messages (#5519). `true` until the member turns them off.',
    type: Boolean,
  })
  read_receipts: boolean;

  @ApiProperty({
    description:
      'Play GIFs automatically. `true` until the member turns it off; off, GIFs hold their first frame until hovered, focused or tapped.',
    type: Boolean,
  })
  autoplay_gifs: boolean;

  @ApiProperty({
    description:
      "The member's density in the new look (#7947). `soft` (Comfortable) until the member picks another.",
    enum: SHAPES,
  })
  shape: Shape;

  @ApiProperty({
    description:
      'The member has run the Windows desktop app signed in. `false` until the app says so. The web "Get the desktop app" bar offers Open in place of Download when it is set.',
    type: Boolean,
  })
  desktop_app_windows: boolean;

  @ApiProperty({
    description:
      'The member has run the Mac desktop app signed in. `false` until the app says so.',
    type: Boolean,
  })
  desktop_app_mac: boolean;
}
