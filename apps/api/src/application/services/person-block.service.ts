import { Injectable } from '@nestjs/common';

/** Someone the caller blocked, in whichever chapter they did it. */
export interface BlockedPersonView {
  user_id: string;
  name: string;
  avatar_url: string | null;
  /** Null once that chapter is deleted. */
  chapter_name: string | null;
  created_at: string;
}

/**
 * A person's blocks in the conversations between chapters
 * (`spec/behavior/chat/between-chapters.md`). They follow the person, not a
 * chapter: `ChatBlockService` keeps the ones a chapter's own chat has.
 */
@Injectable()
export class PersonBlockService {
  /** Everyone the caller blocked, in any chapter. */
  readonly list: (userId: string) => Promise<BlockedPersonView[]> = notBuilt;

  /** `channelId` is a conversation both are in, or were. */
  readonly block: (
    chapterId: string,
    userId: string,
    target: { userId: string; channelId: string },
  ) => Promise<BlockedPersonView> = notBuilt;

  /** Ends every block the caller made on that person. */
  readonly unblock: (userId: string, blockedUserId: string) => Promise<void> =
    notBuilt;
}

function notBuilt(): Promise<never> {
  return Promise.reject(new Error('PersonBlockService is not built'));
}
