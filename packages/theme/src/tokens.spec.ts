import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  chapterAccentVars,
  deriveChapterPalette,
  NEW_SURFACES,
  readChapterAccent,
} from "@repo/chapter-theme";
import { AA_NORMAL, contrastRatio, parseHex, type Rgb } from "@repo/color";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";

import {
  accentRuntimeVar,
  frappThemeVars,
  renderFrappBase,
  renderFrappCss,
  tokenName,
} from "./frapp-css";
import {
  accent,
  color,
  composerAnatomy,
  eventTypeColor,
  faceTint,
  fontWeight,
  glass,
  motion,
  curve,
  radius,
  scrollbar,
  size,
  space,
  tokens,
  type,
} from "./tokens";

/**
 * The contract of the new Frapp's tokens (UI cutover Stage 1, #6444).
 *
 * `tokens.ts` is the one source; `frapp.css` is generated from it. This suite
 * holds the two together, proves the theme is the closed set it claims to be
 * by compiling it with Tailwind, and measures the contrast every text colour
 * is promised at.
 *
 * `UPDATE_FRAPP_CSS=1` (the `tokens:write` script) rewrites `frapp.css`
 * instead of comparing it.
 */

const FRAPP_CSS = fileURLToPath(new URL("./frapp.css", import.meta.url));
const TOKENS_TS = fileURLToPath(new URL("./tokens.ts", import.meta.url));

describe("frapp.css is tokens.ts, written out", () => {
  it("matches what frapp-css.ts renders from the tokens", () => {
    const rendered = renderFrappCss();
    // Read only by the `tokens:write` script, never by a cached turbo task.
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    if (process.env.UPDATE_FRAPP_CSS === "1") {
      writeFileSync(FRAPP_CSS, rendered);
    }
    expect(
      readFileSync(FRAPP_CSS, "utf8"),
      "frapp.css is out of date: run `npm run tokens:write -w packages/theme`",
    ).toBe(rendered);
  });

  it("defines each variable once", () => {
    const names = frappThemeVars().flatMap(([, lines]) =>
      lines.map(([name]) => name),
    );
    const repeated = names.filter((name, i) => names.indexOf(name) !== i);
    expect(repeated).toEqual([]);
  });
});

describe("web text-size scaling (rem units)", () => {
  const vars = new Map(frappThemeVars().flatMap(([, lines]) => lines));
  const REM_SIZE_KEYS = [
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
    "faceStage",
    "faceStrip",
    "stageFoot",
    "mark",
    "markWide",
    "count",
    "countSmall",
    "fieldArea",
    "fieldAreaTall",
    "fieldMessage",
  ] as const;

  it("emits all 18 type roles (font size and line height) in rem matching tokens.ts at 16px", () => {
    const roles = Object.entries(type);
    expect(roles).toHaveLength(18);
    for (const [key, role] of roles) {
      const sizeVar = `--text-${tokenName(key)}`;
      const lineVar = `${sizeVar}--line-height`;
      const sizeVal = vars.get(sizeVar);
      const lineVal = vars.get(lineVar);
      expect(sizeVal, sizeVar).toMatch(/^\d+(?:\.\d+)?rem$/);
      expect(lineVal, lineVar).toMatch(/^\d+(?:\.\d+)?rem$/);
      expect(Number.parseFloat(sizeVal!) * 16, sizeVar).toBe(role.size);
      expect(Number.parseFloat(lineVal!) * 16, lineVar).toBe(role.lineHeight);
    }
  });

  it("emits all 30 text-bearing size/height tokens and composer fieldMax in rem matching tokens.ts at 16px", () => {
    expect(REM_SIZE_KEYS).toHaveLength(33);
    for (const key of REM_SIZE_KEYS) {
      const name = `--spacing-${tokenName(key)}`;
      const value = vars.get(name);
      expect(value, name).toMatch(/^\d+(?:\.\d+)?rem$/);
      expect(Number.parseFloat(value!) * 16, name).toBe(size[key]);
    }
    const composerMax = vars.get("--spacing-composer-field-max");
    expect(composerMax, "--spacing-composer-field-max").toMatch(
      /^\d+(?:\.\d+)?rem$/,
    );
    expect(
      Number.parseFloat(composerMax!) * 16,
      "--spacing-composer-field-max",
    ).toBe(composerAnatomy.fieldMax);
  });

  it("keeps non-text-bearing spacing, size, radius, composer anatomy and blur tokens in px", () => {
    const remSizeNames = new Set(
      REM_SIZE_KEYS.map((key) => `--spacing-${tokenName(key)}`),
    );
    expect(vars.get("--spacing-face-tiny")).toBe(`${size.faceTiny}px`);
    for (const key of Object.keys(size)) {
      const name = `--spacing-${tokenName(key)}`;
      if (remSizeNames.has(name)) continue;
      expect(vars.get(name), name).toMatch(/^\d+(?:\.\d+)?px$/);
    }
    for (const key of [
      "inset",
      "fieldStart",
      "gap",
      "fieldPad",
      "rowGap",
      "lines",
      "uploadTile",
      "uploadGap",
      "uploadRing",
    ] as const) {
      const name = `--spacing-composer-${tokenName(key)}`;
      expect(vars.get(name), name).toMatch(/^\d+(?:\.\d+)?px$/);
    }
    for (const key of Object.keys(space)) {
      const name = `--spacing-${tokenName(key)}`;
      expect(vars.get(name), name).toMatch(/^\d+(?:\.\d+)?px$/);
    }
    for (const key of Object.keys(radius)) {
      const name = `--radius-${tokenName(key)}`;
      expect(vars.get(name), name).toMatch(/^\d+(?:\.\d+)?px$/);
    }
    expect(vars.get("--blur-chrome-glass")).toMatch(/^\d+(?:\.\d+)?px$/);
  });
});

