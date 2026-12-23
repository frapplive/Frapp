import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsUUID,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { STUDY_MARK_MINUTES_MAX } from '@repo/validation';
import type {
  AttendanceMark,
  EventAttendanceStatus,
} from '#domain/entities/event-attendance.entity';
import type { EventExcuseStatus } from '#domain/entities/event-excuse.entity';
import {
  CHECK_IN_SCREEN_CHECKS,
  type CheckInScreenCheck,
} from '#domain/utils/check-in-screen';
import type { MintedCheckInToken } from '#domain/utils/check-in-token';

/**
 * Self check-in payload.
 *
 * Every field is optional because the four surfaces send different subsets, and
 * the *server* decides which are required for a given event rather than the DTO:
 *
 * - the chat event card (web) posts an empty body — plain self check-in;
 * - the mobile scanner (s18) posts `token` after reading the host's QR;
 * - a member whose camera failed posts `manualCode` typed off s22;
 * - either mobile path also posts `lat`/`lng` (and `accuracy_meters` when the
 *   phone reports one) whenever it can read a location: the event's drawn
 *   zone, or the officer's screen showing the code (#4532), checks it.
 *
 * `AttendanceService.checkIn` rejects a check-in that arrives without
 * coordinates when either check applies (400), and one without a code once
 * the code has been shown (403), so "optional here" never means "optional in
 * effect".
 */
export class CheckInDto {
  @ApiPropertyOptional({
    description:
      'Rotating token read from the host QR code (s22). Valid for its 30s window and the one immediately before it.',
  })
  @IsOptional()
  @IsString()
  // Loose upper bound: a real token is a fixed-width base64url HMAC, but the
  // length check that matters is the constant-time comparison in
  // `verifyCheckInToken`. This only stops an absurd body reaching the HMAC.
  @MaxLength(256)
  token?: string;

  @ApiPropertyOptional({
    description:
      'Short rotating code typed off the host screen when the camera fails (e.g. "4KQ-88").',
    example: '4KQ-88',
  })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  manualCode?: string;

  @ApiPropertyOptional({
    description:
      "Scanner latitude. Required when the event defines a check-in geofence, or when an officer's screen showing the code reported where it is; ignored otherwise.",
  })
  @IsOptional()
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({
    description:
      "Scanner longitude. Required when the event defines a check-in geofence, or when an officer's screen showing the code reported where it is; ignored otherwise.",
  })
  @IsOptional()
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({
    description:
      "The scanner's reported location accuracy in meters. Widens the distance allowed from the officer's screen, up to 50 m. Omit when the phone reports none.",
  })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(100_000)
  accuracy_meters?: number;
}

/**
 * Where the host screen (s22) is, sent about once a minute while it shows the
 * code (#4532). Every field is optional: a screen that can't tell where it is
 * (location refused, or no fix) still reports that it is showing the code,
 * which makes the code required for the event.
 */
export class CheckInScreenDto {
  @ApiPropertyOptional({ description: "The screen's latitude." })
  @IsOptional()
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({ description: "The screen's longitude." })
  @IsOptional()
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({
    description:
      "The screen's reported accuracy in meters. A fix less precise than 100 m isn't stored, and distance isn't checked.",
  })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(100_000)
  accuracy_meters?: number;
}

export class CheckInScreenResultDto {
  @ApiProperty({
    enum: CHECK_IN_SCREEN_CHECKS,
    description:
      "How presence is checked for this event: `zone` (its drawn zone), `screen` (this screen knows where it is; members must be within 100 yards of it or of another located screen, plus both phones' accuracy up to 50 m each), `other_screen` (this screen can't tell where it is, but another officer's can, so members must be near that one), `no_location` (no screen could tell where it is, so the code is required but distance isn't checked), or `not_open` / `closed` (outside the check-in window; nothing was stored).",
  })
  check: CheckInScreenCheck;
}

/**
 * The rotating check-in code for the host display (s22), as
 * `GET /v1/events/:eventId/attendance/check-in-token` returns it. Every field
 * is required, so oasdiff reports renaming or dropping one as breaking:
 * installed phones draw the QR and the countdown from them. The blocking
 * shipped-build check (`check:api-breaking:shipped`) sees that only once a
 * store build made from a contract with this schema is recorded; until then
 * `minted-check-in-token.contract.spec.ts` pins the fields.
 */
