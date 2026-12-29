#!/usr/bin/env node
/**
 * Writes the files of Paul's "Frapp design system" page from the repo, so the
 * page is never a hand-kept third copy of the design system (#6448, UI
 * cutover Stage 1.5).
 *
 *   npm run design-system:page [-- --captures <dir>] [--out <dir>] [--new-index]
 *
 * The page is a private Claude artifact of the Design System type, which
 * keeps its content as files under `project/`. This script writes those files
 * to `<out>/project/` (default `.cache/design-system-page/`); a chat then
 * publishes them with the Artifact tool, because only a chat can publish. It
 * ends by printing the files it wrote as one line of JSON for that call.
 *
 * Each run replaces `<out>/project/` whole, so it only ever does that to a
 * folder it wrote: the default one, or one holding its marker
 * (`<out>/.design-system-page`). Any other non-empty `project/` stops the run.
 * A relative `--out` or `--captures` is read from where the command was run.
 *
 * Nothing here is typed in by hand:
 *
 * - `tokens.json`: every value from `packages/theme/src/tokens.ts`, each with
 *   the JSDoc line above it in that file as its usage note, and the CSS
 *   variable `packages/theme/src/frapp.css` gives it. A token with no comment
 *   of its own says whose comment it is shown under, never as if it were its
 *   own. A variable this script names that the stylesheet doesn't define
 *   stops the run, and so does a token group it has not been taught to place.
 * - `README.md` and the sections after it: copies of the repo's own pages
 *   (`SECTIONS` below), with their links pointed at the commit on GitHub.
 * - `components/<Name>/`: one per `### <Name>` in
 *   `spec/ui/design-system/frapp-ui.md`, with its capture when `--captures`
 *   holds `<Name>.png`.
 * - `components/Cover/preview.html`: the cover, drawn with the tokens.
 * - `design-system.json`, the page's index, only with `--new-index` (the
 *   first publish). A later run must not replace the live one.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_URL = "https://github.com/frapplive/Frapp";
const TOKENS_TS = "packages/theme/src/tokens.ts";
const FRAPP_CSS = "packages/theme/src/frapp.css";
const BRAND = "spec/ui/brand-identity.md";
const COMPONENTS_DOC = "spec/ui/design-system/frapp-ui.md";
const UI_DIRS = ["packages/ui/src", "apps/web/frapp/ui", "apps/mobile/frapp/ui"];
const TITLE = "Frapp design system";
const NAME = "Frapp";

/**
 * The brand book's sections after the README, in the order the page lists
 * them (it orders by path, hence the numbers). Each is a copy of `source`,
 * whole or from one heading to the next of its level.
 */
const SECTIONS = [
  {
    file: "1-rulebook.md",
    source: ".claude/skills/ui-development/rulebook.md",
  },
  {
    file: "2-rulings.md",
    source: "spec/ui/reference/MANIFEST.md",
    heading: "## Rulings after the boards",
  },
  { file: "3-tokens-guide.md", source: "spec/ui/design-system/tokens.md" },
  // 4-motion-glass-wash.md is generated below: what tokens.json can't carry.
  { file: "5-components-guide.md", source: COMPONENTS_DOC },
];
const GENERATED_SECTION = "4-motion-glass-wash.md";

/* -------------------------------------------------------------------------- */
/* Arguments and the repo                                                      */
/* -------------------------------------------------------------------------- */

const USAGE =
  "Usage: npm run design-system:page -- [--captures <dir>] [--out <dir>] [--new-index] [--by <name>]";
const DEFAULT_OUT = join(ROOT, ".cache/design-system-page");
const MARKER = ".design-system-page";

/** A mistake in how the command was typed: reported with the usage line. */
class UsageError extends Error {}

function parseArgs(argv) {
  const args = {
    out: DEFAULT_OUT,
    captures: null,
    newIndex: false,
    by: "Claude",
  };
  // `npm run` moves to the repo root, and says where it was run from.
  const from = process.env.INIT_CWD || process.cwd();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[(i += 1)];
      if (next === undefined || next.startsWith("--"))
        throw new UsageError(`${arg} needs a value.`);
      return next;
    };
    if (arg === "--out") args.out = resolve(from, value());
    else if (arg === "--captures") args.captures = resolve(from, value());
    else if (arg === "--by") args.by = value();
    else if (arg === "--new-index") args.newIndex = true;
    else throw new UsageError(`Unknown argument: ${arg}`);
  }
  return args;
}

/**
 * Empties `<out>/project/` for a fresh run, but only a folder this script
 * wrote: the default one, one with the marker beside it, or one with nothing
 * in it. Anything else is somebody's folder that happens to be named
 * `project`, and the run stops.
 */
function claimOut(out) {
  const project = join(out, "project");
  const ours = out === DEFAULT_OUT || existsSync(join(out, MARKER));
  if (existsSync(project) && !ours && readdirSync(project).length > 0) {
    throw new Error(
      `${project} already holds files this script did not write, and a run replaces that folder whole. Pass an --out whose project/ folder is empty or absent.`,
    );
  }
  rmSync(project, { recursive: true, force: true });
  mkdirSync(project, { recursive: true });
  writeFileSync(
    join(out, MARKER),
    "Written by scripts/design-system-page.mjs, which replaces project/ beside this file on every run.\n",
  );
}

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