describe("names", () => {
  const cssNames = frappThemeVars().flatMap(([, lines]) =>
    lines.map(([name]) => name),
  );
  const tokenKeys = Object.values(tokens).flatMap((group) =>
    typeof group === "object" ? Object.keys(group) : [],
  );

  it("never say Signet", () => {
    const named = [...cssNames, ...tokenKeys].filter((name) =>
      /signet/i.test(name),
    );
    expect(named).toEqual([]);
    expect(readFileSync(FRAPP_CSS, "utf8")).not.toMatch(/signet/i);
  });

  it("turn a camelCase key into the class a screen writes", () => {
    expect(tokenName("lineStrong")).toBe("line-strong");
    expect(tokenName("onMainButton")).toBe("on-main-button");
    expect(tokenName(1.5)).toBe("1_5");
    expect(tokenName(10)).toBe("10");
  });
});

describe("tokens.ts stands alone", () => {
  // The new tree imports this module, and dependency-cruiser checks only the
  // import it can see. An import here could carry the legacy theme in behind
  // the fence (`spec/ui/cutover.md` § The fence), so there are none.
  it("imports nothing", () => {
    const source = readFileSync(TOKENS_TS, "utf8");
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/\brequire\(/);
    expect(source).not.toMatch(/^\s*export\s.*\sfrom\s/m);
  });
});

describe("the brief's fixed values (#6444)", () => {
  it("keeps the window's layout and the three radii", () => {
    expect(size.windowInset).toBe(12);
    expect(size.paneGap).toBe(12);
    expect(radius.pane).toBe(20);
    expect(radius.group).toBe(14);
    expect(radius.control).toBe(12);
  });

  it("sets every display role light", () => {
    for (const role of [
      "displayStage",
      "displayLarge",
      "display",
      "displaySmall",
    ] as const) {
      expect(fontWeight[type[role].weight]).toBe(300);
    }
  });

  it("sets a phone page's name bold, over what the page holds (#9141)", () => {
    expect(fontWeight[type.pageName.weight]).toBe(700);
    expect(type.pageName.size).toBeGreaterThan(type.title.size);
  });

  it("sits the phone's tab lens an even step inside the floating bar (#6707)", () => {
    // The bar pads the lens by space[1] all round, so its height is fixed by the bar's.
    expect(size.tab).toBe(size.floatingBar - 2 * space[1]);
  });

  it("has exactly eight event-type colours", () => {
    expect(Object.keys(eventTypeColor)).toHaveLength(8);
    expect(new Set(Object.values(eventTypeColor)).size).toBe(8);
  });

  it("keeps the spacing scale on the 2px grid, four px to the step", () => {
    for (const [step, value] of Object.entries(space)) {
      expect(value).toBe(Number(step) * 4);
      expect(value % 2).toBe(0);
    }
  });

  it("names a curve that exists for each motion class", () => {
    for (const cls of Object.values(motion)) {
      expect(curve[cls.curve]).toHaveLength(4);
    }
    expect(Object.keys(motion)).toEqual([
      "micro",
      "standard",
      "context",
      "signature",
    ]);
  });

  it("writes the glass sheen once: its colour and opacity are the CSS value's two halves", () => {
    // The phone's gradient stops take a colour and an opacity apart (#6446).
    const { r, g, b } = parseHex(glass.sheenTint)!;
    expect(glass.sheen).toBe(`rgba(${r}, ${g}, ${b}, ${glass.sheenOpacity})`);
  });
});

