import { mixHex, type ContrastPair, type Paint } from "@repo/color";
import { accent, color, glass, size, space, wash } from "../theme";
import { WASH_FADE_FLOOR } from "./wash";

/**
 * The phone's text over the wash and over glass, measured (#6679). Text on
 * the solid surfaces is the same on both apps and measured once, in web's
 * list (`apps/web/frapp/gallery/contrast-pairs.ts`); this list is what only
 * the phone draws: words straight on the wash at the top of a `Screen`, and
 * the floating bars' glass over content scrolled under it.
 *
 * Written by hand from the components, like web's. `contrast-pairs.spec.ts`
 * fails any pair under 4.5:1, and fails when a `frapp/ui` component names a
 * `color.text*` this list neither measures nor exempts. A change that puts
 * text on the wash or on glass where it was not before adds its pair here.
 *
 * These are calculations from the tokens, not readings from a screen. The
 * glass test on real phones (#3545) is where they get checked by eye.
 */
type TextToken = "text" | "textMuted" | "textFaint" | "accentText";

export type PhoneContrastPair = ContrastPair<TextToken>;

/**
 * How far down the wash a line of text sits, in points from the top of the
 * screen. The smallest status bar a phone has is 20 (an iPhone SE); a header
 * is at least `paneHeaderCompact` tall, and a list's first rows start a
 * section header's height under it. The top itself is measured too: content
 * scrolls up there under a floating header.
 */
const SMALLEST_STATUS_BAR = 20;
export const WASH_DEPTHS = {
  "the top of the wash": 0,
  "a header's depth": SMALLEST_STATUS_BAR,
  "a section header's depth": SMALLEST_STATUS_BAR + size.paneHeaderCompact,
  "a list's first rows":
    SMALLEST_STATUS_BAR + size.paneHeaderCompact + space[7],
} as const;

/**
 * The wash at a depth, at its strongest: each base stop under each blob at
 * the blob's full opacity (a blob is a radial fade, strongest at its centre),
 * then the ground the fade has laid over it by then (`wash.tsx`).
 */
function washAt(depth: number): Paint[][] {
  const fade =
    WASH_FADE_FLOOR +
    (1 - WASH_FADE_FLOOR) * Math.min(1, depth / wash.heightPhone);
  return wash.base.flatMap((stop) =>
    wash.blobs.map((blob) => [
      stop,
      { paint: blob.color, alpha: blob.opacity },
      { paint: color.ground, alpha: fade },
    ]),
  );
}

/**
 * What scrolls under a floating bar's glass, as a stand-in: halfway between
 * the darkest and the lightest the app draws. A photo or a light picture can
 * be lighter; that case waits on the device run (#3545), where the system's
 * own glass dims what is under it.
 */
export const MID_CONTENT = mixHex(color.ground, color.text, 0.5);

const pairs: PhoneContrastPair[] = [];
const add = (
  what: string,
  textToken: TextToken,
  text: Paint,
  on: string,
  stack: readonly Paint[],
) => pairs.push({ what, textToken, text, on, stack });

// Straight on the wash, at each depth a line can sit.
for (const [depth, points] of Object.entries(WASH_DEPTHS)) {
  for (const backdrop of washAt(points)) {
    const on = `the wash, ${depth}`;
    add("A header's title", "text", color.text, on, backdrop);
    add(
      "A header title's chevron, a section's fold mark",
      "textMuted",
      color.textMuted,
      on,
      backdrop,
    );
    add("A section header's title", "textMuted", color.textMuted, on, backdrop);
    add("A section header's count", "textMuted", color.textMuted, on, backdrop);
  }
}

// A search field in a header: its own solid floor, then its light.
const searchField = [color.pane, color.fillField];
add(
  "A search field's typed text",
  "text",
  color.text,
  "a search field",
  searchField,
);
add(
  "A search field's placeholder and symbol",
  "textFaint",
  color.textFaint,
  "a search field",
  searchField,
);

// The floating bars' glass over content: blurred (an iPhone before iOS 26)
// and tinted (Android today). The system's own glass (iOS 26) is not here:
// it dims by itself, and only a screen can say how much.
const GLASS_FILLS = { blur: glass.fill, tinted: glass.fillSolid } as const;
for (const [mode, fill] of Object.entries(GLASS_FILLS)) {
  const stack = [MID_CONTENT, fill, glass.sheen];
  const on = `${mode} glass, over mid-grey content`;
  add("A tab's label", "textMuted", color.textMuted, on, stack);
  add(
    "The selected tab's label",
    "accentText",
    accent.text,
    `the held lens on ${on}`,
    [...stack, color.held],
  );
  add("An action bar's title", "text", color.text, on, stack);
  add("An action bar's meta line", "textMuted", color.textMuted, on, stack);
}
// Tinted glass is near solid, so it holds over the lightest content too.
{
  const stack = [color.text, glass.fillSolid, glass.sheen];
  const on = "tinted glass, over light content";
  add("A tab's label", "textMuted", color.textMuted, on, stack);
  add("An action bar's meta line", "textMuted", color.textMuted, on, stack);
}

export const PHONE_CONTRAST_PAIRS: readonly PhoneContrastPair[] = pairs;

/**
 * Text colours a `frapp/ui` component may name that this list does not
 * measure, each with why. WCAG 1.4.3 exempts a control that can't be used.
 */
export const PHONE_CONTRAST_EXEMPT: Readonly<Record<string, string>> = {
  textOff:
    "Only on something that can't be used: a disabled segment, menu row or link.",
};
