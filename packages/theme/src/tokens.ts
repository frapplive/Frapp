/**
 * The new Frapp's design tokens (UI cutover Stage 1, #6444; epic #6440).
 *
 * The one source for every colour, size, radius, type role, shadow and motion
 * value the new tree draws with, on web, the phone and the desktop frame.
 * `frapp.css` beside this file is generated from it (`frapp-css.ts`) and
 * pinned to it by `tokens.spec.ts`, so a value is written once, here:
 *
 * - web reads `@repo/theme/frapp.css` (a Tailwind 4 `@theme` block, imported
 *   by `apps/web/frapp/frapp.css`), and so will the desktop frame (#6447);
 * - the phone reads this module through `./phone` (`@repo/theme/phone`), which
 *   only adds what React Native needs (a font family per weight, tracking in
 *   points).
 *
 * The values come from the picked reference boards' shared stylesheets
 * (`spec/ui/reference/app/app.css`, `onboarding/onb.css`). Those are a
 * drawing, not a system, so odd values are rounded onto the scales below;
 * `spec/ui/design-system/tokens.md` records where. A board that needs a
 * value no token names gets a new token here, named for its job, never a raw
 * value in a component (lint rejects those in the new tree).
 *
 * Names say what a token is for, never what it looks like. This module has
 * no imports on purpose: the new tree may import it, and it must never pull
 * the legacy theme in behind the fence (`spec/ui/cutover.md` § The fence).
 *
 * Dark only until after the beta (Paul, 2026-11-30).
 */

/* -------------------------------------------------------------------------- */
/* Colour                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Every fixed colour. Strings both CSS and React Native accept as written.
 *
 * Surfaces step up by luminance: `ground` is the window, `pane` what is read,
 * `raised` a group or card on a pane, `held` what is selected or held down,
 * `float` a layer above the page (a menu, a popover). Text and lines are white
 * at an alpha, so they sit correctly on every surface.
 */
export const color = {
  /** The window behind everything. */
  ground: "#0b0a0d",
  /** A solid floating pane: anything that is read. */
  pane: "#141317",
  /** A group, a card, a dialog or a sheet: one step above a pane. */
  raised: "#1c1b21",
  /** Selected or held: the chosen segment, the picked day. */
  held: "#2b2a31",
  /** A layer floating over the page: a menu, a popover, a hover bar. */
  float: "#211f27",
  /** The dim under a dialog or a sheet. */
  scrim: "rgba(5, 5, 6, 0.6)",

  /** The edge of a pane or group, and the rule between rows. */
  line: "rgba(255, 255, 255, 0.09)",
  /** The edge of a floating layer or a picture. */
  lineStrong: "rgba(255, 255, 255, 0.16)",
  /**
   * The edge of a card waiting in the composer's box (#8187): brighter than
   * a card's in the timeline, so it reads as lifted off the box.
   */
  cardWaitingEdge: "rgba(255, 255, 255, 0.22)",
  /**
   * The line from a reply's face up to the quote of what it answers
   * (`replyAnatomy`, #8205): a step over `lineStrong`, so it still reads over
   * a conversation's background.
   */
  replyLine: "rgba(255, 255, 255, 0.24)",
  /** The faint bubble a reply's quote sits in, in Bubbles (#8205). */
  replyFill: "rgba(255, 255, 255, 0.05)",
  /**
   * The resting edge of a composer: chat's, Frapp Intelligence's and a
   * prospect's notes. Brighter than the boards' `.fld` (white at .18) so it
   * clears 3:1 against every surface it sits on (#6684). A text field and a
   * search field take `fillControl` with no edge instead (#8315).
   */
  fieldEdge: "rgba(255, 255, 255, 0.36)",
  /**
   * The dashed edge of an empty picker pill, and of a control that marks a
   * place rather than a value. Quiet buttons and chips took `fillControl`
   * instead (#8315). Brighter than the boards' `.btn.gh` (white at .26,
   * about 2.3:1) so the edge clears 3:1 against every surface it sits on,
   * as `fieldEdge` does for a composer (#6912; .341 is the floor, on `held`).
   */
  controlEdge: "rgba(255, 255, 255, 0.36)",
  /**
   * The ring of an empty check or radio, and a composer's edge while a file
   * is held over it or Ask's is typed in.
   */
  controlMark: "rgba(255, 255, 255, 0.46)",

  /**
   * On the drawn house before the app: what a field, and what a quiet button,
   * stand on. The picture moves behind them, so each is a floor of its own
   * with `controlEdge` round it, where everywhere else a control is one light
   * fill with no outline.
   */
  onHouseField: "rgba(20, 19, 23, 0.78)",
  onHouseButton: "rgba(11, 10, 13, 0.28)",

  /** The well in the phone's bar that the line to ask or find sits in. */
  barWell: "rgba(9, 8, 11, 0.42)",

  /** The fill of a composer. */
  fillField: "rgba(255, 255, 255, 0.04)",
  /**
   * The one fill of every control that isn't the main action (#8315): a
   * quiet button, a picker's pill, a search box, a text field, a switch's
   * track, a chip, on the phone and the web (web's text fields since Paul,
   * 2026-12-22: "Round and filled on both"). No outline at rest; a focus or
   * an error draws its edge.
   * Paul, 2026-12-19: four shapes of button and dropdown on one screen, "none
   * of which match". Revolut Business's Team screen draws every control as
   * one grey pill, which this follows.
   */
  fillControl: "rgba(255, 255, 255, 0.09)",
  /**
   * No colour: the edge a control keeps, clear, so a focus or an error
   * draws one without moving its words, and a `plain` button's fill (#8315).
   */
  clear: "rgba(0, 0, 0, 0)",
  /** A control of `fillControl` under the pointer, on web. */
  fillControlHover: "rgba(255, 255, 255, 0.12)",
  /** A control of `fillControl` while pressed or open. */
  fillControlPressed: "rgba(255, 255, 255, 0.15)",
  /**
   * The held segment of a switch, laid over its `fillControl` track
   * (#8315): a clear step lighter than the track on every surface, as iOS's
   * and Android's segmented controls draw the chosen one. `held` alone is
   * the track's own grey there and can't be seen.
   */
  fillThumb: "rgba(255, 255, 255, 0.14)",
  /** A row or a control under the pointer. */
  fillHover: "rgba(255, 255, 255, 0.05)",
  /** A pressed or open control, and a neutral tile behind a symbol. */
  fillActive: "rgba(255, 255, 255, 0.1)",
  /**
   * The small round on a face's corner that names a notice's kind (R10Bell's
   * `.kb2`): solid, so the face under it never shows through.
   */
  faceBadge: "#34323b",

  text: "#f5f5f5",
  /** Meta lines, section titles, quiet labels. */
  textMuted: "rgba(255, 255, 255, 0.66)",
  /** The same over a photo's dark foot (`coverShade`), which is never as dark. */
  textOnPhoto: "rgba(255, 255, 255, 0.78)",
  /** Placeholders, counts, timestamps. */
  textFaint: "rgba(255, 255, 255, 0.52)",
  /** Something that cannot be used: a day the date picker won't take, a disabled label. */
  textOff: "rgba(255, 255, 255, 0.34)",

  /** Status, as a symbol's colour: done, waiting, a problem. */
  ok: "#7fdc97",
  warn: "#f2c063",
  bad: "#ff9c9c",
  okWash: "rgba(75, 194, 98, 0.14)",
  warnWash: "rgba(242, 192, 99, 0.1)",
  warnEdge: "rgba(242, 192, 99, 0.34)",
  /**
   * A small round button that holds an answer: yes, if needed, no (#9181).
   * Stronger than the washes, which fill something wider: at 32 across a wash
   * reads as the button at rest.
   */
  okHeld: "rgba(75, 194, 98, 0.24)",
  warnHeld: "rgba(242, 192, 99, 0.2)",
  plainHeld: "rgba(255, 255, 255, 0.2)",
  badEdge: "rgba(255, 156, 156, 0.34)",

  /** The one main action on a screen, and the unread count. */
  mainButton: "#f5f5f5",
  onMainButton: "#0b0a0d",
  /** The main button under the pointer, and held down. */
  mainButtonHover: "#e6e6e9",
  mainButtonPressed: "#d3d3d8",
  /**
   * A filled button that can't be pressed yet. The boards draw it as the
   * button at 38%; it is a solid here so the button's focus ring stays
   * whole, and a step lighter than that 38% so its words still clear 4.5:1,
   * because a button whose work is in flight is still read.
   */
  mainButtonOff: "#7c7b80",
  /**
   * The desktop frame's own window buttons (minimize, maximize, close on
   * Windows and Linux): `textMuted` over `ground`, written as a solid
   * because the system draws them and is handed one colour, not a layer.
   * `tokens.spec.ts` holds it to that blend.
   */
  windowButton: "#acacad",
  /**
   * The box drawn over a page to black out a name or an ID before it is
   * uploaded to Backwork: the black that is burned in
   * (`packages/redact/src/flatten-page.ts`), so what is drawn is what the
   * file gets.
   */
  redaction: "#000000",
  /** A danger button under the pointer and held down, and the words on it. */
  badHover: "#ff8a8a",
  badPressed: "#f47c7c",
  onBad: "#0b0a0d",

  /** Frapp's own gold, only where Frapp speaks as itself. */
  houseGold: "#e7c86b",
  /**
   * Its edge round what Frapp says (#9151): a private answer in a channel and
   * the field Frapp's team writes in, and, stronger, round what it offers to
   * make and is waiting on a yes for.
   */
  houseGoldLine: "rgba(231, 200, 107, 0.34)",
  houseGoldEdge: "rgba(231, 200, 107, 0.55)",
  /** Behind a source's number in an answer. */
  houseGoldWash: "rgba(231, 200, 107, 0.16)",

  /**
   * A lit window: the moved-in tile, and your face over your devices. Warm
   * light: the glass and its edge.
   */
  houseLit: "#2a241d",
  houseLitEdge: "rgba(255, 226, 180, 0.28)",

  /** The keyboard focus ring. */
  focus: "rgba(255, 255, 255, 0.7)",
} as const;

