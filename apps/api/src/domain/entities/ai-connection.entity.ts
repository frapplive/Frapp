import type { AiApp } from '@repo/validation';

/**
 * A member's own AI app connected to one chapter (`ai_connections`, #8039).
 * Its `id` is the `sub` of the app's tokens (`custom_access_token_hook`), and
 * its chapter is the one picked when connecting, whatever is open in Frapp.
 */
export interface AiConnection {
  id: string;
  chapter_id: string;
  user_id: string;
  /** The app's OAuth client in Supabase Auth. */
  client_id: string;
  app: AiApp;
  created_at: string;
  last_used_at: string | null;
}