describe("the tokens and the accent engine agree", () => {
  // The engine cannot import this package (the dependency runs the other
  // way), so it restates the surfaces it measures a chapter's colour against,
  // and the defaults here restate what it derives. Both are pinned.
  it("measures contrast against these surfaces", () => {
    expect(
      Object.fromEntries(
        Object.entries(NEW_SURFACES).map(([k, v]) => [k, v.toLowerCase()]),
      ),
    ).toEqual({
      ground: color.ground,
      pane: color.pane,
      raised: color.raised,
      held: color.held,
    });
  });

  it("defaults to the house seed run through the engine", () => {
    const house = readChapterAccent(deriveChapterPalette().palette);
    expect(house).not.toBeNull();
    expect(
      Object.fromEntries(
        Object.entries(house!).map(([k, v]) => [k, v.toLowerCase()]),
      ),
    ).toEqual(accent);
  });

  it("reads each role from the property the engine's bridge writes", () => {
    const written = Object.keys(chapterAccentVars(accent)).sort();
    const read = Object.keys(accent).map(accentRuntimeVar).sort();
    expect(read).toEqual(written);
  });

  it("uses the engine's house gold as Frapp's own gold", () => {
    expect(color.houseGold).toBe(accent.text);
  });
});

/* -------------------------------------------------------------------------- */
/* Contrast                                                                    */
/* -------------------------------------------------------------------------- */

/** `#rrggbb` or `rgba(r, g, b, a)`, as tokens.ts writes them. */
function parse(value: string): { rgb: Rgb; alpha: number } {
  const hex = parseHex(value);
  if (hex) return { rgb: hex, alpha: 1 };
  const match = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value);
  if (!match) throw new Error(`Not a colour tokens.ts writes: ${value}`);
  const [, r, g, b, a] = match;
  return {
    rgb: { r: Number(r), g: Number(g), b: Number(b) },
    alpha: Number(a),
  };
}

/** A colour as it lands on an opaque surface. */
function over(value: string, surface: string): Rgb {
  const top = parse(value);
  const under = parse(surface).rgb;
  const mix = (a: number, b: number) =>
    Math.round(a * top.alpha + b * (1 - top.alpha));
  return {
    r: mix(top.rgb.r, under.r),
    g: mix(top.rgb.g, under.g),
    b: mix(top.rgb.b, under.b),
  };
}

function ratio(text: string, surface: string): number {
  return contrastRatio(over(text, surface), parse(surface).rgb);
}

const SURFACES = {
  ground: color.ground,
  pane: color.pane,
  raised: color.raised,
  held: color.held,
  float: color.float,
} as const;