export type ColorToken = keyof typeof color;

/**
 * The chapter's colour, by role. These are the defaults: Frapp's house gold
 * run through the accent engine (`@repo/chapter-theme`, pinned by
 * `tokens.spec.ts`), which is what a chapter with no colour of its own gets.
 * A chapter's own palette replaces them at runtime, by the same role names
 * (`chapterAccentVars` on web; `useAccent()` on the phone).
 *
 * The chapter's colour marks only what is selected, on, or a link, plus the
 * chapter's mark (Paul, 2026-11-27 and 11-28).
 */
export const accent = {
  /** A solid fill: the chapter's mark, today's date, a switch that is on. */
  primary: "#ddb844",
  /** `primary` under the pointer. */
  hover: "#d2ad37",
  /** A focus ring in the chapter's colour. */
  ring: "#796938",
  /** The tint behind something selected. */
  subtleBg: "#342b11",
  /** The edge of something selected. */
  border: "#5f522c",
  /** Selected, on, and links, as text or a symbol. */
  text: "#e7c86b",
  /** Text and symbols on `primary`. */
  onPrimary: "#292109",
} as const;

export type AccentRole = keyof typeof accent;

/**
 * The colour an event takes from its type: a fixed set of eight a chapter
 * picks from (Paul, 2026-11-28). Each clears 4.5:1 as text on `pane` and
 * `raised` (`tokens.spec.ts`). The keys are stored with an event type
 * (`event_types.color_key`, #6449) and are part of the API's contract, which
 * lists them from `EVENT_TYPE_COLOR_KEYS` in `@repo/validation`;
 * `event-type-color-keys.spec.ts` beside this file holds the two lists
 * together. Add a key in both, never rename one.
 */
export const eventTypeColor = {
  amber: "#f2c063",
  coral: "#ff8a7a",
  sky: "#6cb8ff",
  pink: "#f58fc0",
  sand: "#d9b99b",
  lime: "#c6e36b",
  teal: "#4fd1c5",
  green: "#7fdc97",
} as const;

export type EventTypeColor = keyof typeof eventTypeColor;

/**
 * The tints behind a person's initials when they have no photo: a fill and
 * the colour of the letters on it. Picked by a stable hash of the person, so
 * the same person is the same colour everywhere.
 */
export const faceTint = [
  { fill: "#3a2a22", text: "#f2994a" },
  { fill: "#3a2330", text: "#f47fa4" },
  { fill: "#1e3526", text: "#7fdc97" },
  { fill: "#1c3340", text: "#5cc8f0" },
  { fill: "#2f2a44", text: "#b9a6ff" },
  { fill: "#3a3320", text: "#e9c46a" },
] as const;

/* -------------------------------------------------------------------------- */
/* Glass and the wash                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Glass, for chrome only: the sidebar, bars and headers. Anything
 * that is read sits on a solid pane (Paul, 2026-11-28). Only the Glass
 * primitive draws with these.
 *
 * The same recipe the phone has measured since 2026-11-05: a dark fill thin
 * enough to show colour through, a blur under it, a 1px light edge and a
 * sheen fading down from the top. Where nothing can blur (Android until
 * #3545 measures it) the fill is near solid, so a label never sits on raw
 * content; under Reduce Transparency the phone draws an opaque `float`
 * surface instead.
 */
export const glass = {
  fill: "rgba(21, 20, 25, 0.56)",
  fillSolid: "rgba(21, 20, 25, 0.92)",
  /**
   * The tint handed to the system's own glass where a phone has it (iOS 26):
   * half the fill, because that material brings its own dimming.
   */
  fillSystem: "rgba(21, 20, 25, 0.28)",
  edge: "rgba(255, 255, 255, 0.1)",
  /** Backdrop blur radius, in px. */
  blur: 26,
  /** White at the top of the sheen, fading to nothing by `sheenStop`. */
  sheen: "rgba(255, 255, 255, 0.07)",
  /**
   * The same sheen as a colour and an opacity, for a renderer that takes a
   * gradient stop's two apart (the phone's). `tokens.spec.ts` holds them to
   * `sheen`.
   */
  sheenTint: "#ffffff",
  sheenOpacity: 0.07,
  sheenStop: 0.46,
  /** Blur under a dialog's or a sheet's scrim, in px. */
  scrimBlur: 6,
} as const;

/**
 * Frapp's colour wash: the field of colour at the top of the window, behind
 * the glass chrome. A base gradient with three soft blobs over it, fading out
 * downwards. Only the Wash primitive draws it.
 */
export const wash = {
  /** The base gradient's stops, left to right at `angle` degrees. */
  base: ["#3a2f52", "#5a3b3b", "#2d4a55"],
  /** Where the middle stop sits, 0 to 1. */
  baseMiddle: 0.58,
  angle: 120,
  /** The blobs, left, middle, right. */
  blobs: [
    { color: "#4b3b86", opacity: 0.9 },
    { color: "#8f4e3d", opacity: 0.5 },
    { color: "#23636e", opacity: 0.7 },
  ],
  /**
   * The phone draws two of the blobs, as its board does (R10Phones): the
   * left and the right, by their place in `blobs`, at the board's opacity,
   * each a radial fade with its centre and reach in shares of the wash's box.
   */
  blobsPhone: [
    { blob: 0, opacity: 0.9, cx: "14%", cy: "2%", r: "62%" },
    { blob: 2, opacity: 0.6, cx: "94%", cy: "21%", r: "52%" },
  ],
  /** How far each blob is blurred, in px. */
  blobBlur: 64,
  /** How tall the wash is before it has faded out, in a window and on a phone. */
  height: 520,
  heightPhone: 420,
} as const;

/* -------------------------------------------------------------------------- */
/* Space and size                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The spacing scale, for padding, margins and gaps. A closed set: a step that
 * is not here does not exist (`fr:p-3` is 12; `fr:p-9` is not a class, and
 * `space[9]` is a type error). Keyed like Tailwind's scale, four px to the
 * step, so the name and the number read the same on both apps.
 */
export const space = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  3.5: 14,
  4: 16,
  4.5: 18,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
} as const;

export type SpaceStep = keyof typeof space;

/**
 * Sizes that have a job: the window's layout, and the heights and widths the
 * components share. In px on web, points on the phone.
 */
