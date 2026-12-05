import { contrastRatio, type Rgb } from "@repo/color";
import { accent, color, faceTint, glass, opacity, wash } from "@repo/theme/tokens";

/**
 * The text-on-surface pairs the new components draw, and so the pairs the
 * gallery shows (#6445). One list with two readers: the gallery draws each
 * pair with its measured ratio, and `contrast.spec.ts` fails any that falls
 * under 4.5:1.
 *
 * The list is written by hand, from the components. The spec can tell when a
 * component names a text colour this list never measures; it cannot tell
 * when a measured colour is drawn on a new surface. So a change that puts
 * text on a surface it was not on before adds its pair here, in the same
 * change (a held button's words on its grey were missed that way once).
 *
 * A surface is a stack, bottom first, because most of the new look is white
 * at an alpha over something: a hovered row is `fillHover` over `raised`
 * over nothing; a label on glass is the glass fill over the wash.
 */
type Paint = string | { paint: string; alpha: number };

/** A text colour by the name its class carries (`fr:text-<name>`). */
type TextToken =
  | "text"
  | "text-muted"
  | "text-faint"
  | "text-off"
  | "bad"
  | "ok"
  | "warn"
  | "on-main-button"
  | "on-bad"
  | "accent-text"
  | "accent-on-primary"
  | "on-face";

export type ContrastPair = {
  /** What a person is reading: "A row's meta line". */
  what: string;
  textToken: TextToken;
  text: Paint;
  /** The surface's name, as the gallery prints it. */
  on: string;
  /** Bottom first. The first must be opaque. */
  stack: readonly Paint[];
};

const WHITE: Rgb = { r: 255, g: 255, b: 255 };

function parse(layer: Paint): { rgb: Rgb; alpha: number } {
  if (typeof layer !== "string") {
    // A paint drawn at an opacity: its own alpha, times the layer's.
    const { rgb, alpha } = parse(layer.paint);
    return { rgb, alpha: alpha * layer.alpha };
  }
  const paint = layer;
  const hex = /^#([0-9a-f]{6})$/i.exec(paint)?.[1];
  if (hex) {
    const n = Number.parseInt(hex, 16);
    return { rgb: { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }, alpha: 1 };
  }
  const parts = /^rgba?\(([^)]+)\)$/.exec(paint)?.[1]?.split(",").map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) {
    throw new Error(`Not a paint the tokens write: ${paint}`);
  }
  const [r = 0, g = 0, b = 0, alpha = 1] = parts;
  return { rgb: { r, g, b }, alpha };
}

function over(top: Paint, under: Rgb): Rgb {
  const { rgb, alpha } = parse(top);
  const mix = (a: number, b: number) => a * alpha + b * (1 - alpha);
  return { r: mix(rgb.r, under.r), g: mix(rgb.g, under.g), b: mix(rgb.b, under.b) };
}

/** A stack composited to the one colour the eye gets. */
function flatten(stack: readonly Paint[]): Rgb {
  return stack.reduce<Rgb>((under, paint) => over(paint, under), WHITE);
}

/** The pair's measured ratio. */
export function pairRatio(pair: ContrastPair): number {
  const surface = flatten(pair.stack);
  return contrastRatio(over(pair.text, surface), surface);
}

/** The lightest thing glass can sit on: each wash stop under each blob. */
function glassBackdrops(): readonly Paint[][] {
  return wash.base.flatMap((stop) =>
    wash.blobs.map((blob) => [
      stop,
      { paint: blob.color, alpha: blob.opacity },
    ]),
  );
}

const SOLID = {
  pane: [color.pane],
  raised: [color.raised],
  float: [color.float],
  held: [color.held],
} as const;

const pairs: ContrastPair[] = [];
const add = (
  what: string,
  textToken: TextToken,
  text: Paint,
  on: string,
  stack: readonly Paint[],
) => pairs.push({ what, textToken, text, on, stack });

// What is read, on each solid surface.
for (const [name, stack] of Object.entries(SOLID)) {
  add("A title, a message, a value", "text", color.text, name, stack);
  add("A meta line, a section title", "text-muted", color.textMuted, name, stack);
  add("A count, a timestamp, a placeholder", "text-faint", color.textFaint, name, stack);
}

// Rows and controls under the pointer and held down.
for (const [name, stack] of Object.entries({ pane: SOLID.pane, raised: SOLID.raised })) {
  add("A hovered row or quiet button", "text", color.text, `hover on ${name}`, [...stack, color.fillHover]);
  add("A hovered row's meta line", "text-muted", color.textMuted, `hover on ${name}`, [...stack, color.fillHover]);
  add("A pressed row or control", "text", color.text, `pressed on ${name}`, [...stack, color.fillActive]);
  add("A pressed row's meta line", "text-muted", color.textMuted, `pressed on ${name}`, [...stack, color.fillActive]);
  add("A view that is not the current one", "text-muted", color.textMuted, `the switch's track on ${name}`, [...stack, color.fillHover]);
  add("Typed text in a field", "text", color.text, `a field on ${name}`, [...stack, color.fillField]);
  add("A field's placeholder", "text-faint", color.textFaint, `a field on ${name}`, [...stack, color.fillField]);
  add("A link, a section's action", "accent-text", accent.text, name, stack);
  add("Discard, in red words", "bad", color.bad, name, stack);
  add("A chip that is complete", "ok", color.ok, `the ok wash on ${name}`, [...stack, color.okWash]);
  add("A held answer that means late", "warn", color.warn, `the warn wash on ${name}`, [...stack, color.warnWash]);
}

