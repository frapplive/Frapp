"use client";

import { useEffect, type ReactNode } from "react";
import { useLeaveGuard } from "@repo/hooks/unsaved-guard";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { DiscardDialog } from "../dialog/dialog.web";
import { LinkButton } from "../link-button/link-button.web";
import { webLook } from "../look/web";
import type { UnsavedGuardLook } from "./unsaved-guard.look";
import type { DraftRestoredProps } from "./unsaved-guard.model";

const uiClass = webLook<UnsavedGuardLook>("unsaved-guard");

/**
 * The unsaved-changes guard (Paul, 2026-11-30): never lose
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
  const { leaving, attempt, keep, discard } = useLeaveGuard({ changed });
  const dialog = (
    <DiscardDialog
      open={leaving}
      line={line}
      onKeep={keep}
      onDiscard={discard}
    />
  );
  return { attempt, dialog };
}

/**
 * Closing or reloading the tab asks first while `losing` is true: something
 * here would go with it (typing not saved yet, a recording under way). The
 * browser's own question, in its own words.
 */
export function useLeaveWarning(losing: boolean): void {
  useEffect(() => {
    if (!losing) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [losing]);
}

/**
 * The mark on a form that opened with a kept draft in it: "Draft restored",
 * and the one way to throw it away. Pressing it leaves the cursor in the field
 * it is in: a form that saves as a field is left would save the draft first.
 */
export function DraftRestored({
  onDiscard,
  disabled,
}: DraftRestoredProps & { onDiscard: () => void }) {
  return (
    <div role="status" className={uiClass("mark")}>
      <span className={uiClass("words")}>
        {UNSAVED_CHANGES_WORDS.draftRestored}
      </span>
      <span aria-hidden="true" className={uiClass("words")}>
        ·
      </span>
      <LinkButton
        label={UNSAVED_CHANGES_WORDS.discard}
        size="meta"
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onDiscard}
      />
    </div>
  );
}
