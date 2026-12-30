import type { BetweenChaptersType } from '@repo/validation';
import type {
  ChatReportReason,
  ChatReportStatus,
  ReportedAttachment,
  ReportedMessage,
  SharedReportAbout,
} from './chat-moderation.entity';
import type { ChatMessageKind, SharedChannelRow } from './chat.entity';

/**
 * What the database answers about conversations between chapters
 * (`spec/behavior/chat/between-chapters.md`): a council's channels for its
 * chapters' officers, two people writing to each other, and a group. Who may read
 * one is never stored: each of these works it out as it is asked.
 */

/** One place a person has, from `chat_shared_seats`. */
export interface ChatSharedSeatRow {
  channel: SharedChannelRow;
  since: string | null;
  council: boolean;
  /** Frapp's team stopped them from writing to other chapters. */
  stopped: boolean;
  /** Nobody is there to read it any more. Never true of a council's channel. */
  closed: boolean;
  /**
   * How many more texts they may send before the other person writes, or in a
   * group before somebody of another chapter does. Null is no limit, and when it
   * is closed.
   */
  texts_left: number | null;
}

/**
 * One person's place in a `SHARED_DM` or a `SHARED_GROUP`, as stored. It counts
 * only while they are a member of that chapter who can see its members.
 */
export interface ChatChannelSeatRow {
  channel_id: string;
  user_id: string;
  /** Null once that chapter is deleted, and then `chapter_name` is its name. */
  chapter_id: string | null;
  chapter_name: string | null;
  joined_at: string;
  /**
   * When it was put in front of them. Null in a group is someone who never reads
   * it, and no answer to anyone else may say so.
   */
  opened_at: string | null;
  /** When they first wrote in it. */
  wrote_at: string | null;
}

/**
 * What New message offers an officer: nothing, a line saying to wait, or the
 * finder. A member with no job is `none` even when they can look for people, so
 * an app never shows them a chapter.
 */
export type SharedFinderState = 'none' | 'unchecked' | 'open';

/** `chat_findable_setting`: someone's own switch in one chapter. */
export interface ChatFindableSetting {
  /** It can be turned on, or is on and can be turned off. */
  offered: boolean;
  findable: boolean;
  /**
   * The short names of the schools they can be found at. Empty when nobody
   * could find them, whatever `findable` says.
   */
  schools: string[];
  /** Officers find them without it. */
  officer: boolean;
}

/** Why a conversation wasn't started, all of it about the sender. */
export type SharedDmRefusal =
  'stopped' | 'not_found' | 'unchecked' | 'too_new' | 'daily_limit';

/** A conversation to write in, from `start_shared_dm`. */
interface StartedSharedDm {
  channel_id: string;
  created: boolean;
  /** This call accepted what the other person had asked. */
  accepted: boolean;
  request_id?: undefined;
  refused?: undefined;
}

/** `start_shared_dm`'s answer. */
export type StartSharedDmRead =
  | StartedSharedDm
  | {
      refused: SharedDmRefusal;
      /** Only with `not_found`: they can be asked, or have been. */
      ask_first?: boolean;
    };

/** `start_shared_group`'s answer. Its `not_found` never says who. */
export type StartSharedGroupRead =
  | {
      channel_id: string;
      /** False for one they already made of these people. */
      created: boolean;
      refused?: undefined;
    }
  | {
      /**
       * `wait`: they sent their three texts to these people in groups they left,
       * and nobody of another chapter had written back.
       */
      refused: SharedDmRefusal | 'wait';
    };

/** Why a request wasn't sent, all of it about the sender. */
export type SharedRequestRefusal =
  | SharedDmRefusal
  | 'already_asked'
  | 'request_daily_limit'
  | 'request_weekly_limit'
  | 'request_chapter_limit';

/**
 * `send_shared_request`'s answer: the request, or the conversation to send the
 * words in instead. Nothing here may say what became of a request.
 */
export type SendSharedRequestRead =
  | {
      request_id: string;
      created: boolean;
      channel_id?: undefined;
      refused?: undefined;
    }
  | StartedSharedDm
  | { refused: SharedRequestRefusal; ask_first?: boolean };

