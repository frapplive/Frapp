import type { BetweenChaptersType } from '@repo/validation';
import type { ChatMessageKind, SharedChannelRow } from './chat.entity';

/**
 * What the database answers about a council's channels for its chapters'
 * officers (`spec/behavior/chat/between-chapters.md`). Who is in one is never
 * stored: each of these works it out as it is asked.
 */

/** One place a person has, from `chat_shared_seats`. */
export interface ChatSharedSeatRow {
  channel: SharedChannelRow;
  since: string | null;
  council: boolean;
  /** Frapp's team stopped them from writing to other chapters. */
  stopped: boolean;
}

/** Someone who reads a channel of any type, from `chat_channel_people`. */
export interface ChatChannelReader {
  user_id: string;
  /** The chapter they read it for, which isn't always the channel's own. */
  chapter_id: string;
  /** They read nothing from before this; null reads all of it. */
  since: string | null;
}

/** The newest message its reader may see, for the row's preview. */
export interface SharedLatestMessage {
  message_id: string;
  sender_id: string | null;
  /** The sender's own name, never the nickname their chapter gave them. */
  sender_name: string | null;
  from_chapter_id: string | null;
  /** Its first 500 characters. */
  content: string;
  kind: ChatMessageKind;
  attachment_count: number;
  has_gif: boolean;
  created_at: string;
}

/** One row of `shared_conversations`. */
export interface SharedConversationRow {
  channel_id: string;
  council_id: string;
  type: BetweenChaptersType;
  council_job: string | null;
  name: string;
  /** The reader is here for the council, not for one of its chapters. */
  speaks_for_council: boolean;
  since: string | null;
  /** How many are here for a chapter, and how many for the council. */
  officers: number;
  council_officers: number;
  /** How many chapters those officers are from. */
  chapters: number;
  unread_count: number;
  mention_count: number;
  last_read_at: string | null;
  first_unread_at: string | null;
  latest: SharedLatestMessage | null;
}

/** Someone in it now, or whose words the reader can still see. */
export interface SharedConversationPerson {
  user_id: string;
  name: string;
  avatar_url: string | null;
  /** Null once that chapter, or their account, is deleted. */
  chapter_id: string | null;
  /** They are in it now. */
  here: boolean;
  /** They are here for the council. */
  council: boolean;
  /** Their role there, while they are in it. */
  title: string | null;
}

/** `shared_conversation_people`'s answer. */
export interface SharedConversationPeopleRead {
  people: SharedConversationPerson[];
  /** `branding` is what a mark is cut from, and never leaves the API. */
  chapters: {
    id: string;
    name: string;
    branding: Record<string, unknown> | null;
  }[];
}

/** A `chat_shared_stops` row. A past `until` is no stop. */
export interface ChatSharedStop {
  user_id: string;
  /** Null: until Frapp's team lifts it. */
  until: string | null;
  stopped_by: string | null;
  report_id: string | null;
  created_at: string;
}
