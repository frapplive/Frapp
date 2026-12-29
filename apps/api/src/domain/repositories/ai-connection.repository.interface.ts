import type { AiConnection } from '../entities/ai-connection.entity';

export const AI_CONNECTION_REPOSITORY = 'AI_CONNECTION_REPOSITORY';

export interface IAiConnectionRepository {
  /**
   * The connection an app's token names. Deliberately unscoped: the token
   * carries no chapter, and the row is what says which one it is for.
   */
  findById(id: string): Promise<AiConnection | null>;
  /** The clients this member has a connection for, in every chapter. */
  clientIdsOf(userId: string): Promise<string[]>;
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
  markUsed(connection: AiConnection, at: string): Promise<void>;
  remove(connection: AiConnection): Promise<void>;
}
