import { ApiPropertyOptional } from '@nestjs/swagger';
import { INBOX_FIRST_PAGE_SIZE, TASK_LIST_PAGE_SIZE } from '@repo/validation';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional } from 'class-validator';
import {
  BOOTSTRAP_SECTION_NAMES,
  type BootstrapSectionName,
} from '../../application/services/bootstrap.service';
import { ActivityNowDto, NeedsYouDto } from './activity.dto';
import { AiConsentStateDto } from './ai-consent.dto';
import { CurrentChapterResponseDto } from './chapter-response.dto';
import { ChapterChatBackgroundResponseDto } from './chat-background.dto';
import { ChatBlockListDto } from './chat-moderation.dto';
import { ChapterDocumentDto, DocumentsAnyDto } from './chapter-document.dto';
import {
  BookmarkDto,
  ChannelNotificationPreferenceDto,
  ChannelUnreadCountDto,
  MemberThreadDto,
  MentionRoleDto,
} from './chat.dto';
import { ScheduledMessageDto } from './chat-scheduled-message.dto';
import { ChatSidebarDto } from './chat-sidebar.dto';
import { MyChatModerationDto } from './chat-timeout.dto';
import { ChapterCouncilEventDto } from './council-event.dto';
import { ChannelMeetingDto } from './event.dto';
import { EventTypeDto } from './event-type.dto';
import { GifAvailabilityDto } from './gif.dto';
import { MemberRosterEntryDto } from './member-profile.dto';
import { NewFrappPreviewDto } from './new-frapp-preview.dto';
import { ReleaseRingDto } from './release-ring.dto';
import { UserSettingsDto } from './notification.dto';
import { SharedConversationListDto } from './shared-conversation.dto';
import {
  LegalAcceptanceDto,
  MyPermissionsDto,
  WhatsNewSeenDto,
} from './user.dto';

const KNOWN_SECTIONS: ReadonlySet<unknown> = new Set(BOOTSTRAP_SECTION_NAMES);

export interface ParsedBootstrapInclude {
  sections: BootstrapSectionName[];
  hasNonStringPart: boolean;
}

/**
 * Shared parser for `GET /v1/bootstrap?include=...`, used by both
 * {@link BootstrapQueryDto} and the `@VerifySessionLocallyWhen` auth guard
 * predicate so the two can never disagree on what sections a query asks for.
 *
 * One comma-separated value, or the key repeated: both arrive as a list.
 * A name this build doesn't know is dropped, not refused: an installed app
 * asks for the sections it knew when it shipped, and a section a later API
 * renamed or removed must cost that app only that section (which it then
 * reads from its own route), not every batch it sends. `include` is a plain
 * string in the contract, so the breaking-change check can't see a section
 * go.
 *
 * `hasNonStringPart` flags any non-string element (e.g. a nested object or
 * array from query-string bracket syntax) so the auth guard fails closed to
 * `auth.getUser` on ambiguous inputs.
 */
export function parseBootstrapInclude(value: unknown): ParsedBootstrapInclude {
  const parts: unknown[] = Array.isArray(value) ? value : [value];
  const hasNonStringPart = parts.some((part) => typeof part !== 'string');
  const sections = [
    ...new Set(
      parts
        .flatMap((part) => (typeof part === 'string' ? part.split(',') : []))
        .map((part) => part.trim())
        .filter((part): part is BootstrapSectionName =>
          KNOWN_SECTIONS.has(part),
        ),
    ),
  ];
  return { sections, hasNonStringPart };
}

export class BootstrapQueryDto {
  @ApiPropertyOptional({
    description:
      'Comma-separated sections to read; every section when omitted. A client batching its first-screen reads asks for the ones it is about to read. A name the API does not know is ignored, so a section a later API drops costs an older client only that section.',
    type: String,
    example: 'user,channels,channel_unread',
  })
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => parseBootstrapInclude(value).sections,
  )
  @IsArray()
  @ArrayMaxSize(BOOTSTRAP_SECTION_NAMES.length)
  @IsIn(BOOTSTRAP_SECTION_NAMES, { each: true })
  include?: BootstrapSectionName[];
}

const object = { type: 'object', additionalProperties: true } as const;

/**
 * `GET /v1/bootstrap` (#4709): what a client's first screen reads, one section
 * per route it replaces, each the exact body that route answers. A section is
 * `null` when its read failed on the server, and absent when `include` left
 * it out; either way the client reads it through its own route.
 *
 * Sections whose own route documents no response schema are typed as plain
 * objects here too, so this DTO claims no more about them than the route
 * does.
 */
export class BootstrapDto {
  @ApiPropertyOptional({
    ...object,
    nullable: true,
    description: 'As `GET /v1/users/me`.',
  })
  user?: Record<string, unknown> | null;

  @ApiPropertyOptional({
    type: MyPermissionsDto,
    nullable: true,
    description: 'As `GET /v1/users/me/permissions`.',
  })
  permissions?: MyPermissionsDto | null;

  @ApiPropertyOptional({
    type: LegalAcceptanceDto,
    nullable: true,
    description: 'As `GET /v1/users/me/legal-acceptance`.',
  })
  legal_acceptance?: LegalAcceptanceDto | null;

  @ApiPropertyOptional({
    type: WhatsNewSeenDto,
    nullable: true,
    description: 'As `GET /v1/users/me/whats-new`.',
  })
  whats_new?: WhatsNewSeenDto | null;

