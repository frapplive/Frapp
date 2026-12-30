import { Injectable, Logger } from '@nestjs/common';
import {
  INBOX_FIRST_PAGE_SIZE,
  TASK_LIST_PAGE_SIZE,
  type TenantKind,
} from '@repo/validation';
import { NotAllowedError } from '#domain/errors/domain-error';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import type { FirstScreenPart } from '../../infrastructure/supabase/first-screen-early-read';
import { runWithEarlyReads } from '../../infrastructure/supabase/request-reads';
import { isAiEnabled } from '../../config/ai-config';
import { ActivityNeedsYouService } from './activity-needs-you.service';
import { ActivityService } from './activity.service';
import { AiConsentService } from './ai/ai-consent.service';
import { ChapterCouncilEventService } from './chapter-council-event.service';
import { ChapterDocumentService } from './chapter-document.service';
import { ChapterService } from './chapter.service';
import { ChatBackgroundService } from './chat-background.service';
import { ChatBlockService } from './chat-block.service';
import { ChatChannelListService } from './chat-channel-list.service';
import { ChatCategoryService } from './chat-category.service';
import { ChatMentionService, toMentionRoleEntry } from './chat-mention.service';
import { ChatMuteService, readMyChatModeration } from './chat-mute.service';
import { ChatNotificationPreferenceService } from './chat-notification-preference.service';
import {
  ChatScheduledMessageService,
  toScheduledMessageView,
} from './chat-scheduled-message.service';
import { ChatSidebarService } from './chat-sidebar.service';
import { ChatThreadService } from './chat-thread.service';
import { ChatTimeoutService } from './chat-timeout.service';
import { EventChannelService } from './event-channel.service';
import { EventTypeService } from './event-type.service';
import { EventService } from './event.service';
import { GifService } from './gif.service';
import { LegalAcceptanceService } from './legal-acceptance.service';
import { MemberService } from './member.service';
import { NewFrappPreviewService } from './new-frapp-preview.service';
import { NotificationService } from './notification.service';
import { NotificationActionService } from './notification-action.service';
import { RbacService } from './rbac.service';
import { ReleaseRingService } from './release-ring.service';
import { SharedConversationService } from './shared-conversation.service';
import { TaskReadService } from './task-read.service';
import { UserService } from './user.service';

/** Who the sections are read for: the guarded caller and chapter. */
interface Caller {
  userId: string;
  chapterId: string;
  /** The chapter's module switches, as `ChapterGuard` read them. */
  enabledModules: Record<string, boolean> | null;
}

/**
 * Builds the section table from the services each route uses. One entry per
 * route a section stands in for, named in its comment; each reads exactly
 * what that route's handler reads, with the same arguments, so the two can't
 * answer differently.
 *
 * Every route here needs at most `members:view` in the caller's chapter, which
 * `GET /v1/bootstrap` itself requires, and takes no path or query parameter
 * a client could vary (the inbox's and the caller's open tasks' are fixed at
 * the page the clients read). A
 * new section must hold to both, or check its own permission.
 *
 * Module toggles gate writes only, so a section reads regardless of them,
 * exactly as its route does.
 */