export const size = {
  /** The space between the window's edge and anything in it. */
  windowInset: 12,
  /** The space between two panes. */
  paneGap: 12,
  /** A pane's own inset: its header and its content start here. */
  panePad: 28,
  /**
   * A side pane's own inset (#6769): a conversation's members, its thread, a
   * member, a form beside a page. At 364 wide its rows need the room, so its
   * header and its content start here instead of at `panePad`.
   */
  sidePanePad: 16,
  /** A pane's header, and the compact one over a file or a thread. */
  paneHeader: 68,
  paneHeaderCompact: 56,
  /** An album's cover, across the top of its pane and under its header (web). */
  albumCover: 400,
  /**
   * The least a pane header's title is given, about six letters: the
   * controls fold, and at a phone's width go behind one "...", before the
   * title goes below it (#6763).
   */
  paneTitleFloor: 96,
  /** The web sidebar. */
  sidebar: 268,
  /**
   * The web sidebar folded to symbols, in a window too narrow for it
   * (R15Shell, "Narrower still"): a control and the sidebar's own inset.
   */
  sidebarRail: 56,
  /**
   * The window widths the web shell folds at (R15Shell). Under the first a
   * third column goes, and what opened beside takes the middle; under the
   * second the sidebar folds to its rail. The running shell reads them in
   * code; the frame drawn before it runs reads them as breakpoints
   * (`fr:max-narrow:`, `fr:max-rail:`).
   */
  windowNarrow: 1040,
  windowRail: 720,
  /**
   * The desktop app's strip over the web app: tall enough for Windows'
   * caption buttons and macOS's traffic lights (`apps/desktop`).
   */
  titleStrip: 30,
  /**
   * A count on a sidebar row, and the smaller one on a channel; also the
   * round a notification's kind wears on a face's corner, its 2px ring
   * inside (R10Bell's `.kb2`, #6672).
   */
  count: 22,
  countSmall: 20,
  /**
   * A dot: the one that says a channel or the bell has something new, and an
   * event type's colour leading a chip or a row.
   */
  dot: 8,
  /**
   * A recording's live dot by its clock, and a step still to come under it
   * (#7947): a dot, read at a timer's size.
   */
  liveDot: 12,
  /**
   * The square on Stop: a recording's words (Paul, 2026-12-14), and a question
   * Frapp Intelligence is answering.
   */
  stopMark: 12,
  /**
   * Who is typing (the typing row): each of its three dots. The pill they
   * pulse in is a chip's height.
   */
  typingDot: 5,
  /**
   * The notifications panel under the bell: its width, and the tallest it
   * grows before its list scrolls (R10Bell).
   */
  notifications: 400,
  notificationsTall: 560,
  /**
   * The search dialog: its width, and the tallest its results grow before
   * they scroll (R10Find).
   */
  search: 640,
  searchList: 456,
  /**
   * Frapp Intelligence's reading column (R11Start, R11Answer): the thread,
   * the start view and the field under it, centred in the pane. In a pane
   * narrower than it, it is the pane's width.
   */
  askColumn: 620,
  /**
   * The name column of a request card's facts (R11Card: Where, Invited),
   * so each fact's value starts at one line down the card.
   */
  askFactLabel: 96,
  /** The narrowest a pane beside chat gets. */
  paneNarrow: 576,
  /**
   * The widest a chat bubble grows on web, in the Bubbles density
   * (36rem), so a long message on a wide window still reads as a bubble, not a
   * slab.
   */
  bubble: 576,
  /**
   * The Settings window: the widest and tallest it grows, standing in the
   * middle of a bigger screen, and its list of pages. The page beside the
   * list has no width of its own: it fills what the window gives it, its
   * groups side by side from `container.twoUp` (#9424).
   */
  settingsWindow: 1600,
  settingsWindowTall: 1000,
  settingsList: 296,
  /**
   * Claude's page there, once it is one scene (`string-lights`): the shortest
   * and tallest the night grows, each app's tile, the least room a tile keeps
   * at its side, and what is said between them.
   */
  lightsNight: 440,
  lightsNightTall: 760,
  lightsTile: 100,
  lightsSide: 210,
  lightsTalk: 560,
  /** What a council shares with its school, a page of its own in the middle. */
  schoolPage: 1120,
  /**
   * A number typed in a row (`NumberField`, #7573): wide enough for five
   * digits at the label size, right-aligned, beside its unit.
   */
  numberField: 72,
  /**
   * How far along someone is, at the end of their row (Study hours, #8758):
   * the bar, then "12.5 of 15 hours" right-aligned, so the bars and the
   * figures of a list each line up.
   */
  progressBar: 96,
  progressFigure: 116,

  /**
   * The phone's one left edge (Paul, 2026-12-03, #6706): the screen's
   * gutter, and where every heading, label, hint and the border of every
   * group, field, button and bar starts. Nothing outside a box starts
   * anywhere else.
   */
  screenInset: 14,
  /**
   * The phone's floating action bar, and the least it and the bar sit
   * above the foot of the screen where there is no home indicator to clear.
   */
  floatingBar: 62,
  floatingBarFoot: 22,
  /**
   * A place in the phone's bar: the lens its glyph and label sit on, the
   * row's height (`barPlaces`) less the `space[2]` under it.
   */
  tab: 54,
  /**
   * The phone's one bar (`@repo/ui`'s `bar`): the row that holds the line
   * and the screen's own button, the row of places under it, and a control
   * in the first of them.
   */
  barRow: 56,
  barPlaces: 62,
  barControl: 46,
  /** The picture beside a phone page's name. */
  pagePicture: 104,
  /** Progress drawn in parts: how thick each part is. */
  stepDashHeight: 4,
  /** The chapter's mark at the top of its page on the phone. */
  markLarge: 56,
  /** The widest a few words standing alone get (the desktop's offline page). */
  aloneWidth: 320,

  /** A sidebar row, and a row in the channel list (the dense one). */
  navRow: 40,
  navRowDense: 32,
  /** A list row (a title and one meta line), its compact form, and the phone's. */
  row: 52,
  rowCompact: 44,
  rowLarge: 60,
  /** A row in a menu. */
  menuRow: 36,

  /**
   * The three heights a control comes in. Controls side by side share one
   * (#6706): a switch's outer height is one of these, as a button's or a
   * field's is, so the three line up.
   */
  control: 36,
  controlSmall: 32,
  controlLarge: 44,
  /**
   * Where the text, or the symbol before it, starts inside a box: a field,
   * a search box, a picker, and a row in a group. One value on both apps
   * (#6706), so what is typed in one field sits under what is typed in the
   * field above it, and under a row's title.
   */
  controlInset: 14,
  /** The composer. */
  composer: 48,
  /**
   * The words over the house, on the screens before the app: how wide they
   * get on a wide phone or a tablet, and one box of an emailed code there.
   */
  startWords: 480,
  /** The same, in the column beside the house on a computer. */
  startColumn: 352,
  codeBox: 56,
  /** A chip. */
  chip: 26,
  /** The smallest thing a finger is asked to hit. */
  touch: 44,

  /**
   * A symbol, small (in a chip, a menu's caret) and large (a tab), on both
   * apps (#6685). `icon` is also a menu row's and a field's glyph, and the
   * round button that removes a chip or a file is one symbol big, its ✕ the
   * small one.
   */
  icon: 20,
  iconSmall: 16,
  /** In the corner of a face: a caption's letters. */
  iconBadge: 11,
  iconLarge: 24,
  /** Back's chevron: it stands beside a page's name, which is heavy. */
  iconBack: 28,

  /** A face (a person's or a thing's picture), from a stack to a message. */
  /** In a reply's quote, before the name (#8205): the photo or tint, no letters. */
  faceTiny: 16,
  faceSmall: 24,
  face: 28,
  faceMedium: 36,
  faceLarge: 40,
  /** Whose name card it is, before their name (`packages/ui/src/name-card`). */
  faceCard: 76,
  /**
   * A person in a row of them, and the room each has: atop the phone's Chat,
   * and with their office under their name (`packages/ui/src/person`).
   */
  faceStrip: 56,
  stripPerson: 72,
  person: 88,
  /** A fact's label, beside its value, and on a small phone (`packages/ui/src/fact`). */
  factLabel: 108,
  factLabelSmall: 84,
  /** The chapter's mark in the sidebar. */
  mark: 30,

  /** A menu, a popover, and a hover word at its widest. */
  menu: 236,
  /**
   * The widest a picker at the end of a phone's row gets where what it
   * names is a long role, so the row's own words keep half the row.
   */
  rowPicker: 160,
  /** The least a phone row keeps for its value beside a long name. */
  rowValue: 88,
  /**
   * The least a row gives a line that is read whole before its buttons are
   * pressed: with less, the buttons go under it.
   */
  rowReads: 176,
  popover: 340,
  /** The calendar on the wall, beside its days on web. */
  wall: 288,
  /**
   * A member's card, opened from their name (Paul, 2026-12-17: "a giant
   * version of the popup menus"): wider than a popover so a title chip and
   * the next role sit on one line.
   */
  memberCard: 380,
  hoverWord: 280,
  /** The arrow under a hover word, pointing at what it names: its width; it is half as tall. */
  hoverWordArrow: 8,
  /** A dialog that asks a short question, and one that holds a small form. */
  dialog: 420,
  dialogWide: 580,
  /** The names up for a vote, and the one being shown beside them. */
  dialogSplit: 760,
  /**
   * A form with the whole page it makes drawn beside it (a school address and
   * what the school sees), which reads as it will there.
   */
  dialogPreview: 1120,
  /** A toast. */
  toast: 440,
  /**
   * A text area before it grows, and the most a one-row field grows to
   * (about four lines) before it scrolls: Ask's, a pane's. The chat
   * composer grows to its own `composerAnatomy.fieldMax` (#7627).
   */
  fieldArea: 96,
  /** The most a box of picked chips grows to: three lines of a finger's. */
  fieldChips: 122,
  /** A message written over the house: two lines, before it grows. */
  fieldMessage: 68,
  /** The picture on the card a link is sent as. */
  linkPicture: 72,
  /** The list beside a conversation: Messages' direct conversations (R6DMs). */
  listPane: 340,
  /**
   * A stage column on Recruitment's board at its narrowest (R14Board): six
   * stages share the pane's width and the board scrolls sideways below it.
   */
  boardColumn: 168,
  /**
   * The one pane beside a conversation: its members or a thread (R6Chat,
   * R6Thread), what the 1440 window leaves a 760 conversation.
   */
  sidePane: 364,
  /** A photo in a message, one of a row (R6Chat). */
  photo: 132,
  /** A message's only photo, at its longest edge. */
  photoAlone: 320,
  /**
   * A web photo viewer's whole-height zone at each side that steps to the
   * previous or next photo (#8280), as Google Photos' are: the photo sits
   * between the two.
   */
  viewerSide: 120,
  /**
   * A sign-up code's QR beside Recruitment's Sign-ups (R14Signups): big
   * enough for a phone across a table to read.
   */
  qrCode: 264,
  /** The same on a phone, and on a narrow one, over who signed up today. */
  qrCodePhone: 230,
  qrCodeSmall: 190,
  /**
   * An empty place's picture (`EmptyPlace`, #9088), as wide as it draws where
   * there is room: on a web page, on a phone's screen, and in one row of a
   * list on each. Its height is `ART_HEIGHT` / `ART_WIDTH` of that.
   */
  emptyArt: 300,
  emptyArtPhone: 264,
  emptyArtRow: 104,
  emptyArtRowPhone: 84,
  /** The least its words keep beside it in a row: one long word. */
  emptyLine: 80,
  /** The tallest a picker's list grows before it scrolls: eight rows. */
  pickerList: 288,
  /** The button around a status symbol. */
  statusButton: 28,
  /** A vote's answers at the end of its row, so every row's line up. */
  answerColumn: 176,
  /** A time or a short label before what it is of. */
  timeColumn: 72,
  /**
   * An event's ticket (`packages/ui/src/ticket`): how tall one is at least, its
   * stub, the strip it tears along, whose half is the bite out of each edge,
   * and the thing drawn in its corner. `Next` is the one coming up, which is
   * bigger, and `Tall` holds a title of two lines over its picture; `Small` is
   * one in a sidebar, with no picture.
   */
  ticket: 88,
  ticketSmall: 56,
  ticketNext: 148,
  ticketNextTall: 176,
  ticketStub: 76,
  ticketStubSmall: 52,
  ticketStubNext: 96,
  ticketTear: 16,
  ticketTearSmall: 12,
  ticketTearNext: 20,
  ticketPicture: 78,
  ticketPictureNext: 98,
  /** A meeting's ticket (`packages/ui/src/day-ticket`), its date on the stub. */
  ticketDay: 72,
  /** One saying three things, each on a line of its own. */
  ticketDayTall: 136,
  ticketDayStub: 68,
  /** The column a list of them keeps to on a wide page. */
  ticketColumn: 680,
  /**
   * An opened ticket (`packages/ui/src/event-ticket`): its colored end down to
   * the line it tears along, the thing drawn there, and what its name leaves
   * clear for it, alone or beside a menu.
   */
  ticketEnd: 84,
  ticketEndPicture: 92,
  ticketEndPictureRoom: 112,
  ticketEndPictureMenuRoom: 128,
  /**
   * A task's card (`packages/ui/src/task-card`): how tall one is at least, the
   * end that says whose it is, and the button on its other end. `Small` is one
   * in a sidebar.
   */
  taskCard: 68,
  taskCardSmall: 48,
  taskStub: 56,
  taskStubSmall: 36,
  taskTake: 76,
  /** A class's card (`packages/ui/src/class-card`), and one in a row of them. */
  classCard: 104,
  classCardWide: 148,
  /** What a file is, before its name (`packages/ui/src/file-tile`). */
  fileTile: 36,
  fileTileTall: 44,
  /**
   * The light behind Frapp's crest (`packages/ui/src/crest`): beside a line of
   * words, and behind the large one over the greeting.
   */
  crestGlow: 48,
  crestGlowLarge: 150,
  /** One of the four statuses you pick from (the phone's Status). */
  statusChoice: 92,
  /**
   * A tile on the phone's Chapter tab: a square one with its picture, a wide
   * one, a wide one with only words, and a square one with nothing in it yet,
   * whose picture is a scene.
   */
  tile: 156,
  tileWide: 128,
  tileShort: 74,
  tileEmpty: 172,
  /**
   * The Directory's columns on a wide list (Paul picked columns, 12-17):
   * the office, the pledge class, and the graduation year. The name takes
   * what's left. Alumni have the year, their city, company and email (#8922).
   */
  officeColumn: 208,
  classColumn: 144,
  yearColumn: 96,
  cityColumn: 120,
  companyColumn: 160,
  emailColumn: 208,
  /**
   * The bounty board (#9507): the narrowest a pinned notice gets before the
   * next one wraps under it, the wax seal its points are pressed in, and the
   * nail it hangs from.
   */
  questNotice: 160,
  questSeal: 52,
  questNail: 12,
} as const;