/* -------------------------------------------------------------------------- */
/* tokens.ts: the values, and the comment above each                           */
/* -------------------------------------------------------------------------- */

/** `lineStrong` to `line-strong`, as `tokenName` in `frapp-css.ts` does. */
function kebab(key) {
  return String(key).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** The key as `frapp.css` spells it: kebab, and a dot as an underscore. */
const cssKey = (key) => kebab(key).replace(/\./g, "_");

const commentLines = (lines) =>
  lines.map((line) =>
    line
      .replace(/^\s*\/\*\*?/, "")
      .replace(/\*\/\s*$/, "")
      .replace(/^\s*\*\s?/, ""),
  );

/** A comment as one line, for a usage note or a table cell. */
function cleanComment(lines) {
  return commentLines(lines).join(" ").replace(/\s+/g, " ").trim();
}

/**
 * A comment as markdown, for where it is shown as a block: its paragraphs
 * stay paragraphs and its `- ` list stays a list, an item's wrapped lines
 * joined back onto it.
 */
function blockComment(lines) {
  const blocks = [];
  let current = null;
  for (const raw of commentLines(lines)) {
    const line = raw.trimEnd();
    if (line.trim() === "") {
      current = null;
    } else if (/^- /.test(line)) {
      if (current?.kind !== "list")
        blocks.push((current = { kind: "list", items: [] }));
      current.items.push(line.slice(2).trim());
    } else if (current?.kind === "list" && /^\s+\S/.test(line)) {
      current.items[current.items.length - 1] += ` ${line.trim()}`;
    } else if (current?.kind === "text") {
      current.text += ` ${line.trim()}`;
    } else {
      blocks.push((current = { kind: "text", text: line.trim() }));
    }
  }
  return blocks
    .map((block) =>
      block.kind === "list"
        ? block.items.map((item) => `- ${item}`).join("\n")
        : block.text,
    )
    .join("\n\n");
}

/** A comment's first sentence. */
function firstSentence(text) {
  const match = /^(.*?\.)(\s|$)/.exec(text);
  return match ? match[1] : text;
}

/**
 * For each `export const <name>`, the comment above it (as one line and as a
 * block) and, for each of its top-level keys, where its note comes from:
 *
 * - `{ own }`: the comment sits directly above the key.
 * - `{ with, text }`: the key follows a commented key with no blank line
 *   between them, so that key's comment is the nearest thing said about it
 *   (`navRowDense` under `navRow`'s). It is shown as that key's, not as
 *   this one's: the comment was written above the other name.
 * - nothing: the key has no comment near it, and is shown under the group's.
 */
function readComments(source) {
  const lines = source.split("\n");
  const blocks = {};
  for (let i = 0; i < lines.length; i += 1) {
    const open = /^export const (\w+) = [{[]/.exec(lines[i]);
    if (!open) continue;
    // The comment above the export, past any one-line `export type` that
    // sits between the two (`motion`'s comment is above `Curve`).
    let lead = [];
    let end = i - 1;
    while (
      end > 0 &&
      (lines[end].trim() === "" || /^export type .*;$/.test(lines[end]))
    )
      end -= 1;
    if (lines[end]?.trim().endsWith("*/")) {
      let start = end;
      while (start > 0 && !lines[start].trim().startsWith("/**")) start -= 1;
      lead = lines.slice(start, end + 1);
    }
    const keys = {};
    let pending = null;
    let first = null;
    let comment = null;
    for (i += 1; i < lines.length && !/^[}\]]/.test(lines[i]); i += 1) {
      const line = lines[i];
      if (comment) {
        comment.push(line);
        if (line.includes("*/")) {
          pending = cleanComment(comment);
          first = null;
          comment = null;
        }
      } else if (/^ {2}\/\*\*/.test(line)) {
        first = null;
        if (line.includes("*/")) pending = cleanComment([line]);
        else comment = [line];
      } else if (line.trim() === "") {
        pending = null;
        first = null;
      } else {
        const match = /^ {2}(?:"([^"]+)"|([A-Za-z_$][\w$]*|[0-9.]+)):/.exec(
          line,
        );
        const key = match && (match[1] ?? match[2]);
        if (key && pending) {
          keys[key] =
            first === null ? { own: pending } : { with: first, text: pending };
          if (first === null) first = key;
        }
      }
    }
    blocks[open[1]] = {
      lead: cleanComment(lead),
      leadBlock: blockComment(lead),
      keys,
    };
  }
  return blocks;
}

/**
 * What to say a token is for, and whether the words are its own. A token
 * with no comment of its own never borrows another's as if it were: it says
 * whose comment it is shown with, or which group's it sits under.
 */
function describe(comments, block, key) {
  const entry = comments[block]?.keys[String(key)];
  if (entry?.own) return { note: entry.own, own: true };
  if (entry?.with)
    return { note: `With \`${entry.with}\`: ${entry.text}`, own: false };
  const lead = comments[block]?.lead ?? "";
  return {
    note: lead
      ? `Under \`${block}\`: ${firstSentence(lead)}`
      : `Under \`${block}\`.`,
    own: false,
  };
}

/** A scale keyed by numbers reads in number order; JavaScript lists `0.5` after `16`. */
function inOrder(group) {
  const entries = Object.entries(group);
  return entries.every(([key]) => /^\d+(\.\d+)?$/.test(key))
    ? entries.sort(([a], [b]) => Number(a) - Number(b))
    : entries;
}

