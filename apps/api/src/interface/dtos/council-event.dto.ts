import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  COUNCIL_CHECK_IN_NAME_MAX,
  COUNCIL_EVENT_DESCRIPTION_MAX,
  COUNCIL_EVENT_GOING_MAX,
  COUNCIL_EVENT_LOCATION_MAX,
  COUNCIL_EVENT_NAME_MAX,
  COUNCIL_EVENT_NEEDS,
  COUNCIL_EVENT_NUMBER_MAX,
  COUNCIL_EVENT_ROLE_MAX,
  COUNCIL_EVENT_ROLES_MAX,
  type CouncilEventNeedKind,
} from '@repo/validation';
import type {
  ChapterCouncilEventDetail,
  ChapterCouncilEventGoingView,
  ChapterCouncilEventView,
} from '../../application/services/chapter-council-event.service';
import type {
  CouncilCheckInDone,
  CouncilCheckInMine,
  CouncilCheckInStart,
  CouncilScreenView,
} from '../../application/services/council-check-in.service';
import type {
  CouncilChapterEventView,
  CouncilEventChapterView,
  CouncilEventDetail,
  CouncilEventInput,
  CouncilEventLinks,
  CouncilEventPersonView,
  CouncilEventRow,
} from '../../application/services/council-event.service';
import type {
  CouncilEventTenant,
  CouncilEventView,
} from '../../application/services/council-event-views';
import type { CouncilEventPerson } from '#domain/entities/council-event.entity';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

/** More chapters than any council has. */
const PICKED_CHAPTERS_MAX = 200;
/** Longer than any code or pass we sign. */
const CODE_MAX = 200;

/** `POST /v1/council/events` and `PUT /v1/council/events/{id}` (#8909). */
export class SaveCouncilEventDto implements CouncilEventInput {
  @ApiProperty({ maxLength: COUNCIL_EVENT_NAME_MAX })
  @IsString()
  @Matches(/\S/, { message: 'Name the event.' })
  @MaxLength(COUNCIL_EVENT_NAME_MAX)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: COUNCIL_EVENT_DESCRIPTION_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUNCIL_EVENT_DESCRIPTION_MAX)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: COUNCIL_EVENT_LOCATION_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUNCIL_EVENT_LOCATION_MAX)
  location?: string | null;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  starts_at: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  ends_at: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    nullable: true,
    description:
      "The chapters it is for. Null for every chapter in the council; empty for the council's own people only.",
  })
  @ValidateIf((dto: SaveCouncilEventDto) => dto.chapter_ids !== null)
  @IsArray()
  @ArrayMaxSize(PICKED_CHAPTERS_MAX)
  @IsUUID(undefined, { each: true })
  chapter_ids: string[] | null;

  @ApiProperty({ enum: COUNCIL_EVENT_NEEDS, enumName: 'CouncilEventNeedKind' })
  @IsIn(COUNCIL_EVENT_NEEDS)
  need_kind: CouncilEventNeedKind;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    minimum: 1,
    maximum: COUNCIL_EVENT_NUMBER_MAX,
    description:
      'How many people for `number`; the percent of active members for `percent`.',
  })
  @ValidateIf((dto: SaveCouncilEventDto) => dto.need_value !== null)
  @IsInt()
  @Min(1)
  @Max(COUNCIL_EVENT_NUMBER_MAX)
  need_value: number | null;

  @ApiProperty({
    type: [String],
    description: 'For `roles`: who each chapter sends.',
  })
  @IsArray()
  @ArrayMaxSize(COUNCIL_EVENT_ROLES_MAX)
  @IsString({ each: true })
  @MaxLength(COUNCIL_EVENT_ROLE_MAX, { each: true })
  need_roles: string[];
}

/** `PUT /v1/council/events/{id}/check-in`. */
export class SetCouncilCheckInDto {
  @ApiProperty()
  @IsStrictBoolean()
  open: boolean;
}

export class CouncilEventTenantDto implements CouncilEventTenant {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What its mark shows; null for its initials.',
  })
  mark_text: string | null;

  @ApiProperty({
    example: '#6C2D7E',
    description:
      "What its mark is cut from: the color it picked, else its organization's, else Frapp's gold.",
  })
  color: string;
}

class CouncilEventBaseDto implements CouncilEventView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  location: string | null;

  @ApiProperty({ format: 'date-time' })
  starts_at: string;

  @ApiProperty({ format: 'date-time' })
  ends_at: string;

  @ApiProperty({ enum: COUNCIL_EVENT_NEEDS, enumName: 'CouncilEventNeedKind' })
  need_kind: CouncilEventNeedKind;

  @ApiProperty({ type: 'integer', nullable: true })
  need_value: number | null;

  @ApiProperty({ type: [String] })
  need_roles: string[];

  @ApiProperty()
  check_in_open: boolean;

  @ApiProperty({
    description:
      'Whether check-in has ever opened. Until it has, nobody being here means nothing.',
  })
  check_in_used: boolean;
}

