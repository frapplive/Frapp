import type {
  ChatReportReason,
  ChatSharedStop,
} from '../entities/chat-moderation.entity';
import type { SharedChannel } from '../entities/chat.entity';
import type {
  AcceptSharedRequestRead,
  ChatChannelReader,
  ChatFindableSetting,
  OutsideChapterRow,
  OutsidePersonCardRow,
  OutsidePersonRow,
  ReceivedSharedRequestRow,
  ReportSharedPersonRead,
  ReportSharedRequestRead,
  SendSharedRequestRead,
  SentSharedRequestRow,
  SharedConversationPeopleRead,
  SharedConversationRow,
  SharedDmRow,
  SharedFinderState,
  SharedGroupRow,
  StartSharedDmRead,
  StartSharedGroupRead,
} from '../entities/shared-conversation.entity';

export const SHARED_CONVERSATION_REPOSITORY = 'SHARED_CONVERSATION_REPOSITORY';

/** A place in a conversation, and whether its holder may write there. */
export interface SharedSeat {
  channel: SharedChannel;
  /** Frapp's team stopped them: `sharedChannelRefusal`. */
  stopped: boolean;
}

/** Someone at another chapter, by the chapter they speak for there. */
export interface OutsidePersonRef {
  user_id: string;
  chapter_id: string;
}

/**
 * Conversations between chapters (`spec/behavior/chat/between-chapters.md`).
 * `chapterId` is always the chapter or council the caller's request names, and
 * a place counts only under the one it speaks for. It is never the council
 * that owns the channel, which each answer names itself.
 */