export class MintedCheckInTokenDto implements MintedCheckInToken {
  @ApiProperty({
    description:
      "The signed token for the current 30-second window. It is also inside `qrPayload`; a member's phone sends it back as `token` on check-in.",
  })
  token: string;

  @ApiProperty({
    example: '4KQ-88',
    description:
      'The short code a member can type instead of scanning: three letters or digits, a dash, two digits.',
  })
  manualCode: string;

  @ApiProperty({
    format: 'uri',
    description:
      "What the host screen draws as the QR: an `https://…/check-in` link the phone's camera opens.",
  })
  qrPayload: string;

  @ApiProperty({
    format: 'date-time',
    description:
      "When this token stops being the current one, on the server's clock. It stays redeemable for a further window or more after that.",
  })
  expiresAt: string;

  @ApiProperty({
    description:
      "Milliseconds until the token rotates, measured when it was minted. The host screen counts down from when it sent the request, on its own clock, so a phone's clock being off doesn't matter.",
  })
  rotatesInMs: number;
}

export class UpdateAttendanceDto {
  @ApiProperty({ enum: ['PRESENT', 'EXCUSED', 'ABSENT', 'LATE'] })
  @IsEnum(['PRESENT', 'EXCUSED', 'ABSENT', 'LATE'])
  status: EventAttendanceStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  excuse_reason?: string;
}

/**
 * Members marked by hand after an event (`events.md` § Marking attendance
 * by hand). Absent isn't offered: nobody is marked absent by picking them.
 */
export class MarkAttendanceByHandDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: 1000 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  user_ids: string[];

  @ApiProperty({ enum: ['PRESENT', 'LATE', 'EXCUSED'] })
  @IsEnum(['PRESENT', 'LATE', 'EXCUSED'])
  status: 'PRESENT' | 'LATE' | 'EXCUSED';
}

export class MarkAttendanceByHandResultDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'The members given a row now.',
  })
  marked: string[];

  @ApiProperty({
    description:
      'Picked members who already had a row (a check-in, an excuse, an earlier mark), kept as they were.',
  })
  already_marked: number;

  @ApiProperty({
    description:
      "Picked members the event doesn't invite (its roles, alumni the event doesn't name, or not in the chapter), left unmarked.",
  })
  not_invited: number;
}

export class AutoAbsentResultDto {
  @ApiProperty({
    description:
      'Number of members newly recorded ABSENT. 0 when the event is not mandatory and targets no roles, or when everyone required already has an attendance record.',
  })
  marked: number;
}

/** One attendance row, as `GET /v1/events/:eventId/attendance/me` returns it. */
export class EventAttendanceDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  event_id: string;

  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({ enum: ['PRESENT', 'EXCUSED', 'ABSENT', 'LATE'] })
  status: EventAttendanceStatus;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  check_in_time: string | null;

  @ApiProperty({ type: String, nullable: true })
  excuse_reason: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  marked_by: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The officer whose roll-call tick made this row, or null for a member's own check-in and every other mark. Only such a row can be unticked.",
  })
  checked_in_by: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      "The study time a host's Here or Late gave, in minutes. Null when the event's type counts no study hours, and on a member's own check-in.",
  })
  study_minutes?: number | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

/**
 * The caller's own attendance for an event. Wrapped rather than a bare row so
 * "no record" is `{ attendance: null }`, a JSON body, not an empty 200.
 */
export class MyAttendanceDto {
  @ApiProperty({
    type: EventAttendanceDto,
    nullable: true,
    description:
      "The caller's row, or null when they have none (not checked in, and not yet marked).",
  })
  attendance: EventAttendanceDto | null;
}

const ATTENDANCE_MARKS = ['PRESENT', 'LATE', 'EXCUSED'] as const;

/**
 * One tap on Take attendance (`events.md` § Take attendance): the mark to
 * set, or `null` to clear the one that stands (a tap on the chosen one).
 * The field must be sent either way, so a body that forgot it is never read
 * as "clear".
 */
