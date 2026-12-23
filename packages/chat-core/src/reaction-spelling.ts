import { canonicalEmoji, QUICK_REACTIONS } from "./emoji-recent";
import { emojiFromActionType, reactionActionType, type ChatMessage } from "./types";

/**
 * `emoji` in the spelling the message's chips and the quick row already use:
 * the catalogue spells thumbs up `👍️` and the chips `👍`, and reactions are
 * keyed by the exact string, so a pick must join the chip already there.
 * One rule for web's toolbar and picker and the phone's sheet (#6978).
 */
export function reactionSpelling(
  message: Pick<ChatMessage, "reactions">,
  emoji: string,
): string {
  const inUse = Object.keys(message.reactions ?? {}).flatMap((action) => {
    const used = emojiFromActionType(action);
    return used ? [used] : [];
  });
  return canonicalEmoji(emoji, [...inUse, ...QUICK_REACTIONS]);
}

/**
 * A pick from the quick row or the picker, spelled as above, and whether it
 * adds the viewer's reaction (rather than taking theirs back). Only an add
 * counts toward the member's frequent emoji: toggling one off and on again
 * mustn't climb it up their quick row.
 */
export function reactionPick(
  message: Pick<ChatMessage, "reactions">,
  emoji: string,
  viewerId: string | null,
): { emoji: string; adds: boolean } {
  const spelled = reactionSpelling(message, emoji);
  const reactors = message.reactions?.[reactionActionType(spelled)] ?? [];
  return { emoji: spelled, adds: !viewerId || !reactors.includes(viewerId) };
}

/**
 * A tap on a reaction chip already on a message: it joins the reaction or
 * takes the viewer's back. The chip is the exact spelling in use, and a tap
 * on one isn't counted toward the member's frequent emoji (only a pick from
 * the quick row or the picker is, `frapp-ui.md` § Emoji picker). The writes
 * are the caller's: the channel's, or a thread's, which name the row's home.
 */
export function reactionToggle(
  viewerId: string | null,
  react: (messageId: string, emoji: string) => Promise<unknown>,
  unreact: (messageId: string, emoji: string) => Promise<unknown>,
): (message: Pick<ChatMessage, "id" | "reactions">, emoji: string) => void {
  return (message, emoji) => {
    const reactors = message.reactions[reactionActionType(emoji)] ?? [];
    const mine = !!viewerId && reactors.includes(viewerId);
    void (mine ? unreact(message.id, emoji) : react(message.id, emoji));
  };
}
