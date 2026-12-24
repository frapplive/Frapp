import { joinNames } from "@repo/validation";
import { emojiFromActionType, type ReactionState } from "./types";

/** One emoji's reaction on a message: who reacted, in stored order. */
export interface ReactionEntry {
  emoji: string;
  /** The stored action: `reaction:` and the emoji. */
  action: string;
  users: readonly string[];
}

/**
 * The reactions a message draws, one per emoji in stored order: what the
 * chips under it show on both apps, and what {@link reactorTabs} lists. An
 * emoji nobody holds any more is left out.
 */
export function reactionEntries(
  reactions: ReactionState | null | undefined,
): ReactionEntry[] {
  return Object.entries(reactions ?? {}).flatMap(([action, users]) => {
    const emoji = emojiFromActionType(action);
    return emoji && Array.isArray(users) && users.length > 0
      ? [{ emoji, action, users }]
      : [];
  });
}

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
  for (const { emoji, action, users } of reactionEntries(reactions)) {
    const unique = [...new Set(users)];
    emojiTabs.push({
      key: action,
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

/** How many names a reaction's hover line lists before "and N others". */
export const REACTED_BY_NAMED_MAX = 12;

/**
 * The line a reaction chip shows on hover and keyboard focus on web and the
 * desktop app (#6627): "Reacted with 👍 by You, Alex Brandt and 3 others",
 * as Discord's and Slack's reaction tooltips read.
 *
 * Like `reactorTabs`, it names whoever `userIds` holds, so the caller hands it
 * the chip's own reactors after the viewer's block list (`visibleReactions`
 * in `./blocks`): a blocked member is never named, and the names add up to
 * the chip's count. The viewer is "You" and comes first; everyone else keeps
 * the server's order. Past `max` names the rest are counted, not named.
 *
 * `null` when nobody is left to name, so the chip draws no hover at all.
 */
export function reactedByLabel(
  emoji: string,
  userIds: readonly string[],
  viewerId: string | null,
  nameOf: (userId: string) => string,
  max: number = REACTED_BY_NAMED_MAX,
): string | null {
  const unique = viewerFirst([...new Set(userIds)], viewerId);
  if (unique.length === 0) return null;
  const named = unique
    .slice(0, Math.max(1, max))
    .map((userId) => (userId === viewerId ? "You" : nameOf(userId)));
  const rest = unique.length - named.length;
  const others = rest === 1 ? "1 other" : `${rest} others`;
  return `Reacted with ${emoji} by ${joinNames(rest > 0 ? [...named, others] : named)}`;
}
