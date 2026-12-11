"use client";

import { ArrowUp, Check } from "lucide-react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

/**
 * Send, in the composer and in Ask's field: one shape wherever it is drawn.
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
  editing = false,
  onClick,
}: {
  label: string;
  blocked: boolean;
  /** Why it is grey, shown on hover and read with it; null when it isn't. */
  reason: string | null;
  /** The id of the element that holds `reason` for a screen reader. */
  reasonId: string;
  editing?: boolean;
  onClick: () => void;
}) {
  return (
    <HoverWord word={reason} steady>
      <button
        type="button"
        aria-label={label}
        aria-disabled={blocked}
        aria-describedby={reason ? reasonId : undefined}
        onClick={onClick}
        className={cn(
          "fr:grid fr:size-control fr:shrink-0 fr:place-items-center fr:rounded-send fr:border-0 fr:p-0",
          blocked
            ? "fr:cursor-default fr:bg-fill-active fr:text-text-off"
            : "fr:cursor-pointer fr:bg-main-button fr:text-on-main-button fr:hover:bg-main-button-hover",
          FOCUS_CLASS,
        )}
      >
        {editing ? (
          <Check aria-hidden="true" className="fr:size-icon-small" />
        ) : (
          <ArrowUp aria-hidden="true" className="fr:size-icon-small" />
        )}
      </button>
    </HoverWord>
  );
}
