/**
 * The palette's shape and its readers, in their own module so a browser can
 * import them without the engine behind them.
 *
 * `deriveChapterPalette` runs server-side (accent-engine.md §1) and pulls in
 * the vendored Radix generator and `colorjs.io`; a client only ever reads an
 * already-generated palette. Importing this through `./engine.js` would put
 * all of that in the web bundle to read seven strings, so the pure part lives
 * here and `engine.ts` re-exports it for the server callers that want both.
 *
 * It is also the one file in this package a bundler resolves directly, which is
 * why it has **no relative imports at all**: the rest of the package carries the
 * `.js` specifiers NodeNext requires of the API build, and those do not resolve
 * against `.ts` sources in a bundler.
 *
 * That is why `ChapterPalette` lives here rather than beside the generator that
 * produces it. The type is the contract *between* the two (the engine fills it
 * in, a client reads it), so a leaf module owning it leaves one edge
 * (`engine.ts` → here) instead of a cycle. `engine.ts` re-exports it, so no
 * consumer has to know where it sits.
 */

/**
 * The house default seed (accent-engine.md §3): the accent a chapter gets
 * until it picks its own. Not a separate palette: it runs the same pipeline.
 * It is here, not beside the generator, so a client can read it without the
 * engine behind it: the chapter wizard and the accent picker default to it
 * (`DEFAULT_CHAPTER_ACCENT` in `@repo/hooks/chapter-identity`).
 */
export const HOUSE_SEED = "#DDB844";

/** Every token `deriveChapterPalette` guarantees, as CSS custom properties. */
export interface ChapterPalette {
  "--accent-primary": string;
  "--accent-hover": string;
  "--accent-ring": string;
  "--accent-subtle-bg": string;
  "--accent-border": string;
  "--accent-text": string;
  /** The generator's contrast color: text and icons on `accent-primary`. */
  "--accent-on-primary": string;
  /** Translucent counterparts; alpha steps map 1:1 to their solid steps (§2). */
  "--accent-primary-alpha": string;
  "--accent-hover-alpha": string;
  "--accent-ring-alpha": string;
  "--accent-subtle-bg-alpha": string;
  "--accent-border-alpha": string;
  "--accent-text-alpha": string;
}

/**
 * The seven solid roles a surface paints with, as the new UI's tokens name
 * them. The alpha family is not among them, so a palette needs only these to
 * be painted. Values are the stored strings, unchanged.
 */
export interface ChapterAccentRoles {
  primary: string;
  hover: string;
  ring: string;
  subtleBg: string;
  border: string;
  text: string;
  /** Text and icons on `primary`, and on `hover`. */
  onPrimary: string;
}

/** The custom properties the new UI's stylesheet reads the chapter accent from. */
export type ChapterAccentVars = Record<
  | "--accent-primary"
  | "--accent-hover"
  | "--accent-ring"
  | "--accent-subtle-bg"
  | "--accent-border"
  | "--accent-text"
  | "--accent-on-primary",
  string
>;

/**
 * The seven roles of `palette` under one key set, or `null` unless every one
 * of them is there as a string.
 */
function rolesUnder(
  palette: object,
  prefix: "--accent-" | "--signet-accent-",
): ChapterAccentRoles | null {
  const read = (role: string): unknown =>
    Reflect.get(palette, `${prefix}${role}`);
  const primary = read("primary");
  const hover = read("hover");
  const ring = read("ring");
  const subtleBg = read("subtle-bg");
  const border = read("border");
  const text = read("text");
  const onPrimary = read("on-primary");
  if (
    typeof primary !== "string" ||
    typeof hover !== "string" ||
    typeof ring !== "string" ||
    typeof subtleBg !== "string" ||
    typeof border !== "string" ||
    typeof text !== "string" ||
    typeof onPrimary !== "string"
  ) {
    return null;
  }
  return { primary, hover, ring, subtleBg, border, text, onPrimary };
}

