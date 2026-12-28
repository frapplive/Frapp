import type { ReactNode } from "react";
import {
  MESSAGE_MENU_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import type { FaceProps } from "../face/face.model";
import type { MenuEntry } from "../menu/menu.model";

export type PinnedMessageProps<Photo = string> = {
  author: { name: string } & Pick<FaceProps<Photo>, "src" | "tint">;
  /** The day it was written: "November 22". */
  day: string | null;
  /** Who pinned it and when: "Pinned by Jordan · November 23". */
  pinned: string | null;
  /** What it says and holds, as its row in the conversation draws them. */
  children?: ReactNode;
  /** Goes to it in the conversation. */
  onGo: () => void;
  /** For whoever may take the pin off. */
  onUnpin?: () => void;
};

/**
 * A pin's menu, for whoever can unpin it. Anyone else has one thing to do, so
 * a press on the pin goes there: not a menu of one (#7899).
 */
export const pinMenu = (
  name: string,
  onGo: () => void,
  onUnpin: () => void,
): { label: string; entries: MenuEntry[] } => ({
  label: moreLabel(SIDE_PANE_WORDS.pinOf(name)),
  entries: [
    { label: SIDE_PANE_WORDS.goToMessage, icon: "goTo", onSelect: onGo },
    { label: MESSAGE_MENU_WORDS.unpin, icon: "unpin", onSelect: onUnpin },
  ],
});