export interface ISharedConversationRepository {
  /**
   * The caller's places under `chapterId`: in each of `channelIds`, or in every
   * channel when none are named. A channel they have no place in is left out,
   * and so is any id that isn't one of these channels.
   */
  findSeats(
    userId: string,
    chapterId: string,
    channelIds?: readonly string[],
  ): Promise<SharedSeat[]>;
  /** The caller's council channels under `chapterId`, in no order. */
  findForPerson(
    chapterId: string,
    userId: string,
  ): Promise<SharedConversationRow[]>;
  /**
   * Who is in one, and who wrote what the viewer can still see. Null for a
   * viewer with no place in it. It doesn't ask which chapter they speak for,
   * so the caller checks their place first ({@link findSeats}).
   */
  findPeople(
    channelId: string,
    viewerUserId: string,
  ): Promise<SharedConversationPeopleRead | null>;
  /**
   * Everyone who reads a channel, of any type, each once and with the chapter
   * they read it for: who a push, a mention or an edited notification reaches.
   * No route serves it as it is.
   */
  findReaders(channelId: string): Promise<ChatChannelReader[]>;
  /**
   * Everyone the people in one between chapters are told is in it, which in a
   * group can be someone who never reads it. For naming people and never for
   * sending: that is {@link findReaders}.
   */
  findShownPeople(channelId: string): Promise<ChatChannelReader[]>;
  /**
   * Their groups with people of other chapters, newest first. One nobody has
   * written in is only in the list of whoever started it.
   */
  findGroups(chapterId: string, userId: string): Promise<SharedGroupRow[]>;
  /** Who in the caller's own chapter they can put in one. */
  findGroupPeople(chapterId: string, userId: string): Promise<string[]>;
  /**
   * A new group of these people and the caller, or the one the caller already
   * made of them until another chapter has written in it. All of them or none.
   */
  startGroup(
    chapterId: string,
    userId: string,
    people: readonly OutsidePersonRef[],
    group: {
      name: string;
      /** The most others it can have. */
      most: number;
      perDay: number;
      afterHours: number;
    },
  ): Promise<StartSharedGroupRead>;
  /** False is one 404: not theirs, or nobody of another chapter has written. */
  nameGroup(
    channelId: string,
    chapterId: string,
    userId: string,
    name: string,
  ): Promise<boolean>;
  /** Ends their place in a group. False when they had none. */
  leaveGroup(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<boolean>;
  /**
   * Their conversations with one person at another chapter, newest first. One
   * the other person opened and never wrote in is left out, and so is one whose
   * only words are from someone they blocked.
   */
  findDirects(chapterId: string, userId: string): Promise<SharedDmRow[]>;
  /** What New message offers them, from their own standing alone. */
  finderState(chapterId: string, userId: string): Promise<SharedFinderState>;
  /** Whether people at other chapters can find them, as they are told it. */
  findFindableSetting(
    chapterId: string,
    userId: string,
  ): Promise<ChatFindableSetting | null>;
  /**
   * What the setting now is, or null for one they can't turn on. Turning it off
   * always answers. Safe to repeat.
   */
  setFindable(
    chapterId: string,
    userId: string,
    findable: boolean,
  ): Promise<ChatFindableSetting | null>;
  /** The chapters and councils that have someone they may write to or ask. */
  findChaptersInReach(
    chapterId: string,
    userId: string,
  ): Promise<OutsideChapterRow[]>;
  /** One of them, or null, which never says why. */
  findChapterInReach(
    chapterId: string,
    userId: string,
    targetChapterId: string,
  ): Promise<OutsideChapterRow | null>;
  /**
   * The people they may write to or ask, one row for each chapter someone is in,
   * matching `query` or in `targetChapterId`.
   */
  findPeopleInReach(
    chapterId: string,
    userId: string,
    find:
      | { query: string; limit: number }
      | { targetChapterId: string; limit: number },
  ): Promise<OutsidePersonRow[]>;
  /**
   * One person's card: someone they may write to or ask, or have a conversation
   * or a request with. Null for anyone else, which never says why.
   */
  findPersonCard(
    chapterId: string,
    userId: string,
    person: OutsidePersonRef,
  ): Promise<OutsidePersonCardRow | null>;
  /**
   * The conversation these two have, or a new one. An existing one is found
   * before any limit is asked, so sending the same start twice is safe.
   */
  startDirect(
    chapterId: string,
    userId: string,
    person: OutsidePersonRef,
    limits: { perDay: number; afterHours: number },
  ): Promise<StartSharedDmRead>;
  /**
   * The requests they sent from `chapterId` that aren't conversations, newest
   * first, or only the one named. Nothing in an answer may say what became of
   * one, so a sender's route reads requests here and nowhere else.
   */
  findRequestsSent(
    chapterId: string,
    userId: string,
    id?: string,
  ): Promise<SentSharedRequestRow[]>;
  /** The ones that wait for them in `chapterId`, newest first, or the one named. */
  findRequestsReceived(
    chapterId: string,
    userId: string,
    id?: string,
  ): Promise<ReceivedSharedRequestRow[]>;
  /**
   * Ask this person, or answer the conversation the words go in instead. The
   * same `clientMessageId` again answers the request it made.
   */
  sendRequest(
    chapterId: string,
    userId: string,
    person: OutsidePersonRef,
    message: { words: string; clientMessageId: string },
    limits: {
      startsPerDay: number;
      afterHours: number;
      perDay: number;
      perWeek: number;
      perChapter: number;
    },
  ): Promise<SendSharedRequestRead>;
  /**
   * What the person asked does with one. False, or null, is one 404: not
   * theirs, not in this chapter, or not shown to them any more.
   */
  openRequest(chapterId: string, userId: string, id: string): Promise<boolean>;
  acceptRequest(
    chapterId: string,
    userId: string,
    id: string,
  ): Promise<AcceptSharedRequestRead | null>;
  declineRequest(
    chapterId: string,
    userId: string,
    id: string,
    block: boolean,
  ): Promise<boolean>;
  /**
   * Accept what the other person in this conversation asked, once the caller
   * has written there. Whether this call did it, so it is safe to repeat.
   */
  acceptRequestByWriting(userId: string, channelId: string): Promise<boolean>;
  /** Report one to Frapp with a copy of its words, which declines it too. */
  reportRequest(report: {
    reporterId: string;
    chapterId: string;
    requestId: string;
    reason: ChatReportReason;
    details: string | null;
  }): Promise<ReportSharedRequestRead | null>;
  /**
   * Report the other person in a `SHARED_DM` to Frapp, with a copy of the last
   * they wrote. Null for a reporter with no place in it.
   */
  reportPerson(report: {
    reporterId: string;
    chapterId: string;
    channelId: string;
    personId: string;
    reason: ChatReportReason;
    details: string | null;
  }): Promise<ReportSharedPersonRead | null>;
  /** The stop on this person now, or null. */
  findStop(userId: string): Promise<Pick<ChatSharedStop, 'until'> | null>;
  /** Stops them, in place of any stop they already have. */
  stop(stop: Omit<ChatSharedStop, 'created_at'>): Promise<void>;
  /** Nothing happens when there is no stop to lift. */
  liftStop(userId: string): Promise<void>;
  /**
   * Notes which conversations have nobody left in them, and answers up to `limit`
   * that had nobody for a year, or are deleted and still have files stored.
   */
  findEnded(limit: number): Promise<string[]>;
  /** False when somebody got back in, or a report came, since {@link findEnded}. */
  deleteEnded(channelId: string): Promise<boolean>;
  /** The files of a deleted one are gone too. */
  forgetEnded(channelId: string): Promise<void>;
}
