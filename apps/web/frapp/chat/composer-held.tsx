"use client";

import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { HeldLine, type HeldLineProps } from "@repo/ui/web/held-line";
import { cn } from "../ui/cn";
import { usePaneEdge } from "../ui/pane";
import { COMPOSER_BOX_CLASS, COMPOSER_PLACE_CLASS } from "./composer-look";

/** The composer's own box with why nothing can be written in it. */
function InPlaceOfWords({
  className = COMPOSER_PLACE_CLASS,
  ...why
}: { className?: string } & HeldLineProps) {
  const edgeClass = usePaneEdge();
  return (
    <div className={cn("fr:shrink-0", edgeClass, className)}>
      <div
        data-part="held"
        className={cn(
          "fr:flex fr:items-center fr:px-composer-field-start",
          COMPOSER_BOX_CLASS,
        )}
      >
        <HeldLine {...why} />
      </div>
    </div>
  );
}

/** The box where the member can't post, or nobody can, with the reason. */
export function ComposerClosed(props: { line: string; className?: string }) {
  return <InPlaceOfWords {...props} />;
}

/**
 * The box while the member is timed out or muted where they are (#8299,
 * `composerHold`), with what holds it and how long is left. The draft stays
 * with the conversation, so it is back in the box when this goes.
 */
export function ComposerHeld(props: {
  hold: ComposerHold;
  className?: string;
}) {
  return <InPlaceOfWords {...props} />;
}
