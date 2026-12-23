import {
  IsString,
  IsOptional,
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  Equals,
  IsIn,
  IsUUID,
  ValidateBy,
} from 'class-validator';
import { applyDecorators } from '@nestjs/common';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  INVITE_CARD_STATES,
  INVITE_FUNNEL_STEPS,
  INVITE_JOIN_FAILURE_REASONS,
  INVITE_SIGN_IN_METHODS,
  isInviteEmail,
  MAX_INVITE_EMAILS,
  type InviteCardState,
  type InviteFunnelStep,
  type InviteFunnelStepInput,
  type InviteJoinFailureReason,
  type InviteSignInMethod,
} from '@repo/validation';
import type {
  InvitedList,
  InvitedRow,
  InvitedStatus,
} from '../../application/services/invited-list';
import type {
  BulkEmailInviteResult,
  InviteListItem,
  InviteStatus,
} from '../../application/services/invite.service';
import type {
  InviteLinkState,
  InvitePreview,
  PendingInvite,
} from '../../application/services/invite.service';
import type {
  InviteCard,
  InviteHouse,
  InviteHouseRoom,
  InviteSharer,
} from '../../application/services/invite-card.service';
import { HouseClassDto } from './house.dto';
import { MAX_INVITE_EXTRA_ROLES } from '#domain/utils/invite-reach';

/**
 * #422: `role` is optional on all three create routes. Omitting it falls back
 * to the chapter's configured `default_invite_role_id`, then to the seeded
 * Everyone role (the floor every member holds, #5802), so a caller that never learned about
 * roles still issues a sensible invite, and a chapter that set a default does
 * not have to restate it on every call. Naming a role still wins, so no existing caller changes
 * behaviour.
 */
const ROLE_DESCRIPTION =
  "Role name to assign: one of the chapter's roles (400 otherwise), ranked below the caller and never one carrying `*` (403 otherwise; #1830). Omit to use the chapter's configured default invite role.";

const PROSPECT_DESCRIPTION =
  'The prospect this invite is sent from, whom redeeming it marks joined. Needs `rush:bid` too (403 otherwise), with Recruitment on. 404 when they aren’t this chapter’s, 409 when they withdrew.';

const EXTRA_ROLES_DESCRIPTION = `Other roles joining grants beside \`role\` (#8315), by name; duplicates are ignored, at most ${MAX_INVITE_EXTRA_ROLES}. Each must be one of the chapter's roles (400 \`invite.role_unknown\`), never the Everyone role, a base role (New Member, Actives, Alumni) or \`role\` itself (400 \`invite.extra_role_invalid\`), and within the caller's reach as \`role\` must be (403). Redeem checks each again against the sender's reach then and leaves out any that no longer passes.`;

/**
 * `extra_roles` on the create routes (#8315). The service deduplicates and
 * checks each name; this caps the body and its types.
 */
function ExtraRolesProperty(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      description: EXTRA_ROLES_DESCRIPTION,
      type: [String],
      maxItems: MAX_INVITE_EXTRA_ROLES,
    }),
    IsOptional(),
    IsArray(),
    ArrayMaxSize(MAX_INVITE_EXTRA_ROLES),
    IsString({ each: true }),
  );
}

export class CreateInviteDto {
  @ApiPropertyOptional({ description: ROLE_DESCRIPTION })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ format: 'uuid', description: PROSPECT_DESCRIPTION })
  @IsOptional()
  @IsUUID()
  rush_candidate_id?: string;

  @ExtraRolesProperty()
  extra_roles?: string[];
}

/**
 * The web composer's own check (`isInviteEmail`), so an address it lets
 * through is never the one that 400s the whole batch here.
 */
function IsInviteEmail() {
  return ValidateBy(
    {
      name: 'isInviteEmail',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isInviteEmail(value),
        defaultMessage: () => 'each value in emails must be an email',
      },
    },
    { each: true },
  );
}

export class BulkEmailInviteDto {
  @ApiPropertyOptional({ description: ROLE_DESCRIPTION })
  @IsOptional()
  @IsString()
  role?: string;

  @ExtraRolesProperty()
  extra_roles?: string[];

