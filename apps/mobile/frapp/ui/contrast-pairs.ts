import { mixHex, type ContrastPair, type Paint } from "@repo/color";
import { accent, color, glass, size, space, wash } from "@repo/theme/phone";
import { sectionHeaderLook } from "@repo/ui/looks/section-header";
import {
  DROP_QUIET_INK,
  CONVERSATION_QUIET_INK,
  SEARCH_FLOOR_ON_WASH,
  WASH_FADE_STOPS,
} from "./on-wash";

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
type TextToken =
  "text" | "textMuted" | "textFaint" | "accentText" | "houseGold";

export type PhoneContrastPair = ContrastPair<TextToken>;

/**
 * How far down the wash a line of text sits, in points from the top of the
 * screen. The smallest status bar a phone has is 20 (an iPhone SE); a header
 * with its room is at least `HEADER` tall, and a list's first rows start a
 * section header's height under it. The top itself is measured too: content
 * scrolls up there under a page's name.
 */
const SMALLEST_STATUS_BAR = 20;
const HEADER = size.touch + space[3];
const WASH_DEPTHS = {
  "the top of the wash": 0,
  "a header's depth": SMALLEST_STATUS_BAR,
  "a section header's depth": SMALLEST_STATUS_BAR + HEADER,
  "a list's first rows": SMALLEST_STATUS_BAR + HEADER + space[7],
} as const;

/** The ground's opacity a fraction of the way down, between `Wash`'s stops. */
function fadeAt(down: number): number {
  for (let index = 1; index < WASH_FADE_STOPS.length; index += 1) {
    const from = WASH_FADE_STOPS[index - 1]!;
    const to = WASH_FADE_STOPS[index]!;
    if (down <= to.offset) {
      const span = to.offset - from.offset;
      const along = span === 0 ? 1 : (down - from.offset) / span;
      return from.opacity + (to.opacity - from.opacity) * along;
    }
  }
  return 1;
}

/** A text colour's token name, read back from the colour a component draws. */
function tokenOf(paint: string): TextToken {
  const names = {
    text: color.text,
    textMuted: color.textMuted,
    textFaint: color.textFaint,
  } as const;
  const found = (Object.keys(names) as (keyof typeof names)[]).find(
    (name) => names[name] === paint,
  );
  if (!found) throw new Error(`Not a text colour this list knows: ${paint}`);
  return found;
}

/**
 * The wash at a depth, at its strongest: each base stop under each blob the
 * phone draws (`wash.blobsPhone`), at the opacity it draws it (a blob is a
 * radial fade, strongest at its centre), then the ground the fade has laid
 * over it by then (`wash.tsx`).
 */
