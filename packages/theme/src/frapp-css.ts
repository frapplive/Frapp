import {
  accent,
  askLight,
  color,
  composerAnatomy,
  container,
  crestBreath,
  curve,
  emoji,
  eventTypeColor,
  faceTint,
  fontFamily,
  fontWeight,
  glass,
  layer,
  lift,
  liftShine,
  monoFontFamily,
  motion,
  opacity,
  radius,
  replyAnatomy,
  scrollbar,
  shadow,
  type Shadow,
  size,
  type SizeToken,
  space,
  timing,
  type,
  wash,
} from "./tokens";
import { CARDS, dot, paper, person, ticket } from "./paper";

/**
 * `frapp.css`, written from `tokens.ts` (UI cutover Stage 1, #6444).
 *
 * The new tree's stylesheet for web and the desktop frame is a Tailwind 4
 * `@theme` block: each token becomes a theme variable, and Tailwind makes the
 * utilities from them. This module is the only place that says which token
 * becomes which variable, so a value has one spelling and the two can't
 * drift: `tokens.spec.ts` fails when the committed `frapp.css` is not exactly
 * what this returns. After changing a token, run
 * `npm run tokens:write -w packages/theme`.
 *
 * The block opens with `--*: initial`, which drops every default Tailwind
 * ships. Only what is listed here exists, so a class that names anything else
 * is not a class, and lint says so (`spec/ui/cutover.md` § The fence).
 *
 * After the theme comes one `@layer base` block (`renderFrappBase`, #6721):
 * what the browser or the system would draw on its own (scroll bars,
 * selection, the caret, focus, autofill, native spinners), drawn from the
 * same tokens so no screen styles its own.
 */

