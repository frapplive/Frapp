import {
  pairRatio,
  type ContrastPair as ColorContrastPair,
  type Paint,
} from "@repo/color";
import { paper, person, ticket } from "@repo/theme/paper";
import {
  accent,
  color,
  coverShade,
  faceTint,
  glass,
  opacity,
  wash,
} from "@repo/theme/tokens";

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
 * over nothing; a label on glass is the glass fill over the wash. The
 * compositing is `@repo/color`'s, shared with the phone's own list
 * (`apps/mobile/frapp/ui/contrast-pairs.ts`).
 */

/** A text colour by the name its class carries (`fr:text-<name>`). */
type TextToken =
  | "text"
  | "ground"
  | "text-muted"
  | "text-on-photo"
  | "text-faint"
  | "text-off"
  | "bad"
  | "ok"
  | "warn"
  | "on-main-button"
  | "on-bad"
  | "accent-text"
  | "accent-on-primary"
  | "on-face"
  | "house-gold"
  | "paper-ink-light"
  | "paper-ink-light-muted"
  | "paper-ink"
  | "paper-ink-muted";

export type ContrastPair = ColorContrastPair<TextToken>;

export { pairRatio };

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

// The bounty board (#9507): its sign on the wood, a notice's words on its
// parchment, and the points in the wax seal.
for (const [on, paint] of [
  ["the quest board, lit", paper.wood],
  ["the quest board, far end", paper.woodEnd],
] as const) {
  add("The board's sign", "paper-ink-light", paper.inkLight, on, [paint]);
}
add("A notice's title", "paper-ink", paper.ink, "a notice", [paper.parchment]);
add("A notice's facts", "paper-ink-muted", paper.inkMuted, "a notice", [paper.parchment]);
add("A notice's points", "paper-ink-light", paper.inkLight, "the seal", [paper.seal]);

// The ways about a calendar on the wall, on its band from end to end.
for (const [on, paint] of [
  ["the month's band, lit", paper.coral],
  ["the month's band, far end", paper.coralEnd],
] as const) {
  add("Today, on the calendar", "paper-ink-light", paper.inkLight, on, [paint]);
}

// Its days, and the ones either side of the month, on the coral under it.
for (const [on, paint] of [
  ["the month, near", ticket.coral.near],
  ["the month, far end", ticket.coral.far],
] as const) {
  add("A day of the month", "paper-ink-light", paper.inkLight, on, [paint]);
  add("A day either side of it", "paper-ink-light-muted", paper.inkLightMuted, on, [paint]);
}

// Someone's name card: its words, its corner button, and the arrow of a status
// that opens, from end to end of each person's color and on a role's label.
for (const [whose, { near, far }] of Object.entries(person)) {
  for (const [on, stack] of [
    [`a ${whose} name card, near`, [near]],
    [`a ${whose} name card, far end`, [far]],
    [`a label on a ${whose} name card`, [near, paper.labelNight]],
  ] as const) {
    add("A name card's words", "paper-ink-light", paper.inkLight, on, stack);
  }
}

// An event's name, and what is wrong with one being typed, on its ticket.
const { task: taskCard, season, ...eventTickets } = ticket;
for (const [type, { stub, near }] of Object.entries(eventTickets)) {
  add("An event's name", "paper-ink", paper.ink, `a ${type} ticket`, [stub]);
  add("A name still to write", "paper-ink-muted", paper.inkMuted, `a ${type} ticket`, [stub]);
  add("Where, or what it is about, being typed", "paper-ink-light", paper.inkLight, `the rest of a ${type} ticket`, [near]);
}

// A council's season: its name, then its numbers and days from end to end.
add("A season's name", "paper-ink", paper.ink, "a season's bright end", [season.stub]);
add("A season's numbers and days", "paper-ink-light", paper.inkLight, "a season's card, near", [season.near]);
add("A season's numbers and days", "paper-ink-light", paper.inkLight, "a season's card, far end", [season.far]);

