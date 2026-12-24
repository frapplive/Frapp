import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MemberCustomFieldValueDto } from './custom-field.dto';
import { ChatMuteEntryDto } from './chat-timeout.dto';

export class MemberProfileDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  user_id: string;

  @ApiProperty()
  chapter_id: string;

  @ApiProperty({ type: [String] })
  role_ids: string[];

  @ApiProperty({
    type: [String],
    deprecated: true,
    description:
      'Always empty. Custom roles were folded into ordinary roles (#4075) and appear in role_ids; kept for the mobile builds already in the stores.',
  })
  custom_role_ids: string[];

  @ApiProperty()
  has_completed_onboarding: boolean;

  @ApiProperty()
  created_at: string;

  @ApiProperty()
  updated_at: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The member's nickname in this chapter (#8231): set on single-member reads while the chapter has nicknames on, otherwise null. The member card shows it as the name, with display_name under it.",
  })
  nickname: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'First name (2026-12-07): everything but the last word of `display_name` unless the member set it.',
  })
  first_name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Last name (2026-12-07): the last word of `display_name` unless the member set it; null for a one-word name.',
  })
  last_name: string | null;

  @ApiProperty({ type: String, nullable: true })
  bio: string | null;

  @ApiProperty({ type: Number, nullable: true })
  graduation_year: number | null;

  @ApiProperty({ type: String, nullable: true })
  major: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The member\'s pronouns, like "she/her" (#6780), or null. Only they set them.',
  })
  pronouns: string | null;

  @ApiProperty({ type: String, nullable: true })
  current_city: string | null;

  @ApiProperty({ type: String, nullable: true })
  current_company: string | null;

  @ApiProperty({
    description:
      'The preferred contact address (#8944): one they added, else their sign-in email.',
  })
  email: string;

  @ApiProperty({
    type: [String],
    description: 'The other emails they share, sign-in email first.',
  })
  other_emails: string[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The member's own phone number (#3711), stored E.164 when it is a valid number (#5798), else as typed, or null. Clients show it with `formatPhone` (`@repo/formatting`). Only they set it.",
  })
  phone: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "The member's birthday month, 1-12, when they share it with their chapter (#4959); null when they don't or set none.",
  })
  birthday_month: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The day of `birthday_month`, under the same rule. The year is never sent.',
  })
  birthday_day: number | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The member's pledge class, one of `GET /v1/pledge-classes`, or null.",
  })
  pledge_class_id: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The number an officer once typed for the member (#3939), or null. It no longer decides the fraternal order (#6529); `fraternal_position` does.',
  })
  order_number: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    required: false,
    description:
      "The member's place inside their pledge class, lowest first (#6529), or null: unplaced members follow the placed ones by last name. The chapter-wide number (1 to N across actives) is derived from class order, this and the last name; it is never stored.",
  })
  fraternal_position?: number | null;

  @ApiProperty({
    description:
      "Whether the member holds the chapter's Alumni system role, resolved " +
      'the same way GET /alumni resolves it — a directory splitting actives ' +
      'from alumni filters on this rather than on role ids.',
  })
  is_alumni: boolean;

  @ApiPropertyOptional({
    type: MemberCustomFieldValueDto,
    isArray: true,
    description:
      'Custom-field values, present only on single-member reads and ' +
      'already filtered to the fields the requesting viewer may see.',
  })
  custom_fields?: MemberCustomFieldValueDto[];

  @ApiPropertyOptional({
    description:
      'Whether the requesting viewer may remove this member from the chapter ' +
      '(DELETE /v1/members/{id}): they hold members:remove, it is not their ' +
      'own profile, and the member ranks below them. Present only on ' +
      'single-member reads.',
  })
  viewer_can_remove?: boolean;

  @ApiPropertyOptional({
    description:
      "Whether the requesting viewer may fix this member's name and " +
      'graduation year (PATCH /v1/members/{id}/profile): they hold ' +
      'roles:manage, it is not their own profile, the member ranks below ' +
      'them or at their own rank, and the member is in no other chapter. ' +
      'Present only on ' +
      'single-member reads.',
  })
  viewer_can_edit_profile?: boolean;

  @ApiPropertyOptional({
    description:
      'Whether the requesting viewer may time this member out of chat or ' +
      'lift their timeout (PUT/DELETE /v1/members/{id}/chat-timeout): they ' +
      'hold members:timeout, it is not their own profile, the member is not ' +
      'the President, and the member ranks below them. Present only on ' +
      'single-member reads.',
  })
  viewer_can_timeout?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      "Until when the member can't post or react in the chapter's channels. " +
      'Set only for the member themselves and for a viewer who can time ' +
      'out; null otherwise and when there is no timeout.',
  })
  chat_timeout_until?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    deprecated: true,
    description:
      'Always null: timeouts carry no reason since #8299. Kept for phone ' +
      'builds already in stores.',
  })
  chat_timeout_reason?: string | null;

  @ApiPropertyOptional({
    description:
      'Whether the requesting viewer may mute or unmute this member in a ' +
      'channel (PUT/DELETE /v1/members/{id}/chat-mutes/{channelId}): they ' +
      'hold members:mute, it is not their own profile, the member is not ' +
      'the President, and the member ranks below them. Present only on ' +
      'single-member reads.',
  })
  viewer_can_mute?: boolean;

  @ApiPropertyOptional({
    type: [ChatMuteEntryDto],
    description:
      "The member's mutes, each a channel id or null for every channel. " +
      'Set only for the member themselves and for a viewer who can mute, and ' +
      'only for channels that viewer reads; empty otherwise.',
  })
  chat_mutes?: ChatMuteEntryDto[];
}

