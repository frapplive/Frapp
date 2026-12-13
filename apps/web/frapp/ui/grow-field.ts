/**
 * Sizes a growing text field to its lines; its class caps the height
 * (`fr:max-h-field-area`, `fr:max-h-field-area-tall` for Frapp
 * Intelligence's start box, or the chat composer's own
 * `fr:max-h-composer-field-max`, six lines since #7627), and past that it
 * scrolls. The chat composer and
 * Frapp Intelligence's field both grow this way. Called by whoever holds
 * the field's ref, after what it shows changes.
 */
export function growField(node: HTMLTextAreaElement | null): void {
  if (!node) return;
  node.style.height = "auto";
  node.style.height = `${node.scrollHeight}px`;
}