export type SizeToken = keyof typeof size;

/**
 * An emoji drawn in running text, in em: a share of the text's own size, so
 * one rule draws it at its text's size in a message, a title or a chip
 * (#6735). Noto's images sit a little larger than the letters, as Slack's
 * and Discord's do.
 */
export const emoji = {
  inText: 1.25,
} as const;

/**
 * Corner radii. Panes are 20, groups 14; `full` is a pill or a circle. A
 * button, a picker and a one-line field are pills; what stretches past one
 * line (a text area, a code's box) takes the control corner, 12.
 */
export const radius = {
  pane: 20,
  group: 14,
  control: 12,
  /** A tile behind a symbol, a thumbnail, the chapter's mark. */
  tile: 10,
  chip: 8,
  /** An event in a month cell, a small swatch. */
  mark: 6,
  /** A thin bar: a meter, a scroll thumb, an event's colour stripe. */
  bar: 3,
  /**
   * A hover word: a small printed label, not a control, so it keeps a tight
   * corner in every set (Paul, 2026-12-14). Not in `shapeSets`.
   */
  hoverWord: 4,
  /** The phone's bar, at two rows and grown open; one row is round. */
  drop: 34,
  /**
   * A chat bubble, in the Bubbles density. Not in a member's
   * corners-and-spacing set: Bubbles is a pick of its own.
   */
  bubble: 18,
  /** A bubble's corner on the speaker's side, toward its neighbour in a stack. */
  bubbleTucked: 6,
  /**
   * A button (worded or a symbol), a picker, a segmented control, and a bar
   * of buttons floating over a message: fully round, like the glass they sit
   * on (Paul, 2026-12-14, #7947: "all the buttons need to be rounded like
   * the glass"), on the phone and the web. Paul squared them on 2026-12-10
   * (#7573) and gave each member a corner set on 2026-12-04 (#6720); both
   * are replaced, and corners no longer change with a member's pick.
   */
  button: 9999,
  /**
   * A one-line field: a text field, a search field and a door drawn as one
   * (the phone's ask line). Round as `button` is, so a picker and the field
   * beside it match (#7947). A field of several lines keeps `control`.
   */
  field: 9999,
  /**
   * A one-line field that grows a line at a time (a To, as its chips wrap):
   * half its one line, so it opens as the pill the field beside it is and
   * keeps that corner as it grows, as the composer does.
   */
  fieldGrows: size.controlLarge / 2,
  /**
   * The composer, and Ask's one-row box: a field that grows with its words.
   * Half the one-line box as drawn (the composer's 48 inside, plus a 1px
   * edge top and bottom), so one line is the same pill a search field is,
   * but the corner stops there as the box grows: a long draft is a rounded
   * rectangle whose words keep one line's inset, not a stretched capsule
   * (#7560). Where the edge is a hairline (the phone), the box is a touch
   * under 50 and the corner is drawn at half its height.
   */
  composer: size.composer / 2 + 1,
  /**
   * Send, and any round button flush in the composer's corner: concentric
   * with the box it sits in (#7599). Read through `sendRadius`, so a set
   * that changes `composer` changes this with it. A circle on Soft (19 on a
   * 32 or 36 button: web's CSS draws a corner over half the side as half).
   */
  send: sendRadius(size.composer / 2 + 1),
  full: 9999,
} as const;

/**
 * A button flush in a rounded box's corner, concentric with it (#7599):
 * the box's corner less the box's inset around the button (`space[1.5]`,
 * web's `py-1.5 pr-1.5` and the phone's padding), never under 4.
 */
export function sendRadius(composer: number): number {
  return Math.max(4, composer - space[1.5]);
}

export type RadiusToken = keyof typeof radius;

/**
 * Widths a part of a page measures itself against (a CSS container query on
 * web), not the window: what a pane draws differently once it has the room.
 * Web only; the phone has one column.
 */