// What is typed on a task's card, and its buttons, from end to end.
for (const [on, paint] of [
  ["a task's card, near", taskCard.near],
  ["a task's card, far end", taskCard.far],
] as const) {
  add("A task's name and steps", "paper-ink-light", paper.inkLight, on, [paint]);
  add("A step still to write", "paper-ink-light-muted", paper.inkLightMuted, on, [paint]);
  add("A cross or a ⋯", "text-muted", color.textMuted, on, [paint]);
}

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
  add("Typed text in a field", "text", color.text, `a field on ${name}`, [...stack, color.fillControl]);
  add("A field's placeholder", "text-faint", color.textFaint, `a field on ${name}`, [...stack, color.fillControl]);
  add("A link, a section's action", "accent-text", accent.text, name, stack);
  add("Discard, in red words", "bad", color.bad, name, stack);
  add("A held answer that means yes", "ok", color.ok, `the ok wash on ${name}`, [...stack, color.okWash]);
  add("A held answer that means late", "warn", color.warn, `the warn wash on ${name}`, [...stack, color.warnWash]);
}

// A menu, a picker, a popover, a hover word, a toast.
add("A hover word: the window's ground on the text colour, inverted (2026-12-14)", "ground", color.ground, "the hover word's ink", [color.text]);
add("A highlighted menu row", "text", color.text, "highlight on float", [color.float, color.fillActive]);
add("A highlighted row's quiet line or shortcut", "text-faint", color.textFaint, "highlight on float", [color.float, color.fillActive]);
add("A menu's destructive row", "bad", color.bad, "float", SOLID.float);
add("A menu's destructive row, highlighted", "bad", color.bad, "highlight on float", [color.float, color.fillActive]);
add("An error toast's symbol", "bad", color.bad, "float", SOLID.float);
add("A toast's action", "accent-text", accent.text, "float", SOLID.float);
add("Typed text in a popover's field", "text", color.text, "a field on float", [color.float, color.fillControl]);
add("A placeholder in a popover's field", "text-faint", color.textFaint, "a field on float", [color.float, color.fillControl]);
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
// A quiet button held back is still focusable and read, so its words are
// measured (#6924): faint, on every surface a quiet button sits on.
for (const [name, stack] of Object.entries({ pane: SOLID.pane, raised: SOLID.raised, held: SOLID.held })) {
  add("A quiet button that is greyed or whose work is in flight", "text-faint", color.textFaint, name, stack);
}

// The chapter's colour.
add("A chip or a filter that is on", "accent-text", accent.text, "the chapter's tint", [accent.subtleBg]);
add("Today, in the date picker", "accent-on-primary", accent.onPrimary, "the chapter's colour", [accent.primary]);
// Bubbles: the viewer's own bubble, and the opaque pairs a mention and code
// paint on it (`packages/ui/src/message-words`).
add("Your own chat bubble's words", "accent-on-primary", accent.onPrimary, "the chapter's colour", [accent.primary]);
add("A mention on your own chat bubble", "accent-text", accent.text, "raised, on the chapter's colour", SOLID.raised);
add("Code on your own chat bubble", "text", color.text, "raised, on the chapter's colour", SOLID.raised);

