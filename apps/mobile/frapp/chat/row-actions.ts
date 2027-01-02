import type { AccessibilityActionEvent } from "react-native";
import type { ReactionEntry } from "@repo/chat-core/reactors";
import { formatTimer } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { SEE_WHO_REACTED_A11Y_LABEL } from "@/lib/chat/see-reactions";
import { playsVideo } from "@/lib/video-playback";
import type { GifControl } from "./message-files";

/**
 * One thing a screen reader can do on a row. A row is one element, so what is
 * drawn inside it (a link, a photo, a reaction) can't be reached on its own
 * and is an action of the row instead. Each is written once: its name, its
 * words and what it does.
 */
export type RowAction = { name: string; label: string; run: () => void };

/** The props that offer `actions` on one element, or none when it has none. */
export function accessibilityActionProps(actions: readonly RowAction[]) {
  if (actions.length === 0) return {};
  return {
    accessibilityActions: actions.map(({ name, label }) => ({ name, label })),
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) =>
      actions.find(({ name }) => name === nativeEvent.actionName)?.run(),
  };
}

/** The press-and-hold menu. */
export const messageActionsAction = (run: () => void): RowAction => ({
  name: "message-actions",
  label: MESSAGE_MENU_WORDS.menuLabel,
  run,
});

/** A reply's quote (the quote's tap, #8205). */
export const goToOriginalAction = (run: () => void): RowAction => ({
  name: "go-to-original",
  label: MESSAGE_WORDS.goToOriginal,
  run,
});

/** The sender's page (the name's tap, #3726). */
export const openProfileAction = (run: () => void): RowAction => ({
  name: "open-profile",
  label: MESSAGE_WORDS.openProfileAction,
  run,
});

/** Each photo, video and file, named as its tile is. */
export const fileActions = (
  files: readonly MessageAttachment[],
  open: (file: MessageAttachment) => void,
): RowAction[] =>
  files.map((file, index) => ({
    name: `open-file:${index}`,
    label: playsVideo(file.content_type)
      ? MESSAGE_WORDS.playVideo(
          file.filename,
          file.duration_seconds != null
            ? formatTimer(file.duration_seconds)
            : null,
        )
      : MESSAGE_WORDS.openPhoto(file.filename),
    run: () => open(file),
  }));

/** A still GIF's tap. */
export const gifAction = (control: GifControl): RowAction => ({
  name: "toggle-gif",
  label: control.playing
    ? MESSAGE_WORDS.pauseGifAction
    : MESSAGE_WORDS.playGifAction,
  run: control.toggle,
});

/** The thread's summary, named by its count as web's button is. */
export const openThreadAction = (
  count: number,
  run: () => void,
): RowAction => ({
  name: "open-thread",
  label: MESSAGE_WORDS.replies(count),
  run,
});

/** Each reaction chip, named as the chip is. */
export const reactionActions = (
  entries: readonly ReactionEntry[],
  toggle: (emoji: string) => void,
): RowAction[] =>
  entries.map(({ emoji, users }, index) => ({
    name: `reaction:${index}`,
    label: MESSAGE_WORDS.reactedWith(users.length, emoji),
    run: () => toggle(emoji),
  }));

/** The + after the chips (#6967). */
export const pickReactionAction = (run: () => void): RowAction => ({
  name: "pick-reaction",
  label: MESSAGE_MENU_WORDS.react,
  run,
});

/**
 * Who reacted: a chip's long-press (#6635). A card's row isn't one element,
 * so each chip under a card carries it too.
 */
export const seeReactionsAction = (run: () => void): RowAction => ({
  name: "see-reactions",
  label: SEE_WHO_REACTED_A11Y_LABEL,
  run,
});
