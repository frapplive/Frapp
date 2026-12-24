import { useMemo } from "react";
import { Keyboard } from "react-native";
import { canOpenMessageActions } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { pressHaptic } from "@/lib/haptics";
import type { RowKit } from "./row-kit";

/**
 * A row takes the touch, so the list under it no longer closes the keyboard
 * on a tap: the row does that itself.
 */
export const dismissKeyboard = () => Keyboard.dismiss();

export type RowHold = {
  /** Opens the message's sheet, or `null` where the row offers none. */
  open: (() => void) | null;
  /** The press and hold that opens it (#6978), with a tap you can feel. */
  hold: (() => void) | undefined;
  /** The same on one of its files, for Copy Image (#8634). */
  holdFile: ((fileId: string) => void) | undefined;
  /** Its sheet is up: the row stays lit above it. */
  held: boolean;
};

/** The way into a message's sheet, for a row that is held to one line too. */
export function useRowHold(
  message: ChatMessage,
  kit: RowKit,
  offered = true,
): RowHold {
  const { openActions, viewerId, heldId } = kit;
  const opens =
    !!openActions && offered && canOpenMessageActions(message, viewerId);
  const hold = useMemo(() => {
    if (!opens) return null;
    return {
      open: () => openActions?.(message),
      hold: () => {
        pressHaptic();
        openActions?.(message);
      },
      holdFile: (fileId: string) => {
        pressHaptic();
        openActions?.(message, fileId);
      },
    };
  }, [opens, openActions, message]);
  return {
    open: hold?.open ?? null,
    hold: hold?.hold,
    holdFile: hold?.holdFile,
    held: opens && heldId === message.id,
  };
}
