"use client";

import { useNewFrappNotice } from "@repo/hooks";
import { NEW_FRAPP_NOTICE_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * The one-time "new look" notice (#8023, in place of #6484's "still being
 * built"; `spec/ui/cutover.md` § The preview switch): once per account, on
 * arrival in the new look, that Frapp's look changed, that feedback is
 * welcome, and the way back by its own name, in the words Paul approved. It catches
 * every way in (the menu row, the phone, this browser's cookie sync), because
 * it is drawn by the shell, not the row.
 *
 * Got it, Escape and a click on the dim all close it, and closing records it
 * on the account (`useNewFrappNotice`), so the phone doesn't show it again
 * either. What's new stands down while it is up (`lib/whats-new-decision.ts`
 * waits out any open dialog), so the two never stack. Deleted at the flip
 * (`spec/ui/cutover.md` § The flip PR, step 3).
 */
export function NewFrappNotice() {
  const { due, close } = useNewFrappNotice();
  if (!due) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={NEW_FRAPP_NOTICE_WORDS.title}
      line={NEW_FRAPP_NOTICE_WORDS.body}
      actions={
        <Button size="small" variant="main" onClick={close}>
          {NEW_FRAPP_NOTICE_WORDS.done}
        </Button>
      }
    />
  );
}
