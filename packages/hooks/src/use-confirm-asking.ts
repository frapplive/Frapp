import { useState } from "react";

/**
 * What a confirm dialog is asking about, and whether it is open. With
 * `keepWhileClosing` (web) the subject stays after the dialog closes, so its
 * words don't blank while it fades out; without it (the phone) closing
 * clears the subject too, and the dialog is open exactly while there is one.
 */
export function useConfirmAsking<T>(keepWhileClosing: boolean) {
  const [asking, setAsking] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  return {
    asking,
    open,
    ask: (subject: T) => {
      setAsking(subject);
      setOpen(true);
    },
    close: () => {
      setOpen(false);
      if (!keepWhileClosing) setAsking(null);
    },
  };
}