export class SetAttendanceMarkDto {
  @ApiProperty({
    type: String,
    enum: ATTENDANCE_MARKS,
    nullable: true,
    description:
      'PRESENT (Here), LATE or EXCUSED, or null to clear the mark that stands.',
  })
  @ValidateIf((dto: SetAttendanceMarkDto) => dto.status !== null)
  @IsEnum(ATTENDANCE_MARKS)
  status: AttendanceMark | null;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: STUDY_MARK_MINUTES_MAX,
    description:
      'At an event whose type counts study hours, the study time this Here or Late gives, in minutes. Left out, it gives the whole session. Ignored for any other event and any other mark.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(STUDY_MARK_MINUTES_MAX)
  study_minutes?: number;
}

/** "Mark all here": the people the organizer's list showed as not marked. */
export class MarkAttendanceHereDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: 500 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  user_ids: string[];
}

export class MarkAttendanceHereResultDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'The members marked Here now.',
  })
  marked: string[];

  @ApiProperty({
    description:
      'Listed members who already had a mark (their own check-in, or one set since the list was read), kept as they were.',
  })
  already_marked: number;

  @ApiProperty({
    description:
      "Listed members the event doesn't invite (its roles, alumni it doesn't name, or not in the chapter), left unmarked.",
  })
  not_invited: number;
}

export class AttendanceRosterExcuseDto {
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'DECLINED'] })
  status: EventExcuseStatus;

  @ApiProperty()
  reason: string;

  @ApiProperty({ format: 'date-time', description: 'When it was sent.' })
  created_at: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  decided_by: string | null;

  @ApiProperty({ type: String, nullable: true })
  decided_by_name: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decided_at: string | null;
}

/** One person on Take attendance. */
export class AttendanceRosterRowDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    description:
      'Whether the event invites them today. False for a mark left from before their roles changed or they left the chapter; such a mark can be cleared but not set.',
  })
  invited: boolean;

  @ApiProperty({
    description:
      "Whether the event holds them to it, by the absence sweep's rule.",
  })
  required: boolean;

  @ApiProperty({
    type: String,
    enum: ['PRESENT', 'EXCUSED', 'ABSENT', 'LATE'],
    nullable: true,
    description:
      'PRESENT, LATE or EXCUSED is the mark that stands. ABSENT once check-in has closed with none. Null until then, and while their excuse still waits on a decision.',
  })
  status: EventAttendanceStatus | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "Who set the mark. Null for the member's own check-in, the absence sweep, and no mark.",
  })
  marked_by: string | null;

  @ApiProperty({ type: String, nullable: true })
  marked_by_name: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When they set it. A mark from before the time was kept answers when its row was made.',
  })
  marked_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the member checked themselves in, or was marked Here while check-in was open.',
  })
  check_in_time: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "The study time the mark gave, in minutes. Null when it gave none, a member's own check-in included.",
  })
  study_minutes: number | null;

  @ApiProperty({
    type: AttendanceRosterExcuseDto,
    nullable: true,
    description:
      'Their excuse for the event, if they sent one. A waiting one beside a Here or Late mark asks nothing until the mark is cleared.',
  })
  excuse: AttendanceRosterExcuseDto | null;
}

export class AttendanceRosterCountsDto {
  @ApiProperty({ description: 'Marked Here (PRESENT).' })
  here: number;

  @ApiProperty()
  late: number;

  @ApiProperty()
  excused: number;

  @ApiProperty({
    description:
      'Counted absent: check-in has closed and nothing says they came or were excused.',
  })
  absent: number;

  @ApiProperty({
    description:
      'No mark, and not counted absent yet (check-in is still open, or their excuse waits on a decision).',
  })
  not_marked: number;
}

/** `GET /v1/events/:eventId/attendance/roster`. */
export class AttendanceRosterDto {
  @ApiProperty({ format: 'uuid' })
  event_id: string;

  @ApiProperty({
    description:
      'Check-in has closed, so anyone left unmarked now counts as absent.',
  })
  closed: boolean;

  @ApiProperty({ type: AttendanceRosterCountsDto })
  counts: AttendanceRosterCountsDto;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "What Here gives at this event unless the host changes it, in minutes: the whole session. Null when the event's type counts no study hours.",
  })
  study_minutes: number | null;

  @ApiProperty({
    type: [AttendanceRosterRowDto],
    description:
      'Everyone the event invites, and anyone else with a row, by name.',
  })
  rows: AttendanceRosterRowDto[];
}
