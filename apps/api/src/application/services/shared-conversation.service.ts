import { Inject, Injectable } from '@nestjs/common';
import {
  COUNCIL_JOBS,
  MAX_SHARED_GROUP_PEOPLE,
  SHARED_GROUPS_PER_DAY,
  SHARED_START_AFTER_HOURS,
  SHARED_STARTS_PER_DAY,
  councilJobOf,
  isUnnamedGroupDmName,
  unnamedGroupDmName,
  type CouncilJob,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type {
  SharedConversationPerson,
  SharedConversationRow,
  SharedDmRow,
  SharedFinderState,
  SharedGroupRow,
} from '#domain/entities/shared-conversation.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import { sharedChatRefusal } from '#domain/errors/shared-chat-refusal';
import type { ChatNotificationPreferenceRow } from '#domain/repositories/chat-notification-preference.repository.interface';
import {
  CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
  type IChatNotificationPreferenceRepository,
} from '#domain/repositories/chat-notification-preference.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
  type OutsidePersonRef,
} from '#domain/repositories/shared-conversation.repository.interface';
import { sharedChannelRefusal } from '#domain/utils/channel-access';
import { AnalyticsService } from './analytics.service';
import { ChannelAccessService } from './channel-access.service';
import {
  channelNotificationView,
  type ChannelNotificationView,
} from './channel-notification-view';
import { withMentionsRead } from './chat-push-preview';
import { tenantView, type CouncilEventTenant } from './council-event-views';
import { findableView, type FindableView } from './findable-view';
import type { OutsideTenantView } from './other-chapters.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import { RbacService } from './rbac.service';
import {
  receivedRequestView,
  sentRequestView,
  type ReceivedRequestView,
  type SentRequestView,
} from './shared-request-views';

interface SharedConversationView {
  id: string;
  type: SharedConversationRow['type'];
  /** Null for the announcements channel, which is no one job's. */
  job: CouncilJob | null;
  name: string;
  can_post: boolean;
  can_remove: boolean;
  officers: number;
  council_officers: number;
  chapters: number;
  unread: ReturnType<typeof unreadView>;
  latest: ReturnType<typeof latestView> | null;
  notification: ChannelNotificationView;
}

/** A conversation with one person at another chapter. */
export interface SharedDirectView {
  id: string;
  type: 'SHARED_DM';
  created_at: string;
  person: {
    user_id: string | null;
    name: string;
    avatar_url: string | null;
    title: string | null;
  };
  chapter: {
    id: string | null;
    name: string | null;
    mark_text: string | null;
    color: string | null;
  };
  closed: 'gone' | null;
  can_post: boolean;
  texts_left: number | null;
  can_report: boolean;
  hidden: boolean;
  /** The request it was, if it was one. */
  request_id: string | null;
  unread: ReturnType<typeof unreadView>;
  latest: ReturnType<typeof latestView> | null;
  notification: ChannelNotificationView;
}

/** A group with people of other chapters. */
export interface SharedGroupView {
  id: string;
  type: 'SHARED_GROUP';
  /** Null while nobody has named it. */
  name: string | null;
  created_at: string;
  /** Everyone else in it, by name. */
  people: SharedGroupRow['people'];
  /** Theirs and the caller's own. */
  chapters: OutsideTenantView[];
  /** Which of `chapters` the caller speaks for. */
  my_chapter_id: string;
  closed: 'gone' | null;
  can_post: boolean;
  texts_left: number | null;
  unread: ReturnType<typeof unreadView>;
  latest: ReturnType<typeof latestView> | null;
  notification: ChannelNotificationView;
}

export interface StartedGroupView {
  conversation: SharedGroupView;
  /** False for one the caller had already made of these people. */
  created: boolean;
}

/** The one someone just started, or already had. */
export interface StartedDirectView extends SharedDirectView {
  /** Starting it accepted what the other person had asked. */
  accepted: boolean;
}

type SharedStop = { until: string | null } | null;

export interface SharedConversationListView {
  stopped: SharedStop;
  finder: SharedFinderState;
  /** They can look for people at other chapters, by name if not by job. */
  finds_people: boolean;
  findable: FindableView | null;
  direct: SharedDirectView[];
  groups: SharedGroupView[];
  requests: { received: ReceivedRequestView[]; sent: SentRequestView[] };
  councils: (CouncilEventTenant & { channels: SharedConversationView[] })[];
}

export interface SharedConversationPeopleView {
  people: SharedConversationPerson[];
  chapters: CouncilEventTenant[];
}

/**
 * The conversations people have with other chapters
 * (`spec/behavior/chat/between-chapters.md`), in a council's channels, one to
 * one and in groups: the ones a person has a place in for the chapter or council they are
 * using, who is in one, and starting one.
 */