/**
 * Every group `tokens` exports, and every key of the two groups this script
 * places by name. A group or key that is not here stops the run, so a token
 * added to `tokens.ts` cannot be left off the page without anyone noticing:
 * teach `buildTokens` or `buildMotionGlassWash` where it goes, then add it.
 */
const KNOWN_GROUPS = [
  "color",
  "accent",
  "eventTypeColor",
  "faceTint",
  "glass",
  "wash",
  "space",
  "size",
  "radius",
  "container",
  "fontFamily",
  "monoFontFamily",
  "fontWeight",
  "type",
  "shadow",
  "layer",
  "opacity",
  "motion",
  "curve",
  "timing",
  "float",
  "scrollbar",
  "typingDots",
  "crestBreath",
  "askLight",
  "emptyPiece",
];
/** The `size` keys the page lists as Phone: the one bar at its foot. */
const PHONE_SIZES = new Set([
  "barRow",
  "barPlaces",
  "barControl",
  "tab",
  "faceStrip",
  "stripPerson",
  "tile",
  "tileWide",
  "tileShort",
  "tileEmpty",
]);
/** The `size` keys the page lists as Paper: a ticket's, a card's, a tile's and a code's sizes. */
const isPaperSize = (key) => /^(ticket|task|wall|classCard|fileTile|qrCode)/.test(key);
/**
 * The `size` keys the page lists as Layout: the window, its panes, the
 * floating layers' and a row's picker's widths, the photo viewer's side zones,
 * and an empty place's picture and words.
 * Every other size is a control's, a row's or a mark's, and stays in Size.
 */
const LAYOUT_SIZES = new Set([
  "windowInset",
  "paneGap",
  "panePad",
  "sidePanePad",
  "paneHeader",
  "paneHeaderCompact",
  "paneTitleFloor",
  "sidebar",
  "sidebarRail",
  "windowNarrow",
  "windowRail",
  "titleStrip",
  "paneNarrow",
  "screenInset",
  "notifications",
  "notificationsTall",
  "search",
  "searchList",
  "askColumn",
  "menu",
  "rowPicker",
  "popover",
  "memberCard",
  "hoverWord",
  "dialog",
  "dialogWide",
  "dialogSplit",
  "aloneWidth",
  "toast",
  "listPane",
  "boardColumn",
  "officeColumn",
  "classColumn",
  "yearColumn",
  "cityColumn",
  "companyColumn",
  "emailColumn",
  "sidePane",
  "pickerList",
  "viewerSide",
  "emptyArt",
  "emptyArtPhone",
  "emptyArtRow",
  "emptyArtRowPhone",
  "emptyLine",
  "settingsWindow",
  "settingsList",
  "lightsTile",
  "lightsSide",
  "lightsTalk",
  "schoolPage",
  "startWords",
  "startColumn",
]);
/** How large a symbol is drawn. */
const isSymbolSize = (key) => /^icon/.test(key);

/** The glass keys that are colours, and the name `frapp.css` gives each. */
const GLASS_COLOURS = {
  fill: "chrome-glass",
  fillSolid: "chrome-glass-solid",
  edge: "chrome-glass-edge",
};
/**
 * The rest are listed in the Glass table only. `fillSystem`, `sheenTint` and
 * `sheenOpacity` are the phone's (#6446): `frapp.css` gives them no variable,
 * so they are not colours on the page.
 */
const KNOWN_GLASS = [
  ...Object.keys(GLASS_COLOURS),
  "fillSystem",
  "blur",
  "sheen",
  "sheenTint",
  "sheenOpacity",
  "sheenStop",
  "scrimBlur",
];
const KNOWN_WASH = [
  "base",
  "baseMiddle",
  "angle",
  "blobs",
  "blobsPhone",
  "blobBlur",
  "height",
  "heightPhone",
];

function checkKnown(tokens) {
  const unknown = (what, keys, known) => {
    const extra = keys.filter((key) => !known.includes(key));
    if (extra.length) {
      throw new Error(
        `${TOKENS_TS} has ${what} this script does not place on the page yet: ${extra.join(", ")}. Teach scripts/design-system-page.mjs where it goes.`,
      );
    }
  };
  unknown("a token group", Object.keys(tokens), KNOWN_GROUPS);
  unknown("a glass key", Object.keys(tokens.glass), KNOWN_GLASS);
  unknown("a wash key", Object.keys(tokens.wash), KNOWN_WASH);
}

/** Every `--name: value;` the generated stylesheet defines. */
function readCssVars(css) {
  const vars = new Map();
  for (const match of css.matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm))
    vars.set(match[1], match[2]);
  return vars;
}

/* -------------------------------------------------------------------------- */
/* tokens.json                                                                 */
/* -------------------------------------------------------------------------- */

const px = (value) => (value === 0 ? "0" : `${value}px`);

