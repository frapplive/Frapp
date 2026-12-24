"use client";

import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { cn } from "../ui/cn";
import { S } from "../ui/symbol";
import { COMPOSER_BOX_CLASS, COMPOSER_PLACE_CLASS } from "./composer-look";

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
  const Glyph = hold.kind === "timeout" ? S.time : S.mute;
  return (
    <div className={cn("fr:shrink-0", className)}>
      <div
        role="status"
        aria-label={hold.label}
        data-part="held"
        className={cn(
          "fr:flex fr:items-center fr:gap-2.5 fr:px-composer-field-start",
          COMPOSER_BOX_CLASS,
        )}
      >
        <Glyph
          aria-hidden="true"
          className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
        />
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold fr:text-text">
          {hold.title}
        </span>
        {hold.detail ? (
          <span className="fr:shrink-0 fr:text-body fr:tabular-nums fr:text-text-muted">
            {hold.detail}
          </span>
        ) : null}
      </div>
    </div>
  );
}