export class CouncilEventRowDto
  extends CouncilEventBaseDto
  implements CouncilEventRow
{
  @ApiProperty({ type: [String], format: 'uuid', nullable: true })
  chapter_ids: string[] | null;
}

export class CouncilEventChapterDto
  extends CouncilEventTenantDto
  implements CouncilEventChapterView
{
  @ApiProperty({
    type: 'integer',
    description:
      'People, or roles for a `roles` event; 0 when nobody is asked.',
  })
  needed: number;

  @ApiProperty({
    type: 'integer',
    description: 'People here, or roles filled for a `roles` event.',
  })
  here: number;

  @ApiProperty({ type: 'integer' })
  people: number;
}

export class CouncilEventDetailDto
  extends CouncilEventRowDto
  implements CouncilEventDetail
{
  @ApiProperty({ type: [CouncilEventChapterDto] })
  chapters: CouncilEventChapterDto[];

  @ApiProperty({ type: 'integer' })
  people: number;
}

export class CouncilEventLinksDto implements CouncilEventLinks {
  @ApiProperty({ description: 'The page for a slide: it shows the live code.' })
  screen: string;

  @ApiProperty({ description: "What the picture's code holds." })
  picture: string;
}

export class CouncilEventSheetRowDto implements Omit<
  CouncilEventPersonView,
  'title'
> {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description: "Typed on the short form by someone who isn't on Frapp.",
  })
  typed: boolean;

  @ApiProperty({ type: [String] })
  roles: string[];

  @ApiProperty({ format: 'date-time' })
  checked_in_at: string;
}

export class CouncilEventPersonDto
  extends CouncilEventSheetRowDto
  implements CouncilEventPersonView
{
  @ApiProperty({ type: String, nullable: true })
  title: string | null;
}

export class CouncilChapterEventDto implements CouncilChapterEventView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ format: 'date-time' })
  starts_at: string;

  @ApiProperty({ type: 'integer' })
  needed: number;

  @ApiProperty({ type: 'integer' })
  here: number;
}

export class CouncilEventChapterDetailDto {
  @ApiProperty({ type: [CouncilEventPersonDto] })
  people: CouncilEventPersonDto[];

  @ApiProperty({
    type: [CouncilChapterEventDto],
    description:
      'What it was asked to send, and sent, at each event this semester, newest first.',
  })
  semester: CouncilChapterEventDto[];
}

// A chapter's side ---------------------------------------------------------------

export class ChapterCouncilEventDto
  extends CouncilEventBaseDto
  implements ChapterCouncilEventView
{
  @ApiProperty({ type: CouncilEventTenantDto })
  council: CouncilEventTenantDto;

  @ApiProperty({ type: 'integer' })
  needed: number;

  @ApiProperty({ type: 'integer' })
  here: number;

  @ApiProperty({ type: 'integer' })
  people: number;

  @ApiProperty({ type: 'integer', description: 'How many the chapter picked.' })
  going: number;

  @ApiProperty({
    enum: ['going', 'cant'],
    type: String,
    nullable: true,
    description: 'Whether the caller was picked, and what they said.',
  })
  my_pick: 'going' | 'cant' | null;

  @ApiProperty({
    type: [String],
    description: 'The roles it asks for that the caller fills.',
  })
  my_roles: string[];

  @ApiProperty({
    type: [String],
    description: 'The roles it asks for that nobody in the chapter fills.',
  })
  open_roles: string[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  my_check_in_at: string | null;
}

export class ChapterCouncilEventGoingDto implements ChapterCouncilEventGoingView {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty({ description: "They said they can't make it." })
  cant: boolean;

  @ApiProperty({ type: String, nullable: true })
  picked_by_name: string | null;
}

export class CouncilEventRolePersonDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  name: string;
}

export class ChapterCouncilEventRoleDto {
  @ApiProperty()
  label: string;

  @ApiProperty({ type: [CouncilEventRolePersonDto] })
  people: CouncilEventRolePersonDto[];

  @ApiProperty({
    description:
      "Chosen by the chapter, rather than holding the chapter's role of that name.",
  })
  chosen: boolean;
}

/** One of the chapter's own people on the sheet. */
export class ChapterCouncilEventPersonDto
  extends CouncilEventSheetRowDto
  implements CouncilEventPerson
{
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  user_id: string | null;
}

export class ChapterCouncilEventDetailDto
  extends ChapterCouncilEventDto
  implements ChapterCouncilEventDetail
{
  @ApiProperty({ type: [ChapterCouncilEventGoingDto] })
  going_people: ChapterCouncilEventGoingDto[];

  @ApiProperty({ type: [ChapterCouncilEventRoleDto] })
  roles: ChapterCouncilEventRoleDto[];

  @ApiProperty({ type: [ChapterCouncilEventPersonDto] })
  here_people: ChapterCouncilEventPersonDto[];
}

export class ListChapterCouncilEventsQueryDto {
  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Only events ending at or after this.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  since?: string;
}

export class AddCouncilEventGoingDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(COUNCIL_EVENT_GOING_MAX)
  @IsUUID(undefined, { each: true })
  user_ids: string[];
}

