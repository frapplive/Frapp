import { z } from "zod";
import { CHAT_MESSAGE_CONTENT_MAX_LENGTH } from "./field-limits";

// ── Chat message schemas (Chunk 02; hot-path moved to NestJS in #416)
// Originally shared with the Deno Edge Functions, which no longer import it.
// (Corrected 2026-11-12: this said the code was kept zod-only so a Deno
// consumer could import it through an import map. It also imports
// `./field-limits` by an extensionless path, which an import map doesn't
// resolve.) ──────

/**
 * `users.id` of the system actor behind server-originated chat messages — the
 * chapter welcome post and the poll-expiry notice (the `#chapter-audit` bridge
 * and invite-accept DMs used to post as it too). A real seeded `users` row
 * (`supabase/migrations/20260524120000_chapter_directory_requests.sql`).
 *
 * Canonical here rather than in the API so clients read the same value the
 * server enforces: `spec/behavior/chat/README.md` § Block makes the system
 * actor unblockable (`ChatBlockService` refuses it with a 400), and a client
 * offering "Block" on a system message would be a dead control. The API's
 * `domain/constants/chat.ts` re-exports this rather than keeping a copy.
 */
export const SYSTEM_SENDER_ID = "00000000-0000-0000-0000-000000000000";

/**
 * The most people in a group DM, its creator included
 * (`spec/behavior/chat/README.md` § Direct Messages: "up to 10"). The API's
 * `CreateGroupDmDto` takes at most this less one in `member_ids`, and the
 * phone's New message lets a member pick that many.
 */
export const MAX_GROUP_DM_MEMBERS = 10;

/**
 * The name a group DM carries while its members have given it none:
 * `group-dm-<timestamp>`, a storage key that is never shown. The API writes
 * it when a group is made without a name and when a member clears the name
 * (`PUT /v1/channels/:id/name` with null, #6449), and every reader names the
 * conversation for its people instead: both apps through
 * `directChannelDisplayName` in `@repo/hooks`, and the push title. One
 * generator and one matcher, so the writer and its readers can't drift.
 */
export function unnamedGroupDmName(now: number = Date.now()): string {
  return `group-dm-${now}`;
}

/**
 * Whether a group DM's stored name is the server's own "no name"
 * ({@link unnamedGroupDmName}). A member can't choose a name that reads this
 * way, since no screen would ever show it; the API refuses one.
 */
export function isUnnamedGroupDmName(name: string): boolean {
  return /^group-dm-\d+$/.test(name);
}

/**
 * The most message ids one `POST /v1/channels/messages/deleted` asks about
 * (#5154): the API's `FindDeletedMessagesDto` caps its list here, and the
 * phone's tray sweep sends its chunks at this size.
 */
export const MAX_DELETED_MESSAGE_IDS_PER_REQUEST = 100;

/**
 * The author name for a message the server posts as the system actor
 * (`SYSTEM_SENDER_ID`): the chapter welcome post and poll-expiry notices.
 *
 * The system actor is a real `users` row but never a chapter member, so the
 * roster can't name it, and before this the clients' author line fell through
 * to `memberFallbackLabel` and the welcome post every new chapter sees first read
 * "Member 000000" beside a "00" avatar (#3347). It is the product speaking, so
 * it takes the product's name. The row's own `display_name` ("Frapp System")
 * is not used: it names the account, not the voice, and the roster never
 * serves it anyway. `@repo/hooks`' `resolveAuthorName` reads this.
 */
export const SYSTEM_AUTHOR_LABEL = "Frapp";

/**
 * Where a client's read of its own chat block list stands
 * (`spec/behavior/chat/README.md` § The masking contract). Tri-state, never
 * boolean: a failed read that looked like "nobody is blocked" would fail open
 * on a safety feature — the exact defect #2315 records.
 *
 * Canonical here because two packages that may not import each other share
 * it: `@repo/hooks`' `useBlockedUserIds` produces it, and `@repo/chat-core`'s
 * classifier (`blocks.ts`) consumes it.
 */
export type BlockListStatus = "ready" | "loading" | "unavailable";

export const CHAT_MESSAGE_KINDS = [
  "text",
  "event",
  "task",
  "poll",
  "dues",
  "points",
  "hours",
  "rush",
  "system_audit",
  "imported",
  "loading",
  "announcement",
  "signup",
  "form",
  "ask_answer",
  // An officer's role picker (#4958): members tap to join or leave the
  // Non-chapter business roles it lists.
  "role_picker",
  // Find a time (#6335): proposed times members answer Yes, If needed or No.
  "find_time",
  // Posted minutes sent to a channel (#7285): a link with the meeting's
  // name and day, never the minutes' words. Written only by the server.
  "minutes",
  // A prospect's yes to a bid, posted to the # Rush channel (#6561). Written
  // only by the server; a build that doesn't know it shows `content`.
  "bid_accepted",
  // The day's sign-ups in the recruitment card channel (#5985): the day, and
  // nobody's name. Written only by the server.
  "rush_signups",
] as const;

export const SendChatMessageSchema = z.object({
  /**
   * Client-generated idempotency key (UUID or UUID-like string).
   * The server dedupes on (channel_id, sender_id, client_message_id).
   * Actor identity is resolved from the authenticated session — never from
   * this payload.
   */
  client_message_id: z.string().uuid(),
  channel_id: z.string().uuid(),
  content: z.string().min(1).max(CHAT_MESSAGE_CONTENT_MAX_LENGTH),
  kind: z.enum(CHAT_MESSAGE_KINDS).default("text"),
  payload: z.record(z.string(), z.unknown()).optional(),
  reply_to_id: z.string().uuid().optional(),
});

/**
 * How many photos and files one message carries, on web and on the phone,
 * and so how many upload links one request for a pick may ask for
 * (`POST /v1/channels/{id}/upload-urls`, #8530). A pick, paste or drop past
 * it keeps the first ones; iMessage and Discord both stop at 10.
 */
export const CHAT_FILE_LIMIT = 10;