@Injectable()
export class SharedConversationService {
  constructor(
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    private readonly channelAccess: ChannelAccessService,
    @Inject(CHAT_NOTIFICATION_PREFERENCE_REPOSITORY)
    private readonly preferences: IChatNotificationPreferenceRepository,
    private readonly rbac: RbacService,
    private readonly photos: ProfilePhotoUrlService,
    private readonly analytics: AnalyticsService,
  ) {}

  async list(
    chapterId: string,
    userId: string,
  ): Promise<SharedConversationListView> {
    const [rows, directs, groups, received, sent, finder, setting] =
      await Promise.all([
        this.shared.findForPerson(chapterId, userId),
        this.shared.findDirects(chapterId, userId),
        this.shared.findGroups(chapterId, userId),
        this.shared.findRequestsReceived(chapterId, userId),
        this.shared.findRequestsSent(chapterId, userId),
        this.shared.finderState(chapterId, userId),
        this.shared.findFindableSetting(chapterId, userId),
      ]);
    const findable = findableView(setting);
    const own = {
      finder,
      // On, and somewhere: they find others who are on.
      finds_people:
        finder === 'open' || (!!findable?.on && findable.schools.length > 0),
      findable,
    };
    // Most members of most chapters: nothing more to read, and a stop has
    // nowhere to show.
    if (
      [rows, directs, groups, received, sent].every(
        ({ length }) => length === 0,
      )
    ) {
      return {
        stopped: null,
        ...own,
        direct: [],
        groups: [],
        requests: { received: [], sent: [] },
        councils: [],
      };
    }

    const [stopped, preferences, managesChannels] = await Promise.all([
      this.shared.findStop(userId),
      this.preferences.findPreferencesForUser(userId, chapterId),
      rows.some((row) => row.speaks_for_council)
        ? this.rbac.memberHasAnyPermission(chapterId, userId, [
            SystemPermissions.CHANNELS_MANAGE,
          ])
        : false,
    ]);

    const now = Date.now();
    const view = (row: SharedConversationRow): SharedConversationView => {
      const { channel_id, type } = row;
      return {
        id: channel_id,
        type,
        job: councilJobOf(row.council_job),
        name: row.name,
        // The rule the send itself is refused by, so a composer is never open
        // on a channel that would turn the message away.
        can_post:
          sharedChannelRefusal(
            {
              type,
              seat: {
                chapter_id: chapterId,
                since: row.since,
                council: row.speaks_for_council,
                closed: false,
                texts_left: null,
              },
            },
            'post',
            stopped !== null,
          ) === null,
        can_remove: row.speaks_for_council && managesChannels,
        officers: row.officers,
        council_officers: row.council_officers,
        chapters: row.chapters,
        unread: unreadView(row),
        latest: row.latest && latestView(channel_id, row.latest),
        notification: channelNotificationView(
          { id: channel_id, type, name: row.name, is_read_only: false },
          preferences,
          now,
        ),
      };
    };

    const councils = new Map<
      string,
      SharedConversationListView['councils'][0]
    >();
    for (const row of rows) {
      const council = councils.get(row.council_id) ?? {
        ...tenantView({
          id: row.council_id,
          name: row.council_name,
          branding: row.council_branding,
        }),
        channels: [],
      };
      council.channels.push(view(row));
      councils.set(row.council_id, council);
    }
    const signed = <Row extends { user_id: string; avatar_url: string | null }>(
      people: Row[],
    ) => this.photos.signRows(people, ({ user_id }) => user_id);
    const [direct, inGroups, receivedFrom, sentTo] = await Promise.all([
      this.directViews(directs, chapterId, stopped, preferences, now),
      this.groupViews(groups, chapterId, stopped, preferences, now),
      signed(received),
      signed(sent),
    ]);
    return {
      stopped,
      ...own,
      direct,
      groups: inGroups,
      requests: {
        received: receivedFrom.map(receivedRequestView),
        sent: sentTo.map(sentRequestView),
      },
      councils: [...councils.values()]
        .map((council) => ({
          ...council,
          channels: council.channels.sort((a, b) => place(a) - place(b)),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /**
   * The conversation with this person, started when there is none. The first
   * message is an ordinary send after it, so nothing about sending has a
   * second home here; until it arrives, only the person who started it sees
   * the conversation. Starting one with someone who asked the caller accepts it.
   */
  async start(
    chapterId: string,
    userId: string,
    person: OutsidePersonRef,
  ): Promise<StartedDirectView> {
    const started = await this.shared.startDirect(chapterId, userId, person, {
      perDay: SHARED_STARTS_PER_DAY,
      afterHours: SHARED_START_AFTER_HOURS,
    });
    if (started.refused) {
      const reason = started.ask_first ? 'ask_first' : started.refused;
      void this.analytics.trackForChapter(
        'shared-conversation-refused',
        chapterId,
        { reason },
      );
      throw sharedChatRefusal(reason);
    }
    return this.started(chapterId, userId, started);
  }

  /** The conversation the database started or found, as its row in the list. */
  async started(
    chapterId: string,
    userId: string,
    {
      channel_id,
      created,
      accepted,
    }: { channel_id: string; created: boolean; accepted: boolean },
  ): Promise<StartedDirectView> {
    void this.analytics.trackForChapter(
      'shared-conversation-started',
      chapterId,
      { created },
    );
    if (accepted) {
      void this.analytics.trackForChapter(
        'shared-request-accepted',
        chapterId,
        { how: 'wrote' },
      );
    }
    const view = await this.direct(
      chapterId,
      userId,
      (row) => row.channel_id === channel_id,
    );
    // One of the two left between the start and this read.
    if (!view) throw sharedChatRefusal('not_found');
    return { ...view, accepted };
  }

  /** One of the caller's conversations with a person, or null. */
  async direct(
    chapterId: string,
    userId: string,
    is: (row: SharedDmRow) => boolean,
  ): Promise<SharedDirectView | null> {
    const [directs, stopped, preferences] = await Promise.all([
      this.shared.findDirects(chapterId, userId),
      this.shared.findStop(userId),
      this.preferences.findPreferencesForUser(userId, chapterId),
    ]);
    const [view] = await this.directViews(
      directs.filter(is),
      chapterId,
      stopped,
      preferences,
      Date.now(),
    );
    return view ?? null;
  }

  /**
   * A group of these people, one or more of another chapter, or the one the
   * caller already made of them while no other chapter has written in it. All of
   * them or none, and the refusal never says who. As with {@link start}, the
   * first message is an ordinary send after it.
   */
  async startGroup(
    chapterId: string,
    userId: string,
    people: readonly OutsidePersonRef[],
    fromAll: boolean,
  ): Promise<StartedGroupView> {
    const started = await this.shared.startGroup(chapterId, userId, people, {
      name: unnamedGroupDmName(),
      most: MAX_SHARED_GROUP_PEOPLE - 1,
      perDay: SHARED_GROUPS_PER_DAY,
      afterHours: SHARED_START_AFTER_HOURS,
    });
    if (started.refused) {
      void this.analytics.trackForChapter(
        'shared-conversation-refused',
        chapterId,
        { reason: started.refused, group: true },
      );
      throw sharedChatRefusal(GROUP_REFUSALS[started.refused]);
    }
    if (started.created) {
      void this.analytics.trackForChapter('shared-group-started', chapterId, {
        people: people.length + 1,
        chapters: new Set([chapterId, ...people.map((p) => p.chapter_id)]).size,
        from_all: fromAll,
      });
    }
    const [groups, stopped, preferences] = await Promise.all([
      this.shared.findGroups(chapterId, userId),
      this.shared.findStop(userId),
      this.preferences.findPreferencesForUser(userId, chapterId),
    ]);
    const [conversation] = await this.groupViews(
      groups.filter(({ channel_id }) => channel_id === started.channel_id),
      chapterId,
      stopped,
      preferences,
      Date.now(),
    );
    // They left the chapter between the start and this read.
    if (!conversation) throw sharedChatRefusal('group_not_found');
    return { conversation, created: started.created };
  }

  private async groupViews(
    rows: SharedGroupRow[],
    chapterId: string,
    stopped: SharedStop,
    preferences: ChatNotificationPreferenceRow[],
    now: number,
  ): Promise<SharedGroupView[]> {
    // Someone in many of them is signed once.
    const everyone = await this.photos.signRows(
      [
        ...new Map(
          rows.flatMap(({ people }) => people.map((p) => [p.user_id, p])),
        ).values(),
      ],
      ({ user_id }) => user_id,
    );
    const photos = new Map(everyone.map((p) => [p.user_id, p.avatar_url]));
    return rows.map((row) => {
      const id = row.channel_id;
      const type = 'SHARED_GROUP' as const;
      const name = isUnnamedGroupDmName(row.name) ? null : row.name;
      return {
        id,
        type,
        name,
        created_at: row.started_at,
        people: row.people.map(({ user_id, name, chapter_id }) => ({
          user_id,
          name,
          avatar_url: photos.get(user_id) ?? null,
          chapter_id,
        })),
        chapters: row.chapters.map((chapter) => ({
          ...tenantView(chapter),
          kind: chapter.kind,
        })),
        my_chapter_id: chapterId,
        ...writing(type, row, chapterId, stopped),
        unread: unreadView(row),
        latest: row.latest && latestView(id, row.latest),
        notification: channelNotificationView(
          { id, type, name: name ?? '', is_read_only: false },
          preferences,
          now,
        ),
      };
    });
  }

  private async directViews(
    rows: SharedDmRow[],
    chapterId: string,
    stopped: SharedStop,
    preferences: ChatNotificationPreferenceRow[],
    now: number,
  ): Promise<SharedDirectView[]> {
    const signed = await this.photos.signRows(
      rows,
      ({ user_id }) => user_id ?? '',
    );
    return signed.map((row) => {
      const id = row.channel_id;
      const type = 'SHARED_DM' as const;
      const chapter = row.chapter_id
        ? tenantView({
            id: row.chapter_id,
            name: row.chapter_name ?? '',
            branding: row.branding,
          })
        : { id: null, name: row.chapter_name, mark_text: null, color: null };
      return {
        id,
        type,
        created_at: row.started_at,
        person: {
          user_id: row.user_id,
          name: row.name,
          avatar_url: row.avatar_url,
          title: row.title,
        },
        chapter,
        ...writing(type, row, chapterId, stopped),
        can_report: row.they_wrote,
        hidden: row.hidden,
        request_id: row.request_id,
        // A hidden conversation is off the list, so its count must be too.
        unread: unreadView(row.hidden ? { ...row, unread_count: 0 } : row),
        latest: row.latest && latestView(id, row.latest),
        notification: channelNotificationView(
          { id, type, name: row.name, is_read_only: false },
          preferences,
          now,
        ),
      };
    });
  }

  /** Who is in it now, and anyone else whose words the caller can still see. */
  async people(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<SharedConversationPeopleView> {
    const channel = await this.channelAccess.assertChannelAccess(
      channelId,
      chapterId,
      userId,
      'read',
      { between: true },
    );
    const found = channel.seat
      ? await this.shared.findPeople(channelId, userId)
      : null;
    // A chapter's own channel lists its people elsewhere, by its own rules.
    if (!found) throw new NotFoundError('Channel not found');
    return {
      people: await this.photos.signRows(
        found.people,
        (person) => person.user_id,
      ),
      chapters: found.chapters.map(tenantView),
    };
  }
}

/** The database's reasons, as a group's refusals. */
const GROUP_REFUSALS = {
  stopped: 'stopped',
  unchecked: 'unchecked',
  too_new: 'too_new',
  daily_limit: 'group_daily_limit',
  wait: 'wait',
  not_found: 'group_not_found',
} as const;

/**
 * Whether the caller can write in one no council owns, by the rule the send
 * itself is refused by. A send past the last text is refused where the message
 * is stored, so that one is asked here.
 */
function writing(
  type: 'SHARED_DM' | 'SHARED_GROUP',
  { closed, texts_left }: Pick<SharedDmRow, 'closed' | 'texts_left'>,
  chapterId: string,
  stopped: SharedStop,
): Pick<SharedDirectView, 'closed' | 'can_post' | 'texts_left'> {
  const seat = {
    chapter_id: chapterId,
    since: null,
    council: false,
    closed,
    texts_left,
  };
  return {
    closed: closed ? 'gone' : null,
    can_post:
      texts_left !== 0 &&
      sharedChannelRefusal({ type, seat }, 'post', stopped !== null) === null,
    texts_left,
  };
}

/** Announcements first, then the jobs in the order every list of them uses. */
function place({ job }: Pick<SharedConversationView, 'job'>): number {
  return job === null ? -1 : COUNCIL_JOBS.indexOf(job);
}

/** In `GET /v1/channels/unread`'s shape. */
function unreadView(
  row: Pick<
    SharedConversationRow,
    | 'channel_id'
    | 'unread_count'
    | 'mention_count'
    | 'last_read_at'
    | 'first_unread_at'
  >,
) {
  return {
    channel_id: row.channel_id,
    unread_count: row.unread_count,
    mention_count: row.mention_count,
    last_read_at: row.last_read_at,
    first_unread_at: row.first_unread_at,
  };
}

/** In `GET /v1/channels/latest`'s shape, which a chat row already draws. */
function latestView(
  channelId: string,
  latest: NonNullable<SharedConversationRow['latest'] | SharedDmRow['latest']>,
) {
  return {
    // A council's channel doesn't say whether it was read.
    read_status: null,
    channel_id: channelId,
    ...latest,
    // An event, task or document belongs to one chapter, so its name isn't
    // read to another.
    content: withMentionsRead(latest.content),
    author_name: null,
    payload: null,
    forwarded_from: null,
  };
}