export class AnswerCouncilEventPickDto {
  @ApiProperty({ description: "The caller can't make it." })
  @IsStrictBoolean()
  cant: boolean;
}

export class ChooseCouncilEventRoleDto {
  @ApiProperty({ maxLength: COUNCIL_EVENT_ROLE_MAX })
  @IsString()
  @MaxLength(COUNCIL_EVENT_ROLE_MAX)
  label: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null clears the choice.',
  })
  @ValidateIf((dto: ChooseCouncilEventRoleDto) => dto.user_id !== null)
  @IsUUID()
  user_id: string | null;
}

// A scan -------------------------------------------------------------------------

export class CouncilScreenCodeDto {
  @ApiProperty({ description: 'What the QR holds.' })
  url: string;

  @ApiProperty({ type: 'integer' })
  rotates_in_ms: number;

  @ApiProperty({ type: 'integer' })
  window_ms: number;
}

export class CouncilScreenChapterDto extends CouncilEventTenantDto {
  @ApiProperty({ description: 'It has sent what was asked.' })
  lit: boolean;
}

export class CouncilScreenDto implements CouncilScreenView {
  @ApiProperty({ type: CouncilEventTenantDto })
  council: CouncilEventTenantDto;

  @ApiProperty()
  name: string;

  @ApiProperty()
  open: boolean;

  @ApiProperty({
    type: CouncilScreenCodeDto,
    nullable: true,
    description: 'Null while check-in is closed.',
  })
  code: CouncilScreenCodeDto | null;

  @ApiProperty({ type: 'integer' })
  people: number;

  @ApiProperty({ type: [CouncilScreenChapterDto] })
  chapters: CouncilScreenChapterDto[];
}

export class ReadCouncilScreenDto {
  @ApiPropertyOptional({
    enum: ['true'],
    description: "The page's first read, recorded as the screen opening.",
  })
  @IsOptional()
  @IsIn(['true'])
  opening?: 'true';
}

export class StartCouncilCheckInDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  event_id: string;

  @ApiProperty({ maxLength: CODE_MAX, description: 'The scanned code.' })
  @IsString()
  @MaxLength(CODE_MAX)
  token: string;
}

export class CouncilCheckInEventDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;
}

export class CouncilCheckInStartDto implements CouncilCheckInStart {
  @ApiProperty({
    description: 'Checks someone in to this event for the next ten minutes.',
  })
  pass: string;

  @ApiProperty({ type: CouncilCheckInEventDto })
  event: CouncilCheckInEventDto;

  @ApiProperty({ type: CouncilEventTenantDto })
  council: CouncilEventTenantDto;

  @ApiProperty({ type: [CouncilEventTenantDto] })
  chapters: CouncilEventTenantDto[];

  @ApiProperty({ type: [String] })
  roles: string[];
}

export class CouncilCheckInPassDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  event_id: string;

  @ApiProperty({ maxLength: CODE_MAX })
  @IsString()
  @MaxLength(CODE_MAX)
  pass: string;
}

export class TypedCouncilCheckInDto extends CouncilCheckInPassDto {
  @ApiProperty({ maxLength: COUNCIL_CHECK_IN_NAME_MAX })
  @IsString()
  @Matches(/\S/, { message: 'Enter your name.' })
  @MaxLength(COUNCIL_CHECK_IN_NAME_MAX)
  name: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  chapter_id: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: COUNCIL_EVENT_ROLE_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUNCIL_EVENT_ROLE_MAX)
  role?: string | null;
}

export class CouncilCheckInDoneDto implements CouncilCheckInDone {
  @ApiProperty({ type: CouncilCheckInEventDto })
  event: CouncilCheckInEventDto;

  @ApiProperty({ type: CouncilEventTenantDto })
  council: CouncilEventTenantDto;

  @ApiProperty({ type: CouncilEventTenantDto })
  chapter: CouncilEventTenantDto;

  @ApiProperty({ format: 'date-time' })
  checked_in_at: string;

  @ApiProperty({ description: 'They were on the sheet already.' })
  already: boolean;
}

export class CouncilCheckInHereDto
  extends CouncilCheckInDoneDto
  implements CouncilCheckInMine
{
  @ApiProperty({
    format: 'uuid',
    description: "The caller's line in `here_people`.",
  })
  check_in_id: string;

  @ApiProperty({ enum: COUNCIL_EVENT_NEEDS, enumName: 'CouncilEventNeedKind' })
  need_kind: CouncilEventNeedKind;

  @ApiProperty({ type: 'integer' })
  needed: number;

  @ApiProperty({ type: 'integer' })
  here: number;

  @ApiProperty({ type: [ChapterCouncilEventPersonDto] })
  here_people: ChapterCouncilEventPersonDto[];
}

export class CouncilCheckInMineDto {
  @ApiProperty({
    type: CouncilCheckInHereDto,
    nullable: true,
    description:
      "Null when the caller is in none of the event's chapters: show the form.",
  })
  here: CouncilCheckInHereDto | null;
}
