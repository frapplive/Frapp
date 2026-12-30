import type { BetweenChaptersType } from "@repo/validation";

/**
 * A channel as web's chat reads it from `GET /v1/channels`: the row both
 * apps' chat draws, today's and the new Frapp's.
 *
 * Moved here from `components/chat/channel-list.tsx` (#6450), so the chat
 * plumbing the new tree opens by name (`scripts/web-plumbing-modules.cjs`)
 * leads to no legacy component; that file re-exports it, so nothing that
 * imports it from there changes.
 *
 * A conversation between chapters is one too, from a list of its own:
 * `isCouncilRow`, `isOutsideRow` and `isGroupRow` in
 * `@repo/hooks/shared-conversations` tell it apart and give what only it has.
 */
export interface ChatChannel {
  id: string;
  name: string;
  description?: string | null;
  type:
    | "PUBLIC"
    | "PRIVATE"
    | "ROLE_GATED"
    | "DM"
    | "GROUP_DM"
    | BetweenChaptersType;
  category_id?: string | null;
  /** The photo album it keeps, `null` for none (#6438). */
  photo_album_id?: string | null;
  is_read_only?: boolean;
  muted?: boolean | null;
  /**
   * Server-decided capability (#704): whether the caller may post in this
   * channel right now, via `ChannelAccessService.withPostCapability` — the
   * same `canAccessChannel` predicate the write path enforces. Optional and
   * treated as `true` when absent (a channel from before this field existed,
   * or the brief window after `getOrCreateDm`/`createGroupDm` returns a row
   * that hasn't gone through the list projection) rather than a claim the
   * caller can't post, since every prior caller of this type assumed exactly
   * that.
   */
  can_post?: boolean;
  /**
   * `users.id` of each participant, on DM and group-DM rows. Optional because
   * the shell builds these with an unchecked `asArray<ChatChannel>` cast and has
   * no normalizing selector — declaring it required would be a claim the
   * compiler cannot check.
   */
  member_ids?: string[] | null;
  /**
   * The caller hid this 1:1 DM from their own list (#2303). The server keeps
   * the row in `GET /v1/channels` so a `?channel=` link, a search hit or a
   * bookmark into it still resolves; the rail leaves it out unless it is the
   * channel open right now.
   */
  hidden?: boolean;
  /**
   * The chapter's default channel, where Chat opens when this browser has no
   * last channel (`landingChannelId` in `@repo/hooks`).
   */
  is_default?: boolean;
  /**
   * The chapter's audit log, `#chapter-audit` (#3909). Only Frapp posts there,
   * so the composer gives way to a line saying so.
   */
  is_audit_log?: boolean;
  /**
   * When a group DM everyone else left was archived (#348); its cards take no
   * answers (`channelTakesCardAnswers`). The channel list leaves archived
   * channels out, so a row read from it carries `null`.
   */
  archived_at?: string | null;
  /**
   * The channel's own chat background key (#3973), null when it follows the
   * chapter's default. A loading conversation draws it before the channel's
   * own background read answers (`useConversationBackground`).
   */
  background?: string | null;
  /**
   * Always formal (#3787): everyone sees the channel in the formal display.
   * The shell copies it into `@repo/chat-core/density` for every row.
   */
  display_locked?: boolean;
  /** Who created the channel, who may set Always formal; null when unrecorded. */
  created_by?: string | null;
  /** When it was made. Optional for the reason `member_ids` is. */
  created_at?: string;
  /**
   * Who can see a channel: `null` is everyone in the chapter, a list holds
   * `tier:<id>` / `role:<id>` entries. Always `null` on a direct
   * conversation. Optional for the reason `member_ids` is.
   */
  who_can_see?: string[] | null;
  /** Who can post there: `null` is everyone who can see it. */
  who_can_post?: string[] | null;
  /**
   * The chapter's order for this channel inside its section (#4178), set by
   * an officer dragging it; null until its section is first arranged.
   * `compareChannelOrder` in `@repo/hooks` sorts by it.
   */
  display_order?: number | null;
  /** The officer-set default level (#2771); `null` is the built-in one. */
  default_notification_level?: "all" | "mentions" | "off" | null;
  /** Its sign-up links never show in Activity (#3897). */
  activity_excluded?: boolean;
}