function buildTokens({ tokens, comments, cssVars, uncommented }) {
  /** Stops the run when the stylesheet has no such variable. */
  const cssVar = (name) => {
    if (!cssVars.has(name)) {
      throw new Error(
        `${FRAPP_CSS} defines no ${name}. Did frapp-css.ts change how it names tokens?`,
      );
    }
    return name;
  };
  const usage = (block, key, web, phone, extra) => {
    const { note, own } = describe(comments, block, key);
    // A gap worth naming is a key left bare in a group that comments its
    // keys; a scale that only its group describes (`space`) is as written.
    const groupComments = Object.values(comments[block]?.keys ?? {}).some(
      (entry) => entry.own,
    );
    if (!own && groupComments && phone) uncommented.add(phone);
    const how = [
      web ? `Web: \`${cssVar(web)}\`.` : null,
      phone ? `Phone: \`${phone}\`.` : null,
      extra ?? null,
    ];
    return [note, ...how].filter(Boolean).join(" ");
  };
  const index = (key) =>
    /^[A-Za-z_$][\w$]*$/.test(String(key)) ? `.${key}` : `[${key}]`;

  const color = [];
  for (const [key, value] of Object.entries(tokens.color)) {
    color.push({
      name: kebab(key),
      value,
      usage: usage("color", key, `--color-${cssKey(key)}`, `color.${key}`),
    });
  }
  for (const [key, value] of Object.entries(tokens.accent)) {
    color.push({
      name: `accent-${kebab(key)}`,
      value,
      usage: usage(
        "accent",
        key,
        `--color-accent-${cssKey(key)}`,
        `accent.${key}`,
        "The default: a chapter's own palette replaces it at runtime.",
      ),
    });
  }
  for (const [key, value] of Object.entries(tokens.eventTypeColor)) {
    color.push({
      name: `event-${kebab(key)}`,
      value,
      usage: usage(
        "eventTypeColor",
        key,
        `--color-event-${cssKey(key)}`,
        `eventTypeColor.${key}`,
      ),
    });
  }
  tokens.faceTint.forEach((tint, i) => {
    const n = i + 1;
    color.push({
      name: `face-${n}`,
      value: tint.fill,
      usage: usage(
        "faceTint",
        n,
        `--color-face-${n}`,
        `faceTint[${i}].fill`,
        "The fill.",
      ),
    });
    color.push({
      name: `on-face-${n}`,
      value: tint.text,
      usage: usage(
        "faceTint",
        n,
        `--color-on-face-${n}`,
        `faceTint[${i}].text`,
        "The letters on the fill.",
      ),
    });
  });
  for (const [key, name] of Object.entries(GLASS_COLOURS)) {
    color.push({
      name,
      value: tokens.glass[key],
      usage: usage("glass", key, `--color-${name}`, `glass.${key}`),
    });
  }
  tokens.wash.base.forEach((value, i) => {
    color.push({
      name: `wash-base-${i + 1}`,
      value,
      usage: usage(
        "wash",
        "base",
        "--background-image-wash",
        `wash.base[${i}]`,
        `Stop ${i + 1} of the base gradient.`,
      ),
    });
  });
  tokens.wash.blobs.forEach((blob, i) => {
    color.push({
      name: `wash-${i + 1}`,
      value: blob.color,
      usage: usage(
        "wash",
        "blobs",
        `--color-wash-${i + 1}`,
        `wash.blobs[${i}].color`,
        `Drawn at ${blob.opacity} opacity.`,
      ),
    });
  });

  const family = (
    block,
    prefix,
    cssPrefix,
    format,
    phoneName = block,
    keep = () => true,
  ) =>
    inOrder(tokens[block])
      .filter(([key]) => keep(key))
      .map(([key, value]) => ({
        name: `${prefix}-${kebab(key)}`,
        value: format(value, key),
        usage: usage(
          block,
          key,
          `${cssPrefix}-${cssKey(key)}`,
          `${phoneName}${index(key)}`,
        ),
      }));

  const styles = Object.entries(tokens.type).map(([key, role]) => ({
    name: kebab(key),
    fontSize: px(role.size),
    lineHeight: px(role.lineHeight),
    fontWeight: tokens.fontWeight[role.weight],
    ...(role.tracking ? { letterSpacing: `${role.tracking}em` } : {}),
    usage: usage("type", key, `--text-${cssKey(key)}`, `text("${key}")`),
  }));

  return {
    name: NAME,
    version: 1,
    color: { themes: [{ id: "dark", name: "Dark" }], tokens: color },
    type: {
      families: {
        sans: `"${tokens.fontFamily}", system-ui, -apple-system, sans-serif`,
        // Code in a message: the system's own monospace, so nothing loads.
        mono: tokens.monoFontFamily,
      },
      groups: [{ name: "Text", family: "sans", styles }],
    },
    spacing: { tokens: family("space", "space", "--spacing", px) },
    radius: { tokens: family("radius", "radius", "--radius", px) },
    shadow: {
      tokens: Object.keys(tokens.shadow).map((key) => ({
        name: `shadow-${kebab(key)}`,
        // The stylesheet's own spelling, so the two can't disagree.
        value: cssVars.get(cssVar(`--shadow-${cssKey(key)}`)),
        usage: usage(
          "shadow",
          key,
          `--shadow-${cssKey(key)}`,
          `elevation("${key}")`,
        ),
      })),
    },
    // Sizes outgrew one family (the type shows at most 60 tokens in one), so
    // the window's, panes' and floating layers' widths are their own, and so
    // are the phone's bar, the things cut from paper and a symbol's sizes.
    size: {
      tokens: family(
        "size",
        "size",
        "--spacing",
        px,
        "size",
        (key) =>
          !LAYOUT_SIZES.has(key) &&
          !PHONE_SIZES.has(key) &&
          !isPaperSize(key) &&
          !isSymbolSize(key),
      ),
    },
    symbol: {
      tokens: family("size", "size", "--spacing", px, "size", isSymbolSize),
    },
    phone: {
      tokens: family("size", "size", "--spacing", px, "size", (key) =>
        PHONE_SIZES.has(key),
      ),
    },
    paper: {
      tokens: family("size", "size", "--spacing", px, "size", isPaperSize),
    },
    // The widths a pane measures itself against (#7573) sit with the layout.
    layout: {
      tokens: [
        ...family("size", "size", "--spacing", px, "size", (key) =>
          LAYOUT_SIZES.has(key),
        ),
        ...family("container", "container", "--container", px),
      ],
    },
    weight: { tokens: family("fontWeight", "weight", "--font-weight", String) },
    layer: { tokens: family("layer", "layer", "--z-index", String) },
    opacity: { tokens: family("opacity", "opacity", "--opacity", String) },
  };
}