describe("contrast: every text colour clears 4.5:1 where it is used", () => {
  it.each(Object.entries(SURFACES))(
    "text and muted text on %s",
    (_name, surface) => {
      expect(ratio(color.text, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(ratio(color.textMuted, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
    },
  );

  // Faint text is for counts, timestamps and placeholders on the surfaces a
  // page is read on. On `held` (a selected segment) the label is `text`.
  it.each([
    ["ground", color.ground],
    ["pane", color.pane],
    ["raised", color.raised],
    ["float", color.float],
  ])("faint text on %s", (_name, surface) => {
    expect(ratio(color.textFaint, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it.each([
    ["pane", color.pane],
    ["raised", color.raised],
    ["float", color.float],
  ])("status colours as text on %s", (_name, surface) => {
    for (const status of [color.ok, color.warn, color.bad]) {
      expect(ratio(status, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("the desktop frame's window buttons are muted text over the ground, as a solid", () => {
    // The system draws those buttons and is handed one colour, so the token
    // is the blend written out (`apps/desktop/src/shared/title-strip.ts`).
    expect(parse(color.windowButton)).toEqual({
      rgb: over(color.textMuted, color.ground),
      alpha: 1,
    });
  });

  it("status colours on their own wash, over a pane", () => {
    const pairs = [
      [color.ok, color.okWash],
      [color.warn, color.warnWash],
      [color.bad, color.badWash],
    ] as const;
    for (const [text, washColour] of pairs) {
      const washed = over(washColour, color.pane);
      expect(contrastRatio(parse(text).rgb, washed)).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });

  it("an answer's glyph on the round button that holds it, over a card", () => {
    const pairs = [
      [color.ok, color.okHeld],
      [color.warn, color.warnHeld],
      [color.text, color.plainHeld],
    ] as const;
    for (const [glyph, held] of pairs) {
      const filled = over(held, color.raised);
      expect(contrastRatio(parse(glyph).rgb, filled)).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });

  it.each(Object.entries(eventTypeColor))(
    "event type %s as text on a pane and on a group",
    (_name, value) => {
      expect(ratio(value, color.pane)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(ratio(value, color.raised)).toBeGreaterThanOrEqual(AA_NORMAL);
    },
  );

  it("the main button's label on the main button", () => {
    expect(ratio(color.onMainButton, color.mainButton)).toBeGreaterThanOrEqual(
      AA_NORMAL,
    );
  });

  it("house gold as text on every surface it can sit on", () => {
    for (const surface of Object.values(SURFACES)) {
      expect(ratio(color.houseGold, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("initials on each face tint", () => {
    for (const tint of faceTint) {
      expect(ratio(tint.text, tint.fill)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("the default chapter colour: its text on every surface, its label on its fill", () => {
    for (const surface of [...Object.values(SURFACES), accent.subtleBg]) {
      expect(ratio(accent.text, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
    expect(ratio(accent.onPrimary, accent.primary)).toBeGreaterThanOrEqual(
      AA_NORMAL,
    );
    expect(ratio(accent.onPrimary, accent.hover)).toBeGreaterThanOrEqual(
      AA_NORMAL,
    );
  });
});

/** Rgb written as the `#rrggbb` that `over` and `ratio` take. */
function hex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * WCAG 1.4.11: the edge that shows where a control is clears 3:1 against what
 * sits next to it (#6684, and foundations.md § A control's edge clears 3:1).
 * A composer's fill paints under its border, so the edge is measured as it
 * lands on the filled box: against the ground outside it and the fill inside it.
 */
const NON_TEXT = 3;

describe("contrast: a composer's edge clears 3:1 where it sits", () => {
  const grounds = [
    ["ground", color.ground],
    ["pane", color.pane],
    ["raised", color.raised],
    ["float", color.float],
  ] as const;

  it.each(grounds)(
    "its resting edge, over its fill, on %s",
    (_name, surface) => {
      const filled = hex(over(color.fillField, surface));
      const edge = over(color.fieldEdge, filled);
      // Outside: the box's edge against the surface it sits on.
      expect(contrastRatio(edge, parse(surface).rgb)).toBeGreaterThanOrEqual(
        NON_TEXT,
      );
      // Inside: the edge against its own fill.
      expect(contrastRatio(edge, parse(filled).rgb)).toBeGreaterThanOrEqual(
        NON_TEXT,
      );
    },
  );

  it.each(grounds)(
    "held over by a file, and an empty check's ring, on %s",
    (_name, surface) => {
      const filled = hex(over(color.fillField, surface));
      expect(ratio(color.controlMark, filled)).toBeGreaterThanOrEqual(NON_TEXT);
      expect(ratio(color.controlMark, surface)).toBeGreaterThanOrEqual(
        NON_TEXT,
      );
    },
  );
});

describe("contrast: a field's edge while it is typed in clears 3:1 (#8830)", () => {
  // A field draws no edge at rest, so the chapter's colour on it is the one
  // mark of which field is typed in. It sits between the surface and the
  // field's own fill, and a chapter picks any colour it likes.
  const chapters = [
    undefined,
    "#000000",
    "#FFFFFF",
    "#0B1F4B",
    "#6B0F1A",
    "#14532D",
    "#4B0082",
    "#7A7A7A",
    "#FF0000",
    "#FFFF00",
  ];
  const grounds = [
    ["ground", color.ground],
    ["pane", color.pane],
    ["raised", color.raised],
    ["float", color.float],
  ] as const;

  it.each(grounds)("on %s, in any chapter's colour", (_name, surface) => {
    const filled = hex(over(color.fillControl, surface));
    for (const seed of chapters) {
      const edge = readChapterAccent(deriveChapterPalette(seed).palette)!.text;
      expect(ratio(edge, filled), `${seed} inside`).toBeGreaterThanOrEqual(
        NON_TEXT,
      );
      expect(ratio(edge, surface), `${seed} outside`).toBeGreaterThanOrEqual(
        NON_TEXT,
      );
    }
  });
});

describe("contrast: a control's words clear 4.5:1 on its fill (#8315)", () => {
  // A quiet button, a pill, a search box: muted words on the fill, under the
  // pointer and pressed too. Faint words (a held button's, a placeholder)
  // sit only on the resting fill: a held button takes no press.
  it.each([
    ["ground", color.ground],
    ["pane", color.pane],
    ["raised", color.raised],
    ["float", color.float],
  ] as const)("on %s", (_name, surface) => {
    for (const fill of [
      color.fillControl,
      color.fillControlHover,
      color.fillControlPressed,
    ]) {
      const filled = hex(over(fill, surface));
      expect(ratio(color.textMuted, filled)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
    const resting = hex(over(color.fillControl, surface));
    expect(ratio(color.textFaint, resting)).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

describe("a switch's held segment stands apart from its track (#8315)", () => {
  // The track is `fillControl`; the held segment lies over it. Before
  // `fillThumb` it was `held`, the track's own grey on a pane.
  it.each([
    ["ground", color.ground],
    ["pane", color.pane],
    ["raised", color.raised],
    ["float", color.float],
  ] as const)("on %s", (_name, surface) => {
    const track = hex(over(color.fillControl, surface));
    const thumb = hex(over(color.fillThumb, track));
    expect(ratio(thumb, track)).toBeGreaterThanOrEqual(1.5);
    expect(ratio(color.text, thumb)).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

describe("contrast: a quiet control's edge clears 3:1 where it sits", () => {
  // A quiet button is transparent, so its outline lands straight on the
  // surface under it (#6912).
  it.each(Object.entries(SURFACES))("on %s", (_name, surface) => {
    expect(ratio(color.controlEdge, surface)).toBeGreaterThanOrEqual(NON_TEXT);
  });
});

/* -------------------------------------------------------------------------- */
/* The theme is closed                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Compiles the theme the way `apps/web/frapp/frapp.css` loads it, and returns
 * the CSS Tailwind writes for the given classes. A class Tailwind does not
 * know produces nothing.
 */
async function build(classes: string[]): Promise<string> {
  const require = createRequire(import.meta.url);
  const tailwindDir = path.dirname(require.resolve("tailwindcss/package.json"));
  const entry = [
    "@layer theme, base, components, utilities;",
    '@import "tailwindcss/theme.css" layer(theme) prefix(fr);',
    '@import "tailwindcss/utilities.css" layer(utilities) source(none);',
    '@import "./frapp.css";',
  ].join("\n");
  const compiler = await compile(entry, {
    base: path.dirname(FRAPP_CSS),
    loadStylesheet: async (id, base) => {
      const file = id.startsWith("tailwindcss/")
        ? path.join(tailwindDir, id.slice("tailwindcss/".length))
        : path.resolve(base, id);
      return {
        path: file,
        base: path.dirname(file),
        content: readFileSync(file, "utf8"),
      };
    },
  });
  return compiler.build(classes);
}

/** Whether Tailwind wrote a rule for this class. */
function has(css: string, cls: string): boolean {
  const escaped = cls.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);
  return css.includes(`.${escaped}`);
}

describe("the theme compiles, and is closed", () => {
  it("makes a class for every kind of token", async () => {
    const classes = [
      "fr:bg-ground",
      "fr:bg-pane",
      "fr:text-text-muted",
      "fr:border-line-strong",
      "fr:text-accent-text",
      "fr:bg-accent-subtle-bg",
      "fr:text-event-coral",
      "fr:bg-face-1",
      "fr:text-on-face-1",
      "fr:bg-chrome-glass",
      "fr:bg-chrome-glass-sheen",
      "fr:backdrop-blur-chrome-glass",
      "fr:bg-wash",
      "fr:p-0.5",
      "fr:p-2.5",
      "fr:gap-pane-gap",
      "fr:p-window-inset",
      "fr:h-row",
      "fr:min-h-row-compact",
      "fr:w-sidebar",
      "fr:size-icon",
      "fr:rounded-pane",
      "fr:rounded-group",
      "fr:rounded-control",
      "fr:rounded-full",
      "fr:font-sans",
      "fr:font-light",
      "fr:text-display",
      "fr:text-body",
      "fr:shadow-float",
      "fr:z-float",
      "fr:opacity-disabled",
      "fr:duration-context",
      "fr:ease-settle",
    ];
    const css = await build(classes);
    expect(classes.filter((cls) => !has(css, cls))).toEqual([]);
  });

  // The chapter's palette is set on a scope (the shell), not on the root. A
  // class reaches it only if the `var()` is in the class's own rule: resolved
  // in a root variable it would be fixed before the scope's value applies.
  it("reads the chapter's colour inside the class, so a scope's palette reaches it", async () => {
    const css = await build(["fr:text-accent-text", "fr:bg-accent-subtle-bg"]);
    const rule = (cls: string) =>
      new RegExp(`\\.fr\\\\:${cls}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? "";
    expect(rule("text-accent-text")).toContain(
      `var(--accent-text, ${accent.text})`,
    );
    expect(rule("bg-accent-subtle-bg")).toContain(
      `var(--accent-subtle-bg, ${accent.subtleBg})`,
    );
    expect(css).not.toContain("--fr-color-accent-text:");
  });

  it("sets a display title light, with its tracking", async () => {
    const css = await build(["fr:text-display"]);
    expect(css).toContain("--fr-text-display--font-weight: 300");
    expect(css).toContain("--fr-text-display--letter-spacing: -0.02em");
  });

  it("has no class for a value the tokens don't name", async () => {
    const strangers = [
      // Tailwind's own palette, type and radius scales are gone.
      "fr:bg-red-500",
      "fr:text-white",
      "fr:text-sm",
      "fr:rounded-lg",
      "fr:shadow-md",
      "fr:font-black",
      // Off the spacing scale.
      "fr:p-9",
      "fr:gap-11",
      "fr:h-13",
      "fr:p-0.25",
      // A legacy token.
      "fr:bg-background",
      "fr:text-muted-foreground",
    ];
    const css = await build(strangers);
    expect(strangers.filter((cls) => has(css, cls))).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* What the browser draws (#6721)                                              */
/* -------------------------------------------------------------------------- */

/** The declarations of the base layer's rule for exactly this selector. */
function baseRule(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
}

describe("what the browser and the system draw is styled from the tokens", () => {
  it("survives Tailwind's build, in the base layer under the utilities", async () => {
    const css = await build([]);
    const base = css.slice(css.indexOf("@layer base"));
    for (const selector of [
      ":root",
      "::selection",
      "*::-webkit-scrollbar",
      "*::-webkit-scrollbar-thumb",
      "*:hover::-webkit-scrollbar-thumb",
      "input:-webkit-autofill",
      ":focus-visible",
      "textarea",
      "[data-scroll-gutter]",
    ]) {
      expect(base, selector).toContain(`${selector}`);
    }
    expect(css).toContain("@supports not selector(::-webkit-scrollbar)");
  });

  it("holds a page's scroll bar room, so switching tabs never shifts it sideways", () => {
    expect(baseRule(renderFrappBase(), "[data-scroll-gutter]")).toContain(
      "scrollbar-gutter: stable",
    );
  });

  it("tells the browser the page is dark, so the controls it draws are dark", () => {
    expect(baseRule(renderFrappBase(), ":root")).toContain(
      "color-scheme: dark",
    );
  });

  it("draws a scroll bar thin and neutral, clear at rest, never in the chapter's colour", () => {
    const css = renderFrappBase();
    expect(baseRule(css, "*::-webkit-scrollbar")).toContain(
      `width: ${scrollbar.width}px`,
    );
    const thumb = baseRule(css, "*::-webkit-scrollbar-thumb");
    expect(thumb).toContain("background-color: transparent");
    expect(thumb).toContain(`border: ${scrollbar.inset}px solid transparent`);
    expect(css).toContain(`background-color: ${scrollbar.thumb}`);
    expect(css).toContain(`background-color: ${scrollbar.thumbHover}`);
    // Its own rules never read the chapter's palette.
    const bars = css.slice(css.indexOf("/* Scroll bars"));
    expect(bars).not.toContain("--accent-");
    expect(scrollbar.width - 2 * scrollbar.inset).toBeGreaterThan(0);
  });

  it("highlights selected text in the scope's chapter colour, with words that stay legible", () => {
    const css = renderFrappBase();
    const rule = baseRule(css, "::selection");
    // The border step, not the tint a selected row or a mention already
    // wears: a selection over one would vanish into it.
    expect(rule).toContain(
      `background-color: var(${accentRuntimeVar("border")}, ${accent.border})`,
    );
    expect(accent.border).not.toBe(accent.subtleBg);
    expect(rule).toContain(`color: ${color.text}`);
    expect(ratio(color.text, accent.border)).toBeGreaterThanOrEqual(AA_NORMAL);
    expect(ratio(accent.border, color.pane)).toBeGreaterThan(
      ratio(accent.subtleBg, color.pane),
    );
    expect(
      baseRule(css, ":where(input, textarea, [contenteditable])"),
    ).toContain(
      `caret-color: var(${accentRuntimeVar("text")}, ${accent.text})`,
    );
  });

  it("draws the keyboard's ring the controls draw, outranking the browser's own", () => {
    // Bare `:focus-visible`, never `:where()`: preflight's `:-moz-focusring`
    // sits in the same base layer and would win on specificity.
    const css = renderFrappBase();
    expect(css).not.toContain(":where(:focus-visible)");
    const rule = baseRule(css, ":focus-visible");
    expect(rule).toContain(`outline: 3px solid ${color.focus}`);
    expect(rule).toContain("outline-offset: 2px");
  });

  it("hides the native controls: resize handle, spinner and search cross", () => {
    const css = renderFrappBase();
    // Bare `textarea`, for the same reason: preflight sets `resize: vertical`.
    expect(css).not.toContain(":where(textarea)");
    expect(baseRule(css, "\n  textarea")).toContain("resize: none");
    expect(baseRule(css, 'input[type="number"]')).toContain(
      "appearance: textfield",
    );
    for (const part of [
      "::-webkit-inner-spin-button",
      "::-webkit-outer-spin-button",
      "::-webkit-search-cancel-button",
    ]) {
      expect(css, part).toContain(part);
    }
    expect(
      baseRule(css, 'input[type="search"]::-webkit-search-decoration'),
    ).toContain("appearance: none");
  });

  it("keeps autofill's colour off the field without delaying its own transitions", () => {
    const css = renderFrappBase();
    const rule = baseRule(
      css,
      "input:-webkit-autofill,\n  textarea:-webkit-autofill",
    );
    expect(rule).toContain("background-clip: text");
    expect(rule).toContain(`-webkit-text-fill-color: ${color.text}`);
    // A delayed `transition` would also hold the field's border changes.
    expect(rule).not.toContain("transition");
  });

  it("draws a filled field's own fill from inside while autofill clips it away (#8830)", async () => {
    const css = await build(["fr:autofill:shadow-field-autofill"]);
    expect(css).toContain(":autofill");
    expect(renderFrappCss()).toContain(
      `--shadow-field-autofill: inset 0 0 0 100vmax ${color.fillControl}`,
    );
  });

  it("stops the window bouncing vertically, leaving the sideways swipe back", () => {
    const rule = baseRule(renderFrappBase(), "html,\n  body");
    expect(rule).toContain("overscroll-behavior-y: none");
    expect(rule).not.toMatch(/overscroll-behavior:/);
  });

  it("keeps a control's words out of a drag-select, and the tap highlight off", () => {
    const css = renderFrappBase();
    expect(css).toMatch(
      /:where\(button,[^{]*\[role="menuitem"\][^{]*\{\s*-webkit-user-select: none;\s*user-select: none;/,
    );
    expect(baseRule(css, ":root")).toContain(
      "-webkit-tap-highlight-color: transparent",
    );
  });
});