  @ApiProperty({
    description: 'Email addresses to invite, one invite token per address',
    type: [String],
  })
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_INVITE_EMAILS)
  @IsInviteEmail()
  emails: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: `${PROSPECT_DESCRIPTION} Only with one address (400 otherwise).`,
  })
  @IsOptional()
  @IsUUID()
  rush_candidate_id?: string;
}

export class RedeemInviteDto {
  @ApiProperty()
  @IsString()
  token: string;

  /**
   * The user's agreement to the current Terms (#2302). Required, as `true`,
   * only when the caller hasn't accepted the current Terms; `GET
   * /v1/users/me/legal-acceptance` says which. The server stamps the record,
   * so this is the user's claim, not the record itself. The join screens send
   * it on every join (#5625): their Terms line under the buttons ("By joining
   * you agree to…", `terms` in `join-words.ts`) is the agreement, and
   * the old checkbox (`LEGAL_ACCEPTANCE_LABEL`) is gone from them.
   */
  @ApiPropertyOptional({
    description:
      'True when the user agreed to the current Terms of Service and Privacy Policy: the join screens send it on every join, under their one-line Terms notice. Needed only if they have not accepted the current version.',
  })
  @IsOptional()
  @IsStrictBoolean()
  @Equals(true, {
    message: 'Terms of Service and Privacy Policy must be accepted',
  })
  accept_terms_privacy?: boolean;

  /**
   * The join screens' "Already a member?" check (#5775). When true, a member
   * of the chapter with the caller's full name or verified address refuses the
   * join with 409 `invite.possible_existing_member` before the token is used,
   * and its message names that member. "Join with this account" sends the redeem
   * again without it. Older builds never send it and join as before.
   */
  @ApiPropertyOptional({
    description:
      "True to refuse the join (409 `invite.possible_existing_member`, the token left unused) when a member of the chapter has the caller's full name or verified address, so the join screen can ask whether they are already in under another account.",
  })
  @IsOptional()
  @IsStrictBoolean()
  check_existing_member?: boolean;
}

/**
 * A step of the invite card funnel (#5663), `POST /v1/invites/funnel`. The
 * optional fields belong to one step each; the API keeps only the ones the
 * step may carry (`inviteFunnelProperties`).
 */
export class InviteFunnelStepDto implements InviteFunnelStepInput {
  @ApiProperty({ description: 'The invite token, as the join link carries it' })
  @IsString()
  token: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'A random id the card mints once per visit, so the steps of one visit form one funnel.',
  })
  @IsUUID()
  visit_id: string;

  @ApiProperty({ enum: INVITE_FUNNEL_STEPS })
  @IsIn(INVITE_FUNNEL_STEPS)
  step: InviteFunnelStep;

  @ApiPropertyOptional({
    enum: INVITE_SIGN_IN_METHODS,
    description: 'The way in tapped, for `sign-in-started`.',
  })
  @IsOptional()
  @IsIn(INVITE_SIGN_IN_METHODS)
  method?: InviteSignInMethod;

  @ApiPropertyOptional({
    enum: INVITE_CARD_STATES,
    description: 'The state the card showed, for `card-viewed`.',
  })
  @IsOptional()
  @IsIn(INVITE_CARD_STATES)
  state?: InviteCardState;

  @ApiPropertyOptional({
    description:
      'Whether the visitor was already signed in, for `card-viewed`.',
  })
  @IsOptional()
  @IsStrictBoolean()
  signed_in?: boolean;

  @ApiPropertyOptional({
    enum: INVITE_JOIN_FAILURE_REASONS,
    description: 'Why the join failed, for `join-failed`.',
  })
  @IsOptional()
  @IsIn(INVITE_JOIN_FAILURE_REASONS)
  reason?: InviteJoinFailureReason;
}

export class PreviewInviteDto {
  @ApiProperty({ description: 'The invite token, as the join link carries it' })
  @IsString()
  token: string;
}

/** `InvitePreview` in `invite.service.ts`, for the contract (#3352). */
export class InvitePreviewResponseDto implements InvitePreview {
  @ApiProperty()
  chapter_name: string;