/* -------------------------------------------------------------------------- */
/* What tokens.json has no family for                                          */
/* -------------------------------------------------------------------------- */

function buildMotionGlassWash({ tokens, comments, cssVars, stamp }) {
  const cssVar = (name) => {
    if (!cssVars.has(name)) throw new Error(`${FRAPP_CSS} defines no ${name}.`);
    return name;
  };
  const row = (cells) => `| ${cells.join(" | ")} |`;
  const table = (head, rows) =>
    [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");
  // A table cell is one line, and a pipe would end it.
  const note = (block, key) =>
    describe(comments, block, key).note.replace(/\|/g, "\\|");
  const {
    glass,
    wash,
    motion,
    curve,
    timing,
    float,
    scrollbar,
    typingDots,
    crestBreath,
    askLight,
    emptyPiece,
  } = tokens;
  // A wash blob is a colour at an opacity; a phone blob names one of those by
  // its place, with where it sits.
  const item = (entry) =>
    typeof entry !== "object"
      ? `\`${entry}\``
      : "blob" in entry
        ? `blob ${entry.blob} at ${entry.opacity}, centre ${entry.cx} ${entry.cy}, reach ${entry.r}`
        : `\`${entry.color}\` at ${entry.opacity}`;
  const shown = (value) =>
    Array.isArray(value) ? value.map(item).join(", ") : `\`${value}\``;
  return [
    "# Motion, glass and the wash",
    "",
    stamp,
    "",
    `The tokens in \`${TOKENS_TS}\` that the token tables on this page have no place for, with the comment each carries there.`,
    "",
    "## Motion",
    "",
    comments.motion.leadBlock,
    "",
    table(
      ["Class", "Duration", "Curve", "Web", "Phone"],
      Object.entries(motion).map(([key, value]) => [
        `\`${key}\``,
        `${value.duration}ms`,
        `\`${value.curve}\``,
        `\`${cssVar(`--transition-duration-${cssKey(key)}`)}\``,
        `\`motion.${key}\``,
      ]),
    ),
    "",
    table(
      ["Curve", "Cubic bezier", "For", "Web"],
      Object.entries(curve).map(([key, value]) => [
        `\`${key}\``,
        `\`${value.join(", ")}\``,
        note("curve", key),
        `\`${cssVar(`--ease-${cssKey(key)}`)}\``,
      ]),
    ),
    "",
    "## Waits",
    "",
    comments.timing.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(timing).map(([key, value]) => [
        `\`timing.${key}\``,
        `${value}ms`,
        note("timing", key),
      ]),
    ),
    "",
    "## Who is typing",
    "",
    comments.typingDots.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(typingDots).map(([key, value]) => [
        `\`typingDots.${key}\``,
        shown(value),
        note("typingDots", key),
      ]),
    ),
    "",
    "## Frapp's light",
    "",
    comments.crestBreath.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(crestBreath).map(([key, value]) => [
        `\`crestBreath.${key}\``,
        shown(value),
        note("crestBreath", key),
      ]),
    ),
    "",
    comments.askLight.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(askLight).map(([key, value]) => [
        `\`askLight.${key}\``,
        key === "strength"
          ? Object.entries(value)
              .map(([when, strength]) => `${when} \`${strength}\``)
              .join(", ")
          : shown(value),
        note("askLight", key),
      ]),
    ),
    "",
    "## An empty place's missing piece",
    "",
    comments.emptyPiece.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(emptyPiece).map(([key, value]) => [
        `\`emptyPiece.${key}\``,
        shown(value),
        note("emptyPiece", key),
      ]),
    ),
    "",
    "## Floating layers",
    "",
    comments.float.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(float).map(([key, value]) => [
        `\`float.${key}\``,
        `${value}px`,
        note("float", key),
      ]),
    ),
    "",
    "## Glass",
    "",
    comments.glass.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(glass).map(([key, value]) => [
        `\`glass.${key}\``,
        `\`${value}\``,
        note("glass", key),
      ]),
    ),
    "",
    "## The wash",
    "",
    comments.wash.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(wash).map(([key, value]) => [
        `\`wash.${key}\``,
        shown(value),
        note("wash", key),
      ]),
    ),
    "",
    "## Scroll bars",
    "",
    comments.scrollbar.leadBlock,
    "",
    table(
      ["Token", "Value", "For"],
      Object.entries(scrollbar).map(([key, value]) => [
        `\`scrollbar.${key}\``,
        shown(value),
        note("scrollbar", key),
      ]),
    ),
    "",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Copies of the repo's pages                                                  */
