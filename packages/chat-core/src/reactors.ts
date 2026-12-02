import { emojiFromActionType, type ReactionState } from "./types";

/**
 * Who reacted to a message, as the phone's who-reacted sheet lists them
 * (#6635): an All tab, then one tab per emoji in the order the chips draw.
 *
 * It lists whatever `reactions` holds, so the caller hands it the message's
 * reactions after the viewer's block list (`visibleReactions` in `./blocks`),
 * the same set the chips count. A blocked member is never named, and every
 * tab's count matches its chip.
 *
 * The viewer comes first in every tab, as Slack's and Discord's lists put
 * "You" on top; everyone else keeps the order the server holds them in.
 */
export interface ReactorTab {
  /** `"all"`, or the reaction's `action_type`. */
  key: string;
  /** The tab's emoji, or `null` for All. */
  emoji: string | null;
  /** Who is listed, the viewer first. */
  rows: ReactorRow[];
}

export interface ReactorRow {
  userId: string;
  /** The emoji this member reacted with, in chip order (All lists several). */
  emojis: string[];
}

/** The All tab's key. */
export const ALL_REACTORS_TAB = "all";

export function reactorTabs(
  reactions: ReactionState | null | undefined,
  viewerId: string | null,
): ReactorTab[] {
  const emojiTabs: ReactorTab[] = [];
  const everyone = new Map<string, string[]>();
  for (const [actionType, userIds] of Object.entries(reactions ?? {})) {
    const emoji = emojiFromActionType(actionType);
    if (!emoji || !Array.isArray(userIds) || userIds.length === 0) continue;
    const unique = [...new Set(userIds)];
    emojiTabs.push({
      key: actionType,
      emoji,
      rows: viewerFirst(unique, viewerId).map((userId) => ({
        userId,
        emojis: [emoji],
      })),
    });
    for (const userId of unique) {
      const emojis = everyone.get(userId);
      if (emojis) emojis.push(emoji);
      else everyone.set(userId, [emoji]);
    }
  }
  if (emojiTabs.length === 0) return [];
  const all: ReactorTab = {
    key: ALL_REACTORS_TAB,
    emoji: null,
    rows: viewerFirst([...everyone.keys()], viewerId).map((userId) => ({
      userId,
      emojis: everyone.get(userId) ?? [],
    })),
  };
  return [all, ...emojiTabs];
}

function viewerFirst(userIds: string[], viewerId: string | null): string[] {
  if (!viewerId || !userIds.includes(viewerId)) return userIds;
  return [viewerId, ...userIds.filter((userId) => userId !== viewerId)];
}