/**
 * The seven solid roles of a stored palette, or `null` when it does not carry
 * a whole set. The phone paints from the roles; web hands them to
 * {@link chapterAccentVars}.
 *
 * `chapters.theme_palette` is a `jsonb` blob, and the contract types it
 * `{ [key: string]: unknown }`, so a client has to check it before painting
 * from it. All-or-nothing: half a map is worse than none, because one
 * chapter's primary beside the house ring is not a consistent palette.
 *
 * Reads the `--accent-*` keys when all seven are there. Otherwise it reads the
 * legacy keys (see the bridge below), which is all a row holds until the
 * version-5 sweep reaches it, and all an API that predates version 5 sends.
 * The two sets are never mixed: a row is read from one or the other. The
 * fallback is deleted with the bridge.
 */
export function readChapterAccent(
  palette: object | null | undefined,
): ChapterAccentRoles | null {
  if (!palette) return null;
  return (
    rolesUnder(palette, "--accent-") ?? rolesUnder(palette, "--signet-accent-")
  );
}

/**
 * The CSS custom properties the new UI's stylesheet
 * (`packages/theme/src/frapp.css`) reads the chapter accent from, for the
 * roles {@link readChapterAccent} returned.
 *
 * It exists so a surface makes one call and the names it writes onto `:root`
 * have one owner: a stylesheet that renames a property changes this map, not
 * every caller.
 */
export function chapterAccentVars(
  roles: ChapterAccentRoles,
): ChapterAccentVars {
  return {
    "--accent-primary": roles.primary,
    "--accent-hover": roles.hover,
    "--accent-ring": roles.ring,
    "--accent-subtle-bg": roles.subtleBg,
    "--accent-border": roles.border,
    "--accent-text": roles.text,
    "--accent-on-primary": roles.onPrimary,
  };
}

/*
 * The legacy bridge. Everything below this line exists for readers that
 * predate the `--accent-*` keys, and is deleted with them. Two readers, two
 * dates:
 *
 * - Shipped phone builds read the `--signet-accent-*` keys off the palette the
 *   API serves (`apps/mobile/lib/chapter-branding.ts`), and a store binary
 *   keeps doing so until its user updates. So the API stores and sends both
 *   key sets (`withLegacyPaletteKeys`, called once, in the API's
 *   `buildChapterPalette`) until every build in
 *   `apps/mobile/store/shipped-builds.json` reads the new ones. The contract
 *   types the palette as a free-form object, so `check:api-breaking:shipped`
 *   cannot see inside it: `chapter-palette.spec.ts` in the API is what holds
 *   both sets in place.
 * - The legacy web dashboard maps the same keys onto its stylesheet
 *   (`legacyAccentSemanticVars`). It goes at the cutover sweep (#6461).
 */

/** The thirteen palette keys as shipped phone builds and the legacy web read them. */
export interface LegacyPaletteKeys {
  "--signet-accent-primary": string;
  "--signet-accent-hover": string;
  "--signet-accent-ring": string;
  "--signet-accent-subtle-bg": string;
  "--signet-accent-border": string;
  "--signet-accent-text": string;
  "--signet-accent-on-primary": string;
  "--signet-accent-primary-alpha": string;
  "--signet-accent-hover-alpha": string;
  "--signet-accent-ring-alpha": string;
  "--signet-accent-subtle-bg-alpha": string;
  "--signet-accent-border-alpha": string;
  "--signet-accent-text-alpha": string;
}

/**
 * A palette under both key sets, each legacy key equal to its `--accent-*`
 * twin. What the API stores and serves while a shipped phone build still reads
 * the legacy keys; the comment above says until when.
 */
export function withLegacyPaletteKeys(
  palette: ChapterPalette,
): ChapterPalette & LegacyPaletteKeys {
  return {
    ...palette,
    "--signet-accent-primary": palette["--accent-primary"],
    "--signet-accent-hover": palette["--accent-hover"],
    "--signet-accent-ring": palette["--accent-ring"],
    "--signet-accent-subtle-bg": palette["--accent-subtle-bg"],
    "--signet-accent-border": palette["--accent-border"],
    "--signet-accent-text": palette["--accent-text"],
    "--signet-accent-on-primary": palette["--accent-on-primary"],
    "--signet-accent-primary-alpha": palette["--accent-primary-alpha"],
    "--signet-accent-hover-alpha": palette["--accent-hover-alpha"],
    "--signet-accent-ring-alpha": palette["--accent-ring-alpha"],
    "--signet-accent-subtle-bg-alpha": palette["--accent-subtle-bg-alpha"],
    "--signet-accent-border-alpha": palette["--accent-border-alpha"],
    "--signet-accent-text-alpha": palette["--accent-text-alpha"],
  };
}

