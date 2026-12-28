import { takeClipboard } from "@repo/chat-core/copy-image";
import {
  type CopyFacts,
  type CopySource,
  NothingToCopy,
  useCopyState,
} from "@repo/hooks/use-copy-state";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { timing } from "@repo/theme/tokens";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { errorToast, toast } from "../toast/toast.web";

const TEXT = "text/plain";

/**
 * Web's one way to put something on the clipboard. Every copy is recorded
 * as `copied`, under `target` (a name written in code: "Copy link", never
 * the value) and whether the clipboard took it (#8313).
 *
 * Call it inside the press. Safari refuses a write that starts after a
 * request has answered, so words that are still being made go in as a
 * promise the clipboard waits for (`ClipboardItem`, #8554).
 */
export async function writeClipboard(
  value: string | CopySource,
  target: string,
  facts?: CopyFacts,
): Promise<void> {
  // A picture still on its way must not land over this (`copy-image.ts`).
  takeClipboard();
  let words: string | Promise<string> = "";
  try {
    // Inside the try: without a secure context `navigator.clipboard` is
    // undefined, and the call throws before any promise exists.
    words = typeof value === "string" ? value : value();
    if (typeof words !== "string" && typeof ClipboardItem !== "undefined") {
      const later = words.then((text) => new Blob([text], { type: TEXT }));
      // A clipboard that refuses at once never reads it.
      later.catch(() => undefined);
      await navigator.clipboard.write([new ClipboardItem({ [TEXT]: later })]);
      // Words in hand go in at once: after even one `await`, a press that also
      // leaves the page may be over (#8844).
    } else if (typeof words === "string") {
      await navigator.clipboard.writeText(words);
    } else await navigator.clipboard.writeText(await words);
  } catch (refused) {
    // The browser reports its own error for words that never came.
    const error = await Promise.resolve(words).then(
      () => refused as unknown,
      (why: unknown) => why,
    );
    if (!(error instanceof NothingToCopy))
      captureUiEvent("copied", { target, ok: false, ...facts });
    throw error;
  }
  captureUiEvent("copied", { target, ok: true, ...facts });
}

/**
 * Copies words to the clipboard and says so in a toast, or says it couldn't:
 * a message's words or link in chat, an answer's words in Frapp
 * Intelligence, a document's or folder's link in Resources. `target` names
 * the copy in the record; `failed` is the line when the clipboard refuses.
 * It answers whether the copy went through, for a caller that records it.
 */
export function copyText(
  text: string,
  done: string,
  target: string,
  failed: string = MESSAGE_MENU_WORDS.copyFailed,
): Promise<boolean> {
  return writeClipboard(text, target).then(
    () => {
      toast({ line: done, track: "copy: done" });
      return true;
    },
    () => {
      errorToast({ line: failed, track: "copy: failed" });
      return false;
    },
  );
}

/**
 * For a worded copy button that says how its copy went in its own words
 * (`CopyWordsButton`), where the button is still on screen after the press.
 * A menu closes on its press, so its copy keeps the toast (`copyText`).
 */
export const useCopying = (open?: boolean) =>
  useCopyState(writeClipboard, timing.copiedShown, open);
