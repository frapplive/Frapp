import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type {
  OtherChaptersView,
  OtherChapterView,
  OutsideChapterView,
  OutsidePersonCardView,
  OutsidePersonView,
  OutsideTenantView,
} from '../../application/services/other-chapters.service';
import type {
  SharedFinderState,
  SharedReach,
} from '#domain/entities/shared-conversation.entity';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { CouncilEventTenantDto } from './council-event.dto';
import { FindableDto, SHARED_FINDER_STATES } from './shared-conversation.dto';

const SHARED_REACHES = [
  'open',
  'request',
  'sent',
] as const satisfies readonly SharedReach[];

const CARD_REACHES = [
  ...SHARED_REACHES,
  'none',
] as const satisfies readonly OutsidePersonCardView['reach'][];

export class SearchOutsidePeopleQueryDto {
  @ApiProperty({
    minLength: 2,
    maxLength: 80,
    description:
      'The start of words in a name, a role or a job. For a caller who isn’t an officer, only in a name, and two letters are a whole word of it.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  q: string;
}

export class OutsideTenantDto
  extends CouncilEventTenantDto
  implements OutsideTenantView
{
  @ApiProperty({ enum: ['chapter', 'council'] })
  kind: 'chapter' | 'council';
}

export class OutsideSchoolDto {
  @ApiProperty()
  name: string;
}

export class OutsideChapterDto
  extends OutsideTenantDto
  implements OutsideChapterView
{
  @ApiProperty({
    type: () => OutsideSchoolDto,
    description: 'The school it shares with the caller’s chapter or council.',
  })
  school: OutsideSchoolDto;
}

/** `GET /v1/other-chapters`. */
export class OtherChaptersDto implements OtherChaptersView {
  @ApiProperty({
    enum: SHARED_FINDER_STATES,
    enumName: 'SharedFinderState',
    description: 'As on `GET /v1/shared-conversations`.',
  })
  state: SharedFinderState;

  @ApiProperty({
    type: () => [OutsideChapterDto],
    description:
      'Only those with someone the caller can write to or ask. Empty unless `state` is `open`.',
  })
  chapters: OutsideChapterDto[];
}

/**
 * Someone the caller can write to or ask. A person found in two chapters is two
 * of these, so a list is keyed by the person and the chapter.
 */
export class OutsidePersonDto implements OutsidePersonView {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    description: 'Their own name, never the nickname their chapter gave them.',
  })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Their role there, in that chapter’s own words. Null for someone who does no job.',
  })
  title: string | null;

  @ApiProperty({ type: () => OutsideTenantDto })
  chapter: OutsideTenantDto;

  @ApiProperty({
    enum: SHARED_REACHES,
    enumName: 'SharedReach',
    description:
      '`open` starts a conversation with `POST /v1/shared-conversations`. `request` asks first, with `POST /v1/shared-conversations/requests`. `sent` is already asked, and can’t be again.',
  })
  reach: SharedReach;

  @ApiProperty({
    description:
      'The caller can put them in a group with `POST /v1/shared-conversations/groups`.',
  })
  can_group: boolean;
}

/** `GET /v1/other-chapters/people`. */
export class OutsidePeopleDto {
  @ApiProperty({
    type: () => [OutsidePersonDto],
    maxItems: 20,
    description: 'At most 20.',
  })
  people: OutsidePersonDto[];
}

/** `GET /v1/other-chapters/group-people`. */
export class GroupPeopleDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Empty for someone who can’t start a group. Nothing says why anyone is missing.',
  })
  user_ids: string[];
}

/** `GET /v1/other-chapters/{chapterId}`. */
export class OtherChapterDto implements OtherChapterView {
  @ApiProperty({ type: () => OutsideTenantDto })
  chapter: OutsideTenantDto;

  @ApiProperty({
    type: () => OutsideSchoolDto,
    description: 'The school it shares with the caller’s chapter or council.',
  })
  school: OutsideSchoolDto;

  @ApiProperty({
    type: () => [OutsidePersonDto],
    description: 'Empty for a council, whose people are all in `officers`.',
  })
  exec: OutsidePersonDto[];

  @ApiProperty({
    type: () => [OutsidePersonDto],
    description: 'Everyone else who does a job.',
  })
  officers: OutsidePersonDto[];

  @ApiProperty({
    type: () => [OutsidePersonDto],
    description:
      'People who do no job and let others find them. Empty for a council.',
  })
  members: OutsidePersonDto[];
}

/** `PUT /v1/other-chapters/me`. */
export class SetFindableDto {
  @ApiProperty()
  @IsStrictBoolean()
  on: boolean;
}

export class FindableSettingDto {
  @ApiProperty({
    type: () => FindableDto,
    nullable: true,
    description: 'As on `GET /v1/shared-conversations`.',
  })
  findable: FindableDto | null;
}

/** `GET /v1/other-chapters/{chapterId}/people/{userId}`. */
export class OutsidePersonCardDto
  extends OmitType(OutsidePersonDto, ['reach'])
  implements OutsidePersonCardView
{
  @ApiProperty({
    enum: CARD_REACHES,
    enumName: 'SharedCardReach',
    description:
      'As on a person in a list, and `none` for someone in a conversation or a request with the caller who can’t be written to anew.',
  })
  reach: OutsidePersonCardView['reach'];

  @ApiProperty({ type: Number, nullable: true })
  class_year: number | null;

  @ApiProperty({ type: String, nullable: true })
  bio: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The conversation the caller already has with them.',
  })
  channel_id: string | null;

  @ApiProperty({ description: 'The caller blocked them.' })
  blocked: boolean;
}
