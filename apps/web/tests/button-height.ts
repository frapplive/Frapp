/** A shared button's own sizes, whose heights its look holds (`packages/ui`). */
const FRAME = /^ui-(?:icon-)?button-frame$/;
const PICKED = /^ui-(?:icon-)?button-frame--size-(small|large)$/;

/**
 * For specs: the height token a shared button is drawn at, which jsdom can't
 * measure. With no size picked it is `control`. Nothing for anything else.
 */
export function buttonHeightToken(
  element: Element,
): "control" | "control-small" | "control-large" | undefined {
  const names = [...element.classList];
  if (!names.some((name) => FRAME.test(name))) return undefined;
  const size = names.map((name) => PICKED.exec(name)?.[1]).find(Boolean);
  return size ? `control-${size as "small" | "large"}` : "control";
}
