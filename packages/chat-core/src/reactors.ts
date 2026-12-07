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
  return `Reacted with ${emoji} by ${joinNames(named, rest)}`;
}

/** "A", "A and B", "A, B and C", "A, B and 3 others". */
function joinNames(names: string[], rest: number): string {
  const parts =
    rest > 0 ? [...names, `${rest} ${rest === 1 ? "other" : "others"}`] : names;
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