function sectionReaders(s: {
  users: UserService;
  newFrappPreview: NewFrappPreviewService;
  releaseRings: ReleaseRingService;
  rbac: RbacService;
  legalAcceptance: LegalAcceptanceService;
  chapters: ChapterService;
  notifications: NotificationService;
  notificationActions: NotificationActionService;
  chatChannelLists: ChatChannelListService;
  categories: ChatCategoryService;
  chatPreferences: ChatNotificationPreferenceService;
  sidebar: ChatSidebarService;
  members: MemberService;
  mentions: ChatMentionService;
  gifs: GifService;
  backgrounds: ChatBackgroundService;
  blocks: ChatBlockService;
  events: EventService;
  documents: ChapterDocumentService;
  eventTypes: EventTypeService;
  eventChannels: EventChannelService;
  councilEvents: ChapterCouncilEventService;
  activity: ActivityService;
  needsYou: ActivityNeedsYouService;
  tasks: TaskReadService;
  threads: ChatThreadService;
  sharedConversations: SharedConversationService;
  scheduledMessages: ChatScheduledMessageService;
  timeouts: ChatTimeoutService;
  mutes: ChatMuteService;
  aiConsent: AiConsentService;
}) {
  return {
    /** `GET /v1/users/me` */
    user: ({ userId }: Caller) => s.users.findProfile(userId),
    /** `GET /v1/users/me/permissions` */
    permissions: async ({ userId, chapterId }: Caller) => ({
      permissions: await s.rbac.getEffectivePermissions(chapterId, userId),
    }),
    /** `GET /v1/users/me/legal-acceptance` */
    legal_acceptance: ({ userId }: Caller) => s.legalAcceptance.status(userId),
    /** `GET /v1/users/me/whats-new` */
    whats_new: async ({ userId }: Caller) => ({
      seen_version: await s.users.whatsNewSeen(userId),
    }),
    /** `GET /v1/users/me/new-frapp` */
    new_frapp_preview: ({ userId }: Caller) => s.newFrappPreview.state(userId),
    /** `GET /v1/users/me/release-ring` */
    release_ring: ({ userId }: Caller) => s.releaseRings.ringOf(userId),
    /** `GET /v1/chapters` */
    chapters: ({ userId }: Caller) => s.chapters.listForUser(userId),
    /** `GET /v1/chapters/current` */
    current_chapter: ({ chapterId }: Caller) =>
      s.chapters.findByIdWithLogoUrl(chapterId),
    /** `GET /v1/settings` */
    settings: ({ userId }: Caller) => s.notifications.getSettings(userId),
    /** `GET /v1/channels` */
    channels: ({ userId, chapterId }: Caller) =>
      s.chatChannelLists.getChannelList(chapterId, userId),
    /** `GET /v1/channels/unread` */
    channel_unread: ({ userId, chapterId }: Caller) =>
      s.chatChannelLists.getUnreadCounts(chapterId, userId),
    /** `GET /v1/channels/categories/list` */
    channel_categories: ({ chapterId }: Caller) =>
      s.categories.getCategories(chapterId),
    /** `GET /v1/channels/notification-preferences` */
    channel_notification_preferences: ({ userId, chapterId }: Caller) =>
      s.chatPreferences.getChannelNotificationPreferences(chapterId, userId),
    /** `GET /v1/channels/mention-roles` */
    mention_roles: async ({ userId, chapterId }: Caller) => {
      const roles = await s.mentions.listMentionRoles(
        chapterId,
        userId,
        undefined,
        { useSharedRoster: true },
      );
      return roles.map(toMentionRoleEntry);
    },
    /** `GET /v1/chat-sidebar` */
    chat_sidebar: ({ userId, chapterId }: Caller) =>
      s.sidebar.getSidebar(chapterId, userId),
    /** `GET /v1/chat/blocks` */
    chat_blocks: async ({ userId, chapterId }: Caller) => ({
      blocked_user_ids: await s.blocks.listBlockedUserIds(chapterId, userId),
    }),
    /** `GET /v1/chat-backgrounds/default` */
    chat_background_default: ({ chapterId }: Caller) =>
      s.backgrounds.getChapterDefault(chapterId),
    /** `GET /v1/gifs/availability` */
    gif_availability: () => Promise.resolve(s.gifs.availability()),
    /**
     * Retired with saved messages (#8308): always empty, for the mobile
     * builds in the stores that still ask (`ChatBookmarkController`).
     */
    bookmarks: () => Promise.resolve([]),
    /** `GET /v1/roles` */
    roles: ({ chapterId }: Caller) => s.rbac.findByChapter(chapterId),
    /** `GET /v1/events` */
    events: ({ userId, chapterId }: Caller) =>
      s.events.findByChapter(chapterId, userId),
    /**
     * Retired with study zones (#8758): always empty, for the mobile builds
     * in the stores that still ask (`StudyZoneController`).
     */
    geofences: () => Promise.resolve([]),
    /** `GET /v1/documents` with no folder or search */
    documents: ({ userId, chapterId }: Caller) =>
      s.documents.findByChapter(chapterId, userId, undefined),
    /** `GET /v1/documents/any` */
    documents_any: async ({ userId, chapterId }: Caller) => ({
      any: await s.documents.hasVisible(chapterId, userId),
    }),
    /** `GET /v1/members/roster` */
    member_roster: ({ chapterId }: Caller) =>
      s.members.findRosterByChapter(chapterId),
    /** `GET /v1/notifications` at the clients' default page (`INBOX_FIRST_PAGE_SIZE`) */
    notifications: ({ userId, chapterId }: Caller) =>
      s.notificationActions.list(userId, chapterId, {
        limit: INBOX_FIRST_PAGE_SIZE,
      }),
    /** `GET /v1/event-types` */
    event_types: ({ chapterId }: Caller) => s.eventTypes.list(chapterId),
    /** `GET /v1/events/channel-meetings` */
    channel_meetings: ({ userId, chapterId }: Caller) =>
      s.eventChannels.nextMeetings(chapterId, userId),
    /** `GET /v1/council-events` with no `since` */
    council_events: ({ userId, chapterId }: Caller) =>
      s.councilEvents.list(chapterId, userId),
    /** `GET /v1/activity/now` */
    events_now: ({ userId, chapterId, enabledModules }: Caller) =>
      s.activity.getNow(chapterId, userId, enabledModules, {
        now: new Date(),
      }),
    /** `GET /v1/activity/needs-you` */
    needs_you: ({ userId, chapterId, enabledModules }: Caller) =>
      s.needsYou.getNeedsYou(chapterId, userId, enabledModules, new Date()),
    /** `GET /v1/tasks?scope=mine_open` at the clients' page (`TASK_LIST_PAGE_SIZE`) */
    my_open_tasks: ({ userId, chapterId }: Caller) =>
      s.tasks.listOwnOpen(chapterId, userId, { limit: TASK_LIST_PAGE_SIZE }),
    /** `GET /v1/threads` */
    threads: ({ userId, chapterId }: Caller) =>
      s.threads.getMemberThreads(chapterId, userId),
    /** `GET /v1/shared-conversations` */
    shared_conversations: ({ userId, chapterId }: Caller) =>
      s.sharedConversations.list(chapterId, userId),
    /** `GET /v1/scheduled-messages` with no channel */
    scheduled_messages: async ({ userId, chapterId }: Caller) =>
      (await s.scheduledMessages.list(chapterId, userId)).map(
        toScheduledMessageView,
      ),
    /** `GET /v1/chat/timeout` */
    chat_timeout: ({ userId, chapterId }: Caller) =>
      readMyChatModeration(s.timeouts, s.mutes, chapterId, userId),
    /** `GET /v1/ai/consent` */
    ai_consent: ({ userId }: Caller) => s.aiConsent.getConsentState(userId),
  };
}

