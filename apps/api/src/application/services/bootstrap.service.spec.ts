import { Logger } from '@nestjs/common';
import { INBOX_FIRST_PAGE_SIZE, TASK_LIST_PAGE_SIZE } from '@repo/validation';
import { NotAllowedError } from '#domain/errors/domain-error';
import {
  BOOTSTRAP_SECTION_NAMES,
  BootstrapService,
  LOCAL_SAFE_BOOTSTRAP_SECTIONS,
} from './bootstrap.service';
import type { ActivityNeedsYouService } from './activity-needs-you.service';
import type { ActivityService } from './activity.service';
import type { AiConsentService } from './ai/ai-consent.service';
import type { ChapterCouncilEventService } from './chapter-council-event.service';
import type { ChapterDocumentService } from './chapter-document.service';
import type { ChapterService } from './chapter.service';
import type { ChatBackgroundService } from './chat-background.service';
import type { ChatBlockService } from './chat-block.service';
import type { ChatCategoryService } from './chat-category.service';
import type { ChatMentionService } from './chat-mention.service';
import type { ChatMuteService } from './chat-mute.service';
import type { ChatScheduledMessageService } from './chat-scheduled-message.service';
import type { ChatThreadService } from './chat-thread.service';
import type { ChatTimeoutService } from './chat-timeout.service';
import type { EventChannelService } from './event-channel.service';
import type { EventTypeService } from './event-type.service';
import type { SharedConversationService } from './shared-conversation.service';
import type { TaskReadService } from './task-read.service';
import type { ChatNotificationPreferenceService } from './chat-notification-preference.service';
import type { ChatSidebarService } from './chat-sidebar.service';
import type { ChatChannelListService } from './chat-channel-list.service';
import type { EventService } from './event.service';
import type { GifService } from './gif.service';
import type { LegalAcceptanceService } from './legal-acceptance.service';
import type { MemberService } from './member.service';
import type { NewFrappPreviewService } from './new-frapp-preview.service';
import type { ReleaseRingService } from './release-ring.service';
import type { NotificationService } from './notification.service';
import type { NotificationActionService } from './notification-action.service';
import type { RbacService } from './rbac.service';
import type { UserService } from './user.service';

const USER = 'user-1';
const CHAPTER = 'chapter-1';

const SCHEDULED = {
  id: 's-1',
  channel_id: 'c-1',
  content: 'Later',
  mention_picks: [],
  attachments: [{ filename: 'a.pdf', content_type: 'application/pdf' }],
  reply_to_id: null,
  thread_root_id: null,
  send_at: '2026-12-31T12:00:00.000Z',
  status: 'pending',
  failure_reason: null,
  created_at: '2026-12-30T12:00:00.000Z',
  updated_at: '2026-12-30T12:00:00.000Z',
};

