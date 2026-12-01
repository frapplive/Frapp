import {
  CHAPTER_PALETTE_ENGINE_VERSION,
  deriveChapterPalette,
  withLegacyPaletteKeys,
} from '@repo/chapter-theme';
import type { ChapterBranding } from '@repo/validation';

/**
 * The brand colors a chapter stores. `accent` is the accent engine's seed, and
 * it is the only one — the second colour (`dark`) existed solely to feed the
 * legacy web token map and went with it in the #920 slice-9 cutover.
 */
export type ChapterBrandColors = { accent?: string };

/**
 * The branding block a chapter submits at onboarding or through the config
 * PATCH, as the application layer reads it.
 *
 * Reused from `@repo/validation` rather than restated: `ChapterBrandingSchema`
 * is the branding shape the web's config PATCH body (`PatchChapterConfig`)
 * declares, so this binds the two writers here to the same declaration the
 * client writes through. `NonNullable` because that schema is `.optional()` at
 * its use site and the optionality belongs to the field, not the shape.
 * `Chapter.branding` stays the untyped `Record<string, unknown>` jsonb column
 * it is persisted as.
 *
 * The interface layer's `BrandingDto` remains the request-time class-validator
 * surface — the application layer may not import it (dependency-cruiser
 * `api-application-not-to-interface`), and the controllers are where the two
 * meet; `interface/dtos/service-input-coverage.type-check.ts` is what proves the DTO's
 * keys are all present here.
 *
 * **Known divergence, not introduced here:** `ChapterBrandingSchema` accepts a
 * 3-digit hex accent (`#ABC`); `BrandingColorsDto`'s `HEX_COLOR_PATTERN`
 * requires 6. No client parses with the schema today (#2844), so the looser
 * regex reaches no request; a client that started validating against it could
 * send an accent the API rejects with a 400. The shapes agree, so this type
 * reuse is sound; the regexes are a separate decision about which spellings
 * Frapp accepts.
 */
export type ChapterBrandingInput = NonNullable<ChapterBranding>;

/**
 * One accent-engine §8 check that came back below its floor: 4.5:1 for a text
 * role (`failedContrastChecks`), 3:1 for the `accent-primary` fill or its
 * `accent-hover` shade (`failedFillChecks`).
 */
export type FailedContrastCheck = {
  role: string;
  against: string;
  ratio: number;
};

export type ChapterPaletteBuild = {
  /**
   * The accent role map as stored and served: the engine's `--accent-*` keys,
   * and each one again under its legacy `--signet-accent-*` name (see
   * `buildChapterPalette`).
   */
  palette: Record<string, string>;
  /**
   * `CHAPTER_PALETTE_ENGINE_VERSION` of the engine that produced `palette`.
   * Persisted beside it, never without it: see `chapterPaletteColumns`.
   */
  engineVersion: number;
  /** True when the accent seed failed to parse and house gold was substituted. */
  invalidSeed: boolean;
  /**
   * Text-contrast checks that came back below AA, under the engine's role
   * names. Empty in the normal case. A route that returns them to a client
   * sends `disclosedContrastChecks` instead.
   */
  failedContrastChecks: FailedContrastCheck[];
  /**
   * `accent-primary` and `accent-hover` fill checks that came back below the
   * §8 3:1 floor (#2541, #2586).
   * Always empty unless the generator changed under the engine, so it is logged
   * and never sent to a client: nothing the officer chose caused it. Every
   * route that returns a build picks the fields it discloses, as
   * `ChapterConfigService.recomputeAndPersistPalette` does.
   */
  failedFillChecks: FailedContrastCheck[];
};

/**
 * Builds a chapter's complete `theme_palette` from its brand colors.
 *
 * One implementation for all three writers — onboarding, the config PATCH /
 * recompute endpoint, and the Settings accent save — and for the stale-palette
 * sweep that re-runs it over stored rows when the engine changes (#1165). The
 * writers had drifted into three shapes with three different notions of when a
 * palette gets written, which is how `theme_palette` ended up frozen at its
 * onboarding value for every chapter that later edited its accent from
 * Settings.
 *
 * **The map is always produced.** `accent-engine.md` §3 defines the no-accent
 * case as the house seed run through the same pipeline, not as an absent
 * palette, and `deriveChapterPalette` resolves an absent or unparseable seed
 * to house gold on its own. There is no longer a conditional half: before
 * slice 9 a second token map was produced only when a brand colour was
 * supplied, so a palette could hold one map or both.
 *
 * **Both key sets, added here and nowhere else.** The engine returns the
 * `--accent-*` keys. Phone builds already in the stores read the same roles
 * under `--signet-accent-*` (`apps/mobile/lib/chapter-branding.ts`), so the
 * map written is `withLegacyPaletteKeys(...)`: every key twice, with equal
 * values. Every path that stores or returns a palette takes it from this
 * build, so none maps keys itself. The legacy keys go when every build in
 * `apps/mobile/store/shipped-builds.json` reads the new ones. The contract
 * types `theme_palette` as a free-form object, so
 * `check:api-breaking:shipped` cannot see a dropped key:
 * `chapter-palette.spec.ts` is what fails.
 *
 * **Never throws, and no writer catches it if it did.** All three writers call
 * it bare: `ChapterOnboardingService.buildPalette`,
 * `ChapterConfigService.recomputePalette`, and `ChapterService`'s accent save.
 * (The sweep does catch, per row, only so one bad row cannot end a tick.)
 * Onboarding is the worst of the three — its call runs *before*
 * `ChapterService.create`, so a throw here fails chapter creation outright
 * rather than degrading the palette. (This paragraph used to claim onboarding
 * wrapped the call in a try/catch returning `null`; it has not since #1147
 * replaced the wrapped legacy call with this one — corrected 2026-09-07, and
 * the history 2026-09-23. The rule is unchanged, only the consequence it
 * names.)
 */