/**
 * The chapter roster projected to display fields only — `GET /v1/members/roster`.
 *
 * Deliberately narrow: id, name, avatar, the name's role color (#3485) and
 * the member's title (#6449).
 * Chat resolves message authors and DM titles on the client by `users.id`, and
 * {@link MemberProfileDto} would put the whole chapter's
 * `email`/`bio`/`graduation_year`/`current_city`/`current_company` on every
 * member's device to render a name (#1000, #986). `role_color` is computed on
 * the server so a client never needs `role_ids` to paint one.
 *
 * Carrying a real response DTO is load-bearing rather than tidy: without one the
 * exporter records a bare `200` with no schema and `openapi-typescript` infers
 * the body as `never`, which is exactly why the mobile channel selectors
 * hand-parse `unknown` today. This route ships typed.
 */
export class MemberRosterEntryDto {
  @ApiProperty({ description: 'users.id — the id chat carries as sender_id' })
  user_id: string;

  @ApiProperty({
    description:
      "May be an empty string: the column is NOT NULL DEFAULT '', so clients " +
      'treat empty as unresolved rather than rendering a blank name.',
  })
  display_name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The member's nickname in this chapter (#8231), or null, also while the chapter has nicknames off. Chat and mentions show it in place of display_name; minutes, tasks and records keep the real name.",
  })
  nickname: string | null;

  /**
   * The member's photo as a signed URL (`ProfilePhotoUrlService`), or null for
   * initials. Web chat draws it beside each message through
   * `useMemberDisplayNames().avatarFor` (#732); mobile does not yet (#2884).
   */
  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Color (palette or readable custom, `isPaintableRoleColor`) of the member’s highest-ranked colored role (lowest `display_order`), or null when none of their roles has one. Chat paints the author’s name in it.',
  })
  role_color: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The member's title: their highest-ranked office's name (a role in one of the chapter's tiers, or the President's role; never a role outside the tiers, a role members pick themselves, Everyone or Actives), or null when they hold no office. The same rule as `GET /v1/channels/{id}/members`.",
  })
  title: string | null;
}

/**
 * A birthday a member shares with their chapter (#4959), for the calendar:
 * who, and the month and day. Never the year.
 */
export class MemberBirthdayDto {
  @ApiProperty({ description: 'users.id' })
  id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({ minimum: 1, maximum: 12 })
  birthday_month: number;

  @ApiProperty({
    minimum: 1,
    maximum: 31,
    description:
      'The day of the month. A 29 February birthday falls on 28 February outside leap years (`birthdayDateInYear` in `@repo/validation`).',
  })
  birthday_day: number;
}

export class MemberPhoneReachDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    enum: ['on', 'off', 'unknown', 'web_only'],
    description:
      "From the member's current phones (the one opened last, and any opened within 30 days of it). `on`: a current phone shows Frapp notifications. `off`: none does, and the phone opened last says off. `unknown`: none does, and the phone opened last is on a build that has not said yet. `web_only`: no phone signed in.",
  })
  state: 'on' | 'off' | 'unknown' | 'web_only';

  @ApiProperty({
    enum: ['ios', 'android'],
    nullable: true,
    type: String,
    description: 'Platform of the phone opened last, when its label says.',
  })
  platform: 'ios' | 'android' | null;

  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'When the member last opened the app on any phone.',
  })
  last_opened_at: string | null;
}

export class MemberPhoneReachListDto {
  @ApiProperty({
    enum: ['chapter', 'self'],
    description:
      '`chapter` for officers who can invite members or manage roles; anyone else gets `self`, only their own entry.',
  })
  scope: 'chapter' | 'self';

  @ApiProperty({ type: MemberPhoneReachDto, isArray: true })
  members: MemberPhoneReachDto[];
}

/** The caller's own nickname in their current chapter (#8231). */
export class OwnNicknameDto {
  @ApiProperty({ type: String, nullable: true })
  nickname: string | null;

  @ApiProperty({
    description:
      'Whether the chapter lets members pick nicknames; while false, PATCH is refused and nobody sees one.',
  })
  enabled: boolean;
}
