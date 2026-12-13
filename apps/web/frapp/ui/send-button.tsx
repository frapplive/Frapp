"use client";

import {
  ArrowUp,
  Camera,
  Check,
  Mic,
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import { composerAnatomy } from "@repo/theme/tokens";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

/**
 * The composer's glyphs (`composerAnatomy.glyph`, the phone's `Symbol`
 * names) as web draws them.
 */
export const COMPOSER_GLYPH: Record<
  (typeof composerAnatomy.glyph)[keyof typeof composerAnatomy.glyph],
  LucideIcon
> = {
  plus: Plus,
  send: ArrowUp,
  check: Check,
  // The phone's dictation and camera (#7628, #6503); web draws neither,
  // but the anatomy's glyphs are one set.
  mic: Mic,
  close: X,
  camera: Camera,
};

/**
 * Send, in the composer and in Ask's field: one shape wherever it is drawn,
 * and the phone's `ui/send-button.tsx` drawn from the same anatomy
 * (`composerAnatomy`, #7626): a control across (`size-control`), the main
 * button's fill and glyph colour while ready, `fill-active` and `text-off`
 * while grey. `send-button.spec.tsx` holds these classes to the anatomy.
 * Round and concentric with the box it sits flush in (`rounded-send`,
 * #7599), grey with its reason on hover while there is nothing to send
 * (Paul, 2026-11-28), the main button when it is ready, and a check while
 * it saves an edit. `aria-disabled`, not `disabled`, so it keeps the focus.
 */
export function SendButton({
  label,
  blocked,
  reason,
  reasonId,
  glyph = "send",
  onClick,
}: {
  label: string;
  blocked: boolean;
  /** Why it is grey, shown on hover and read with it; null when it isn't. */
  reason: string | null;
  /** The id of the element that holds `reason` for a screen reader. */
  reasonId: string;
  /** An up arrow, or a check while it saves an edit. */
  glyph?: "send" | "save";
  onClick: () => void;
}) {
  const Glyph = COMPOSER_GLYPH[composerAnatomy.glyph[glyph]];
  return (
    <HoverWord word={reason} steady>
      <button
        type="button"
        aria-label={label}
        aria-disabled={blocked}
        aria-describedby={reason ? reasonId : undefined}
        data-glyph={composerAnatomy.glyph[glyph]}
        onClick={onClick}
        className={cn(
          "fr:grid fr:size-control fr:shrink-0 fr:place-items-center fr:rounded-send fr:border-0 fr:p-0",
          blocked
            ? "fr:cursor-default fr:bg-fill-active fr:text-text-off"
            : "fr:cursor-pointer fr:bg-main-button fr:text-on-main-button fr:hover:bg-main-button-hover",
          FOCUS_CLASS,
        )}
      >
        <Glyph aria-hidden="true" className="fr:size-icon-small" />
      </button>
    </HoverWord>
  );
}