  @ApiProperty()
  university: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      "The chapter's text mark: its short name, else its Greek letters if it shows them, else null. Never letters the chapter hides, nor those of an organization that never displays them (such as Phi Gamma Delta), whatever the chapter's stored switch says (#3421).",
  })
  mark_text: string | null;

  @ApiProperty({ nullable: true, type: String })
  accent_color: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      "The display name of the officer who made the invite (for a member's copy, the chapter link's maker, not the sharer), in full as they set it, or null when it can't be read. Sent before sign-in; shipped builds read it.",
  })
  invited_by: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'The role name joining grants, or null when it names none: the invite grants only the Everyone role every member holds (#4191), or the invite role is gone and the chapter has no Everyone role to fall back to',
  })
  role: string | null;

  @ApiProperty({
    type: [String],
    description:
      'The other roles joining grants beside `role` (#8315), by their current names: only those the redeem would still grant. Empty when there are none, and on a link that does not work.',
  })
  extra_roles: string[];

  @ApiProperty()
  expires_at: string;
}

/** `InviteSharer` (#6560): who saved the visitor a seat, without a full name. */
export class InviteSharerDto implements InviteSharer {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Their first name, or null when they have set none.',
  })
  first_name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Their last name's first letter, capitalised, or null for a one-word name. The sharer's full name is never sent before sign-in (the card's `invited_by` names the officer who made the invite, not the sharer).",
  })
  last_initial: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Their highest office in the chapter ("Treasurer"), or null when they hold none.',
  })
  role_title: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A short-lived signed address for their photo; null when they have none, and always null on a link that does not work.',
  })
  avatar_url: string | null;
}

/** `InviteHouseRoom` (#6560): one lit room, a face and initials only. */
export class InviteHouseRoomDto implements InviteHouseRoom {
  @ApiProperty({
    format: 'uuid',
    description:
      'The membership id, so a signed-in member can find their own room.',
  })
  id: string;

  @ApiProperty({
    description:
      'The letters the face shows without a photo ("EB"). No names before sign-in.',
  })
  initials: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A short-lived signed address for their photo, or null for initials.',
  })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Their class, one of `classes`, or null: they sit on the unlabelled floor.',
  })
  pledge_class_id: string | null;

  @ApiProperty({ format: 'date-time', description: 'When they joined.' })
  joined_at: string;
}

/** `InviteHouse` (#6560): `GET /v1/house` with the names taken off. */
export class InviteHouseDto implements InviteHouse {
  @ApiProperty({
    type: HouseClassDto,
    isArray: true,
    description: "The chapter's classes, oldest first.",
  })
  classes: HouseClassDto[];

  @ApiProperty({
    type: InviteHouseRoomDto,
    isArray: true,
    description:
      "The chapter's active members in the Directory's fraternal order (the card has no last names to sort by). Alumni have moved out.",
  })
  members: InviteHouseRoomDto[];

  @ApiProperty({
    description:
      'How many personal invites wait: one dark room each. Only a count.',
  })
  invited_pending: number;
}

/**
 * The invite screen's card (#5625): `InviteDetails` in `invite.service.ts`,
 * plus its sharer and house (`InviteCard`, #6560).
 */