/**
 * Legacy UI only. Deleted at the cutover sweep (#6461).
 *
 * The seven legacy keys {@link legacyAccentSemanticVars} reads. The alpha
 * family is not bridged, so a palette needs only these to be painted.
 */
export const LEGACY_PALETTE_ROLES = [
  "--signet-accent-primary",
  "--signet-accent-hover",
  "--signet-accent-ring",
  "--signet-accent-subtle-bg",
  "--signet-accent-border",
  "--signet-accent-text",
  "--signet-accent-on-primary",
] as const;

/** Legacy UI only. Deleted at the cutover sweep (#6461). The part of a stored palette the legacy web bridge reads. */
export type LegacyPaletteRoles = Pick<
  LegacyPaletteKeys,
  (typeof LEGACY_PALETTE_ROLES)[number]
>;

/**
 * Legacy UI only. Deleted at the cutover sweep (#6461).
 *
 * Whether a stored palette carries every legacy key the bridge reads.
 * All-or-nothing, for the reason on {@link readChapterAccent}: a row inserted
 * without a palette (until the stale-palette sweep reaches it) fails, and half
 * a map is worse than none.
 */
export function hasLegacyPaletteRoles(
  palette: object,
): palette is LegacyPaletteRoles {
  return LEGACY_PALETTE_ROLES.every(
    (key) => typeof Reflect.get(palette, key) === "string",
  );
}

/**
 * Legacy UI only. Deleted at the cutover sweep (#6461).
 *
 * The legacy `--signet-accent-*` keys under the semantic names the legacy web
 * stylesheet (`packages/theme/src/signet.css`) gives the accent slot. A pure
 * function of an already-generated palette: it never re-runs the generator, so
 * the §8 contrast guarantees carry through unchanged.
 *
 * ## Why this is not what gets stored
 *
 * `chapters.theme_palette` is applied by a client that maps these roles onto
 * `:root` (`apps/web/lib/hooks/use-chapter-theme.ts`). The shape written under
 * a name has to match how the stylesheet stores it: web's first stylesheet
 * once defined `--primary` as an **HSL triple** (`30 45% 32%`) that the Tailwind
 * preset wrapped in `hsl(...)`, so a hex written under that name produced the
 * invalid `hsl(#C49A3A)` and every primary-colored surface on the dashboard
 * lost its color at once.
 *
 * That hazard is gone. #1143 moved `--ring` and the old sidebar family to
 * complete colour values read as bare `var(--token)`, and the #920 groundwork
 * moved the rest, so the stylesheet has exactly one format: every token is a
 * complete colour (`spec/ui/design-system/accent-engine.md` §6). That sidebar
 * family has since been deleted outright; only `--ring` survives, and it is
 * written from `--signet-accent-ring` by the mapping below.
 *
 * The persisted map stayed namespaced anyway, because a namespaced field is
 * additive and cannot collide with anything a surface has not opted into. This
 * mapping is that opt-in. `apps/web` took that step in the #920 shell slice
 * and calls this on every chapter resolve; the legacy phone screens have no
 * stylesheet at all and read the namespaced keys directly.
 */
export function legacyAccentSemanticVars(
  palette: LegacyPaletteRoles,
): Record<string, string> {
  return {
    "--primary": palette["--signet-accent-primary"],
    "--primary-hover": palette["--signet-accent-hover"],
    "--primary-foreground": palette["--signet-accent-on-primary"],
    "--ring": palette["--signet-accent-ring"],
    "--accent-subtle": palette["--signet-accent-subtle-bg"],
    "--accent-border": palette["--signet-accent-border"],
    "--accent-text": palette["--signet-accent-text"],
  };
}
