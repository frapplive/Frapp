"use client";

import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_GLYPH } from "./composer-glyphs";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { pressAttributes } from "./press-name";
import { useGreyedReason } from "./use-greyed-reason";

/**
 * Send, in the composer and in Ask's field: one shape wherever it is drawn,
 * and the phone's `ui/send-button.tsx` drawn from the same anatomy
 * (`composerAnatomy`, #7626): a control across (`size-control`), the main
 * button's fill and glyph colour while ready, `fill-active` and `text-off`
 * while grey. `send-button.spec.tsx` holds these classes to the anatomy.
 * Round and concentric with the box it sits flush in (`rounded-send`,
 * #7599), grey with its reason on hover, focus and a tap while there is
 * nothing to send (Paul, 2026-11-28; a tap, #6972), the main button when it
 * is ready, and a check while it saves an edit. `aria-disabled`, not
 * `disabled`, so it keeps the focus. A press while grey still reaches
 * `onClick`, so its owner can say more (the composer's line over the box).
 */
export function SendButton({
  label,
  track,
  blocked,
  reason,
  reasonId,
  reasonShown = false,
  glyph = "send",
  onClick,
}: {
  label: string;
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
  blocked: boolean;
  /**
   * Why it is grey, shown on hover, focus and a tap and read with it; null
   * when it isn't.
   */
  reason: string | null;
  /** The id of the element that holds `reason` for a screen reader. */
  reasonId: string;
  /**
   * The reason already shows over the box (a hold's line): the hover
   * doesn't say it twice, and a screen reader still hears it.
   */
  reasonShown?: boolean;
  /**
   * An up arrow, a check while it saves an edit, or a square while a question
   * is being answered, which it stops.
   */
  glyph?: "send" | "save" | "stop";
  onClick: () => void;
}) {
  const Glyph = COMPOSER_GLYPH[composerAnatomy.glyph[glyph]];
  const word = reasonShown ? null : reason;
  // Ours, not the tooltip's, so a tap can open it: Safari on a phone sends
  // a tap as a bare click, with no hover and no focus (#6972).
  const saying = useGreyedReason(word);
  return (
    <HoverWord
      word={word}
      open={saying.open}
      onOpenChange={saying.onOpenChange}
      steady
    >
      <button
        {...pressAttributes(track ?? label, blocked ? "greyed" : undefined)}
        type="button"
        aria-label={label}
        aria-disabled={blocked}
        // While the word shows, the tooltip describes it (Radix joins the
        // two, which would read the reason twice); otherwise the hidden one.
        aria-describedby={reason && !saying.open ? reasonId : undefined}
        data-glyph={composerAnatomy.glyph[glyph]}
        onPointerDown={saying.pressed}
        onClick={() => {
          if (blocked) saying.say();
          onClick();
        }}
        className={cn(
          "fr:grid fr:size-control fr:shrink-0 fr:place-items-center fr:rounded-send fr:border-0 fr:p-0",
          blocked
            ? "fr:cursor-default fr:bg-fill-active fr:text-text-off"
            : "fr:cursor-pointer fr:bg-main-button fr:text-on-main-button fr:hover:bg-main-button-hover",
          // Drawn a control across, answering a finger across 44 as the
          // phone's does (`touchReach`, #8085).
          REACH_CLASS,
          FOCUS_CLASS,
        )}
      >
        {glyph === "stop" ? (
          <span
            aria-hidden="true"
            className="fr:size-stop-mark fr:rounded-bar fr:bg-current"
          />
        ) : (
          <Glyph aria-hidden="true" className="fr:size-icon-small" />
        )}
      </button>
    </HoverWord>
  );
}