export function buildChapterPalette(
  colors: ChapterBrandColors,
): ChapterPaletteBuild {
  const derived = deriveChapterPalette(colors.accent);

  return {
    palette: { ...withLegacyPaletteKeys(derived.palette) },
    engineVersion: CHAPTER_PALETTE_ENGINE_VERSION,
    invalidSeed: derived.invalidSeed,
    failedContrastChecks: derived.contrastChecks
      .filter((check) => !check.passes)
      .map(({ role, against, ratio }) => ({ role, against, ratio })),
    failedFillChecks: derived.fillChecks
      .filter((check) => !check.passes)
      .map(({ role, against, ratio }) => ({ role, against, ratio })),
  };
}

/**
 * A build's failed text-contrast checks as a response sends them: the same
 * checks, with each role named by its legacy `--signet-accent-*` key.
 *
 * The values of `failedContrastChecks[].role` and `.against` are read, not
 * only shown: the legacy Settings accent tab picks its sentence by comparing
 * them (`describeFailedContrastCheck` in
 * `apps/web/components/settings/settings-accent-tab.tsx`), and falls back to
 * printing the raw names for a pair it does not know. That screen is frozen,
 * so the names it was written against stay on the wire until it is deleted at
 * the cutover sweep (#6461); the routes then return
 * `build.failedContrastChecks` as it is. A hex `against` passes through.
 */
export function disclosedContrastChecks(
  build: ChapterPaletteBuild,
): FailedContrastCheck[] {
  const legacyName = (name: string) =>
    name.startsWith('--accent-') ? name.replace('--', '--signet-') : name;
  return build.failedContrastChecks.map(({ role, against, ratio }) => ({
    role: legacyName(role),
    against: legacyName(against),
    ratio,
  }));
}

/**
 * The columns a palette write sets, always together (#1165).
 *
 * `theme_palette_engine_version` is how a stored palette says which engine
 * wrote it, and the hourly sweep (`ScheduledJobsService.sweepStalePalettes`)
 * recomputes any row that is behind the running engine. A palette written
 * without its stamp therefore reads as stale and gets recomputed on the next
 * tick, which is harmless. A stamp written without its palette would mark a
 * stale fill current and hide it from the sweep for good. Spreading this
 * object, rather than naming the columns at each call site, is what keeps the
 * two from ever parting.
 *
 * Every writer uses it: onboarding, the config recompute, the Settings accent
 * save, and the sweep itself.
 */
export function chapterPaletteColumns(build: ChapterPaletteBuild): {
  theme_palette: Record<string, string>;
  theme_palette_engine_version: number;
} {
  return {
    theme_palette: build.palette,
    theme_palette_engine_version: build.engineVersion,
  };
}

/**
 * A failing ratio to two decimals, truncated rather than rounded: the line says
 * the check fell below its floor, and rounding would log a 4.4954 as "4.50:1"
 * under "below AA". The epsilon keeps a float a hair under a hundredth from
 * losing it. The Settings page truncates the text-check ratios a save returns
 * for the same reason, to one decimal (`formatFailingRatio` in
 * `apps/web/components/settings/accent-preview-ink.ts`).
 */
function belowFloor(ratio: number): string {
  return (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);
}

/**
 * Logs the by-construction problems a build can report — never throws,
 * since the palette written is still valid either way (#840, §8).
 *
 * Shared by the three request-path writers and the stale-palette sweep, so a
 * change to the wording or logging strategy has one place to land — this
 * file's own docstring above names the three-shapes drift that duplicating it
 * independently caused once already.
 * `where` says which chapter: `for chapter <id>`, or `during onboarding`, which
 * builds the palette before the chapter has an id. (Onboarding used to log only
 * `invalidSeed` for that reason, so a failed contrast or fill check there went
 * unrecorded.)
 */
export function logChapterPaletteWarnings(
  logger: { warn: (message: string) => void },
  where: string,
  attemptedAccent: string | undefined,
  build: ChapterPaletteBuild,
): void {
  if (build.invalidSeed) {
    logger.warn(
      `Invalid accent seed ${where}: accent="${attemptedAccent}" — substituted house gold. Expected #RRGGBB.`,
    );
  }
  // The engine guarantees these by construction (accent-engine.md §8), so a
  // failure means either an unusual hex or the vendored generator changed
  // behaviour under us — worth a log trace either way (#1183).
  if (build.failedContrastChecks.length > 0) {
    logger.warn(
      `Chapter accent contrast below AA ${where}: ${build.failedContrastChecks
        .map((c) => `${c.role} on ${c.against} = ${belowFloor(c.ratio)}:1`)
        .join(', ')}`,
    );
  }
  // Same reasoning for the fill floor (#2541, #2586): the engine lifts the fill
  // until it and its hover clear, so a failure here means the lift itself
  // stopped working.
  if (build.failedFillChecks.length > 0) {
    logger.warn(
      `Chapter accent fill below 3:1 ${where}: ${build.failedFillChecks
        .map((c) => `${c.role} on ${c.against} = ${belowFloor(c.ratio)}:1`)
        .join(', ')}`,
    );
  }
}
