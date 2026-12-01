"use client";

import { useCallback, useState, type ReactNode } from "react";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { Button } from "./button";
import { cn } from "./cn";
import { Dialog } from "./dialog";
import { LinkButton } from "./section-header";

/**
 * The unsaved-changes guard (Paul, 2026-11-30; principle 21): never lose
 * someone's work.
 *
 * - **Leaving keeps the draft.** Back, Escape, a click away or another page
 *   never ask anything: the form keeps what it held (`useKeptFormDraft` in
 *   `@repo/hooks`, which both apps share) and shows `DraftRestored` when it
 *   opens with a kept draft in it.
 * - **Cancel and the X ask first**, and only when work would be lost: route
 *   them through `attempt`. With nothing changed it just leaves; with a
 *   change it opens "Discard your changes?" with two quiet buttons, Keep
 *   editing (which takes the focus, so Enter keeps the work) and Discard in
 *   red words.
 *
 * Render `dialog` once, anywhere in the form.
 */
export function useUnsavedGuard({
  changed,
  line,
}: {
  /** Whether the form holds work that leaving would throw away. */
  changed: boolean;
  /** What changed, in the screen's words: "You changed your major and have not saved it." */
  line?: string;
}): {
  /** Runs `leave` now, or after Discard when there is work to lose. */
  attempt: (leave: () => void) => void;
  dialog: ReactNode;
} {
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const attempt = useCallback(
    (leave: () => void) => {
      if (changed) setLeaving(() => leave);
      else leave();
    },
    [changed],
  );
  const dialog = (
    <Dialog
      open={leaving !== null}
      onOpenChange={(open) => {
        if (!open) setLeaving(null);
      }}
      title={UNSAVED_CHANGES_WORDS.title}
      line={line}
      actions={
        <>
          <Button size="small" onClick={() => setLeaving(null)}>
            {UNSAVED_CHANGES_WORDS.keep}
          </Button>
          <Button
            size="small"
            variant="quietDanger"
            onClick={() => {
              const leave = leaving;
              setLeaving(null);
              leave?.();
            }}
          >
            {UNSAVED_CHANGES_WORDS.discard}
          </Button>
        </>
      }
    />
  );
  return { attempt, dialog };
}

/**
 * The mark on a form that opened with a kept draft in it: "Draft restored",
 * and the one way to throw it away.
 */
export function DraftRestored({
  onDiscard,
  className,
}: {
  onDiscard: () => void;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        "fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted",
        className,
      )}
    >
      {UNSAVED_CHANGES_WORDS.draftRestored}
      <span aria-hidden="true">·</span>
      <LinkButton onClick={onDiscard} className="fr:text-meta">
        {UNSAVED_CHANGES_WORDS.discard}
      </LinkButton>
    </p>
  );
}