type SectionReaders = ReturnType<typeof sectionReaders>;

/** The names a client may ask for in `include`. */
export type BootstrapSectionName = keyof SectionReaders;

/**
 * Every section name, in the order the response lists them, for the query
 * DTO to validate `include` against. The two checks below fail the build if
 * this list and the readers ever name different sections.
 */
export const BOOTSTRAP_SECTION_NAMES = [
  'user',
  'permissions',
  'legal_acceptance',
  'whats_new',
  'new_frapp_preview',
  'release_ring',
  'chapters',
  'current_chapter',
  'settings',
  'channels',
  'channel_unread',
  'channel_categories',
  'channel_notification_preferences',
  'mention_roles',
  'chat_sidebar',
  'chat_blocks',
  'chat_background_default',
  'gif_availability',
  'bookmarks',
  'roles',
  'events',
  'geofences',
  'documents',
  'documents_any',
  'member_roster',
  'notifications',
  'event_types',
  'channel_meetings',
  'council_events',
  'events_now',
  'needs_you',
  'my_open_tasks',
  'threads',
  'shared_conversations',
  'scheduled_messages',
  'chat_timeout',
  'ai_consent',
] as const satisfies readonly BootstrapSectionName[];
type ListedSection = (typeof BOOTSTRAP_SECTION_NAMES)[number];
const everyReaderIsListed: Record<
  Exclude<BootstrapSectionName, ListedSection>,
  never
> = {};
void everyReaderIsListed;

/**
 * The rows each section reads, for the one call that fetches them all beside
 * the session check (`readFirstScreenEarly`). A row left out costs its section
 * a read of its own, never a wrong answer; `first-screen-early` holds each
 * section to the rows named here.
 */
export const BOOTSTRAP_SECTION_PARTS: Record<
  BootstrapSectionName,
  readonly FirstScreenPart[]
> = {
  user: ['account'],
  // Answered from the roles `ChapterGuard` read.
  permissions: [],
  legal_acceptance: ['account'],
  whats_new: ['account'],
  new_frapp_preview: ['account'],
  release_ring: ['account'],
  chapters: ['chapters'],
  current_chapter: ['people'],
  settings: ['account'],
  channels: ['chat', 'people'],
  channel_unread: ['chat', 'people', 'unread'],
  channel_categories: ['chat'],
  channel_notification_preferences: ['chat', 'people'],
  mention_roles: ['people'],
  chat_sidebar: ['chat', 'people'],
  chat_blocks: ['blocks'],
  chat_background_default: ['people'],
  gif_availability: [],
  bookmarks: [],
  roles: ['people'],
  events: ['events', 'people'],
  geofences: [],
  // Its own function reads the list (#7606).
  documents: [],
  documents_any: ['files', 'people'],
  member_roster: ['people'],
  notifications: ['notices', 'blocks'],
  // Each of these does its own reads, as its route does.
  event_types: [],
  channel_meetings: [],
  council_events: [],
  events_now: [],
  needs_you: [],
  my_open_tasks: [],
  threads: [],
  shared_conversations: [],
  scheduled_messages: [],
  chat_timeout: [],
  ai_consent: [],
};