/* -------------------------------------------------------------------------- */

/** From `heading` to the next heading of its level or above, heading included. */
function sliceSection(markdown, heading, source) {
  const lines = markdown.split("\n");
  const start = lines.indexOf(heading);
  if (start === -1) throw new Error(`${source} has no heading "${heading}"`);
  const level = /^#+/.exec(heading)[0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const next = /^(#+) /.exec(lines[i]);
    if (next && next[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n").trimEnd();
}

/**
 * Points every repo-relative link at the file on GitHub at this commit. A
 * link to a heading on the same page, a web address and an image held as data
 * stay as they are.
 */
function rewriteLinks(markdown, source, sha) {
  const from = posix.dirname(source);
  return markdown.replace(/\]\(([^)\s]+)\)/g, (whole, target) => {
    if (/^(https?:|mailto:|data:|#)/.test(target)) return whole;
    const [path, anchor] = target.split("#");
    const resolved = posix.normalize(posix.join(from, path));
    if (resolved.startsWith("..")) return whole;
    const kind =
      existsSync(join(ROOT, resolved)) && !/\.[A-Za-z0-9]+$/.test(resolved)
        ? "tree"
        : "blob";
    return `](${REPO_URL}/${kind}/${sha}/${resolved}${anchor ? `#${anchor}` : ""})`;
  });
}

function copySection({ source, heading }, { sha, shortSha }) {
  let body = read(source);
  if (heading) {
    // The page titles a section by its first `#` heading.
    body = sliceSection(body, heading, source).replace(/^#+ /, "# ");
  }
  const lines = rewriteLinks(body, source, sha).split("\n");
  const title = lines.findIndex((line) => line.startsWith("# "));
  const from = `Copied from [\`${source}\`](${REPO_URL}/blob/${sha}/${source}) at commit ${shortSha}.`;
  lines.splice(title + 1, 0, "", from);
  return `${lines.join("\n").trimEnd()}\n`;
}

function buildReadme({ sha, stamp }) {
  const section = sliceSection(read(BRAND), "## 4. Direction map", BRAND).split(
    "\n",
  );
  // The section's own body, from its direction paragraph on: the heading and
  // the dated "Rewritten" note above it are about the spec, not the system.
  const start = section.findIndex((line) => line.startsWith("Frapp is "));
  if (start === -1)
    throw new Error(
      `${BRAND} § 4 no longer opens its direction with "Frapp is "`,
    );
  const end = section.findIndex(
    (line, i) => i > start && line.trim() === "---",
  );
  const body = section
    .slice(start, end === -1 ? section.length : end)
    .join("\n")
    .trimEnd();
  return [
    `# ${TITLE}`,
    "",
    stamp,
    "",
    `What follows is copied from the repo: the direction below from [\`${BRAND}\`](${REPO_URL}/blob/${sha}/${BRAND}) § 4, then the UI rulebook, Paul's rulings, the tokens and the components.`,
    "",
    rewriteLinks(body, BRAND, sha),
    "",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Components                                                                  */
/* -------------------------------------------------------------------------- */

/** `## <group>` then `### <Name>` per component: the shape frapp-ui.md keeps. */
function readComponents(markdown, warnings) {
  const components = [];
  let group = null;
  let current = null;
  for (const line of markdown.split("\n")) {
    const h2 = /^## (.+)$/.exec(line);
    const h3 = /^### (.+)$/.exec(line);
    if (h2) {
      group = h2[1].trim();
      current = null;
    } else if (h3) {
      const name = h3[1].trim();
      if (
        /^[A-Z][A-Za-z0-9]*$/.test(name) &&
        name !== "Cover" &&
        name !== "Gallery"
      ) {
        current = { name, group, lines: [] };
        components.push(current);
      } else {
        current = null;
        warnings.push(
          `${COMPONENTS_DOC}: "### ${name}" is not a component name (one PascalCase word), so it gets no card.`,
        );
      }
    } else if (current) {
      current.lines.push(line);
    }
  }
  return components;
}

const pascal = (file) =>
  file
    .replace(/\.[a-z.]+$/, "")
    .split(/[-_.]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

/** Component files by name, from the shared folder and the two `frapp/ui/` ones that exist. */
function readCode() {
  const byName = new Map();
  for (const dir of UI_DIRS) {
    if (!existsSync(join(ROOT, dir))) continue;
    for (const entry of readdirSync(join(ROOT, dir), {
      withFileTypes: true,
      recursive: true,
    })) {
      if (
        !entry.isFile() ||
        !/\.tsx$/.test(entry.name) ||
        /\.(spec|test)\./.test(entry.name)
      )
        continue;
      const path = posix.join(
        dir,
        relative(join(ROOT, dir), join(entry.parentPath, entry.name))
          .split("\\")
          .join("/"),
      );
      const name = pascal(entry.name);
      byName.set(name, [...(byName.get(name) ?? []), path]);
    }
  }
  return byName;
}

/** A PNG's width and height, from its header. */
function pngSize(buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

const PREVIEW_STYLE = [
  "html, body { margin: 0; background: var(--ground); color: var(--text-muted); }",
  'body { font: 13px/19px var(--font-sans, "Figtree", system-ui, sans-serif); }',
  "img { display: block; max-width: 100%; height: auto; }",
  "p { margin: 0; padding: 12px 14px; }",
  "code { color: var(--text); }",
].join("\n");

function previewHtml({ group, images, fallback }) {
  const shown = images.map((image) => ({ ...image, ...pngSize(image.bytes) }));
  // The card lays a preview out about 960 wide and scales a wider picture down.
  const height = shown.length
    ? shown.reduce(
        (sum, image) =>
          sum + Math.ceil(image.height * Math.min(1, 960 / image.width)),
        0,
      )
    : 44;
  const marker = `<!-- @dsCard${group ? ` group="${escapeHtml(group)}"` : ""} height=${Math.min(4000, Math.max(40, height))} -->`;
  const body = shown.length
    ? shown
        .map(
          (image) =>
            `<img alt="${escapeHtml(image.alt)}" width="${image.width}" height="${image.height}" src="data:image/png;base64,${image.bytes.toString("base64")}">`,
        )
        .join("\n")
    : `<p>${fallback}</p>`;
  return `${marker}\n<!doctype html>\n<meta charset="utf-8">\n<style>\n${PREVIEW_STYLE}\n</style>\n${body}\n`;
}

/* -------------------------------------------------------------------------- */
/* The cover                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The cover the page shows above the brand book: 960 by 288, the name bottom
 * left on the ground, and on the right the wash's three colours as floating
 * panes over a grid of tiles. Every fill and corner is one of the tokens
 * above, read from the page's compiled `tokens.css`.
 */
function buildCover({ tokens, date }) {
  const inset = tokens.size.windowInset;
  const gap = tokens.size.paneGap;
  const tile = tokens.space[10];
  const pitch = tile + gap;
  const height = 288;
  const left = 480;
  const slab = { x: left, y: inset, w: 144, h: height - inset * 2 };
  const topY = inset;
  const topH = 108;
  const rust = { x: slab.x + slab.w + gap, y: topY, w: 168, h: topH };
  const teal = {
    x: rust.x + rust.w + gap,
    y: topY,
    w: 960 - (rust.x + rust.w + gap) + gap,
    h: topH,
  };
  const gridX = rust.x;
  const gridY = topY + topH + gap;
  // [column, row, columns wide, class]; a pill is the main button's shape.
  const units = [
    [0, 0, 1, "gold"],
    [1, 0, 2, "violet"],
    [3, 0, 1, "rust"],
    [4, 0, 1, "teal"],
    [5, 0, 2, "teal"],
    [0, 1, 2, "rust"],
    [2, 1, 1, "violet"],
    [3, 1, 2, "violet"],
    [5, 1, 2, "rust"],
    [0, 2, 3, "main pill"],
    [3, 2, 1, "teal"],
    [4, 2, 1, "gold"],
    [5, 2, 2, "violet"],
  ];
  const rect = ({ x, y, w, h }, cls) =>
    `  <rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const tiles = units.map(([column, row, wide, cls]) =>
    rect(
      {
        x: gridX + column * pitch,
        y: gridY + row * pitch,
        w: wide * tile + (wide - 1) * gap,
        h: tile,
      },
      `tile ${cls}`,
    ),
  );
  return `<!-- @dsCard height=${height} -->
<!doctype html>
<meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@300;400&display=swap">
<style>
html, body { margin: 0; background: var(--ground); }
.cover { position: relative; width: 960px; height: ${height}px; overflow: hidden; background: var(--ground); font-family: var(--font-sans, "${tokens.fontFamily}", system-ui, sans-serif); }
svg { position: absolute; inset: 0; }
.words { position: absolute; left: ${tokens.size.panePad}px; bottom: ${tokens.space[6]}px; max-width: 440px; }
.name { margin: 0; color: var(--text); font-size: 120px; line-height: 0.95; font-weight: ${tokens.fontWeight.light}; letter-spacing: ${tokens.type.displayLarge.tracking}em; }
.line { margin: ${tokens.space[2]}px 0 0; color: var(--text-muted); font-size: ${tokens.type.meta.size}px; line-height: ${tokens.type.meta.lineHeight}px; }
.pane { rx: var(--radius-pane); }
.tile { rx: var(--radius-tile); }
.pill { rx: ${tile / 2}px; }
.violet { fill: var(--wash-1); }
.rust { fill: var(--wash-2); }
.teal { fill: var(--wash-3); }
.gold { fill: var(--house-gold); }
.main { fill: var(--main-button); }
</style>
<div class="cover">
<svg viewBox="0 0 960 ${height}" width="960" height="${height}" aria-hidden="true">
  <!--
    Blocks: wash-1 ${slab.w} by ${slab.h}, wash-2 ${rust.w} by ${rust.h}, wash-3 ${teal.w} by ${teal.h} (off the right edge), house-gold and main-button as tiles.
    Arrangement: panes floating ${inset} from the edge with ${gap} between them, the way the window is laid out (size-window-inset, size-pane-gap).
    Pattern: tiles cut by the radius tokens, some merged two wide, the main button's pill among them. Frapp is rows and controls on floating panes, so the pattern is its own controls.
    Steps and radii: space-10 tiles on a ${pitch} pitch, radius-pane on the blocks, radius-tile on the tiles, a pill at half its height.
  -->
${[rect(slab, "pane violet"), rect(rust, "pane rust"), rect(teal, "pane teal"), ...tiles].join("\n")}
</svg>
<div class="words">
  <p class="name">${NAME}</p>
  <p class="line">Generated from the repo on ${date}</p>
</div>
</div>
`;
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

export async function generate(argv = [], overrides = {}) {
  const args = parseArgs(argv);
  const warnings = [];
  const sha = git("rev-parse", "HEAD");
  const shortSha = git("rev-parse", "--short", "HEAD");
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const stamp = `Generated from the repo on ${date} (commit ${shortSha}) by \`npm run design-system:page\`. Change the repo and run it again; an edit made on this page is lost at the next run.`;

  // `overrides.tokens` stands in for the module in a test of the guards below.
  const tokens =
    overrides.tokens ??
    (await import(pathToFileURL(join(ROOT, TOKENS_TS)).href)).tokens;
  checkKnown(tokens);
  const comments = readComments(read(TOKENS_TS));
  const cssVars = readCssVars(read(FRAPP_CSS));
  const uncommented = new Set();

  const files = new Map();
  files.set(
    "project/tokens.json",
    `${JSON.stringify(buildTokens({ tokens, comments, cssVars, uncommented }), null, 2)}\n`,
  );
  if (uncommented.size) {
    warnings.push(
      `${uncommented.size} tokens have no comment of their own in ${TOKENS_TS}, so the page shows each under another's: ${[...uncommented].join(", ")}.`,
    );
  }
  files.set("project/README.md", buildReadme({ sha, stamp }));
  for (const section of SECTIONS) {
    files.set(
      `project/${section.file}`,
      copySection(section, { sha, shortSha }),
    );
  }
  files.set(
    `project/${GENERATED_SECTION}`,
    buildMotionGlassWash({ tokens, comments, cssVars, stamp }),
  );

  const components = readComponents(read(COMPONENTS_DOC), warnings);
  const code = readCode();
  const captures =
    args.captures && existsSync(args.captures)
      ? readdirSync(args.captures)
      : [];
  if (args.captures && !existsSync(args.captures))
    warnings.push(`--captures ${args.captures} does not exist.`);
  for (const component of components) {
    const paths = code.get(component.name) ?? [];
    if (code.size && !paths.length) {
      warnings.push(
        `${COMPONENTS_DOC} describes ${component.name}, and no file in ${UI_DIRS.join(" or ")} is named for it.`,
      );
    }
    const text = rewriteLinks(
      component.lines.join("\n").trim(),
      COMPONENTS_DOC,
      sha,
    );
    files.set(
      `project/components/${component.name}/README.md`,
      `# ${component.name}\n\n${text}\n`,
    );
    const capture = `${component.name}.png`;
    const images = captures.includes(capture)
      ? [
          {
            alt: `${component.name}, as the gallery draws it`,
            bytes: readFileSync(join(args.captures, capture)),
          },
        ]
      : [];
    const where = paths.length
      ? paths.map((path) => `<code>${path}</code>`).join(", ")
      : "not in the code yet";
    files.set(
      `project/components/${component.name}/preview.html`,
      previewHtml({
        group: component.group,
        images,
        fallback: `No capture yet. Code: ${where}.`,
      }),
    );
  }
  const described = new Set(components.map((component) => component.name));
  for (const [name, paths] of code) {
    if (!described.has(name))
      warnings.push(
        `${paths.join(", ")} has no "### ${name}" in ${COMPONENTS_DOC}.`,
      );
  }
  const galleries = captures
    .filter((file) => /^gallery-.*\.png$/.test(file))
    .sort();
  if (galleries.length) {
    files.set(
      "project/components/Gallery/README.md",
      `# Gallery\n\nThe component galleries as captured on ${date} (commit ${shortSha}): ${galleries.map((file) => `\`${file}\``).join(", ")}.\n`,
    );
    files.set(
      "project/components/Gallery/preview.html",
      previewHtml({
        group: "Gallery",
        images: galleries.map((file) => ({
          alt: file.replace(/\.png$/, ""),
          bytes: readFileSync(join(args.captures, file)),
        })),
      }),
    );
  }
  files.set(
    "project/components/Cover/preview.html",
    buildCover({ tokens, date }),
  );

  if (args.newIndex) {
    const at = now.toISOString();
    const index = {
      v: 3,
      layout: "files",
      createdOnFiles: { v: 1, at },
      title: TITLE,
      namespace: NAME,
      libraries: [],
      sections: {},
      groups: [],
      assetGroups: {},
      blobs: {},
      docs: { sections: [] },
      lastChange: {
        by: args.by,
        at,
        via: "Claude Code",
        note: `Generated from the repo at commit ${shortSha}.`,
      },
    };
    files.set(
      "project/design-system.json",
      `${JSON.stringify(index, null, 2)}\n`,
    );
  }

  claimOut(args.out);
  for (const [path, content] of files) {
    mkdirSync(dirname(join(args.out, path)), { recursive: true });
    writeFileSync(join(args.out, path), content);
  }
  return { out: args.out, files: [...files.keys()], warnings };
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    const { out, files, warnings } = await generate(process.argv.slice(2));
    for (const warning of warnings) console.warn(`warning: ${warning}`);
    console.error(
      `Wrote ${files.length} files under ${relative(ROOT, out) || out}/`,
    );
    console.log(JSON.stringify(files));
  } catch (error) {
    console.error(`error: ${error.message}`);
    if (error instanceof UsageError) console.error(USAGE);
    process.exitCode = 1;
  }
}