function washAt(depth: number): Paint[][] {
  const fade = fadeAt(Math.min(1, depth / wash.heightPhone));
  return wash.base.flatMap((stop) =>
    wash.blobsPhone.map((drawn) => [
      stop,
      { paint: wash.blobs[drawn.blob]!.color, alpha: drawn.opacity },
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
const MID_CONTENT = mixHex(color.ground, color.text, 0.5);

const pairs: PhoneContrastPair[] = [];
const add = (
  what: string,
  textToken: TextToken,
  text: Paint,
  on: string,
  stack: readonly Paint[],
) => pairs.push({ what, textToken, text, on, stack });

const { title, count } = sectionHeaderLook.parts;
const HEADING_INKS = {
  title: title.base,
  "small title": title.when?.size?.label,
  count: count.base,
} as const;

// Straight on the wash, at each depth a line can sit.
for (const [depth, points] of Object.entries(WASH_DEPTHS)) {
  for (const backdrop of washAt(points)) {
    const on = `the wash, ${depth}`;
    add("A header's title", "text", color.text, on, backdrop);
    add(
      "A header's chevron, a section's fold mark",
      "textMuted",
      color.textMuted,
      on,
      backdrop,
    );
    // Read from its look, so a role change there is measured here:
    // `textFaint` measured under 4.5:1.
    for (const [what, drawn] of Object.entries(HEADING_INKS)) {
      const ink = color[drawn?.color as keyof typeof color];
      add(`A section header's ${what}`, tokenOf(ink), ink, on, backdrop);
    }
    // A section header's action, in the default chapter colour.
    add("A section header's link", "accentText", accent.text, on, backdrop);
    // Frapp Intelligence's row in the chat list (#8548).
    add(
      "The gold half of Frapp Intelligence's name",
      "houseGold",
      color.houseGold,
      on,
      backdrop,
    );
    // A conversation's times, marks and day line (#6909): its oldest rows
    // scroll up under a page's name, where the wash is strongest.
    add(
      "A conversation's time, mark or day line",
      tokenOf(CONVERSATION_QUIET_INK),
      CONVERSATION_QUIET_INK,
      on,
      backdrop,
    );
  }
}

// A search field on the wash (`onWash`): its own solid floor, then its light.
const searchField = [SEARCH_FLOOR_ON_WASH, color.fillControl];
add(
  "A search field's typed text",
  "text",
  color.text,
  "a search field on the wash",
  searchField,
);
add(
  "A search field's placeholder and symbol",
  "textFaint",
  color.textFaint,
  "a search field on the wash",
  searchField,
);

// The floating bars' glass over content: blurred (an iPhone before iOS 26,
// and Android 12 and later where the chrome has a blur target, #7834) and
// tinted (older Android, and Android glass with no target: the bar). The system's own glass (iOS 26) is not here: it dims by itself, and
// only a screen can say how much.
const GLASS_FILLS = { blur: glass.fill, tinted: glass.fillSolid } as const;
for (const [mode, fill] of Object.entries(GLASS_FILLS)) {
  const stack = [MID_CONTENT, fill, glass.sheen];
  const on = `${mode} glass, over mid-grey content`;
  add("A tab's label", "textMuted", color.textMuted, on, stack);
  add(
    "The selected tab's label",
    "text",
    color.text,
    `the held lens on ${on}`,
    [...stack, color.held],
  );
  const well = [...stack, color.barWell];
  const inWell = `the bar's line on ${on}`;
  add(
    "The line that opens the bar",
    "textMuted",
    color.textMuted,
    inWell,
    well,
  );
  add("Words left on the bar's line", "text", color.text, inWell, well);
  add(
    "The gold half of Frapp Intelligence's name on the bar's line",
    "houseGold",
    color.houseGold,
    inWell,
    well,
  );
  add("A fact in the bar", "text", color.text, on, stack);
  add("The line under it", "textMuted", color.textMuted, on, stack);
  // In a thread's header.
  add(
    "The gold half of Frapp Intelligence's name",
    "houseGold",
    color.houseGold,
    on,
    stack,
  );
  // Rows over the words: what is scheduled, the @ and + lists.
  add("A row over the words", "text", color.text, on, stack);
  add("Its trailing words", "textMuted", color.textMuted, on, stack);
  // The composer's box is the same glass (#7834, #8087).
  add(
    "The composer's placeholder",
    tokenOf(DROP_QUIET_INK),
    DROP_QUIET_INK,
    on,
    stack,
  );
}
// Tinted glass is near solid, so it holds over the lightest content too.
{
  const stack = [color.text, glass.fillSolid, glass.sheen];
  const on = "tinted glass, over light content";
  add("A tab's label", "textMuted", color.textMuted, on, stack);
  add(
    "The line under a fact in the bar",
    "textMuted",
    color.textMuted,
    on,
    stack,
  );
}

export const PHONE_CONTRAST_PAIRS: readonly PhoneContrastPair[] = pairs;

/**
 * Text colours a `frapp/ui` component may name that this list does not
 * measure, each with why. WCAG 1.4.3 exempts a control that can't be used.
 */
export const PHONE_CONTRAST_EXEMPT: Readonly<Record<string, string>> = {
  textOff:
    "Only on something that can't be used: a disabled segment, menu row or link. A quiet button held back or pending is still pressable, so its label is textFaint, measured on the solid surfaces in web's list (issue 6924).",
};