/**
 * Bootstrap sections approved for local JWT session verification (skipping
 * `auth.getUser`). Every section here corresponds to a standalone route on the
 * reviewed `@VerifySessionLocally()` roster in `session-check.decorator.spec.ts`
 * and returns no credentials, signed URLs to private files, exports, account
 * data, or admin/audit records.
 *
 * Sections returning account rows, settings, signed URLs, rosters, or chapter
 * roles (`user`, `settings`, `current_chapter`, `member_roster`, `chapters`,
 * `legal_acceptance`, `whats_new`, `new_frapp_preview`,
 * `release_ring`, `roles`, `chat_background_default`, `documents`) must stay off this list,
 * and so must a section whose own route calls `auth.getUser` (`event_types`,
 * `council_events`, `scheduled_messages`, `chat_timeout`, `ai_consent`).
 */
export const LOCAL_SAFE_BOOTSTRAP_SECTIONS = [
  'permissions',
  'channels',
  'channel_unread',
  'channel_categories',
  'channel_notification_preferences',
  'mention_roles',
  'chat_sidebar',
  'chat_blocks',
  'gif_availability',
  'bookmarks',
  'events',
  'geofences',
  'documents_any',
  'notifications',
  'channel_meetings',
  'events_now',
  'needs_you',
  'my_open_tasks',
  'threads',
  'shared_conversations',
] as const satisfies readonly BootstrapSectionName[];

/** Sections whose own route answers a chapter and refuses a council. */
const CHAPTER_ONLY_SECTIONS: ReadonlySet<BootstrapSectionName> = new Set([
  'event_types',
  'channel_meetings',
  'council_events',
  'events_now',
  'my_open_tasks',
]);

/**
 * Whether a section's own route would answer this caller at all. One that
 * would refuse is left out, not `null`: `null` says a read failed, which the
 * walk before a deploy stops on (`scripts/ci/deploy-walk.mjs`).
 */
function routeAnswers(
  name: BootstrapSectionName,
  tenantKind: TenantKind,
): boolean {
  if (name === 'ai_consent') return isAiEnabled();
  return tenantKind === 'chapter' || !CHAPTER_ONLY_SECTIONS.has(name);
}

export type LocalSafeBootstrapSectionName =
  (typeof LOCAL_SAFE_BOOTSTRAP_SECTIONS)[number];

export const LOCAL_SAFE_BOOTSTRAP_SECTION_SET: ReadonlySet<BootstrapSectionName> =
  new Set(LOCAL_SAFE_BOOTSTRAP_SECTIONS);

export interface BootstrapLoadOptions {
  /**
   * True when `SupabaseAuthGuard` verified the token locally without calling
   * `auth.getUser` (`request.locallyVerifiedAuthId` set without `request.supabaseUser`).
   */
  locallyVerified?: boolean;
  /** The chapter's module switches (`@CurrentEnabledModules()`). */
  enabledModules?: Record<string, boolean> | null;
  /** Whether the tenant is a chapter (the default) or a council. */
  tenantKind?: TenantKind;
}

/**
 * The answer: each section asked for, as its own route answers it, or `null`
 * when its read failed. One not asked for is absent, and so is one whose route
 * would refuse this caller. The client reads either through its own route.
 */
export type BootstrapSections = {
  [K in BootstrapSectionName]?: Awaited<ReturnType<SectionReaders[K]>> | null;
};

/**
 * `GET /v1/bootstrap`: the reads a client's first screen makes, in one request
 * (#4709).
 *
 * An app open used to send each of these as its own request, about 30 at
 * once on web and on mobile. Every request runs the whole guard chain (the
 * JWT check, `get_request_context`), so one open queued hundreds of PostgREST
 * and GoTrue calls behind PostgREST's 10-connection pool and stalled every
 * other client for seconds. Here the guard chain runs once and the sections
 * share its per-request reads. Across requests the guards share only the
 * caller's request context, held 5 s (#3752, #7465); this only makes an open one
 * request, or up to three when the client splits it into the shell's sections,
 * the page's and those around the page (#5049, #9459, `first-screen-batch.ts`).
 *
 * The sections are read at once: one that fails is `null` and reported, and
 * the rest still answer, because failing the whole open over the inbox would
 * blank the shell.
 *
 * They also share the rows several of them read (#5755): the caller's `users`
 * and `members` rows, the chapter, the role and tier lists, the channel list,
 * the block list, the hidden channels and the caller's channel groups are
 * each read once for the whole load, where each section used to read them for
 * itself. Most arrive before the load starts, in the one call `getBootstrap`
 * makes beside the session check (`runWithEarlyReads`, #8721). Every section is a read, which is what makes
 * that safe; a section that writes must not join the scope. A shared read
 * that fails fails each section waiting on it, and only those.
 */
