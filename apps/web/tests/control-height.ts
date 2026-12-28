/** The height each shared control opens at, whose look holds it (`packages/ui`). */
const OPENS_AT = {
  "ui-button-frame": "control",
  "ui-icon-button-frame": "control",
  "ui-field-line": "control-large",
  "ui-field-search": "control-large",
  "ui-picker-pill-pill": "control-small",
  "ui-segments-track": "control",
} as const;
const SIZES = {
  chip: "chip",
  small: "control-small",
  base: "control",
  large: "control-large",
} as const;
type Height = (typeof SIZES)[keyof typeof SIZES];

/**
 * For specs: the height token a shared control is drawn at, which jsdom can't
 * measure. Nothing for anything else.
 */
export function controlHeightToken(element: Element): Height | undefined {
  const names = [...element.classList];
  for (const [part, opens] of Object.entries(OPENS_AT)) {
    if (!names.includes(part)) continue;
    for (const [size, height] of Object.entries(SIZES))
      if (names.includes(`${part}--size-${size}`)) return height;
    return opens;
  }
  return undefined;
}
