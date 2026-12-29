import type { QueryClient } from "@tanstack/react-query";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { isTextEntry } from "@repo/ui/web/text-entry";

/**
 * Whether reloading the page now would lose something or cut something off.
 * It errs toward yes: a reload put off costs nothing, and one that takes
 * somebody's words with it can't be undone.
 */
export function somethingToLose(queryClient: QueryClient): boolean {
  return (
    hasUnsavedWork() ||
    queryClient.isMutating() > 0 ||
    wouldAskToLeave() ||
    openOverThePage() ||
    playing() ||
    wordsInAField()
  );
}

/**
 * Asks everything that warns before the tab closes (a recording, uploads,
 * minutes not saved yet) by the same event the browser would send, so a new
 * warning counts here with nothing added.
 */
function wouldAskToLeave(): boolean {
  return !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

/** A dialog or a sheet is up, or a file has the whole screen. */
function openOverThePage(): boolean {
  return (
    Boolean(document.fullscreenElement) ||
    document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
  );
}

/**
 * Something with sound is playing. A silent GIF isn't. A link's video plays
 * in another site's frame, which can't be asked, so an open one counts.
 */
function playing(): boolean {
  if (document.querySelector("iframe") !== null) return true;
  return [...document.querySelectorAll<HTMLMediaElement>("audio, video")].some(
    (media) => !media.paused && !media.ended && !media.muted,
  );
}

/** Any field that can be typed in holds words, sent or not. */
function wordsInAField(): boolean {
  const fields = document.querySelectorAll<HTMLElement>(
    "input, textarea, [contenteditable]",
  );
  return [...fields].some((field) => {
    if (!isTextEntry(field)) return false;
    if (
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement
    ) {
      return !field.readOnly && !field.disabled && field.value.trim() !== "";
    }
    return (field.textContent ?? "").trim() !== "";
  });
}