/** `lineStrong` → `line-strong`; `1.5` → `1_5`, which Tailwind reads as `1.5`. */
export function tokenName(key: string | number): string {
  return String(key)
    .replace(/\./g, "_")
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

const px = (value: number): string => (value === 0 ? "0px" : `${value}px`);

const rem = (value: number): string =>
  value === 0 ? "0rem" : `${value / 16}rem`;

/**
 * Text-bearing size and height tokens emitted in `rem` so controls, rows,
 * chips, pane headers, initial/count boxes, and growing-field line caps scale
 * with the browser's default text size alongside the type roles, while
 * side-by-side controls keep one height per size (#6706).
 */
const REM_SIZES: ReadonlySet<SizeToken> = new Set([
  "control",
  "controlSmall",
  "controlLarge",
  "chip",
  "row",
  "rowCompact",
  "rowLarge",
  "navRow",
  "navRowDense",
  "menuRow",
  "paneHeader",
  "paneHeaderCompact",
  "faceSmall",
  "face",
  "faceMedium",
  "faceLarge",
  "faceCard",
  "ticketStub",
  "ticketStubSmall",
  "ticketStubNext",
  "ticketDayStub",
  "fileTile",
  "fileTileTall",
  "faceStrip",
  "mark",
  "markWide",
  "count",
  "countSmall",
  "fieldArea",
  "fieldAreaTall",
  "fieldMessage",
]);

/**
 * The custom properties a chapter's own palette is written under at runtime
 * (`chapterAccentVars` in `@repo/chapter-theme/accent-vars`). The theme reads
 * each one and falls back to the house default, so a surface with no chapter
 * resolved yet still has a complete, consistent palette.
 */
export function accentRuntimeVar(role: string): string {
  return `--accent-${tokenName(role)}`;
}

/**
 * A chapter's color as CSS. Read where it is worn, never through a variable
 * of the root's, which holds the house gold whatever the chapter's is.
 */
export const chapterColor = (role: keyof typeof accent): string =>
  `var(${accentRuntimeVar(role)}, ${accent[role]})`;

/** A shadow as CSS. */
function shadowCss(value: Shadow): string {
  return `0 ${px(value.y)} ${px(value.blur)} ${value.color}`;
}

type Line = readonly [name: string, value: string];

function section(title: string, lines: readonly Line[]): string {
  const body = lines.map(([name, value]) => `  ${name}: ${value};`).join("\n");
  return `  /* ${title} */\n${body}`;
}

/** Every theme variable, in the order the file lists them. */
export function frappThemeVars(): readonly (readonly [
  string,
  readonly Line[],
])[] {
  return [
    [
      "Colour",
      Object.entries(color).map(
        ([key, value]) => [`--color-${tokenName(key)}`, value] as const,
      ),
    ],
    [
      "The chapter's colour: its own palette at runtime, the house default otherwise",
      (Object.keys(accent) as (keyof typeof accent)[]).map(
        (key) =>
          [`--color-accent-${tokenName(key)}`, chapterColor(key)] as const,
      ),
    ],
    [
      "Event types",
      Object.entries(eventTypeColor).map(
        ([key, value]) => [`--color-event-${tokenName(key)}`, value] as const,
      ),
    ],
    [
      "Paper: the tickets cut from each event type's color, and a person's card from theirs",
      [
        ...Object.entries(paper).map(
          ([key, value]) => [`--color-paper-${tokenName(key)}`, value] as const,
        ),
        ...CARDS.map(
          (key) =>
            [
              `--background-image-paper-${key}`,
              `linear-gradient(180deg, ${paper[key]}, ${paper[`${key}End`]})`,
            ] as const,
        ),
        ...Object.entries(dot).map(
          ([key, value]) => [`--color-dot-${key}`, value] as const,
        ),
        ...Object.entries(ticket).flatMap(([key, { stub, near, far }]) => [
          [`--color-ticket-stub-${key}`, stub] as const,
          [`--color-ticket-${key}`, near] as const,
          [
            `--background-image-paper-ticket-${key}`,
            `linear-gradient(90deg, ${near}, ${far})`,
          ] as const,
        ]),
        ...Object.entries(person).map(
          ([key, { near, far }]) =>
            [
              `--background-image-paper-person-${key}`,
              `linear-gradient(90deg, ${near}, ${far})`,
            ] as const,
        ),
      ],
    ],
    [
      "Faces without a photo",
      faceTint.flatMap((tint, index) => [
        [`--color-face-${index + 1}`, tint.fill] as const,
        [`--color-on-face-${index + 1}`, tint.text] as const,
      ]),
    ],
    [
      "Lift: a floating layer, one step lighter than what it sits on",
      Object.entries(lift).flatMap(([key, level]) => [
        [`--color-lift-${tokenName(key)}`, level.fill] as const,
        [`--color-lift-${tokenName(key)}-edge`, level.edge] as const,
      ]),
    ],
    [
      "Glass, for chrome only",
      [
        ["--color-chrome-glass", glass.fill],
        ["--color-chrome-glass-solid", glass.fillSolid],
        ["--color-chrome-glass-edge", glass.edge],
        ["--blur-chrome-glass", px(glass.blur)],
        ["--blur-scrim", px(glass.scrimBlur)],
        [
          "--background-image-chrome-glass-sheen",
          `linear-gradient(180deg, ${glass.sheen}, rgba(255, 255, 255, 0) ${glass.sheenStop * 100}%)`,
        ],
      ],
    ],
    [
      "The wash",
      [
        [
          "--background-image-wash",
          `linear-gradient(${wash.angle}deg, ${wash.base[0]}, ${wash.base[1]} ${wash.baseMiddle * 100}%, ${wash.base[2]})`,
        ],
        ...wash.blobs.flatMap((blob, index) => [
          [`--color-wash-${index + 1}`, blob.color] as const,
          [`--opacity-wash-${index + 1}`, String(blob.opacity)] as const,
        ]),
        ["--blur-wash", px(wash.blobBlur)],
        ["--spacing-wash", px(wash.height)],
      ],
    ],
    [
      "Frapp Intelligence's light",
      Object.entries(askLight.strength).map(
        ([key, strength]) =>
          [
            `--background-image-ask-light-${key}`,
            `radial-gradient(${askLight.across * 100}% ${askLight.up * 100}% at 50% ${askLight.middle * 100}%, color-mix(in srgb, ${color.houseGold} ${strength * 100}%, transparent), transparent ${askLight.gone * 100}%)`,
          ] as const,
      ),
    ],
    [
      "Space: the closed scale",
      Object.entries(space)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(
          ([key, value]) => [`--spacing-${tokenName(key)}`, px(value)] as const,
        ),
    ],
    [
      "Sizes with a job",
      [
        ...Object.entries(size).map(
          ([key, value]) =>
            [
              `--spacing-${tokenName(key)}`,
              REM_SIZES.has(key as SizeToken) ? rem(value) : px(value),
            ] as const,
        ),
        ["--spacing-emoji", `${emoji.inText}em`] as const,
      ],
    ],
    [
      // The room the window leaves a menu or a popover, as Radix measures it
      // on the float's own wrapper (2026-12-17: a long finder opened past
      // the window's top). Read where the float wears the class, so inline.
      "The room a float has: read on the float itself",
      [
        [
          "--spacing-float-room",
          "var(--radix-popper-available-height)",
        ] as const,
        // Across, for a float as wide as a card (a member's, 380), so a
        // narrow window narrows it rather than cutting it off.
        [
          "--spacing-float-room-across",
          "var(--radix-popper-available-width)",
        ] as const,
        // Across the window, for a dialog: the shell's own inset each side.
        [
          "--spacing-window-room-across",
          `calc(100vw - ${px(size.windowInset * 2)})`,
        ] as const,
      ],
    ],
    [
      "The composer's anatomy (#7626): the phone reads the same values",
      (
        [
          "inset",
          "fieldStart",
          "gap",
          "fieldPad",
          "fieldMax",
          "rowGap",
          "lines",
          "quoteX",
          "quoteY",
          "uploadTile",
          "uploadGap",
          "uploadRing",
        ] as const
      ).map(
        (key) =>
          [
            `--spacing-composer-${tokenName(key)}`,
            key === "fieldMax"
              ? rem(composerAnatomy[key])
              : px(composerAnatomy[key]),
          ] as const,
      ),
    ],
    [
      "A reply's quote (#8205): the phone reads the same values",
      (["gap", "line", "below", "reach", "bubbleX", "bubbleY"] as const).map(
        (key) =>
          [`--spacing-reply-${tokenName(key)}`, px(replyAnatomy[key])] as const,
      ),
    ],
    [
      // `fr:max-rail:` and `fr:max-narrow:`, for what is drawn before any
      // code runs; the running shell reads the same widths (`useWindowForm`).
      "The window widths the shell folds at",
      [
        ["--breakpoint-rail", px(size.windowRail)] as const,
        ["--breakpoint-narrow", px(size.windowNarrow)] as const,
      ],
    ],
    [
      "Radius",
      Object.entries(radius).map(
        ([key, value]) => [`--radius-${tokenName(key)}`, px(value)] as const,
      ),
    ],
    [
      "Container widths",
      Object.entries(container).map(
        ([key, value]) => [`--container-${tokenName(key)}`, px(value)] as const,
      ),
    ],
    [
      "Type",
      [
        [
          "--font-sans",
          `var(--font-figtree, "${fontFamily}"), system-ui, -apple-system, sans-serif`,
        ] as const,
        ["--font-mono", monoFontFamily] as const,
        ...Object.entries(fontWeight).map(
          ([key, value]) =>
            [`--font-weight-${tokenName(key)}`, String(value)] as const,
        ),
        ...Object.entries(type).flatMap(([key, role]) => {
          const name = `--text-${tokenName(key)}`;
          return [
            [name, rem(role.size)] as const,
            [`${name}--line-height`, rem(role.lineHeight)] as const,
            [`${name}--font-weight`, String(fontWeight[role.weight])] as const,
            [`${name}--letter-spacing`, `${role.tracking}em`] as const,
          ];
        }),
      ],
    ],
    [
      "Shadows: what a layer over the page casts, and a slip of paper on it",
      Object.entries(shadow)
        .map(
          ([key, value]) =>
            [`--shadow-${tokenName(key)}`, shadowCss(value)] as const,
        )
        .concat(
          // A lifted layer's shadow: its light along the top edge, then the
          // shadow its level casts.
          Object.entries(lift).map(
            ([key, level]) =>
              [
                `--shadow-lift-${tokenName(key)}`,
                `inset 0 1px 0 ${liftShine}, ${shadowCss(shadow[level.shadow])}`,
              ] as const,
          ),
        )
        .concat([
          // A filled field's own fill, laid inside it. Autofill clips the
          // field's background to its words, so while it lasts the fill is
          // drawn by this instead (`renderFrappBase`).
          [
            "--shadow-field-autofill",
            `inset 0 0 0 100vmax ${color.fillControl}`,
          ] as const,
        ]),
    ],
    [
      "Layers",
      Object.entries(layer).map(
        ([key, value]) =>
          [`--z-index-${tokenName(key)}`, String(value)] as const,
      ),
    ],
    [
      "Opacity",
      Object.entries(opacity).map(
        ([key, value]) =>
          [`--opacity-${tokenName(key)}`, String(value)] as const,
      ),
    ],
    [
      "Motion: the four classes. A bare `transition` is the micro class",
      [
        ...Object.entries(motion).map(
          ([key, value]) =>
            [
              `--transition-duration-${tokenName(key)}`,
              `${value.duration}ms`,
            ] as const,
        ),
        ...Object.entries(curve).map(
          ([key, value]) =>
            [
              `--ease-${tokenName(key)}`,
              `cubic-bezier(${value.join(", ")})`,
            ] as const,
        ),
        [
          "--default-transition-duration",
          `${motion.micro.duration}ms`,
        ] as const,
        [
          "--default-transition-timing-function",
          `cubic-bezier(${curve[motion.micro.curve].join(", ")})`,
        ] as const,
        [
          "--animate-spin",
          `frapp-spin ${timing.spin}ms linear infinite`,
        ] as const,
        [
          "--animate-breathe",
          `frapp-breathe ${motion.signature.duration}ms ease-in-out infinite alternate`,
        ] as const,
        [
          "--animate-crest",
          `frapp-crest ${crestBreath.loop}ms ease-in-out infinite`,
        ] as const,
      ],
    ],
  ];
}

/** A section whose values are read at runtime from a scope's own properties. */
function isRuntime(lines: readonly Line[]): boolean {
  return lines.some(
    ([, value]) =>
      value.startsWith("var(--accent-") || value.startsWith("var(--radix-"),
  );
}

/** The page's root while a mouse or a finger was the last thing used, where an app marks it (web's `LastInput`). */
const POINTER_ROOT = ':root[data-last-input="pointer"]';

/**
 * Tailwind's `focus-visible`, kept to the keyboard: a class with it draws
 * nothing under `POINTER_ROOT`. An app that never marks its root keeps the
 * browser's own meaning.
 */
const FOCUS_VARIANT = `@custom-variant focus-visible (&:focus-visible:where(:not(${POINTER_ROOT} *)));`;

/**
 * `focus-visible-within`, and so `group-focus-visible-within`: the keyboard's
 * focus is on something inside. For what shows on hover and must show to
 * someone tabbing in: `focus-within` also held it open after a click, with
 * the pointer long gone (#8632). It rules out a pressed control rather than
 * asking for `:has(:focus-visible)`, which nothing matches while the focus
 * moves from one control to the next: what it showed went, focus and all.
 */
const FOCUS_WITHIN_VARIANT = `@custom-variant focus-visible-within (&:focus-within:not(:has(:focus:not(:focus-visible))):where(:not(${POINTER_ROOT} *)));`;

/**
 * What the browser and the operating system would otherwise draw themselves,
 * styled once from the tokens for the whole new tree (#6721; `frapp-ui.md`
 * § What the browser draws). No screen styles its own scroll bar, highlight
 * or autofill: a screen that needs a different one says so in its component.
 *
 * Every rule sits in Tailwind's `base` layer, under the utilities, so a
 * component's own classes (its focus ring, its placeholder) win. A selector
 * in `:where()` adds no weight, so even a `base` rule after it can replace it.
 */
export function renderFrappBase(): string {
  const rule = (selector: string, lines: readonly string[]): string =>
    `  ${selector} {\n${lines.map((line) => `    ${line};`).join("\n")}\n  }`;
  // The browser highlights `::selection` and draws the caret over whatever
  // the scope's chapter colour is, so both read the runtime palette, as the
  // `inline` theme's classes do.
  const rules = [
    "  /* The page is dark: what the browser draws itself (a check, a picker's\n" +
      "   * popup, autofill, a spinner, a scroll bar it still owns) draws dark.\n" +
      "   * A tap on the phone's browser lights nothing; the control answers. */",
    rule(":root", [
      "color-scheme: dark",
      "-webkit-tap-highlight-color: transparent",
    ]),
    "  /* The window doesn't bounce or glow past its top and bottom (macOS,\n" +
      "   * Android, the desktop app). Only the vertical axis: the trackpad's\n" +
      "   * sideways swipe still goes back and forward. */",
    rule("html,\n  body", ["overscroll-behavior-y: none"]),
    "  /* One turn, for `animate-spin`: a file on its way up. */",
    "  @keyframes frapp-spin {\n    to {\n      transform: rotate(360deg);\n    }\n  }",
    "  /* One breath out, for `animate-breathe`: a recording's live dot. */",
    `  @keyframes frapp-breathe {\n    to {\n      opacity: ${opacity.disabled};\n    }\n  }`,
    "  /* Out and back, for `animate-crest`: the light while Frapp thinks. */",
    `  @keyframes frapp-crest {\n    50% {\n      opacity: ${crestBreath.dim};\n      transform: scale(${crestBreath.small});\n    }\n  }`,
    "  /* Selected text, and the caret: the chapter's colour, as on the phone's\n" +
      "   * fields. The highlight is the chapter's edge colour, a step brighter\n" +
      "   * than the tint a selected row or mention already wears, so a\n" +
      "   * selection over one still shows. The words turn white, so they stay\n" +
      "   * legible over a chapter fill whose own words are dark. */",
    rule("::selection", [
      `background-color: ${chapterColor("border")}`,
      `color: ${color.text}`,
    ]),
    rule(":where(input, textarea, [contenteditable])", [
      `caret-color: ${chapterColor("text")}`,
    ]),
    rule("::placeholder", [`color: ${color.textFaint}`, "opacity: 1"]),
    "  /* The keyboard's focus ring, for anything that doesn't draw its own:\n" +
      "   * the same white ring as the controls (`FOCUS_CLASS` in the web\n" +
      "   * tree, which a control's own utilities still override). Not in\n" +
      "   * `:where()`: it has to outrank preflight's Firefox ring\n" +
      "   * (`:-moz-focusring`) in this same layer. */",
    rule(":focus-visible", [
      `outline: 3px solid ${color.focus}`,
      "outline-offset: 2px",
    ]),
    "  /* None after a mouse or a finger. The browser calls a control it was\n" +
      "   * handed the focus by script (a menu closing, a dialog opening) the\n" +
      "   * keyboard's, whatever closed or opened it. */",
    rule(`${POINTER_ROOT} :focus-visible`, ["outline: none"]),
    "  /* No resize handle: a text area grows with its words. Not in\n" +
      "   * `:where()`, which preflight's `textarea { resize: vertical }` would\n" +
      "   * outrank in this same layer. */",
    rule("textarea", ["resize: none"]),
    rule(
      ':where(input[type="checkbox"], input[type="radio"], input[type="range"], progress)',
      [`accent-color: ${chapterColor("primary")}`],
    ),
    "  /* A number field has no spinner and a search field no cancel cross:\n" +
      "   * the new tree's SearchField draws its own X. */",
    rule('input[type="number"]', [
      "-moz-appearance: textfield",
      "appearance: textfield",
    ]),
    rule(
      'input[type="number"]::-webkit-inner-spin-button,\n  input[type="number"]::-webkit-outer-spin-button,\n  input[type="search"]::-webkit-search-cancel-button,\n  input[type="search"]::-webkit-search-decoration',
      ["-webkit-appearance: none", "appearance: none", "margin: 0"],
    ),
    "  /* Autofill keeps the field's words. Chromium and Safari paint their\n" +
      "   * yellow or blue behind them with `!important`; clipping the\n" +
      "   * background to the text hides that fill and leaves the border and\n" +
      "   * its transitions alone. It hides the field's own fill too, so a\n" +
      "   * filled field draws that as `shadow-field-autofill` meanwhile.\n" +
      "   * Firefox matches `:-webkit-autofill` too. */",
    rule("input:-webkit-autofill,\n  textarea:-webkit-autofill", [
      "-webkit-background-clip: text",
      "background-clip: text",
      `-webkit-text-fill-color: ${color.text}`,
      `caret-color: ${chapterColor("text")}`,
    ]),
    "  /* A control's words aren't picked up by a double click or a drag\n" +
      "   * across the window, as in a desktop app; what is read still is. */",
    rule(
      ':where(button, [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"])',
      ["-webkit-user-select: none", "user-select: none"],
    ),
    "  /* Scroll bars (tokens.ts `scrollbar`): thin and neutral, shown while\n" +
      "   * the region is under the pointer or holds the focus, clear at rest.\n" +
      "   * Chromium and Safari draw them from the `::-webkit-scrollbar` parts,\n" +
      "   * which Chromium ignores on an element that also sets the standard\n" +
      "   * properties, so those are kept to Firefox, the one engine without\n" +
      "   * the parts. */",
    [
      "  @supports not selector(::-webkit-scrollbar) {",
      "    * {",
      "      scrollbar-width: thin;",
      "      scrollbar-color: transparent transparent;",
      "    }",
      "    *:hover,",
      "    *:focus-within {",
      `      scrollbar-color: ${scrollbar.thumb} transparent;`,
      "    }",
      "    textarea[data-grows]:not(:hover) {",
      "      scrollbar-color: transparent transparent;",
      "    }",
      "  }",
    ].join("\n"),
    rule("*::-webkit-scrollbar", [
      `width: ${px(scrollbar.width)}`,
      `height: ${px(scrollbar.width)}`,
      "background-color: transparent",
    ]),
    rule("*::-webkit-scrollbar-track,\n  *::-webkit-scrollbar-corner", [
      "background-color: transparent",
    ]),
    rule("*::-webkit-scrollbar-button", [
      "display: none",
      "width: 0",
      "height: 0",
    ]),
    rule("*::-webkit-scrollbar-thumb", [
      "background-color: transparent",
      "background-clip: padding-box",
      `border: ${px(scrollbar.inset)} solid transparent`,
      `border-radius: ${px(radius.full)}`,
    ]),
    rule(
      "*:hover::-webkit-scrollbar-thumb,\n  *:focus-within::-webkit-scrollbar-thumb",
      [`background-color: ${scrollbar.thumb}`],
    ),
    rule(
      "*::-webkit-scrollbar-thumb:hover,\n  *::-webkit-scrollbar-thumb:active",
      [`background-color: ${scrollbar.thumbHover}`],
    ),
    "  /* A region that scrolls a page whose length changes while it is open\n" +
      "   * (tabs, filters, a list loading) holds its bar's room whether or not\n" +
      "   * the bar shows, so the page never jumps sideways when it starts or\n" +
      "   * stops overflowing (Paul, 2026-12-14). */",
    rule("[data-scroll-gutter]", ["scrollbar-gutter: stable"]),
    "  /* A composer that grows with its words (`data-grows`) holds the focus\n" +
      "   * the whole time it is typed in, so its bar shows only under the\n" +
      "   * pointer, or while its thumb is dragged: typed words never sit beside\n" +
      "   * a thumb. A fixed-height text area keeps the focus rule above, its\n" +
      "   * one sign of lines out of view. */",
    rule("textarea[data-grows]:not(:hover)::-webkit-scrollbar-thumb", [
      "background-color: transparent",
    ]),
    rule("textarea[data-grows]::-webkit-scrollbar-thumb:active", [
      `background-color: ${scrollbar.thumbHover}`,
    ]),
  ];
  // A comment sits on the rule it explains, with no blank line between.
  const body = rules.join("\n\n").replace(/\*\/\n\n/g, "*/\n");
  return `@layer base {\n${body}\n}\n`;
}

export function renderFrappCss(): string {
  const header = [
    "/*",
    " * The new Frapp's tokens, as a Tailwind 4 theme (UI cutover, #6440).",
    " *",
    " * GENERATED from tokens.ts by frapp-css.ts. Don't edit this file: change the",
    " * token, then run `npm run tokens:write -w packages/theme`. tokens.spec.ts",
    " * fails when the two disagree.",
    " *",
    " * Import it after Tailwind's own theme (apps/web/frapp/frapp.css shows how).",
    " * `--*: initial` drops every Tailwind default, so the only colours, sizes,",
    " * radii, type and motion a class can name are the tokens below. The base",
    " * layer at the end styles what the browser would otherwise draw itself.",
    " */",
  ].join("\n");
  const all = frappThemeVars();
  const fixed = all
    .filter(([, lines]) => !isRuntime(lines))
    .map(([title, lines]) => section(title, lines))
    .join("\n\n");
  const runtime = all
    .filter(([, lines]) => isRuntime(lines))
    .map(([title, lines]) => section(title, lines))
    .join("\n\n");
  // The chapter's colour is `inline`: Tailwind then writes
  // `var(--accent-text, <default>)` into each class itself, so it resolves on
  // the element that wears the class and takes the palette of whatever scope
  // that element is in. In the plain block it would resolve once, at the
  // root, and a palette set on the shell could never reach a class.
  return (
    `${header}\n@theme {\n  --*: initial;\n\n${fixed}\n}\n\n` +
    `@theme inline {\n${runtime}\n}\n\n` +
    `/* A ring a class draws is the keyboard's alone, as the base layer's is. */\n${FOCUS_VARIANT}\n${FOCUS_WITHIN_VARIANT}\n\n` +
    renderFrappBase()
  );
}
