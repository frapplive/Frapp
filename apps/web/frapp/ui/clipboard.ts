import { toast } from "./toast";

/**
 * Copies words to the clipboard and says so in a toast, or says it
 * couldn't. The call stays inside the `try`: without a secure context
 * `navigator.clipboard` is undefined, and it throws before any promise
 * exists.
 */
export function copyToClipboard(
  text: string,
  words: { done: string; failed: string },
): void {
  void (async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ line: words.done });
    } catch {
      toast({ line: words.failed });
    }
  })();
}
