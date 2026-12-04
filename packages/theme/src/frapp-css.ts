import {
  accent,
  color,
  curve,
  emoji,
  eventTypeColor,
  faceTint,
  fontFamily,
  fontWeight,
  glass,
  monoFontFamily,
  layer,
  motion,
  opacity,
  radius,
  shadow,
  size,
  space,
  type,
  wash,
} from "./tokens";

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
 */

/** `lineStrong` → `line-strong`; `1.5` → `1_5`, which Tailwind reads as `1.5`. */
export function tokenName(key: string | number): string {
  return String(key)
    .replace(/\./g, "_")
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

const px = (value: number): string => (value === 0 ? "0px" : `${value}px`);

/**
 * The custom properties a chapter's own palette is written under at runtime
 * (`chapterAccentVars` in `@repo/chapter-theme/accent-vars`). The theme reads
 * each one and falls back to the house default, so a surface with no chapter
 * resolved yet still has a complete, consistent palette.
 */
export function accentRuntimeVar(role: string): string {
  return `--accent-${tokenName(role)}`;
}

type Line = readonly [name: string, value: string];

function section(title: string, lines: readonly Line[]): string {
  const body = lines.map(([name, value]) => `  ${name}: ${value};`).join("\n");
  return `  /* ${title} */\n${body}`;
}

/** Every theme variable, in the order the file lists them. */
export function frappThemeVars(): readonly (readonly [string, readonly Line[]])[] {
  return [
    [
      "Colour",
      Object.entries(color).map(
        ([key, value]) => [`--color-${tokenName(key)}`, value] as const,
      ),
    ],
    [
      "The chapter's colour: its own palette at runtime, the house default otherwise",
      Object.entries(accent).map(
        ([key, value]) =>
          [
            `--color-accent-${tokenName(key)}`,
            `var(${accentRuntimeVar(key)}, ${value})`,
          ] as const,
      ),
    ],
    [
      "Event types",
      Object.entries(eventTypeColor).map(
        ([key, value]) => [`--color-event-${tokenName(key)}`, value] as const,
      ),
    ],
    [
      "Faces without a photo",
      faceTint.flatMap((tint, index) => [
        [`--color-face-${index + 1}`, tint.fill] as const,
        [`--color-on-face-${index + 1}`, tint.text] as const,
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
      "Space: the closed scale",
      Object.entries(space)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([key, value]) => [`--spacing-${tokenName(key)}`, px(value)] as const),
    ],
    [
      "Sizes with a job",
      [
        ...Object.entries(size).map(
          ([key, value]) => [`--spacing-${tokenName(key)}`, px(value)] as const,
        ),
        ["--spacing-emoji", `${emoji.inText}em`] as const,
      ],
    ],
    [
      "Radius",
      Object.entries(radius).map(
        ([key, value]) => [`--radius-${tokenName(key)}`, px(value)] as const,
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
          ([key, value]) => [`--font-weight-${tokenName(key)}`, String(value)] as const,
        ),
        ...Object.entries(type).flatMap(([key, role]) => {
          const name = `--text-${tokenName(key)}`;
          return [
            [name, px(role.size)] as const,
            [`${name}--line-height`, px(role.lineHeight)] as const,
            [`${name}--font-weight`, String(fontWeight[role.weight])] as const,
            [`${name}--letter-spacing`, `${role.tracking}em`] as const,
          ];
        }),
      ],
    ],
    [
      "Shadows: only a layer above the page casts one",
      Object.entries(shadow).map(
        ([key, value]) =>
          [
            `--shadow-${tokenName(key)}`,
            `0 ${px(value.y)} ${px(value.blur)} ${value.color}`,
          ] as const,
      ),
    ],
    [
      "Layers",
      Object.entries(layer).map(
        ([key, value]) => [`--z-index-${tokenName(key)}`, String(value)] as const,
      ),
    ],
    [
      "Opacity",
      Object.entries(opacity).map(
        ([key, value]) => [`--opacity-${tokenName(key)}`, String(value)] as const,
      ),
    ],
    [
      "Motion: the four classes. A bare `transition` is the micro class",
      [
        ...Object.entries(motion).map(
          ([key, value]) =>
            [`--transition-duration-${tokenName(key)}`, `${value.duration}ms`] as const,
        ),
        ...Object.entries(curve).map(
          ([key, value]) =>
            [`--ease-${tokenName(key)}`, `cubic-bezier(${value.join(", ")})`] as const,
        ),
        ["--default-transition-duration", `${motion.micro.duration}ms`] as const,
        [
          "--default-transition-timing-function",
          `cubic-bezier(${curve[motion.micro.curve].join(", ")})`,
        ] as const,
      ],
    ],
  ];
}

/** A section whose values are read at runtime from a scope's own properties. */
function isRuntime(lines: readonly Line[]): boolean {
  return lines.some(([, value]) => value.startsWith("var(--accent-"));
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
    " * radii, type and motion a class can name are the tokens below.",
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
    `@theme inline {\n${runtime}\n}\n`
  );
}