export const container = {
  /**
   * A page puts its parts side by side from this wide: Settings' groups, a
   * meeting's minutes (`frapp/ui/two-columns.tsx`). Two columns of about 370
   * hold a row's title and its value without truncating either.
   */
  twoUp: 760,
  /**
   * A chat bubble takes at most 75% of its row from this wide, and 85% in a
   * narrower one, so a narrow pane's bubble doesn't wrap after a few words.
   */
  bubbleWide: 640,
  /**
   * A form's row that holds a list of values (an event's Who) puts them under
   * its name below this: a phone's window, where the name beside them left
   * each one four letters.
   */
  propertyFold: 300,
  /**
   * A Find a time card puts a time's three answers under it below this: a
   * conversation squeezed between the list and an open pane, where beside
   * them the day was cut to a word a line.
   */
  answersFold: 240,
  /** Backwork's classes go three across from this wide, two below it. */
  threeUp: 400,
  /** A ticket: a long name fits on one line from here. */
  ticketWide: 560,
  /** A ticket too narrow for its picture beside its words, or a wide stub. */
  ticketNarrow: 300,
  /**
   * A ticket this thin has the small stub, as one sent in a conversation has
   * in a phone's window: beside the wide one "checked" was cut in two.
   */
  ticketThin: 220,
  /**
   * A wall calendar's band under this says its month in a card's type:
   * "September" and Today ran into the arrows.
   */
  wallNarrow: 312,
  /**
   * Photos puts four covers to a line and an album six photos from this wide,
   * and the phone's two and three in a narrower pane.
   */
  photosWide: 560,
  /**
   * Chapters as tiles go four to a line from here, and six from `twoUp`; a
   * narrower pane keeps the phone's three.
   */
  tilesWide: 560,
  /** A season's card has its name at its left from here, and on top below it. */
  seasonWide: 640,
} as const;

/**
 * Density, a member's own setting (#7947): how much room there is around
 * panes, rows and the screen's edge. Three sets, each a step tighter than
 * the last: Soft (shown as Comfortable) is the tokens above as they are, the
 * look every board is drawn in and what a member has until they pick
 * another. The pick is kept on the member's account (`user_settings.shape`,
 * served by `GET` and `PATCH /v1/settings`), so it follows them to every
 * device. The stored names are the ones the corner sets had, so a member's
 * pick carries over by position.
 *
 * It began as corners and spacing (#6720; Paul, 2026-12-04). Paul,
 * 2026-12-14: "what I wanted out of that was people to be able to customize
 * the density, not the shape of things" (#7947). Corners are now the same
 * for everyone: what you press or type into is round, cards keep their
 * corner.
 *
 * Nothing here is a token: no component reads a set. Web and the desktop app
 * write the member's set over the stylesheet's variables; the phone's theme
 * reads it when the app starts.
 */
export type ShapeSetName = "soft" | "balanced" | "crisp";

export type ShapeSet = {
  readonly size: {
    readonly [
      K in "windowInset" | "paneGap" | "panePad" | "screenInset"
    ]: number;
  };
};

export const shapeSets: Readonly<Record<ShapeSetName, ShapeSet>> = {
  soft: {
    size: {
      windowInset: size.windowInset,
      paneGap: size.paneGap,
      panePad: size.panePad,
      screenInset: size.screenInset,
    },
  },
  balanced: {
    size: {
      windowInset: 8,
      paneGap: 8,
      panePad: 24,
      screenInset: 12,
    },
  },
  crisp: {
    size: {
      windowInset: 6,
      paneGap: 6,
      panePad: 20,
      screenInset: 10,
    },
  },
};

/** The sets in the order they are listed, the softest first. */
export const SHAPE_SET_ORDER: readonly ShapeSetName[] = [
  "soft",
  "balanced",
  "crisp",
];

/** What a member has until they pick: the tokens as they are. */
export const DEFAULT_SHAPE: ShapeSetName = "soft";

/**
 * The sizes a set changes, by token name. Web turns these into
 * its stylesheet's variables; the phone's theme spreads them over the
 * tokens.
 */
export function shapeOverrides(set: ShapeSetName): ShapeSet {
  return shapeSets[set];
}

/**
 * A set's name as a device kept it or the API sent it, read back. Anything
 * that isn't one of the sets is the default: nothing kept yet, a name from
 * a newer build, or what the preview's switch kept before the pick moved to
 * the account.
 */
export function parseShape(raw: unknown): ShapeSetName {
  return SHAPE_SET_ORDER.includes(raw as ShapeSetName)
    ? (raw as ShapeSetName)
    : DEFAULT_SHAPE;
}

/* -------------------------------------------------------------------------- */
/* Type                                                                        */
/* -------------------------------------------------------------------------- */

