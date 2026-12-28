import * as Clipboard from "expo-clipboard";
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
import { errorToast, toast } from "../toast/toast.phone";

/**
 * The phone's one way to put something on the clipboard. Every copy is
 * recorded as `copied`, under `target` (a name written in code: "Copy
 * link", never the value) and whether the clipboard took it (#8313). A
 * clipboard that answers `false` refused, so the promise rejects and the
 * caller says it couldn't, rather than saying it copied.
 */
export async function writeClipboard(
  value: string | CopySource,
  target: string,
  facts?: CopyFacts,
): Promise<void> {
  // A picture still on its way must not land over this (`copy-image.ts`).
  takeClipboard();
  try {
    const words = await (typeof value === "string" ? value : value());
    const took = await Clipboard.setStringAsync(words);
    if (took === false) throw new Error("The clipboard refused the copy.");
  } catch (error) {
    // Nothing was there to copy, so the clipboard refused nothing.
    if (!(error instanceof NothingToCopy))
      captureUiEvent("copied", { target, ok: false, ...facts });
    throw error;
  }
  captureUiEvent("copied", { target, ok: true, ...facts });
}

/**
 * Copies words to the clipboard and says so in a toast, or says it couldn't:
 * a message's words or link in chat, an answer's words in Frapp
 * Intelligence, a file's link in Resources.
 * `target` names the copy in the record; `failed` is the line when the
 * clipboard refuses.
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
