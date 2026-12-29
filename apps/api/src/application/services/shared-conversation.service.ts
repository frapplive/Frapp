import { Inject, Injectable } from '@nestjs/common';
import {
  COUNCIL_JOBS,
  councilJobOf,
  type BetweenChaptersType,
  type CouncilJob,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type {
  SharedConversationPerson,
  SharedConversationRow,
} from '#domain/entities/shared-conversation.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
} from '#domain/repositories/affiliation.repository.interface';
import {
  CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
  type IChatNotificationPreferenceRepository,
} from '#domain/repositories/chat-notification-preference.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { sharedChannelRefusal } from '#domain/utils/channel-access';
import { ChannelAccessService } from './channel-access.service';
import {
  channelNotificationView,
  type ChannelNotificationView,
} from './channel-notification-view';
import { withMentionsRead } from './chat-push-preview';
import { tenantView, type CouncilEventTenant } from './council-event-views';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import { RbacService } from './rbac.service';

export interface SharedConversationView {
  id: string;
  type: BetweenChaptersType;
  /** Null for the announcements channel, which is no one job's. */
  job: CouncilJob | null;
  name: string;
  can_post: boolean;
  can_remove: boolean;
  officers: number;
  council_officers: number;
  chapters: number;
  unread: {
    channel_id: string;
    unread_count: number;
    mention_count: number;
    last_read_at: string | null;
    first_unread_at: string | null;
  };
  latest: ReturnType<typeof latestView> | null;
  notification: ChannelNotificationView;
}

export interface SharedConversationListView {
  stopped: { until: string | null } | null;
  councils: (CouncilEventTenant & { channels: SharedConversationView[] })[];
}

export interface SharedConversationPeopleView {
  people: SharedConversationPerson[];
  chapters: CouncilEventTenant[];
}

/**
 * The conversations a council's chapters have with each other
 * (`spec/behavior/chat/between-chapters.md`): the ones a person has a place in
 * for the chapter or council they are using, and who is in one.
 */
@Injectable()
export class SharedConversationService {
  constructor(
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    private readonly channelAccess: ChannelAccessService,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(CHAT_NOTIFICATION_PREFERENCE_REPOSITORY)
    private readonly preferences: IChatNotificationPreferenceRepository,
    private readonly rbac: RbacService,
    private readonly photos: ProfilePhotoUrlService,
  ) {}

  async list(
    chapterId: string,
    userId: string,
  ): Promise<SharedConversationListView> {
    const rows = await this.shared.findForPerson(chapterId, userId);
    // Most members of most chapters: nothing more to read, and a stop has
    // nowhere to show.
    if (rows.length === 0) return { stopped: null, councils: [] };

    const [stopped, councils, preferences, managesChannels] = await Promise.all(
      [
        this.shared.findStop(userId),
        this.affiliations.findListings([
          ...new Set(rows.map((row) => row.council_id)),
        ]),
        this.preferences.findPreferencesForUser(userId, chapterId),
        rows.some((row) => row.speaks_for_council)
          ? this.rbac.memberHasAnyPermission(chapterId, userId, [
              SystemPermissions.CHANNELS_MANAGE,
            ])
          : false,
      ],
    );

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
              },
            },
            'post',
            stopped !== null,
          ) === null,
        can_remove: row.speaks_for_council && managesChannels,
        officers: row.officers,
        council_officers: row.council_officers,
        chapters: row.chapters,
        unread: {
          channel_id,
          unread_count: row.unread_count,
          mention_count: row.mention_count,
          last_read_at: row.last_read_at,
          first_unread_at: row.first_unread_at,
        },
        latest: row.latest && latestView(channel_id, row.latest),
        notification: channelNotificationView(
          { id: channel_id, type, name: row.name, is_read_only: false },
          preferences,
          now,
        ),
      };
    };

    return {
      stopped,
      councils: councils
        .map((council) => ({
          ...tenantView(council),
          channels: rows
            .filter((row) => row.council_id === council.id)
            .map(view)
            .sort((a, b) => place(a) - place(b)),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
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

/** Announcements first, then the jobs in the order every list of them uses. */
function place({ job }: Pick<SharedConversationView, 'job'>): number {
  return job === null ? -1 : COUNCIL_JOBS.indexOf(job);
}

/** In `GET /v1/channels/latest`'s shape, which a chat row already draws. */
function latestView(
  channelId: string,
  latest: NonNullable<SharedConversationRow['latest']>,
) {
  return {
    channel_id: channelId,
    ...latest,
    // An event, task or document belongs to one chapter, so its name isn't
    // read to another.
    content: withMentionsRead(latest.content),
    author_name: null,
    payload: null,
    forwarded_from: null,
    read_status: null,
  };
}
