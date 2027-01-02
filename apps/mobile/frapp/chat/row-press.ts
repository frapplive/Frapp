import { type RefObject, useCallback, useRef } from "react";
import { Keyboard, type View } from "react-native";
import {
  canOpenMessageActions,
  canStopSending,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { pressHaptic } from "@repo/ui/phone/haptics";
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
 * menu opens where the row's own view is.
 */
export function useRowHold(
  message: ChatMessage,
  kit: RowKit,
  offered = true,
): RowHold {
  const { openActions, viewerId } = kit;
  const opens =
    !!openActions &&
    offered &&
    (canOpenMessageActions(message, viewerId) || canStopSending(message));
  const box = useRef<View>(null);
  const open = useCallback(
    (fileId?: string) => openActions?.(message, box.current, fileId),
    [openActions, message],
  );
  const hold = useCallback(
    (fileId?: string) => {
      pressHaptic();
      open(fileId);
    },
    [open],
  );
  // A press hands its own event over, which is no file's id.
  const openRow = useCallback(() => open(), [open]);
  const holdRow = useCallback(() => hold(), [hold]);
  return {
    box,
    open: opens ? openRow : null,
    hold: opens ? holdRow : undefined,
    holdFile: opens ? hold : undefined,
  };
}
