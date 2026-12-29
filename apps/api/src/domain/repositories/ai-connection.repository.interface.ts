import type { AiConnection } from '../entities/ai-connection.entity';

export const AI_CONNECTION_REPOSITORY = 'AI_CONNECTION_REPOSITORY';

export interface IAiConnectionRepository {
  /**
   * The connection an app's token names. Deliberately unscoped: the token
   * carries no chapter, and the row is what says which one it is for.
   */
  findById(id: string): Promise<AiConnection | null>;
  /** This member's connections to one chapter. */
  findByMember(chapterId: string, userId: string): Promise<AiConnection[]>;
  /** The same, without the ones whose app has no sign-in left in Auth. */
  findLiveByMember(chapterId: string, userId: string): Promise<AiConnection[]>;
  /** The clients this member has a connection for, in every chapter. */
  clientIdsOf(userId: string): Promise<string[]>;
  /** This member's connection for that client, whichever chapter it is for. */
  findByClient(userId: string, clientId: string): Promise<AiConnection | null>;
  /**
   * Connect an app to a chapter. Connecting the same client again replaces the
   * connection under a new id, so a token made for the old chapter is refused.
   */
  connect(data: {
    chapter_id: string;
    user_id: string;
    client_id: string;
    app: AiConnection['app'];
  }): Promise<AiConnection>;
  /**
   * Unties an unanswered sign-in request from this member's account, so another
   * account can open it. False when it is over, or is another account's.
   */
  releaseRequest(userId: string, requestId: string): Promise<boolean>;
  /** Undoes the `connect` that put `replacement` in this one's place. */
  putBack(connection: AiConnection, replacement: AiConnection): Promise<void>;
  markUsed(connection: AiConnection, at: string): Promise<void>;
  remove(connection: AiConnection): Promise<void>;
}
