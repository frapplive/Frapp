import { SIDE_PANE_WORDS, TOAST_UNDO_WORD } from "@repo/validation";

type Says = (message: {
  line: string;
  action?: { label: string; onAction: () => void };
}) => unknown;

/**
 * Unpins a message from the pinned list, on web and the phone: the row
 * leaves the list, so a toast says so with Undo, which pins it again and
 * says that once it lands. `setPinned` tells the member itself when a write
 * is refused, and rejects.
 */
export function unpinWithUndo(
  messageId: string,
  setPinned: (messageId: string, pinned: boolean) => Promise<unknown>,
  toast: Says,
): void {
  const said = () => undefined;
  void setPinned(messageId, false)
    .then(() =>
      toast({
        line: SIDE_PANE_WORDS.unpinned,
        action: {
          label: TOAST_UNDO_WORD,
          onAction: () =>
            void setPinned(messageId, true)
              .then(() => toast({ line: SIDE_PANE_WORDS.repinned }))
              .catch(said),
        },
      }),
    )
    .catch(said);
}
