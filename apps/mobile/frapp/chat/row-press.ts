import { type RefObject, useEffect, useMemo, useRef } from "react";
import { Keyboard, type View } from "react-native";
import { canOpenMessageActions } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { pressHaptic } from "@repo/ui/phone/haptics";
import { openBeside } from "@repo/ui/phone/popover";
import type { RowKit } from "./row-kit";

/**
 * A row takes the touch, so the list under it no longer closes the keyboard
 * on a tap: the row does that itself.
 */
export const dismissKeyboard = () => Keyboard.dismiss();

export type RowHold = {
  /** The row's own view: where its menu opens, over and under it. */
  box: RefObject<View | null>;
  /** Opens the message's menu, or `null` where the row offers none. */
  open: (() => void) | null;
  /** The press and hold that opens it (#6978), with a tap you can feel. */
  hold: (() => void) | undefined;
  /** The same on one of its files, for Copy Image (#8634). */
  holdFile: ((fileId: string) => void) | undefined;
};

/**
 * The way into a message's menu, for a row that is held to one line too. The
 * menu opens where the row says it is, once the keyboard is down.
 */
export function useRowHold(
  message: ChatMessage,
  kit: RowKit,
  offered = true,
): RowHold {
  const { openActions, viewerId, heldId, placeHeld } = kit;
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
  const held = opens && heldId === message.id;
  const box = useRef<View>(null);
  useEffect(() => {
    if (held && placeHeld) openBeside(box.current, placeHeld);
  }, [held, placeHeld]);
  return {
    box,
    open: hold?.open ?? null,
    hold: hold?.hold,
    holdFile: hold?.holdFile,
  };
}
