import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { toast } from "./toast";

/**
 * Copies words to the clipboard and says so in a toast, or says it couldn't:
 * a message's words or link in chat, an answer's words in Frapp
 * Intelligence.
 */
export function copyText(text: string, done: string): void {
  void (async () => {
    try {
      // Inside the try: without a secure context `navigator.clipboard` is
      // undefined, and the call throws before any promise exists.
      await navigator.clipboard.writeText(text);
      toast({ line: done });
    } catch {
      toast({ line: MESSAGE_MENU_WORDS.copyFailed });
    }
  })();
}
