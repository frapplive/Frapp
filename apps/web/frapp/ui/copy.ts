import { useCopyState } from "@repo/hooks/use-copy-state";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { timing } from "@repo/theme/tokens";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { toast } from "./toast";

/**
 * Web's one way to put something on the clipboard. Every copy is recorded
 * as `copied`, under `target` (a name written in code: "Copy link", never
 * the value) and whether the clipboard took it (#8313). The phone's twin:
 * `apps/mobile/frapp/ui/copy.ts`.
 */
export async function writeClipboard(
  value: string,
  target: string,
): Promise<void> {
  try {
    // Inside the try: without a secure context `navigator.clipboard` is
    // undefined, and the call throws before any promise exists.
    await navigator.clipboard.writeText(value);
  } catch (error) {
    captureUiEvent("copied", { target, ok: false });
    throw error;
  }
  captureUiEvent("copied", { target, ok: true });
}

/**
 * Copies words to the clipboard and says so in a toast, or says it couldn't:
 * a message's words or link in chat, an answer's words in Frapp
 * Intelligence, a document's or folder's link in Resources. `target` names
 * the copy in the record; `failed` is the line when the clipboard refuses.
 */
export function copyText(
  text: string,
  done: string,
  target: string,
  failed: string = MESSAGE_MENU_WORDS.copyFailed,
): void {
  writeClipboard(text, target).then(
    () => toast({ line: done, track: "copy: done" }),
    () => toast({ line: failed, track: "copy: failed" }),
  );
}

/**
 * For a worded copy button that says how its copy went in its own words
 * (`CopyWordsButton`), where the button is still on screen after the press.
 * A menu closes on its press, so its copy keeps the toast (`copyText`).
 */
export const useCopying = () =>
  useCopyState(writeClipboard, timing.copiedShown);
