"use client";

import { ArrowUp, CircleAlert, X } from "lucide-react";
import {
  IMPORTANT_STRIP_DISMISS_LABEL,
  importantStripActionLabel,
  importantStripLabel,
  resolveAuthorName,
  type ImportantStrip,
} from "@repo/hooks";
import { IconButton } from "../ui/icon-button";
import { FOCUS_CLASS } from "../ui/focus";
import { cn } from "../ui/cn";

/**
 * "1 important message" (#4186), as today's chat shows it over a channel's
 * messages (#7590 part 5): the count in the Important row's red, then who
 * sent the oldest unseen one and its first words. A press jumps to it and
 * marks it seen; the X marks every one seen. Both are the server's to
 * decide (`useImportantMessages`), so nothing here counts.
 *
 * It floats over the top of the messages, as the jump's own line does, so
 * the conversation doesn't move when it comes or goes, and it gives way to
 * that line while a jump is under way. The live region is always there, so
 * one that appears mid-visit (someone flags a message) is announced.
 */
export function ImportantLine({
  strip,
  hidden,
  nameFor,
  onJump,
}: {
  strip: Pick<ImportantStrip, "total" | "next" | "dismiss">;
  /** Another line holds the top of the messages. */
  hidden: boolean;
  nameFor: (userId: string) => string | null;
  onJump: (messageId: string) => void;
}) {
  const next = strip.next;
  const show = !hidden && strip.total > 0 && next !== null;
  const sender = next ? resolveAuthorName(next, nameFor) : null;
  return (
    <div className="fr:relative fr:z-sticky">
      <div
        aria-live="polite"
        className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-2 fr:flex fr:justify-center fr:px-pane-pad"
      >
        {show ? (
          <div
            data-slot="important-line"
            className="fr:pointer-events-auto fr:flex fr:max-w-full fr:items-center fr:gap-1 fr:rounded-group fr:border fr:border-line fr:bg-float fr:py-1 fr:pr-1 fr:pl-1 fr:shadow-bar"
          >
            <button
              type="button"
              aria-label={importantStripActionLabel(strip.total)}
              onClick={() => onJump(next.id)}
              className={cn(
                "fr:flex fr:min-w-0 fr:items-center fr:gap-2 fr:rounded-bar fr:border-0 fr:bg-transparent fr:px-2.5 fr:py-0.5 fr:text-left fr:text-meta fr:hover:bg-fill-active",
                FOCUS_CLASS,
              )}
            >
              <CircleAlert
                aria-hidden="true"
                className="fr:size-icon-small fr:shrink-0 fr:text-bad"
              />
              <span className="fr:shrink-0 fr:font-semibold fr:text-bad">
                {importantStripLabel(strip.total)}
              </span>
              <span className="fr:min-w-0 fr:truncate fr:text-text-muted">
                {"· "}
                {sender ? `${sender}: ` : ""}
                {next.excerpt}
              </span>
              <ArrowUp
                aria-hidden="true"
                className="fr:size-icon-small fr:shrink-0 fr:text-text"
              />
            </button>
            <IconButton
              size="small"
              label={IMPORTANT_STRIP_DISMISS_LABEL}
              onClick={strip.dismiss}
            >
              <X aria-hidden="true" />
            </IconButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}