function build() {
  const users = {
    findProfile: jest.fn().mockResolvedValue({ id: USER }),
    whatsNewSeen: jest.fn().mockResolvedValue('2026.11.12'),
  };
  const newFrappPreview = {
    state: jest.fn().mockResolvedValue({
      allowed: true,
      on: true,
      notice_seen: false,
    }),
  };
  const rbac = {
    getEffectivePermissions: jest.fn().mockResolvedValue(['members:view']),
    findByChapter: jest.fn().mockResolvedValue([{ id: 'role-1' }]),
  };
  const legalAcceptance = {
    status: jest.fn().mockResolvedValue({ accepted: true }),
  };
  const chapters = {
    listForUser: jest.fn().mockResolvedValue([{ chapter_id: CHAPTER }]),
    findByIdWithLogoUrl: jest
      .fn()
      .mockResolvedValue({ id: CHAPTER, logo_url: null }),
  };
  const notifications = {
    getSettings: jest.fn().mockResolvedValue({ theme: 'dark' }),
  };
  // The list as the route serves it: each row with its action.
  const notificationActions = {
    list: jest.fn().mockResolvedValue([{ id: 'n-1', action: null }]),
  };
  const chat = {
    getChannelList: jest.fn().mockResolvedValue([{ id: 'c-1' }]),
    getUnreadCounts: jest
      .fn()
      .mockResolvedValue([
        { channel_id: 'c-1', unread_count: 2, mention_count: 0 },
      ]),
  };
  const categories = {
    getCategories: jest.fn().mockResolvedValue([{ id: 'cat-1' }]),
  };
  const chatPreferences = {
    getChannelNotificationPreferences: jest.fn().mockResolvedValue([]),
  };
  const sidebar = {
    getSidebar: jest.fn().mockResolvedValue({ pinned_channel_ids: [] }),
  };
  const members = {
    findRosterByChapter: jest.fn().mockResolvedValue([{ user_id: USER }]),
  };
  const mentions = {
    listMentionRoles: jest.fn().mockResolvedValue([
      {
        role_id: 'r-1',
        kind: 'role',
        name: 'Exec',
        color: null,
        mentionable: true,
        open_to_all: false,
        member_ids: ['u-1', 'u-2'],
        hue: '#F2994A',
        tier: 'Officers',
      },
    ]),
  };
  const releaseRings = {
    ringOf: jest.fn().mockResolvedValue({ ring: 'beta' }),
  };
  const gifs = {
    availability: jest
      .fn()
      .mockReturnValue({ available: false, provider: 'none' }),
  };
  const backgrounds = {
    getChapterDefault: jest
      .fn()
      .mockResolvedValue({ background: 'plain', photo_url: null }),
  };
  const blocks = {
    listBlockedUserIds: jest.fn().mockResolvedValue(['u-9']),
  };
  const events = {
    findByChapter: jest.fn().mockResolvedValue([{ id: 'e-1' }]),
  };
  const documents = {
    findByChapter: jest.fn().mockResolvedValue([{ id: 'd-1' }]),
    hasVisible: jest.fn().mockResolvedValue(true),
  };
  const eventTypes = { list: jest.fn().mockResolvedValue([{ id: 't-1' }]) };
  const eventChannels = {
    nextMeetings: jest.fn().mockResolvedValue([{ channel_id: 'c-1' }]),
  };
  const councilEvents = { list: jest.fn().mockResolvedValue([{ id: 'ce-1' }]) };
  const activity = { getNow: jest.fn().mockResolvedValue({ events: [] }) };
  const needsYou = { getNeedsYou: jest.fn().mockResolvedValue({ asks: [] }) };
  const tasks = {
    listOwnOpen: jest.fn().mockResolvedValue([{ id: 'task-1' }]),
  };
  const threads = {
    getMemberThreads: jest.fn().mockResolvedValue([{ id: 'th-1' }]),
  };
  const sharedConversations = {
    list: jest.fn().mockResolvedValue({ conversations: [] }),
  };
  // As the row is stored: more than the route lets out.
  const scheduledMessages = {
    list: jest.fn().mockResolvedValue([
      {
        ...SCHEDULED,
        user_id: USER,
        chapter_id: CHAPTER,
        attachments: [{ ...SCHEDULED.attachments[0], storage_path: 'secret' }],
      },
    ]),
  };
  const timeouts = {
    mine: jest.fn().mockResolvedValue({ timed_out_until: null }),
  };
  const mutes = { mine: jest.fn().mockResolvedValue([]) };
  const aiConsent = {
    getConsentState: jest.fn().mockResolvedValue({ answer: null }),
  };
  const service = new BootstrapService(
    users as unknown as UserService,
    newFrappPreview as unknown as NewFrappPreviewService,
    releaseRings as unknown as ReleaseRingService,
    rbac as unknown as RbacService,
    legalAcceptance as unknown as LegalAcceptanceService,
    chapters as unknown as ChapterService,
    notifications as unknown as NotificationService,
    notificationActions as unknown as NotificationActionService,
    chat as unknown as ChatChannelListService,
    categories as unknown as ChatCategoryService,
    chatPreferences as unknown as ChatNotificationPreferenceService,
    sidebar as unknown as ChatSidebarService,
    members as unknown as MemberService,
    mentions as unknown as ChatMentionService,
    gifs as unknown as GifService,
    backgrounds as unknown as ChatBackgroundService,
    blocks as unknown as ChatBlockService,
    events as unknown as EventService,
    documents as unknown as ChapterDocumentService,
    eventTypes as unknown as EventTypeService,
    eventChannels as unknown as EventChannelService,
    councilEvents as unknown as ChapterCouncilEventService,
    activity as unknown as ActivityService,
    needsYou as unknown as ActivityNeedsYouService,
    tasks as unknown as TaskReadService,
    threads as unknown as ChatThreadService,
    sharedConversations as unknown as SharedConversationService,
    scheduledMessages as unknown as ChatScheduledMessageService,
    timeouts as unknown as ChatTimeoutService,
    mutes as unknown as ChatMuteService,
    aiConsent as unknown as AiConsentService,
  );
  return {
    service,
    users,
    newFrappPreview,
    rbac,
    legalAcceptance,
    chapters,
    notifications,
    notificationActions,
    chat,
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
  };
}