/** The weights Figtree is used at. Display titles are light. */
export const fontWeight = {
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

export type FontWeightToken = keyof typeof fontWeight;

/** The family, for CSS. The phone names one face per weight instead. */
export const fontFamily = "Figtree";

/**
 * Figtree's own line as a share of its size: its ascender (0.95) and its
 * descender (0.25), with no gap between lines. A role's line height is
 * taller, and where a platform does not centre words in that taller line
 * itself (an iPhone's text field), the difference is what puts them back
 * (`entryText` and `useEntryPad` in the phone's theme).
 */
export const fontFaceLine = 1.2;

/**
 * Code in a message: the system's own monospace, which every platform has,
 * so nothing extra loads for it.
 */
export const monoFontFamily =
  'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/**
 * The same, as the phone names it: React Native takes one family, never a
 * CSS stack, so each platform's own monospace is named here.
 */
export const monoFontFace = { ios: "Menlo", other: "monospace" } as const;

/**
 * A type role: a size, its line height, the weight it is set in by default,
 * and its tracking in em. A component names a role, and changes only the
 * weight where the same line has two states (an unread row is bold).
 */
export type TypeRole = {
  size: number;
  lineHeight: number;
  weight: FontWeightToken;
  /** Letter spacing in em; 0 when the role sets none. */
  tracking: number;
};

export const type = {
  /** A recording's running clock, the one figure its screen is for (R7Phones 6, #7282). */
  timer: { size: 56, lineHeight: 64, weight: "light", tracking: -0.03 },
  /** The one name a page is showing a whole room: the bid vote's stage on web. */
  displayStage: { size: 56, lineHeight: 64, weight: "light", tracking: -0.03 },
  /** The name at the top of a phone page, on the ground (#9141). */
  pageName: { size: 32, lineHeight: 36, weight: "bold", tracking: -0.04 },
  /** The largest figure or name inside a page. */
  displayLarge: { size: 32, lineHeight: 40, weight: "light", tracking: -0.025 },
  /** A pane's title on web. */
  display: { size: 28, lineHeight: 36, weight: "light", tracking: -0.02 },
  /** The title of a phone form opened with a close button, and of a panel dialog (R4's access and link dialogs). */
  displaySmall: { size: 24, lineHeight: 30, weight: "light", tracking: -0.015 },
  /** The lead row of a page (what is on now, what is next), and a dialog's title. */
  heading: { size: 22, lineHeight: 28, weight: "semibold", tracking: -0.01 },
  /** The hour on a ticket's stub, and on the stub of the one coming up. */
  hour: { size: 24, lineHeight: 26, weight: "bold", tracking: -0.045 },
  hourLarge: { size: 36, lineHeight: 40, weight: "bold", tracking: -0.045 },
  /** The date on a meeting's stub. */
  date: { size: 28, lineHeight: 30, weight: "bold", tracking: -0.035 },
  /** What Frapp Intelligence says: a page to read, not a line in a chat. */
  answer: { size: 17, lineHeight: 26, weight: "regular", tracking: 0 },
  /** A file's or a card's name, a figure. */
  title: { size: 17, lineHeight: 24, weight: "semibold", tracking: 0 },
  /** A row's title on the phone. */
  bodyLarge: { size: 16, lineHeight: 22, weight: "regular", tracking: 0 },
  /** What is read: a message, a description, a row's title on web. */
  body: { size: 15, lineHeight: 22, weight: "regular", tracking: 0 },
  /** A button, a section's title, a menu row, a value. */
  label: { size: 14, lineHeight: 20, weight: "regular", tracking: 0 },
  /** A row's meta line. */
  meta: { size: 13, lineHeight: 19, weight: "regular", tracking: 0 },
  /** A count, a timestamp, a group's label. */
  small: { size: 12, lineHeight: 17, weight: "regular", tracking: 0 },
  /** A tab's label. */
  caption: { size: 11, lineHeight: 14, weight: "semibold", tracking: 0 },
} as const satisfies Record<string, TypeRole>;

export type TypeRoleName = keyof typeof type;

/**
 * The chat composer's anatomy (#7626), once for web and the phone: how big
 * each part is, how far apart, what type the words are set in, and which
 * glyph each control draws. Web's stylesheet
 * gets its `--spacing-composer-*` variables from here (`frapp-css.ts`) and
 * `./phone` re-exports it, so the two composers can't size or
 * colour a part differently. What shows when is the composer model
 * (`@repo/chat-core/composer-model`).
 *
 * Web's one-line box is `height` inside its edge: the plus and Send, each
 * `control` square, sit `inset` from the edge (36 + 2 × 6 = 48), so they
 * are flush in its corners and Send's corner is concentric with it
 * (`radius.send`, #7599). The phone's box is its bar (#9140), in the bar's
 * sizes; a phone's Send is the bar's main button. A line of words is
 * centred in a control's height by `fieldPad` above and below it.
 */
/** How many lines the composer's field grows to before it scrolls (#7627). */
const COMPOSER_MAX_LINES = 6;

export const composerAnatomy = {
  /** The box with one line in it, inside its edge. */
  height: size.composer,
  /** Between the box's edge and the plus or Send. */
  inset: space[1.5],
  /** Where the words start when no plus comes before them. */
  fieldStart: space[5],
  /** Between the plus, the field, web's emoji button and Send. */
  gap: space[2.5],
  /** The plus and Send, square. */
  control: size.control,
  /**
   * The type role the words are set in: a point over a message's, as the
   * old composer's (#7627; Paul, 2026-12-10, "feels smaller than the old one").
   */
  field: "bodyLarge",
  /** Above and below a line of words, so it sits centred in a control's height. */
  fieldPad: (size.control - type.bodyLarge.lineHeight) / 2,
  /** How many lines the field grows to before it scrolls (#7627, the old composer's six). */
  maxLines: COMPOSER_MAX_LINES,
  /** The most the field grows to: six lines and the pad above and below them. */
  fieldMax:
    COMPOSER_MAX_LINES * type.bodyLarge.lineHeight +
    (size.control - type.bodyLarge.lineHeight),
  /** Between the words row and the tool row under it, while the box is two rows (#7627). */
  rowGap: space[1],
  /**
   * Web's box puts its tools under the words while it is narrower than this
   * (#8151): in one row the plus, emoji, Send later and Send leave the words
   * about 200 less than the box. A box this narrow is a phone-width window's,
   * a thread's pane, or a conversation squeezed beside one.
   */
  stackBelow: 480,
  /**
   * The phone's, while it listens: the square on Stop, and the space that
   * keeps Stop apart from Send (Paul, 2026-12-14: "they look like they touch").
   */
  stopMark: size.stopMark,
  stopApart: space[2],
  /** Between the lines over the box. */
  lines: space[2],
  /**
   * A GIF waiting in the box, whole and at its own shape: the tallest and the
   * widest it stands, and the least either side is, so it can still be
   * pressed (`waitingGifSize`).
   */
  gif: { height: 96, width: 240, least: space[12] },
  /**
   * How a card or a GIF lands in the box: up from `from` past `past` to rest,
   * each step this share of the signature beat (`useLanding`).
   */
  landing: { from: 0.9, past: 1.03, step: 0.29 },
  /**
   * The ring over a waiting photo that fills with what has gone up, across,
   * and its line: grey photo, filling ring, then the photo at full
   * brightness once it is in.
   */
  uploadRing: space[7],
  uploadRingLine: 2.5,
  /** The ring's sliver before the first bytes go, so it reads as started. */
  uploadRingLeast: 0.04,
  /**
   * The phone's: from the last message to the composer's first part. The
   * composer owns it (the conversation's list leaves no foot of its own).
   * Web's panes set the space around their composer themselves.
   */
  above: space[2.5],
  /** The glyph each control draws, by its semantic name (the phone's `Symbol` names). */
  glyph: {
    plus: "plus",
    send: "send",
    save: "check",
    /** The phone's dictation (#7628): start it, stop it, keep the words. */
    mic: "mic",
    stop: "close",
    /** Taking something back off the composer: a reply, an edit, a staged file. */
    remove: "close",
  },
} as const satisfies Record<string, unknown> & {
  field: TypeRoleName;
};

/**
 * Where the line into a reply's quote runs (#8205); how the quote is drawn is
 * its look's (`packages/ui/src/reply-quote`).
 */
export const replyAnatomy = {
  /** The quote's line, as tall as an `icon` so the face sits centred in it. */
  line: size.icon,
  /** From the quote's line to the row it sits over. */
  below: space[0.5],
  /** The line's stroke. */
  stroke: 2,
  /** Between the line's end and the quote's face. */
  reach: space[1],
  /** Compact's run from the words' edge, where the line drops, to the quote. */
  run: space[4],
} as const;

/**
 * Where a reply's line sits (`replyAnatomy`), from `from`, the x its upright
 * drops from (the centre of the face, or the words' edge in Compact), to
 * `to`, the x the quote starts at, both measured from the row's content.
 * The upright runs from the quote's middle down to the row under it.
 */
export function replyElbow(from: number, to: number) {
  const left = from - replyAnatomy.stroke / 2;
  return {
    left,
    top: replyAnatomy.line / 2,
    width: to - replyAnatomy.reach - left,
    height: replyAnatomy.line / 2 + replyAnatomy.below,
  };
}

/* -------------------------------------------------------------------------- */
/* Elevation, layers, opacity                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Shadows. A pane has none: it floats by the gap around it, its line and its
 * luminance. A layer above the page casts one, as the boards draw it, and so
 * does a slip of paper lying on it (`paper`): a soft, dark, downward shadow,
 * never a glow. What gives off light instead: a lit window (`roomGlow`, #6559)
 * and Frapp Intelligence, round where it is asked and what it offers (#9151).
 */
export type Shadow = {
  /** Downward offset and blur radius, then the shadow's colour. */
  y: number;
  blur: number;
  color: string;
};

export const shadow = {
  /** A slip of paper lying on the page: a note. */
  paper: { y: 4, blur: 10, color: "rgba(0, 0, 0, 0.3)" },
  /** A small bar over content: the actions over a hovered message. */
  bar: { y: 8, blur: 24, color: "rgba(0, 0, 0, 0.45)" },
  /** A menu, a popover, a bubble beside its control, a toast. */
  float: { y: 18, blur: 50, color: "rgba(0, 0, 0, 0.55)" },
  /** A dialog. */
  dialog: { y: 30, blur: 90, color: "rgba(0, 0, 0, 0.6)" },
  /** A card waiting in the composer's box, lifted off it (#8187). */
  cardWaiting: { y: 14, blur: 34, color: "rgba(0, 0, 0, 0.55)" },
  /**
   * Not a shadow but light: the glow a lit window throws round it (#6559).
   */
  roomGlow: { y: 0, blur: 16, color: "rgba(255, 196, 120, 0.16)" },
  /** Frapp's gold, round the field it is asked in and its answer in a channel. */
  askGlow: { y: 0, blur: 32, color: "rgba(231, 200, 107, 0.13)" },
  /** And round what it offers to make. */
  offerGlow: { y: 0, blur: 26, color: "rgba(231, 200, 107, 0.2)" },
} as const satisfies Record<string, Shadow>;

export type ShadowToken = keyof typeof shadow;

/**
 * Lift: how a layer that floats reads apart from what is under it. The rule
 * is one step lighter than what it sits on (Paul, 2026-12-18):
 *
 * - `onDim`: a sheet or a dialog, over the dim.
 * - `onPage`: a menu, a popover, a bubble beside its control, a toast, over
 *   the live page.
 *
 * Each is a fill, an edge and the shadow it casts. A lifted layer also catches light along its top
 * edge: `liftShine`, a 1px line inside it (Paul, 2026-12-17: the Send in
 * chat sheet's "surface color and pop"). Every floating layer reads these
 * (the overlay kit, and web's Find and a file's toolbar, which float on
 * their own), so nothing that floats is painted by hand, and a change here
 * is one line for both apps. A shadow alone (a held row, a colour thumb) gets
 * no shine.
 */
export const lift = {
  onDim: { fill: color.raised, edge: color.lineStrong, shadow: "dialog" },
  onPage: { fill: color.float, edge: color.lineStrong, shadow: "float" },
} as const satisfies Record<
  string,
  { fill: string; edge: string; shadow: ShadowToken }
>;

export type LiftLevel = keyof typeof lift;

/** The light along a lifted layer's top edge. */
export const liftShine = "rgba(255, 255, 255, 0.09)";

/**
 * The dark that goes with the words over the house, on the screens before the
 * app, while they move. The picture has one of its own, which comes after them.
 * `over` is how far up over the words it starts, and `into` how far down in them
 * it is all there, in points; `line` and `words` are how much of the picture it
 * takes at the words' own line, and under them.
 */
export const startShade = {
  over: 26,
  into: 10,
  line: 0.72,
  words: 0.86,
} as const;

/**
 * The ground laid over an album's cover, so its name reads on any photo, a
 * white one too: how dark it is, from the shade's top (0) to its foot (1).
 * `tile` is an album on Photos; `poster` the cover an album opens with, gone
 * into the page at its foot; `header` what stays behind the header on web,
 * twice its height, while the cover slides up under it.
 */
export const coverShade = {
  tile: [
    { at: 0.4, dark: 0 },
    { at: 0.76, dark: 0.62 },
    { at: 1, dark: 0.86 },
  ],
  poster: [
    { at: 0.4, dark: 0 },
    { at: 0.7, dark: 0.64 },
    { at: 1, dark: 1 },
  ],
  header: [
    { at: 0, dark: 0.8 },
    { at: 0.35, dark: 0.76 },
    { at: 1, dark: 0 },
  ],
} as const;

/** Stacking order, bottom to top. */
export const layer = {
  /** Behind everything in the window: the wash. */
  wash: -1,
  /** Something stuck to the top of a scrolling pane. */
  sticky: 10,
  /** Floating chrome: the sidebar, the phone's bar, an action bar. */
  chrome: 20,
  /** A menu or a popover. */
  float: 40,
  /** The dim under a dialog or a sheet. */
  scrim: 50,
  dialog: 60,
  toast: 70,
  /** The house you just walked through, over the app while that opens. */
  house: 80,
} as const;

export type LayerToken = keyof typeof layer;

export const opacity = {
  /** Where a layer that fades in starts from. */
  hidden: 0,
  /**
   * The field over an emailed code's boxes: too faint to see, and still there
   * to iOS, which takes no press or paste for anything under 0.01 (0.01 itself
   * is rounded under it).
   */
  unseen: 0.02,
  /**
   * Drawn in full: what a control hidden at rest comes back to under the
   * pointer or on focus (a sortable row's "...", #7283).
   */
  shown: 1,
  /** A main action that cannot be pressed yet, and anything else disabled. */
  disabled: 0.38,
  /**
   * Someone who is away: their face's fill and photo, never its letters
   * (#6680).
   */
  away: 0.55,
  /** The thing drawn on a card whose time has passed. */
  over: 0.7,
  /**
   * A link or a symbol under a finger: the phone's answer to a press where
   * there is no fill to change.
   */
  pressed: 0.6,
  /**
   * A chat bubble whose message is still on its way, in the Bubbles density:
   * the bubble dims, not its words' colour. Also search results kept on screen
   * while the next answer is on its way (Find your chapter, #3436).
   */
  inFlight: 0.6,
  /**
   * While an album's new cover is dragged into place: its name, still there to
   * see how the two sit together, and the photos under it.
   */
  framedName: 0.45,
  framedRest: 0.28,
} as const;

export type OpacityToken = keyof typeof opacity;

/* -------------------------------------------------------------------------- */
/* Motion                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The four motion classes, and nothing outside them. Durations in ms; a
 * curve is a cubic bezier's four numbers, which CSS and Reanimated both take.
 * The chapter house's lights (`HOUSE_TIMING` in `@repo/validation`, #8609)
 * are its own signature moment, and nothing else reads them.
 *
 * - `micro`: a press, a hover, a tick.
 * - `standard`: something opening, closing or moving in place.
 * - `context`: the screen changing under you: a pane, a sheet, a page.
 * - `signature`: the few moments that are meant to be felt (joining).
 *   Once per flow, and never on something done every day.
 *
 * Someone who asks their device for less motion gets a cut or a fade instead;
 * that is the component's job, with these numbers.
 */
export type Curve = readonly [number, number, number, number];

export const motion = {
  micro: { duration: 120, curve: "out" },
  standard: { duration: 220, curve: "out" },
  context: { duration: 360, curve: "settle" },
  signature: { duration: 900, curve: "settle" },
} as const;

export type MotionClass = keyof typeof motion;

export const curve = {
  /** Quick out of the gate, easing in to rest. */
  out: [0.2, 0.8, 0.2, 1],
  /** A longer, softer landing. */
  settle: [0.16, 1, 0.3, 1],
  /**
   * Overshoots a little and comes back: a sheet rising, a menu growing from
   * its control (Paul, 2026-12-18: "the springy rise"). Only the overlay kit
   * reads it, and Reduce Motion fades instead.
   */
  pop: [0.34, 1.36, 0.64, 1],
} as const satisfies Record<string, Curve>;

export type CurveToken = keyof typeof curve;

/**
 * How the missing piece of an empty place's picture arrives (`EmptyPlace`,
 * #9088): over the signature beat on the `pop` curve. Each picture does it
 * once while the app is open, then it is a still picture.
 */
export const emptyPiece = {
  /** How far above its place it starts, in px on web, points on the phone. */
  rise: space[6],
  /** How much of its size it starts at. */
  from: 0.7,
  /** How long after the screen opens it starts, in ms. */
  wait: 250,
} as const;

/**
 * Waits that are not motion: how long something stays, or how long the app
 * holds off before it acts. In ms, one value for both apps (#6685).
 */
export const timing = {
  /** A toast's life, unless it is one that lasts. */
  toast: 5000,
  /** One whose Undo is the way back from a real loss (deleted minutes). */
  toastLong: 15_000,
  /**
   * Web: how long after an Undo is offered that Ctrl+Z (⌘Z) still runs it,
   * whether or not its toast still shows (Paul, 2026-12-15).
   */
  undoKey: 60_000,
  /** Web: how long the pointer rests on a control before its word shows. */
  hoverWordDelay: 400,
  /** Web: inside this long after one word closed, the next shows at once. */
  hoverWordSkip: 200,
  /**
   * The phone: how long a press waits for the keyboard's last change. On a
   * simulator the change was heard up to 11 ms after the press (#9105); this
   * leaves a busy phone room, and is too short to notice.
   */
  keyboardSettle: 50,
  /**
   * The phone: with the field focused, how long the panel in the keyboard's
   * place waits to hear one is coming before it takes it that none is (a
   * hardware keyboard), and how long it gives one that said so to rest.
   */
  panelAwaitsKeyboard: 500,
  panelKeyboardRests: 1500,
  /** The phone: how long a word stays up after the tap that asked for it. */
  hoverWordShown: 2400,
  /** The phone: the same, for a word with a second line to read. */
  hoverWordDetailShown: 4000,
  /**
   * The phone: how long a chat's sizes rest (the keyboard or a sheet has
   * closed) before one that all fits is brought back to its start (#9180).
   */
  chatFitsAgain: 100,
  /**
   * The phone: how long after a screen-wide swipe lifts a press is still the
   * swipe's, when no next touch says otherwise (`packages/ui/src/swipe-claim`).
   */
  swipeKept: 1000,
  /** How long a face's photo may take before its letters stand in for it. */
  photoSlow: 300,
  /**
   * A photo's fade over its blur: long enough to read as the blur sharpening,
   * short enough that one from the phone's own cache simply appears.
   */
  photoFade: 150,
  /** How long typing rests before a search goes out. */
  searchDebounce: 200,
  /** How long a search may take before the page says it isn't working. */
  searchSlow: 6000,
  /** The longest wait before a piece of an open file is asked for again. */
  filePieceRetry: 15_000,
  /** The web: how long Frapp may take to open before its frame says so. */
  startSlow: 10_000,
  /**
   * The web: how long the app is hidden, or on screen with nobody touching
   * it, before its member counts as away and it may load a new version.
   */
  awayHidden: 60_000,
  awayStill: 600_000,
  /** The web: the least time between two looks for a new version. */
  newVersionLook: 900_000,
  /**
   * The web: how often it asks whether its member is away. A hidden page's
   * timers run about once a minute, so no oftener.
   */
  awayTick: 60_000,
  /** The web: how long what a page notes as it goes tells of the next load. */
  reloadNoteLasts: 60_000,
  /** The web: how far a page's own start may read after the last one went. */
  pageHandover: 1_000,
  /**
   * The phone: how long a photo pick still holds its place in the message
   * box, and Send with it, once its screen has gone (#8182).
   */
  pickHeldAfterLeaving: 60_000,
  /**
   * The iPhone: how long after opening the library or the camera it covers the
   * message box. Long enough for one slow to come up, and under the time a
   * member takes to pick: of 60 picks over 90 days, the quickest had answered
   * 1.6 s after the press and 19 in 20 took over 2 s (PostHog, 2027-01-01).
   */
  pickerCoversBox: 2_000,
  /** Android: how long after the picker closes a cancel has been answered. */
  pickerAnswers: 250,
  /**
   * How long a council's check-in code stays good for someone who scanned it
   * and went to sign in: a little short of the server's ten minutes (#8909).
   */
  scanKept: 480_000,
  /** How long a Copy button's check stands in for its symbol once copied. */
  copiedShown: 2000,
  /**
   * Joining on the phone (#6560): how long Notifications waits for the
   * phone to say whether it can ask, before it asks anyway, so a slow read
   * never strands a joiner on a blank step.
   */
  pushAskWait: 4000,
  /**
   * The phone: how long the launch logo waits for the house to be drawn. After
   * it a still picture stands in, so signing in never waits on a slow phone.
   */
  houseLaunchWait: 1500,
  /**
   * The screens before the app. How long a step that has just come up takes no
   * tap: the second half of a double tap was meant for the step before it.
   */
  stepTakesTaps: 350,
  /**
   * Connecting an app: how long the browser gets to leave for it before the
   * page takes it that this tab stays.
   */
  tabStays: 4000,
  /** Signed in: the longest the door waits to hear whether there is an app to open. */
  chapterKnown: 2000,
  /**
   * The web: how far into going through the door its light is on you. The app
   * opens behind it then, since drawing the app holds the house still a moment.
   */
  doorLit: 480,
  /**
   * The web: the longest someone just hung on the wall waits for what came of
   * it to be told. It is how long their frame and the bunting take to settle.
   */
  joinTold: 1000,
  /**
   * The web: how long the app has to have had nothing loading before the house
   * over it lifts.
   */
  houseLifts: 120,
  /** The longest the house stays for the app, however long the app takes. */
  houseStays: 4000,
  /**
   * The web: the longest a room waits for the street to be drawn, when Apple or
   * Google has just sent someone back to be walked in from there.
   */
  streetDrawn: 2500,
  /** The web: how long after leaving for Apple or Google a return is walked in. */
  providerReturns: 600_000,
  /**
   * Starting a chapter: how long its name is up on the wall before its
   * school's pennant and its plaque follow, and its color is asked.
   */
  chapterHangs: 520,
  /**
   * Starting a chapter: how far apart what it now has is ticked off, so three
   * answers landing at once still read as three things.
   */
  setUpBeat: 430,
  /**
   * The most a founder waits for a read once the chapter exists: nothing after
   * it needs the read, and the way back is held.
   */
  setUpLongest: 8000,
  /**
   * Connecting an AI app: how far apart the lights over the chapter's door
   * come on while it is being connected.
   */
  doorLightBeat: 110,
  /** Connecting an AI app: how long it may take before the page says so. */
  connectSlow: 3000,
  /** How long "Copied" is read before the app opens. */
  copiedThenIn: 900,
  /**
   * The phone: how long the last step's field stays, out of sight, after a
   * step with nothing to type in has asked it to let go of the keyboard.
   */
  fieldRelay: 400,
  /**
   * The phone: the longest the house waits for the keyboard a step opens, to
   * move once and not twice. A phone with keys of its own never opens one.
   */
  keyboardComes: 1000,
  /**
   * The phone: how long the keyboard takes to come to rest, before what it
   * moved is measured.
   */
  keyboardRests: 450,
  /**
   * The screens before the app: how long the dark that goes with the words
   * (`startShade`) stays once they are still. The house comes after them, later
   * on a slow phone, and until it is there they would be read on it.
   */
  startShadeHolds: 600,
  /**
   * The longest the app waits for the house's door to open onto it, for a
   * member signing back in. The walk takes under a second: this is for a phone
   * slow to start drawing it, where half that long cut it off before its first
   * picture and the app came over a shut door.
   */
  doorOpens: 3000,
  /** One turn of the small ring on a row whose file is going up (#7974). */
  spin: 900,
  /**
   * The phone: how long a sheet opening and the keyboard closing under it
   * take to come to rest, before what it stands over is measured (#5479,
   * #6990).
   */
  sheetSettle: 400,
  /**
   * The phone: how long an iPhone's time wheels rest before the time is
   * saved. They report every time they pass, and a save per tick would race
   * (quiet hours, 3F2 #7444; today's page waits the same).
   */
  wheelRest: 700,
  /**
   * Web: how long a file's width or zoom rests before a page already drawn
   * is drawn again at the new size (3C7, #7299). Until then it is stretched
   * to its new room, so dragging the window's edge doesn't redraw every
   * page at every pixel.
   */
  pageRedrawRest: 150,
  /**
   * Web: between one photo's download and the next when a message's photos
   * download together (#7567). A browser takes a burst from one click as a
   * pop-up storm and keeps only the first.
   */
  downloadGap: 250,
  /**
   * Web: how long the pointer rests on a Settings row before that page's
   * reads start (#7605). Long enough that a sweep across the list starts
   * nothing, short enough that the reads are on their way before a click.
   */
  warmRest: 120,
  /**
   * Web: how long fetching the next page's code ahead may wait for the app
   * to go idle (#9423).
   */
  pageWarmIdle: 2_000,
  /**
   * How long the pointer rests on a web photo viewer before its bar, side
   * arrows and thumbnails fade, leaving the photo (#8280). Any movement or
   * key brings them back.
   */
  viewerControlsRest: 2000,
} as const;

export type TimingToken = keyof typeof timing;

/**
 * Where a floating layer (a menu, a popover, a hover word) sits against what
 * opened it, in px (#6685).
 */
export const float = {
  /** The gap between a menu, a popover or a hover word and its trigger. */
  offset: 6,
  /** The gap between a submenu and the row that opened it. */
  submenuOffset: 8,
  /** The least room a menu or a popover keeps from the window's edge. */
  edge: 12,
  /** The same for a hover word, which is small enough to sit closer. */
  hoverWordEdge: 8,
} as const;

export type FloatToken = keyof typeof float;

/**
 * How far a press travels before a gesture counts. `swipe`: sideways, before
 * a press on a photo viewer steps to the next photo rather than being a tap
 * (iOS Photos and Google Photos step the same way). `drag`: any way, before
 * a mouse's press on a row that can be moved picks it up rather than being
 * a click (web's channel rail, #7833 follow-up). `dismiss`: up or down,
 * before letting go of a photo on the phone closes its viewer, with a tick
 * at the point (#8280, as iOS Photos and WhatsApp close theirs); `fling` is
 * the speed, in points a second, that closes it from short of that.
 */
export const gesture = {
  swipe: 48,
  drag: 4,
  dismiss: 100,
  fling: 1000,
} as const;

/**
 * How far a photo zooms in a viewer (#8280), on both apps: `max` is the
 * closest a pinch, a wheel or a key goes, in times its fitted size; `step` is
 * where a click on web or a double-tap on the phone goes from fitted (web
 * goes further when the photo's own pixels are larger, to show it at full
 * size); `key` is what one press of + or − multiplies it by; `wheel` is how
 * much one pixel of a trackpad pinch (a wheel with Ctrl) changes it.
 */
export const zoom = {
  max: 4,
  step: 2.5,
  key: 1.5,
  wheel: 0.01,
} as const;

/**
 * Who is typing's three dots, pulsing in turn while anyone types (the typing
 * row, under the last message on web and the phone alike; Paul's pick,
 * 2026-12-18). Opacity and a small rise only; under reduced motion the dots
 * hold still at `still`. A dot is `size.typingDot`, in a pill of
 * `size.chip`.
 */
export const typingDots = {
  /** One loop of all three dots, in ms. */
  loop: 1200,
  /** How far behind the dot before it each dot starts, in ms. */
  stagger: 150,
  /** How far a dot rises at its brightest, in px on web, points on the phone. */
  rise: 2,
  /** A dot's opacity at rest in the loop, and at its brightest. */
  dim: 0.35,
  bright: 1,
  /** Every dot's opacity while motion is reduced. */
  still: 0.7,
} as const;

/**
 * Frapp's own light while it thinks (Paul, 2026-12-26: it should feel like an
 * AI agent): the glow behind its crest breathes. It holds still under reduced
 * motion.
 */
export const crestBreath = {
  /** One breath, out and back, in ms. */
  loop: 1800,
  /** How dim and how small it is between breaths. */
  dim: 0.35,
  small: 0.8,
} as const;

/**
 * The gold light at the foot of a conversation with Frapp Intelligence, rising
 * from under where it is asked: brightest before the first question, and while
 * it thinks. The numbers are shares of the page's width and height.
 */
export const askLight = {
  /** Half its width and height, and how far down the page its middle is. */
  across: 1.3,
  up: 0.46,
  middle: 1.08,
  /** Where it has faded out, along its own reach. */
  gone: 0.72,
  /** How strong it is at its middle, by what the conversation is doing. */
  strength: { start: 0.34, thinking: 0.3, rest: 0.15 },
} as const;
export type AskLight = keyof typeof askLight.strength;

/* -------------------------------------------------------------------------- */
/* What the browser or the system draws                                       */
/* -------------------------------------------------------------------------- */

/**
 * The scroll bar, which the browser and the operating system draw unless told
 * otherwise (Paul, 2026-12-03, #6721: the new look showed the system's wide,
 * light bars with arrow buttons). A thin neutral thumb on a clear track, shown
 * while the pointer is over the region that scrolls and hidden at rest, as
 * macOS, Slack and Linear draw it. Never the chapter's colour: a scroll bar is
 * chrome that should blend in, not something selected.
 *
 * Web writes it once for every region, in `frapp.css`'s base layer
 * (`frapp-css.ts`); the phone sets `indicatorOnPhone` on the new tree's shared
 * scrolling surfaces (`Screen`, `Menu` and `Picker`), and a screen that scrolls
 * its own list sets it too.
 */
export const scrollbar = {
  /** The gutter a bar takes on web: the thumb sits `inset` clear inside it. */
  width: 10,
  /** Clear space around the thumb, so the visible bar is `width - 2 × inset`. */
  inset: 2,
  /**
   * The thumb while its region is under the pointer or holds the focus; a
   * composer that grows with its words shows it only under the pointer.
   */
  thumb: "rgba(255, 255, 255, 0.18)",
  /** The thumb itself under the pointer, or dragged. */
  thumbHover: "rgba(255, 255, 255, 0.32)",
  /**
   * The iPhone's own scroll indicator (`indicatorStyle`). Its default is a
   * black bar, drawn for a light page; the new look is dark only.
   */
  indicatorOnPhone: "white",
} as const;

/* -------------------------------------------------------------------------- */
/* Everything, as one value                                                    */
/* -------------------------------------------------------------------------- */

export const tokens = {
  color,
  accent,
  eventTypeColor,
  faceTint,
  glass,
  wash,
  space,
  size,
  radius,
  container,
  fontFamily,
  monoFontFamily,
  fontWeight,
  type,
  shadow,
  layer,
  opacity,
  motion,
  curve,
  timing,
  float,
  scrollbar,
  typingDots,
  crestBreath,
  askLight,
  emptyPiece,
} as const;

export type Tokens = typeof tokens;
