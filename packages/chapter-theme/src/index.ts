/**
 * @repo/chapter-theme
 *
 * The chapter accent engine: one seed hex in, the `--accent-*` role tokens
 * out. Implementation lives in `./engine.ts`; the flat token type, its readers
 * and the legacy key bridge live in `./accent-vars.ts`, which is a
 * dependency-free leaf so a browser bundle can import it without pulling the
 * generator in.
 *
 * Specified by `spec/ui/design-system/accent-engine.md`.
 *
 * This barrel is the `.` entrypoint and reaches the vendored Radix generator,
 * so server code imports it and client code imports
 * `@repo/chapter-theme/accent-vars` instead.
 *
 * The two-colour `derivePalette` engine that used to live here was deleted in
 * the #920 slice-9 cutover. Nothing read its output. `resolveChapterAccentColor`
 * (`apps/web/components/settings/resolve-chapter-accent.ts`) is a different
 * unit and is still live: it re-validates a stored accent against a real
 * background, and did not depend on this engine.
 */

export {
  deriveChapterPalette,
  chapterAccentVars,
  readChapterAccent,
  HOUSE_SEED,
  CHAPTER_PALETTE_ENGINE_VERSION,
  LEGACY_FILL_SURFACES,
  NEW_SURFACES,
  type ChapterAccentRoles,
  type ChapterAccentVars,
  type ChapterPalette,
  type DeriveChapterPaletteResult,
  type PaletteContrastCheck,
  // The legacy key bridge (`./accent-vars.ts` says until when).
  legacyAccentSemanticVars,
  withLegacyPaletteKeys,
  type LegacyPaletteKeys,
} from "./engine.js";

// The stress seeds the contrast suites measure; nothing that ships reads it.
export { CHAPTER_SEED_CORPUS } from "./seed-corpus.js";