/**
 * `accept_shared_request`'s answer. Null for one that isn't there. `accepted` is
 * whether this call did it, and only then is the sender named.
 */
export type AcceptSharedRequestRead =
  | {
      channel_id: string;
      accepted: true;
      from_user_id: string;
      from_chapter_id: string;
      refused?: undefined;
    }
  | { channel_id: string; accepted: false; refused?: undefined }
  | { refused: 'stopped' };

/** A chapter or council as another tenant. Goes out through `tenantView`. */
interface OutsideChapterColumns {
  chapter_name: string;
  chapter_kind: 'chapter' | 'council';
  branding: Record<string, unknown> | null;
}

/**
 * One row of `shared_requests_sent`: a request that isn't a conversation, and the
 * person it was sent to. It has nothing about what they did with it, and must
 * not gain it.
 */
export interface SentSharedRequestRow extends OutsideChapterColumns {
  /** The message's id too, once it is accepted. */
  id: string;
  user_id: string;
  name: string;
  avatar_url: string | null;
  title: string | null;
  chapter_id: string;
  words: string;
  sent_at: string;
}

/** One row of `shared_requests_received`: one that waits, and who sent it. */
export interface ReceivedSharedRequestRow extends SentSharedRequestRow {
  opened: boolean;
}

/**
 * How someone is written to: straight in, by asking, or not again because they
 * have been asked.
 */
export type SharedReach = 'open' | 'request' | 'sent';

/** One row of `find_people_between_chapters`: once for each chapter they are in. */
export interface OutsidePersonRow extends OutsideChapterColumns {
  user_id: string;
  name: string;
  avatar_url: string | null;
  /** Their chapter's own names for the roles they are found by. Null for no job. */
  title: string | null;
  /**
   * In lower case, as `council_jobs()` has them. Null for a council's officer,
   * and for a member who does no job.
   */
  jobs: string[] | null;
  chapter_id: string;
  reach: SharedReach;
  /** The viewer can put them in a group. */
  can_group: boolean;
}

/** `person_between_chapters`: one person's card. */
export interface OutsidePersonCardRow extends OutsideChapterColumns {
  user_id: string;
  name: string;
  avatar_url: string | null;
  class_year: number | null;
  bio: string | null;
  /** Null once they do no job there. */
  title: string | null;
  chapter_id: string;
  /** The conversation the viewer has with them, if one shows to them. */
  channel_id: string | null;
  /** The viewer blocked them. */
  blocked: boolean;
  /** `none` for someone in a conversation or a request who is out of reach. */
  reach: SharedReach | 'none';
  /** The viewer can put them in a group. */
  can_group: boolean;
}