@Injectable()
export class BootstrapService {
  private readonly logger = new Logger(BootstrapService.name);
  private readonly readers: SectionReaders;

  constructor(
    users: UserService,
    newFrappPreview: NewFrappPreviewService,
    releaseRings: ReleaseRingService,
    rbac: RbacService,
    legalAcceptance: LegalAcceptanceService,
    chapters: ChapterService,
    notifications: NotificationService,
    notificationActions: NotificationActionService,
    chatChannelLists: ChatChannelListService,
    categories: ChatCategoryService,
    chatPreferences: ChatNotificationPreferenceService,
    sidebar: ChatSidebarService,
    members: MemberService,
    mentions: ChatMentionService,
    gifs: GifService,
    backgrounds: ChatBackgroundService,
    blocks: ChatBlockService,
    events: EventService,
    documents: ChapterDocumentService,
    eventTypes: EventTypeService,
    eventChannels: EventChannelService,
    councilEvents: ChapterCouncilEventService,
    activity: ActivityService,
    needsYou: ActivityNeedsYouService,
    tasks: TaskReadService,
    threads: ChatThreadService,
    sharedConversations: SharedConversationService,
    scheduledMessages: ChatScheduledMessageService,
    timeouts: ChatTimeoutService,
    mutes: ChatMuteService,
    aiConsent: AiConsentService,
  ) {
    this.readers = sectionReaders({
      users,
      newFrappPreview,
      releaseRings,
      rbac,
      legalAcceptance,
      chapters,
      notifications,
      notificationActions,
      chatChannelLists,
      categories,
      chatPreferences,
      sidebar,
      members,
      mentions,
      gifs,
      backgrounds,
      blocks,
      events,
      documents,
      eventTypes,
      eventChannels,
      councilEvents,
      activity,
      needsYou,
      tasks,
      threads,
      sharedConversations,
      scheduledMessages,
      timeouts,
      mutes,
      aiConsent,
    });
  }

  /**
   * Reads `include` for the caller: every section when it is omitted, none
   * when it names none this build knows (the DTO drops unknown names).
   *
   * Defense in depth: when `options.locallyVerified` is true (the caller was
   * verified against local JWKS without `auth.getUser`), an omitted or empty
   * `include` or any section outside {@link LOCAL_SAFE_BOOTSTRAP_SECTIONS} is
   * refused rather than expanded or served.
   */
  async load(
    userId: string,
    chapterId: string,
    include?: readonly BootstrapSectionName[],
    options?: BootstrapLoadOptions,
  ): Promise<BootstrapSections> {
    if (options?.locallyVerified) {
      if (include === undefined || include.length === 0) {
        throw new NotAllowedError(
          'Locally verified bootstrap requests must explicitly specify local-safe sections',
        );
      }
      if (include.some((name) => !LOCAL_SAFE_BOOTSTRAP_SECTION_SET.has(name))) {
        throw new NotAllowedError(
          'Locally verified bootstrap requests cannot read sensitive sections',
        );
      }
    }

    const names = [
      ...new Set<BootstrapSectionName>(include ?? BOOTSTRAP_SECTION_NAMES),
    ].filter((name) => routeAnswers(name, options?.tenantKind ?? 'chapter'));
    const caller: Caller = {
      userId,
      chapterId,
      enabledModules: options?.enabledModules ?? null,
    };
    const values = await runWithEarlyReads(() =>
      Promise.all(
        names.map((name) =>
          this.settle(name, () =>
            (this.readers[name] as (caller: Caller) => Promise<unknown>)(
              caller,
            ),
          ),
        ),
      ),
    );
    // Each value came from its own name's reader, so the entries are typed.
    const sections: BootstrapSections = Object.fromEntries(
      names.map((name, i) => [name, values[i]]),
    );
    return sections;
  }

  private async settle<T>(
    name: string,
    read: () => Promise<T>,
  ): Promise<T | null> {
    try {
      return await read();
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: `bootstrap-${name.replace(/_/g, '-')}`,
        message: `Bootstrap section "${name}" failed; the client reads it on its own route`,
        error,
      });
      return null;
    }
  }
}
