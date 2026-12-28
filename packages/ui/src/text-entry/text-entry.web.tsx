/**
 * Whether a key press lands in a field that takes typed text, where the
 * field's own keys win: Space and Enter type there, and Ctrl+Z is the
 * typing's undo. One answer for the new tree's key handlers
 * (moving a card by its keys, a toast's Ctrl+Z).
 */
const NOT_TYPED = [
  "button",
  "checkbox",
  "color",
  "file",
  "radio",
  "range",
  "reset",
  "submit",
];

export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !NOT_TYPED.includes(target.type);
}
