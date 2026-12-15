import { useNewFrappNotice } from "@repo/hooks";
import { NEW_FRAPP_NOTICE_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * The one-time "new look" notice on the phone (#8023, in place of #6484's
 * "still being built"; `spec/ui/cutover.md` § The preview switch), the words
 * and the rule web's shell uses: once per account, on arrival in the new
 * look, that Frapp's look changed, that feedback is welcome, and the way
 * back by its own name. Drawn by the new Frapp's layout,
 * so every way in shows it: You's row, the launch hand-off, an old link.
 *
 * Got it, a tap outside, Android's back and a screen reader's escape all
 * close it, and closing records it on the account (`useNewFrappNotice`), so
 * web doesn't show it again either. What's new waits while it is due
 * (`WhatsNewHost`), so the two never stack. Deleted at the flip
 * (`spec/ui/cutover.md` § The flip PR, step 3).
 */
export function NewFrappNotice() {
  const { due, close } = useNewFrappNotice();
  return (
    <Dialog
      open={due}
      onClose={close}
      title={NEW_FRAPP_NOTICE_WORDS.title}
      line={NEW_FRAPP_NOTICE_WORDS.body}
      actions={
        <Button
          size="base"
          variant="main"
          label={NEW_FRAPP_NOTICE_WORDS.done}
          onPress={close}
        />
      }
    />
  );
}