// Frapp speaking before it knows the chapter (#6560): the join page's gold
// eyebrow, on the window's ground and on a pane.
add("Frapp's gold eyebrow on a join page", "house-gold", color.houseGold, "ground", [color.ground]);
add("Frapp's gold eyebrow on a join page", "house-gold", color.houseGold, "pane", SOLID.pane);
// The second word of Frapp Intelligence's mark (#8548), beside words
// already measured: its pane's header, an answer's frame in a channel, and
// a picker's row (the `@` list, Search), highlighted or not.
const MARK = "The gold half of Frapp Intelligence's name";
add(MARK, "house-gold", color.houseGold, "pane", SOLID.pane);
add("A source's number in an answer", "house-gold", color.houseGold, "its own wash on pane", [...SOLID.pane, color.houseGoldWash]);
add(MARK, "house-gold", color.houseGold, "float", SOLID.float);
add(MARK, "house-gold", color.houseGold, "highlight on float", [color.float, color.fillActive]);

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
  // The channel list's section headings are quiet labels (#6679):
  // `text-faint` measured 4.18 to 4.43 here, so they read in this role, as
  // the phone's section titles do.
  add("A quiet label on glass, a section heading in the sidebar", "text-muted", color.textMuted, "glass, over the wash", stack);
  // The shell's sidebar (#6447): its rows under the pointer and open, the
  // page that is open, and the connection mark beside the bell.
  add("A sidebar row under the pointer", "text", color.text, "hover on glass", [...stack, color.fillHover]);
  add("A sidebar row's menu that is open", "text", color.text, "pressed on glass", [...stack, color.fillActive]);
  add("A sidebar row that is not open", "text-muted", color.textMuted, "hover on glass", [...stack, color.fillHover]);
  // The open page's row and the phone's selected tab sit on the solid held
  // grey (#6707), so the wash under the glass can't lighten them.
  add("The sidebar row of the open page", "accent-text", accent.text, "the held lens on glass", [...stack, color.held]);
  // Frapp Intelligence's row in the channel list, and what it opened (#8548).
  add(MARK, "house-gold", color.houseGold, "glass, over the wash", stack);
  add(MARK, "house-gold", color.houseGold, "hover on glass", [...stack, color.fillHover]);
  add(MARK, "house-gold", color.houseGold, "the held lens on glass", [...stack, color.held]);
  add("The sidebar row of the thread beside the page", "text", color.text, "the held lens on glass", [...stack, color.held]);
  add("The connection mark, offline", "bad", color.bad, "glass, over the wash", stack);
  add("The connection mark, slow", "warn", color.warn, "glass, over the wash", stack);
  // Your face in the collapsed sidebar, away (#6680). The rail's button has
  // no fill of its own; the full row's face never fades.
  faceTint.forEach((tint, index) =>
    add("Initials, away", "on-face", tint.text, `face tint ${index + 1}, faded, on glass`, [...stack, awayFill(tint.fill)]),
  );
}

// Words on an album's cover, whose photo can be white: how dark its shade is
// where the top of their letters is, on the shortest cover each is drawn on.
/** How dark a shade is at a place from its top (0) to its foot (1). */
function darkAt(
  stops: readonly { at: number; dark: number }[],
  place: number,
): number {
  const after = stops.findIndex((stop) => stop.at >= place);
  const to = stops[after] ?? stops[stops.length - 1]!;
  const from = stops[after - 1];
  if (!from) return to.dark;
  const along = (place - from.at) / (to.at - from.at);
  return from.dark + (to.dark - from.dark) * along;
}
// eslint-disable-next-line no-restricted-syntax -- A member's photo, not a colour of ours: the lightest one can be.
const WHITE_PHOTO = "#ffffff";
const shaded = (
  shade: keyof typeof coverShade,
  into: string,
  place: number,
): readonly Paint[] => [
  WHITE_PHOTO,
  { paint: into, alpha: darkAt(coverShade[shade], place) },
];
add("An album's name on Photos", "text", color.text, "a white photo, shaded", shaded("tile", color.ground, 0.75));
add("How many photos it has", "text-on-photo", color.textOnPhoto, "a white photo, shaded", shaded("tile", color.ground, 0.88));
add("An album's name on its own cover", "text", color.text, "a white photo, shaded into the pane", shaded("poster", color.pane, 0.71));
add("How many photos, when, and who added them", "text-on-photo", color.textOnPhoto, "a white photo, shaded into the pane", shaded("poster", color.pane, 0.79));
add("An album's name on its own cover, two lines of it on a phone", "text", color.text, "a white photo, shaded into the ground", shaded("poster", color.ground, 0.69));
add("When an album was, on a phone", "text-muted", color.textMuted, "a white photo, shaded into the ground", shaded("poster", color.ground, 0.91));
add("The way back, over an album's cover", "text-muted", color.textMuted, "a white photo, behind the header", shaded("header", color.pane, 0.3));

export const CONTRAST_PAIRS: readonly ContrastPair[] = pairs;

/**
 * Text colours a component may use that are not measured, each with why.
 * WCAG 1.4.3 exempts a control that can't be used; nothing else is here.
 */
export const CONTRAST_EXEMPT: Readonly<Record<string, string>> = {
  "text-off":
    "Only on something that can't be used: a disabled control, a day the date picker won't take (before its min or after its max). A quiet button that is held back is still pressable, so its words are text-faint and measured (issue 6924).",
  inherit:
    "Takes the colour of the words around it, never a colour of its own: a field edited in place (`ui/in-place.tsx`), an answer's sources (`ask/ask-sources.tsx`) and a card that is one press (`packages/ui/src/card-press`), whose words are measured where they stand.",
};
