import * as Clipboard from "expo-clipboard";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { toast } from "./toast";

/**
 * Copies words to the clipboard and says so in a toast, or says it couldn't:
 * a message's words or link in chat, an answer's words in Frapp
 * Intelligence, a file's link in Resources. Web's `frapp/ui/copy.ts`.
 * `failed` is the line when the clipboard refuses.
 */
export function copyText(
  text: string,
  done: string,
  failed: string = MESSAGE_MENU_WORDS.copyFailed,
): void {
  void Clipboard.setStringAsync(text).then(
    () => toast({ line: done }),
    () => toast({ line: failed }),
  );
}