export class InviteDetailsResponseDto
  extends InvitePreviewResponseDto
  implements InviteCard
{
  @ApiProperty({
    type: InviteSharerDto,
    nullable: true,
    description:
      "Who saved the visitor a seat (#6560): the member whose copy of the chapter link this is, or a personal invite's sender, while they are still in the chapter. Null for a chapter link nobody shared, or one whose sharer has left: the chapter's mark stands in.",
  })
  sharer: InviteSharerDto | null;

  @ApiProperty({
    type: InviteHouseDto,
    nullable: true,
    description:
      "The chapter's house with its members' faces (#6560), for a live link only. Null for a link that does not work, which draws a greyed outline with no counts and no faces.",
  })
  house: InviteHouseDto | null;

  @ApiProperty({
    enum: ['live', 'expired', 'used', 'off', 'locked'],
    description:
      "Whether the link still works: `live`; `expired`; `used` (a personal invite someone already joined with); `off` (revoked, or its sender can no longer grant its role); `locked` (a working link into a chapter whose subscription is inactive, so it can't take new members until it's restored). Only `live` can be joined.",
  })
  state: InviteLinkState;

  @ApiProperty({
    format: 'uuid',
    description:
      "The invite's chapter, so a signed-in visitor already in it is told so instead of offered Join.",
  })
  chapter_id: string;

  @ApiProperty({
    description:
      'How many members the chapter has now. 0 when the link does not work: only a live link earns the count.',
    example: 41,
  })
  member_count: number;

  @ApiProperty({
    format: 'date-time',
    description:
      'When the invite was made, for a dead card ("sent it on Friday, November 14").',
  })
  sent_at: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      "The chapter's designation as its settings store it, or null when it has set none. Left out of a link that does not work.",
    example: 'Epsilon Chi',
  })
  designation?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'The year the chapter was founded, or null when it has set none that reads as a year. Left out of a link that does not work.',
    example: 1919,
  })
  founded_year?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      "The school's short name, or null when the chapter has set none. Left out of a link that does not work.",
    example: 'RPI',
  })
  school_short?: string | null;
}

/** One row of `GET /v1/invites/mine` (`PendingInvite`, #3776). */
export class PendingInviteDto
  extends InvitePreviewResponseDto
  implements PendingInvite
{
  @ApiProperty({ format: 'uuid', description: 'The invite’s chapter.' })
  chapter_id: string;

  @ApiProperty({
    description:
      'The single-use token, for redeem. Returned only because the invite was emailed to the address Auth verified for the caller.',
  })
  token: string;
}

const INVITE_STATUSES: InviteStatus[] = [
  'pending',
  'joined',
  'expired',
  'revoked',
];

/** One row of `GET /v1/invites` (`InviteListItem`, #3607). */
export class InviteListItemDto implements InviteListItem {
  @ApiProperty()
  id: string;

  @ApiProperty({
    description:
      'The single-use token. Clients build the join link from it; they never show it.',
  })
  token: string;

  @ApiProperty({ description: 'The role name joining grants' })
  role: string;

  @ApiProperty({
    type: [String],
    description:
      'The other roles joining grants beside `role` (#8315), by their current names; a role deleted since is left out.',
  })
  extra_roles: string[];

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'The address the invite was emailed to, or null for a share-link invite',
  })
  email: string | null;

  @ApiProperty({
    enum: INVITE_STATUSES,
    enumName: 'InviteStatus',
    description:
      'pending: still joinable. joined: someone joined with it. expired: unused past expires_at. revoked: an officer revoked it.',
  })
  status: InviteStatus;

  @ApiProperty()
  expires_at: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Set when it was used, and also when it was revoked',
  })
  used_at: string | null;

  @ApiProperty({ nullable: true, type: String })
  revoked_at: string | null;

  @ApiProperty()
  created_at: string;

  @ApiProperty({
    description:
      'True for the chapter link (#3353): anyone with it joins until it expires or an officer turns it off, so it never reads joined.',
  })
  reusable: boolean;
}

/** One row of `GET /v1/invites/invited` (#6449). */
export class InvitedRowDto implements InvitedRow {
  @ApiProperty({ description: 'The invite’s id: what revoke names.' })
  id: string;

  @ApiProperty({
    description:
      'The token. Clients build the join link from it; they never show it.',
  })
  token: string;

  @ApiProperty({ description: 'The role name joining grants' })
  role: string;

  @ApiProperty({
    type: [String],
    description:
      'The other roles joining grants beside `role` (#8315), by their current names; a role deleted since is left out.',
  })
  extra_roles: string[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'The address it was emailed to, or null for a link',
  })
  email: string | null;

  @ApiProperty({
    description: 'True for a chapter link, which many people join with.',
  })
  reusable: boolean;

  @ApiProperty({
    enum: ['pending', 'joined', 'expired'],
    description:
      'pending: still joinable (every `waiting` row). joined: this row is about someone who joined with it. expired: it ran out unused.',
  })
  status: InvitedStatus;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  expires_at: string;

  @ApiProperty({ format: 'uuid', description: 'Who sent or made it.' })
  invited_by_id: string;

  @ApiProperty({
    description: 'Their name; empty when they can’t be resolved.',
  })
  invited_by_name: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Who joined, on a `joined` row. Null on the others, and on a join that can’t be tied to a current member.',
  })
  joined_user_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  joined_name: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When they joined; null unless `joined`.',
  })
  joined_at: string | null;

  @ApiProperty({
    description:
      'How many current members joined with this invite: 0 or 1 for an emailed invite, any number for a chapter link.',
  })
  use_count: number;
}