describe('BootstrapService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    // A provider's key turns AI on (`isAiEnabled`).
    jest.replaceProperty(process, 'env', {
      NODE_ENV: 'test',
      ANTHROPIC_API_KEY: 'test',
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('answers every section with what its own route answers', async () => {
    const { service } = build();

    const sections = await service.load(USER, CHAPTER);

    expect(Object.keys(sections)).toEqual([...BOOTSTRAP_SECTION_NAMES]);
    expect(sections).toEqual({
      user: { id: USER },
      permissions: { permissions: ['members:view'] },
      legal_acceptance: { accepted: true },
      whats_new: { seen_version: '2026.11.12' },
      new_frapp_preview: { allowed: true, on: true, notice_seen: false },
      release_ring: { ring: 'beta' },
      chapters: [{ chapter_id: CHAPTER }],
      current_chapter: { id: CHAPTER, logo_url: null },
      settings: { theme: 'dark' },
      channels: [{ id: 'c-1' }],
      channel_unread: [
        { channel_id: 'c-1', unread_count: 2, mention_count: 0 },
      ],
      channel_categories: [{ id: 'cat-1' }],
      channel_notification_preferences: [],
      // The route's projection: no `open_to_all`.
      mention_roles: [
        {
          role_id: 'r-1',
          kind: 'role',
          name: 'Exec',
          color: null,
          mentionable: true,
          hue: '#F2994A',
          tier: 'Officers',
          member_count: 2,
        },
      ],
      chat_sidebar: { pinned_channel_ids: [] },
      chat_blocks: { blocked_user_ids: ['u-9'] },
      chat_background_default: { background: 'plain', photo_url: null },
      gif_availability: { available: false, provider: 'none' },
      // Retired (#8308): empty, for builds that still ask.
      bookmarks: [],
      roles: [{ id: 'role-1' }],
      events: [{ id: 'e-1' }],
      // Retired with study zones (#8758): empty, for builds that still ask.
      geofences: [],
      documents: [{ id: 'd-1' }],
      documents_any: { any: true },
      member_roster: [{ user_id: USER }],
      notifications: [{ id: 'n-1', action: null }],
      event_types: [{ id: 't-1' }],
      channel_meetings: [{ channel_id: 'c-1' }],
      council_events: [{ id: 'ce-1' }],
      events_now: { events: [] },
      needs_you: { asks: [] },
      my_open_tasks: [{ id: 'task-1' }],
      threads: [{ id: 'th-1' }],
      shared_conversations: { conversations: [] },
      // The route's view: no author, chapter or storage path.
      scheduled_messages: [SCHEDULED],
      chat_timeout: { timed_out_until: null, mutes: [] },
      ai_consent: { answer: null },
    });
  });

  it('leaves out what a council would be refused on its own route', async () => {
    const m = build();

    const sections = await m.service.load(USER, CHAPTER, undefined, {
      tenantKind: 'council',
    });

    expect(
      BOOTSTRAP_SECTION_NAMES.filter((name) => !(name in sections)),
    ).toEqual([
      'event_types',
      'channel_meetings',
      'council_events',
      'events_now',
      'my_open_tasks',
    ]);
    expect(m.councilEvents.list).not.toHaveBeenCalled();
  });

  // `null` would say the read failed, and stop a deploy with AI off.
  it('leaves the consent read to its route while AI is off here', async () => {
    jest.replaceProperty(process, 'env', { NODE_ENV: 'test' });
    const m = build();

    await expect(
      m.service.load(USER, CHAPTER, ['ai_consent']),
    ).resolves.toEqual({});
    expect(m.aiConsent.getConsentState).not.toHaveBeenCalled();
  });

  // Parity with the routes: each section calls the method its route calls,
  // with the same caller and chapter, so the two can't disagree.
  it('reads each section for the caller and the guarded chapter', async () => {
    const m = build();

    await m.service.load(USER, CHAPTER, undefined, {
      enabledModules: { polls: false },
    });

    expect(m.users.findProfile).toHaveBeenCalledWith(USER);
    expect(m.users.whatsNewSeen).toHaveBeenCalledWith(USER);
    expect(m.newFrappPreview.state).toHaveBeenCalledWith(USER);
    expect(m.rbac.getEffectivePermissions).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.legalAcceptance.status).toHaveBeenCalledWith(USER);
    expect(m.chapters.listForUser).toHaveBeenCalledWith(USER);
    expect(m.chapters.findByIdWithLogoUrl).toHaveBeenCalledWith(CHAPTER);
    expect(m.notifications.getSettings).toHaveBeenCalledWith(USER);
    expect(m.notificationActions.list).toHaveBeenCalledWith(USER, CHAPTER, {
      limit: INBOX_FIRST_PAGE_SIZE,
    });
    expect(m.chat.getChannelList).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.chat.getUnreadCounts).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.categories.getCategories).toHaveBeenCalledWith(CHAPTER);
    expect(
      m.chatPreferences.getChannelNotificationPreferences,
    ).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.sidebar.getSidebar).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.mentions.listMentionRoles).toHaveBeenCalledWith(
      CHAPTER,
      USER,
      undefined,
      { useSharedRoster: true },
    );
    expect(m.blocks.listBlockedUserIds).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.backgrounds.getChapterDefault).toHaveBeenCalledWith(CHAPTER);
    expect(m.members.findRosterByChapter).toHaveBeenCalledWith(CHAPTER);
    expect(m.rbac.findByChapter).toHaveBeenCalledWith(CHAPTER);
    expect(m.events.findByChapter).toHaveBeenCalledWith(CHAPTER, USER);
    // The route's no-filter read: no folder, no search.
    expect(m.documents.findByChapter).toHaveBeenCalledWith(
      CHAPTER,
      USER,
      undefined,
    );
    expect(m.documents.hasVisible).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.eventTypes.list).toHaveBeenCalledWith(CHAPTER);
    expect(m.eventChannels.nextMeetings).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.councilEvents.list).toHaveBeenCalledWith(CHAPTER, USER);
    // The chapter's module switches, as the routes pass them.
    expect(m.activity.getNow).toHaveBeenCalledWith(
      CHAPTER,
      USER,
      { polls: false },
      { now: expect.any(Date) as Date },
    );
    expect(m.needsYou.getNeedsYou).toHaveBeenCalledWith(
      CHAPTER,
      USER,
      { polls: false },
      expect.any(Date),
    );
    expect(m.tasks.listOwnOpen).toHaveBeenCalledWith(CHAPTER, USER, {
      limit: TASK_LIST_PAGE_SIZE,
    });
    expect(m.threads.getMemberThreads).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.sharedConversations.list).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.scheduledMessages.list).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.timeouts.mine).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.mutes.mine).toHaveBeenCalledWith(CHAPTER, USER);
    expect(m.aiConsent.getConsentState).toHaveBeenCalledWith(USER);
  });

  it('reads only the sections `include` names', async () => {
    const m = build();

    const sections = await m.service.load(USER, CHAPTER, [
      'channel_unread',
      'user',
      'channel_unread',
    ]);

    expect(sections).toEqual({
      channel_unread: [
        { channel_id: 'c-1', unread_count: 2, mention_count: 0 },
      ],
      user: { id: USER },
    });
    expect(m.chat.getChannelList).not.toHaveBeenCalled();
    expect(m.notificationActions.list).not.toHaveBeenCalled();
  });

  it('reads nothing for an include that named no known section', async () => {
    const m = build();

    await expect(m.service.load(USER, CHAPTER, [])).resolves.toEqual({});
    expect(m.users.findProfile).not.toHaveBeenCalled();
  });

  it('answers null for a section whose read failed, and the rest as usual', async () => {
    const m = build();
    m.chat.getUnreadCounts.mockRejectedValue(new Error('pool timeout'));
    m.notificationActions.list.mockRejectedValue(new Error('boom'));

    const sections = await m.service.load(USER, CHAPTER);

    expect(sections.channel_unread).toBeNull();
    expect(sections.notifications).toBeNull();
    expect(sections.channels).toEqual([{ id: 'c-1' }]);
    expect(sections.user).toEqual({ id: USER });
    expect(Logger.prototype.warn).toHaveBeenCalled();
  });

  it('answers null only for new_frapp_preview when its reader throws', async () => {
    const m = build();
    m.newFrappPreview.state.mockRejectedValue(new Error('preview db error'));

    const sections = await m.service.load(USER, CHAPTER, [
      'new_frapp_preview',
      'chapters',
      'legal_acceptance',
      'permissions',
      'current_chapter',
    ]);

    expect(sections).toEqual({
      new_frapp_preview: null,
      chapters: [{ chapter_id: CHAPTER }],
      legal_acceptance: { accepted: true },
      permissions: { permissions: ['members:view'] },
      current_chapter: { id: CHAPTER, logo_url: null },
    });
    expect(Logger.prototype.warn).toHaveBeenCalled();
  });

  it('starts every section at once rather than one after another', async () => {
    const m = build();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    m.users.findProfile.mockImplementation(async () => {
      await gate;
      return { id: USER };
    });

    const pending = m.service.load(USER, CHAPTER);
    await Promise.resolve();

    // The first section is still waiting, and the last one has started.
    expect(m.notificationActions.list).toHaveBeenCalled();
    release();
    await pending;
  });

  describe('defense-in-depth for locally verified callers', () => {
    it('refuses an omitted include instead of expanding all sections', async () => {
      const m = build();

      await expect(
        m.service.load(USER, CHAPTER, undefined, { locallyVerified: true }),
      ).rejects.toBeInstanceOf(NotAllowedError);

      expect(m.users.findProfile).not.toHaveBeenCalled();
      expect(m.chat.getChannelList).not.toHaveBeenCalled();
    });

    it('refuses an empty include', async () => {
      const m = build();

      await expect(
        m.service.load(USER, CHAPTER, [], { locallyVerified: true }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it.each([
      ['user', ['channels', 'user'] as const],
      ['settings', ['settings'] as const],
      ['current_chapter', ['current_chapter'] as const],
      ['member_roster', ['member_roster'] as const],
      ['documents', ['documents'] as const],
      ['event_types', ['event_types'] as const],
      ['council_events', ['council_events'] as const],
      ['scheduled_messages', ['scheduled_messages'] as const],
      ['chat_timeout', ['chat_timeout'] as const],
      ['ai_consent', ['ai_consent'] as const],
      ['chat_background_default', ['chat_background_default'] as const],
    ])(
      'refuses section outside LOCAL_SAFE_BOOTSTRAP_SECTIONS (%s)',
      async (_label, include) => {
        const m = build();

        await expect(
          m.service.load(USER, CHAPTER, include, { locallyVerified: true }),
        ).rejects.toBeInstanceOf(NotAllowedError);

        expect(m.users.findProfile).not.toHaveBeenCalled();
        expect(m.chat.getChannelList).not.toHaveBeenCalled();
      },
    );

    it('allows every section in LOCAL_SAFE_BOOTSTRAP_SECTIONS', async () => {
      const m = build();

      const sections = await m.service.load(
        USER,
        CHAPTER,
        LOCAL_SAFE_BOOTSTRAP_SECTIONS,
        { locallyVerified: true },
      );

      expect(Object.keys(sections)).toEqual([...LOCAL_SAFE_BOOTSTRAP_SECTIONS]);
      expect(m.users.findProfile).not.toHaveBeenCalled();
    });
  });
});
