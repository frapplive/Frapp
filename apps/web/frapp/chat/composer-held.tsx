"use client";

import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { cn } from "../ui/cn";
import { COMPOSER_BOX_CLASS, COMPOSER_PLACE_CLASS } from "./composer-look";
import { HeldLine } from "@repo/ui/web/held-line";

/** Said in place of the composer where the member can't post. */
export function ComposerClosed({ line }: { line: string }) {
  return (
    <p className="fr:m-0 fr:shrink-0 fr:px-pane-pad fr:pt-3.5 fr:pb-6 fr:text-center fr:text-meta fr:text-text-muted">
      {line}
    </p>
  );
}

/**
 * The box in the composer's place while the member is timed out or muted
 * where they are (#8299, `composerHold`): the composer's own box, with what
 * holds it and how long is left, and no plus or Send. The draft stays with
 * the conversation, so it is back in the box when this goes.
 */
export function ComposerHeld({
  hold,
  className = COMPOSER_PLACE_CLASS,
}: {
  hold: ComposerHold;
  className?: string;
}) {
  return (
    <div className={cn("fr:shrink-0", className)}>
      <div
        data-part="held"
        className={cn(
          "fr:flex fr:items-center fr:px-composer-field-start",
          COMPOSER_BOX_CLASS,
        )}
      >
        <HeldLine hold={hold} />
      </div>
    </div>
  );
}