/** `GET /v1/invites/invited` (#6449): Directory's Invited list. */
export class InvitedListDto implements InvitedList {
  @ApiProperty({
    type: () => [InvitedRowDto],
    description:
      'Still joinable, newest first: emailed invites and live chapter links. Its length is the Invited count.',
  })
  waiting: InvitedRowDto[];

  @ApiProperty({
    type: () => [InvitedRowDto],
    description:
      'Joined, or ran out, in the last 14 days, the most recent first. One row per person who joined, so a chapter link two people used is two rows. Revoked invites are not listed.',
  })
  recent: InvitedRowDto[];
}

/** `GET /v1/invites/chapter-link` (#3353; a link per role since #5633). */
export class ChapterLinkResponseDto {
  @ApiProperty({
    type: InviteListItemDto,
    nullable: true,
    description:
      "For builds from before #5633, which showed one link and replaced it with a body-less POST: the link that POST turns off, the default role's (`default_role`). Null when that role has none.",
  })
  link: InviteListItemDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The role a POST with no role makes a link for: the chapter default invite role, or the caller's own rank's member role when the default is above them. The role picker starts on it. Null when the caller can invite into neither.",
  })
  default_role: string | null;

  @ApiProperty({
    type: InviteListItemDto,
    isArray: true,
    description:
      "The chapter's links that no officer has turned off, expired or not (status says which), at most one per role, newest first. Only those granting a role the caller could invite someone into.",
  })
  links: InviteListItemDto[];
}

/** One member's own copy of the chapter link (#6560). */
export class ChapterLinkShareDto {
  @ApiProperty({
    description:
      "The copy's token. Clients build the join link from it, as from any invite token; whoever opens it sees who shared it.",
  })
  token: string;

  @ApiProperty({
    description:
      "The role joining with it grants. Only the default role's link with no other roles is ever shared this way (#8315).",
  })
  role: string;

  @ApiProperty({
    format: 'date-time',
    description:
      "When it stops working: the chapter link's own expiry. Turning that link off, or making a new one, stops every copy.",
  })
  expires_at: string;
}

/** `GET /v1/invites/chapter-link/mine` (#6560). */
export class MyChapterLinkShareResponseDto {
  @ApiProperty({
    type: ChapterLinkShareDto,
    nullable: true,
    description:
      "The caller's copy of the chapter's live link for its default invite role, or null when there is none to copy (an officer makes the link).",
  })
  link: ChapterLinkShareDto | null;
}

/** `POST /v1/invites/chapter-link`'s body (#5633). */
export class CreateChapterLinkDto {
  @ApiPropertyOptional({
    description: `The role the link grants. ${ROLE_DESCRIPTION} Making a link for a role turns off that role's old link only.`,
  })
  @IsOptional()
  @IsString()
  role?: string;

  @ExtraRolesProperty()
  extra_roles?: string[];
}

/** `GET /v1/invites/roles` (#4546). */
export class InvitableRolesDto {
  @ApiProperty({
    type: [String],
    description:
      'Ids of the roles the caller may invite someone into. Match them against GET /v1/roles for names.',
  })
  role_ids: string[];
}

/** `POST /v1/invites/email`'s answer (`BulkEmailInviteResult`). */
export class BulkEmailInviteResponseDto implements BulkEmailInviteResult {
  @ApiProperty({ type: InviteListItemDto, isArray: true })
  invites: InviteListItemDto[];

  @ApiProperty({
    type: [String],
    description:
      'Addresses whose invite was created but whose email did not send. Their invites still work as links.',
  })
  failed: string[];
}
