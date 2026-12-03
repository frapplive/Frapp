"use client";

import { lazy, Suspense, type ReactNode } from "react";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { Popover } from "../ui/popover";
import { recordEmojiUse } from "./emoji-choices";

/**
 * The panel, with the emoji catalogue, loads on the first open, so the chunk
 * that draws a thread never carries it (#6735).
 */
const EmojiGrid = lazy(() =>
  import("./emoji-grid").then((module) => ({ default: module.EmojiGrid })),
);

/**
 * The emoji to react with or to write (#6450, #6735): a solid popover with
 * the member's frequently used emoji first, every group, search and their
 * skin tone (`emoji-grid.tsx`). A pick counts toward the member's frequent
 * emoji, which fill the message toolbar's quick reactions, unless the caller
 * counts it itself (`countsPick`): a reaction counts only when it adds one.
 */
export function EmojiPicker({
  trigger,
  open,
  onOpenChange,
  onPick,
  side = "top",
  align = "end",
  countsPick = true,
}: {
  trigger: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (emoji: string) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
  /** Off where the caller decides what counts as a use. */
  countsPick?: boolean;
}) {
  return (
    <Popover
      trigger={trigger}
      open={open}
      onOpenChange={onOpenChange}
      side={side}
      align={align}
      width="base"
      padded={false}
      label={CHAT_PICKER_WORDS.emoji}
    >
      {open ? (
        <Suspense fallback={<div className="fr:h-picker-list" />}>
          <EmojiGrid
            onPick={(emoji) => {
              if (countsPick) recordEmojiUse(emoji);
              onPick(emoji);
              onOpenChange(false);
            }}
          />
        </Suspense>
      ) : null}
    </Popover>
  );
}