// A menu, a picker, a popover, a hover word, a toast.
add("A highlighted menu row", "text", color.text, "highlight on float", [color.float, color.fillActive]);
add("A highlighted row's quiet line or shortcut", "text-faint", color.textFaint, "highlight on float", [color.float, color.fillActive]);
add("A menu's destructive row", "bad", color.bad, "float", SOLID.float);
add("A menu's destructive row, highlighted", "bad", color.bad, "highlight on float", [color.float, color.fillActive]);
add("A toast's action", "accent-text", accent.text, "float", SOLID.float);
add("Typed text in a popover's field", "text", color.text, "a field on float", [color.float, color.fillField]);
add("A placeholder in a popover's field", "text-faint", color.textFaint, "a field on float", [color.float, color.fillField]);
add("A chip that is on, inside a popover", "accent-text", accent.text, "the chapter's tint", [accent.subtleBg]);
add("A day outside the month, in the date picker", "text-faint", color.textFaint, "float", SOLID.float);
add("A day outside the month, under the pointer", "text-faint", color.textFaint, "hover on float", [color.float, color.fillHover]);

// Buttons.
add("The main button", "on-main-button", color.onMainButton, "the main button", [color.mainButton]);
add("The main button, hovered", "on-main-button", color.onMainButton, "the main button, hovered", [color.mainButtonHover]);
add("The main button, pressed", "on-main-button", color.onMainButton, "the main button, pressed", [color.mainButtonPressed]);
add("The danger button", "on-bad", color.onBad, "the danger button", [color.bad]);
add("The danger button, hovered", "on-bad", color.onBad, "the danger button, hovered", [color.badHover]);
add("The danger button, pressed", "on-bad", color.onBad, "the danger button, pressed", [color.badPressed]);
add("A filled button that is greyed or whose work is in flight", "on-main-button", color.onMainButton, "the held button", [color.mainButtonOff]);

// The chapter's colour.
add("A chip or a filter that is on", "accent-text", accent.text, "the chapter's tint", [accent.subtleBg]);
add("Today, in the date picker", "accent-on-primary", accent.onPrimary, "the chapter's colour", [accent.primary]);

// Faces without a photo.
faceTint.forEach((tint, index) =>
  add("Initials", "on-face", tint.text, `face tint ${index + 1}`, [tint.fill]),
);

// An away face (#6680): its fill fades at `opacity.away`, so what it sits on
// shows through, and its letters stay at full strength. Faces sit in rows on
// a solid pane, under the pointer or held, and on the sidebar's glass.
const awayFill = (fill: string): Paint => ({ paint: fill, alpha: opacity.away });
const FACE_GROUNDS: Record<string, readonly Paint[]> = {
  ...SOLID,
  "hover on pane": [...SOLID.pane, color.fillHover],
  "hover on raised": [...SOLID.raised, color.fillHover],
  "pressed on pane": [...SOLID.pane, color.fillActive],
  "pressed on raised": [...SOLID.raised, color.fillActive],
};
for (const [name, stack] of Object.entries(FACE_GROUNDS)) {
  faceTint.forEach((tint, index) =>
    add("Initials, away", "on-face", tint.text, `face tint ${index + 1}, faded, on ${name}`, [...stack, awayFill(tint.fill)]),
  );
  add("Initials, away, with no tint", "text-muted", color.textMuted, `the neutral face, faded, on ${name}`, [...stack, awayFill(color.fillActive)]);
}

// Glass: a label on chrome, over the lightest the wash gets, under the sheen.
for (const backdrop of glassBackdrops()) {
  const stack = [...backdrop, glass.fill, glass.sheen];
  add("A label on glass", "text", color.text, "glass, over the wash", stack);
  add("A quiet label on glass", "text-muted", color.textMuted, "glass, over the wash", stack);
  // The shell's sidebar (#6447): its rows under the pointer and open, the
  // page that is open, and the connection mark beside the bell.
  add("A sidebar row under the pointer", "text", color.text, "hover on glass", [...stack, color.fillHover]);
  add("A sidebar row's menu that is open", "text", color.text, "pressed on glass", [...stack, color.fillActive]);
  add("A sidebar row that is not open", "text-muted", color.textMuted, "hover on glass", [...stack, color.fillHover]);
  // The open page's row and the phone's selected tab sit on the solid held
  // grey (#6707), so the wash under the glass can't lighten them.
  add("The sidebar row of the open page", "accent-text", accent.text, "the held lens on glass", [...stack, color.held]);
  add("The connection mark, offline", "bad", color.bad, "glass, over the wash", stack);
  add("The connection mark, slow", "warn", color.warn, "glass, over the wash", stack);
  // Your face in the collapsed sidebar, away (#6680). The rail's button has
  // no fill of its own; the full row's face never fades.
  faceTint.forEach((tint, index) =>
    add("Initials, away", "on-face", tint.text, `face tint ${index + 1}, faded, on glass`, [...stack, awayFill(tint.fill)]),
  );
}

export const CONTRAST_PAIRS: readonly ContrastPair[] = pairs;

/**
 * Text colours a component may use that are not measured, each with why.
 * WCAG 1.4.3 exempts a control that can't be used; nothing else is here.
 */
export const CONTRAST_EXEMPT: Readonly<Record<string, string>> = {
  "text-off":
    "Only on something that can't be used: a disabled control, a quiet button that is held back, a day the date picker won't take (before its min or after its max).",
  transparent:
    "Never read as text: an emoji's own characters under its Noto image (`ui/emoji.tsx`), kept for copying and screen readers, with the image drawn over them.",
};
