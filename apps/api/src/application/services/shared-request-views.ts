import type {
  ReceivedSharedRequestRow,
  SentSharedRequestRow,
} from '#domain/entities/shared-conversation.entity';
import { tenantView, type CouncilEventTenant } from './council-event-views';

/**
 * A request to someone at another chapter, as whoever sent it reads it
 * (`spec/behavior/chat/between-chapters.md` § Requests). Nothing here may say
 * what became of it: waiting, declined and blocked are one answer.
 */
export interface SentRequestView {
  /** The message's id too, once it is accepted. */
  id: string;
  /** Who it was sent to, in the chapter it was sent to. */
  person: {
    user_id: string;
    name: string;
    avatar_url: string | null;
    title: string | null;
  };
  chapter: CouncilEventTenant;
  content: string;
  sent_at: string;
}

/** One that waits for the caller: `person` and `chapter` are who sent it. */
export interface ReceivedRequestView extends SentRequestView {
  opened: boolean;
}

/**
 * Built field by field, so a column added to a query can't reach a sender by
 * itself.
 */
export function sentRequestView(row: SentSharedRequestRow): SentRequestView {
  return {
    id: row.id,
    person: {
      user_id: row.user_id,
      name: row.name,
      avatar_url: row.avatar_url,
      title: row.title,
    },
    chapter: tenantView({
      id: row.chapter_id,
      name: row.chapter_name,
      branding: row.branding,
    }),
    content: row.words,
    sent_at: row.sent_at,
  };
}

export function receivedRequestView(
  row: ReceivedSharedRequestRow,
): ReceivedRequestView {
  return { ...sentRequestView(row), opened: row.opened };
}