/** One row of `find_chapters_between`: somewhere with someone to write to or ask. */
export interface OutsideChapterRow {
  chapter_id: string;
  name: string;
  kind: 'chapter' | 'council';
  /** Goes out through `tenantView`, never raw. */
  branding: Record<string, unknown> | null;
  /** A school both are checked at. */
  school_name: string;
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

/** One row of `shared_dms`: a conversation with one person at another chapter. */
export interface SharedDmRow {
  channel_id: string;
  started_at: string;
  /** Null once their account is deleted, and `name` is then "Deleted User". */
  user_id: string | null;
  name: string;
  avatar_url: string | null;
  /** Null once that chapter, or their account, is deleted. */
  chapter_id: string | null;
  /** The chapter's last name once it is deleted. Null with the account. */
  chapter_name: string | null;
  chapter_kind: 'chapter' | 'council' | null;
  /** Goes out through `tenantView`, never raw. */
  branding: Record<string, unknown> | null;
  /** Their role there. Null when they do no job, or are out. */
  title: string | null;
  /** Nobody is there to read it any more, so nobody can write. */
  closed: boolean;
  /** Null is no limit. */
  texts_left: number | null;
  /** The other person has written in it. */
  they_wrote: boolean;
  /** The reader hid it, and nothing new has been said since. */
  hidden: boolean;
  unread_count: number;
  mention_count: number;
  last_read_at: string | null;
  first_unread_at: string | null;
  latest:
    | (SharedLatestMessage & {
        /** On the reader's own message; null on anyone else's. */
        read_status: 'sent' | 'read' | null;
      })
    | null;
  /** The request it was, if it was one. */
  request_id: string | null;
}

/** One row of `shared_groups`: a group with people of other chapters. */
export interface SharedGroupRow {
  channel_id: string;
  started_at: string;
  /** The server's own placeholder until somebody names it. */
  name: string;
  /** Everyone else in it, by name. Empty once nobody is left. */
  people: {
    user_id: string;
    name: string;
    avatar_url: string | null;
    chapter_id: string;
  }[];
  /** Theirs and the reader's own. `branding` goes out through `tenantView`. */
  chapters: OutsideTenantRow[];
  closed: boolean;
  /** Null is no limit. */
  texts_left: number | null;
  unread_count: number;
  mention_count: number;
  last_read_at: string | null;
  first_unread_at: string | null;
  latest: SharedDmRow['latest'];
}

/** One row of `shared_conversations`. */
export interface SharedConversationRow {
  channel_id: string;
  council_id: string;
  council_name: string;
  /** Goes out through `tenantView`, never raw. */
  council_branding: Record<string, unknown> | null;
  type: 'COUNCIL_JOB' | 'COUNCIL_ANNOUNCEMENTS';
  /** In lower case, as `council_jobs()` has it. Null on announcements. */
  council_job: string | null;
  name: string;
  /** The reader is here for the council, not for one of its chapters. */
  speaks_for_council: boolean;
  /** Nothing older is theirs to read. Null is all of it. */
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
  /** They are here for a council. */
  council: boolean;
  /** Their role there, while they are in it. */
  title: string | null;
  /** That chapter's name, kept when it is deleted. */
  chapter_name: string | null;
  /** Both only in a `SHARED_DM`, while they are in it. */
  class_year: number | null;
  bio: string | null;
}

/** A chapter or council that people in a conversation speak for. */
interface OutsideTenantRow {
  id: string;
  name: string;
  kind: 'chapter' | 'council';
  branding: Record<string, unknown> | null;
}

/** `shared_conversation_people`'s answer. */
export interface SharedConversationPeopleRead {
  people: SharedConversationPerson[];
  /** `branding` is what a mark is cut from, and never leaves the API. */
  chapters: OutsideTenantRow[];
}

/** `report_shared_person`'s answer. Null for a reporter without a seat. */
export type ReportSharedPersonRead =
  | { id: string; created: boolean; refused?: undefined }
  | { refused: 'nothing_said' };

/** `report_shared_request`'s answer. Null for one that isn't there. */
export interface ReportSharedRequestRead {
  id: string;
  /** False for one already open. */
  created: boolean;
}

/** One report to Frapp, as `frapp_reports` answers it to the team. */
export interface FrappReport {
  id: string;
  created_at: string;
  status: ChatReportStatus;
  about: SharedReportAbout | null;
  reason: ChatReportReason;
  note: string | null;
  words: string | null;
  attachments: ReportedAttachment[];
  evidence_released_at: string | null;
  /** Null while it is open. */
  closed_at: string | null;
  message_id: string | null;
  channel_id: string | null;
  message_gone: boolean;
  /** Null once a council's channel is deleted. */
  channel_type: BetweenChaptersType | null;
  /**
   * What a report on a whole `SHARED_DM` holds: that person's last 10 messages
   * in it, oldest first. Null on a report on one message, and it has no
   * `message_id` or `words` of its own.
   */
  messages: ReportedMessage[] | null;
  /**
   * Null once the council or its channel is deleted, as are the next two, and
   * always in a conversation no council owns.
   */
  council_id: string | null;
  council_name: string | null;
  /** Also null for announcements. */
  job: string | null;
  person_id: string | null;
  person_name: string | null;
  person_chapter_name: string | null;
  /** Null when `about` is `declines`, as are the next two: nobody reported it. */
  reported_by_name: string | null;
  reporter_chapter_id: string | null;
  reported_by_chapter_name: string | null;
  /** The stop in force now, if any. `until` null is until lifted. */
  stop: { until: string | null } | null;
  /** False without an account to stop. */
  can_stop: boolean;
}
