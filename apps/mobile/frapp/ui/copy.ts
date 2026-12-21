import * as Clipboard from "expo-clipboard";
import { useCopyState } from "@repo/hooks/use-copy-state";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { timing } from "@repo/theme/tokens";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { toast } from "./toast";

/**
 * The phone's one way to put something on the clipboard. Every copy is
 * recorded as `copied`, under `target` (a name written in code: "Copy
 * link", never the value) and whether the clipboard took it (#8313). A
 * clipboard that answers `false` refused, so the promise rejects and the
 * caller says it couldn't, rather than saying it copied.
 */
export function writeClipboard(value: string, target: string): Promise<void> {
  return Clipboard.setStringAsync(value).then(
    (took) => {
      const ok = took !== false;
      captureUiEvent("copied", { target, ok });
      if (!ok) throw new Error("The clipboard refused the copy.");
    },
    (error: unknown) => {
      captureUiEvent("copied", { target, ok: false });
      throw error;
    },
  );
}

/**
 * Copies words to the clipboard and says so in a toast, or says it couldn't:
 * a message's words or link in chat, an answer's words in Frapp
 * Intelligence, a file's link in Resources. Web's `frapp/ui/copy.ts`.
 * `target` names the copy in the record; `failed` is the line when the
 * clipboard refuses.
 */
export function copyText(
  text: string,
  done: string,
  target: string,
  failed: string = MESSAGE_MENU_WORDS.copyFailed,
): void {
  void writeClipboard(text, target).then(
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