  @ApiPropertyOptional({
    type: NewFrappPreviewDto,
    nullable: true,
    description: 'As `GET /v1/users/me/new-frapp`.',
  })
  new_frapp_preview?: NewFrappPreviewDto | null;

  @ApiPropertyOptional({
    type: ReleaseRingDto,
    nullable: true,
    description: 'As `GET /v1/users/me/release-ring`.',
  })
  release_ring?: ReleaseRingDto | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: 'As `GET /v1/chapters`.',
  })
  chapters?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: CurrentChapterResponseDto,
    nullable: true,
    description: 'As `GET /v1/chapters/current`.',
  })
  current_chapter?: CurrentChapterResponseDto | null;

  @ApiPropertyOptional({
    type: UserSettingsDto,
    nullable: true,
    description: 'As `GET /v1/settings`.',
  })
  settings?: UserSettingsDto | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: 'As `GET /v1/channels`.',
  })
  channels?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: ChannelUnreadCountDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/channels/unread`.',
  })
  channel_unread?: ChannelUnreadCountDto[] | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: 'As `GET /v1/channels/categories/list`.',
  })
  channel_categories?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: ChannelNotificationPreferenceDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/channels/notification-preferences`.',
  })
  channel_notification_preferences?: ChannelNotificationPreferenceDto[] | null;

  @ApiPropertyOptional({
    type: MentionRoleDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/channels/mention-roles`.',
  })
  mention_roles?: MentionRoleDto[] | null;

  @ApiPropertyOptional({
    type: ChatSidebarDto,
    nullable: true,
    description: 'As `GET /v1/chat-sidebar`.',
  })
  chat_sidebar?: ChatSidebarDto | null;

  @ApiPropertyOptional({
    type: ChatBlockListDto,
    nullable: true,
    description: 'As `GET /v1/chat/blocks`.',
  })
  chat_blocks?: ChatBlockListDto | null;

  @ApiPropertyOptional({
    type: ChapterChatBackgroundResponseDto,
    nullable: true,
    description: 'As `GET /v1/chat-backgrounds/default`.',
  })
  chat_background_default?: ChapterChatBackgroundResponseDto | null;

  @ApiPropertyOptional({
    type: GifAvailabilityDto,
    nullable: true,
    description: 'As `GET /v1/gifs/availability`.',
  })
  gif_availability?: GifAvailabilityDto | null;

  @ApiPropertyOptional({
    type: BookmarkDto,
    isArray: true,
    nullable: true,
    deprecated: true,
    description:
      'Always empty: saved messages were taken out (#8308). Kept for phone builds already in stores.',
  })
  bookmarks?: BookmarkDto[] | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: 'As `GET /v1/roles`.',
  })
  roles?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: 'As `GET /v1/events`.',
  })
  events?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: 'Always empty: study zones were taken out.',
  })
  geofences?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: ChapterDocumentDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/documents` with no folder or search.',
  })
  documents?: ChapterDocumentDto[] | null;

  @ApiPropertyOptional({
    type: DocumentsAnyDto,
    nullable: true,
    description: 'As `GET /v1/documents/any`.',
  })
  documents_any?: DocumentsAnyDto | null;

  @ApiPropertyOptional({
    type: MemberRosterEntryDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/members/roster`.',
  })
  member_roster?: MemberRosterEntryDto[] | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: `As \`GET /v1/notifications?limit=${INBOX_FIRST_PAGE_SIZE}\`.`,
  })
  notifications?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: EventTypeDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/event-types`.',
  })
  event_types?: EventTypeDto[] | null;

  @ApiPropertyOptional({
    type: ChannelMeetingDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/events/channel-meetings`.',
  })
  channel_meetings?: ChannelMeetingDto[] | null;

  @ApiPropertyOptional({
    type: ChapterCouncilEventDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/council-events` with no `since`.',
  })
  council_events?: ChapterCouncilEventDto[] | null;

  @ApiPropertyOptional({
    type: ActivityNowDto,
    nullable: true,
    description: 'As `GET /v1/activity/now`.',
  })
  events_now?: ActivityNowDto | null;

  @ApiPropertyOptional({
    type: NeedsYouDto,
    nullable: true,
    description: 'As `GET /v1/activity/needs-you`.',
  })
  needs_you?: NeedsYouDto | null;

  @ApiPropertyOptional({
    type: 'array',
    items: object,
    nullable: true,
    description: `As \`GET /v1/tasks?scope=mine_open&limit=${TASK_LIST_PAGE_SIZE}\`.`,
  })
  my_open_tasks?: Record<string, unknown>[] | null;

  @ApiPropertyOptional({
    type: MemberThreadDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/threads`.',
  })
  threads?: MemberThreadDto[] | null;

  @ApiPropertyOptional({
    type: SharedConversationListDto,
    nullable: true,
    description: 'As `GET /v1/shared-conversations`.',
  })
  shared_conversations?: SharedConversationListDto | null;

  @ApiPropertyOptional({
    type: ScheduledMessageDto,
    isArray: true,
    nullable: true,
    description: 'As `GET /v1/scheduled-messages` with no channel.',
  })
  scheduled_messages?: ScheduledMessageDto[] | null;

  @ApiPropertyOptional({
    type: MyChatModerationDto,
    nullable: true,
    description: 'As `GET /v1/chat/timeout`.',
  })
  chat_timeout?: MyChatModerationDto | null;

  @ApiPropertyOptional({
    type: AiConsentStateDto,
    nullable: true,
    description:
      'As `GET /v1/ai/consent`; `null` while AI is off, which its route says.',
  })
  ai_consent?: AiConsentStateDto | null;
}
