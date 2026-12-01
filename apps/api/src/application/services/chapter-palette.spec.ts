import {
  CHAPTER_PALETTE_ENGINE_VERSION,
  deriveChapterPalette,
} from '@repo/chapter-theme';
import {
  buildChapterPalette,
  chapterPaletteColumns,
  disclosedContrastChecks,
  logChapterPaletteWarnings,
  type ChapterPaletteBuild,
} from './chapter-palette';

/**
 * The palette keys phone builds already in the stores read off
 * `theme_palette`, each beside the engine key that now holds the same role.
 *
 * Written out, not derived from `@repo/chapter-theme`: a store binary reads
 * these exact strings (`apps/mobile/lib/chapter-branding.ts` reads the first
 * five) and cannot be re-pointed, so a rename anywhere upstream has to fail
 * here. This spec is the only gate on them. `check:api-breaking:shipped`
 * compares the OpenAPI contract, and the contract types `theme_palette` as a
 * free-form object, so a dropped key is invisible to it.
 *
 * Delete this table with the legacy keys, once every build in
 * `apps/mobile/store/shipped-builds.json` reads the `--accent-*` keys.
 */
const LEGACY_KEY_FOR = {
  '--accent-text': '--signet-accent-text',
  '--accent-primary': '--signet-accent-primary',
  '--accent-on-primary': '--signet-accent-on-primary',
  '--accent-subtle-bg': '--signet-accent-subtle-bg',
  '--accent-border': '--signet-accent-border',
  '--accent-hover': '--signet-accent-hover',
  '--accent-ring': '--signet-accent-ring',
  '--accent-primary-alpha': '--signet-accent-primary-alpha',
  '--accent-hover-alpha': '--signet-accent-hover-alpha',
  '--accent-ring-alpha': '--signet-accent-ring-alpha',
  '--accent-subtle-bg-alpha': '--signet-accent-subtle-bg-alpha',
  '--accent-border-alpha': '--signet-accent-border-alpha',
  '--accent-text-alpha': '--signet-accent-text-alpha',
} as const;

/** Dark, light, lifted and unlifted seeds, and the forms that resolve to the house seed. */
const SEEDS = [
  '#8B0000',
  '#003087',
  '#006400',
  '#000000',
  '#FFFFFF',
  '#C9A56F',
  '#FF69B4',
  '#DDB844',
  '#abc',
  'not-a-colour',
  '',
  undefined,
] as const;

describe('buildChapterPalette', () => {
  it('stores every role under both key sets, with equal values, for every seed', () => {
    for (const accent of SEEDS) {
      const { palette } = buildChapterPalette({ accent });

      expect(Object.keys(palette).sort()).toEqual(
        [
          ...Object.keys(LEGACY_KEY_FOR),
          ...Object.values(LEGACY_KEY_FOR),
        ].sort(),
      );
      for (const [key, legacyKey] of Object.entries(LEGACY_KEY_FOR)) {
        // Paired with the seed and key so a failure names them.
        expect([accent, key, palette[key]]).toEqual([
          accent,
          key,
          expect.stringMatching(/^#[0-9A-F]{6,8}$/),
        ]);
        expect([accent, legacyKey, palette[legacyKey]]).toEqual([
          accent,
          legacyKey,
          palette[key],
        ]);
      }
    }
  });

  it('stores what the engine derived, unchanged', () => {
    for (const accent of SEEDS) {
      expect(buildChapterPalette({ accent }).palette).toMatchObject({
        ...deriveChapterPalette(accent).palette,
      });
    }
  });

  it('stamps the build with the running engine version', () => {
    expect(buildChapterPalette({}).engineVersion).toBe(
      CHAPTER_PALETTE_ENGINE_VERSION,
    );
  });

  it('reports nothing for a seed the engine handles, and flags one it had to replace', () => {
    expect(buildChapterPalette({ accent: '#8B0000' })).toMatchObject({
      invalidSeed: false,
      failedContrastChecks: [],
      failedFillChecks: [],
    });
    expect(buildChapterPalette({ accent: 'not-a-colour' }).invalidSeed).toBe(
      true,
    );
  });
});

describe('chapterPaletteColumns', () => {
  it('writes the build’s map, both key sets, beside its stamp', () => {
    const build = buildChapterPalette({ accent: '#8B0000' });
    expect(chapterPaletteColumns(build)).toEqual({
      theme_palette: build.palette,
      theme_palette_engine_version: CHAPTER_PALETTE_ENGINE_VERSION,
    });
    expect(
      chapterPaletteColumns(build).theme_palette['--signet-accent-text'],
    ).toBe(build.palette['--accent-text']);
  });
});

/** A build whose checks failed, which no real seed produces (accent-engine.md §8). */
const FAILING_BUILD: ChapterPaletteBuild = {
  ...buildChapterPalette({ accent: '#222222' }),
  failedContrastChecks: [
    { role: '--accent-text', against: '#2A2830', ratio: 3.214 },
    { role: '--accent-text', against: '--accent-subtle-bg', ratio: 4.4954 },
    { role: '--accent-on-primary', against: '--accent-hover', ratio: 4.1 },
  ],
  failedFillChecks: [
    { role: '--accent-primary', against: '--popover', ratio: 2.996 },
  ],
};

describe('disclosedContrastChecks', () => {
  it('names each role as the legacy Settings accent tab matches it', () => {
    // `describeFailedContrastCheck` in
    // `apps/web/components/settings/settings-accent-tab.tsx` compares these
    // strings; an unknown pair falls through to printing the raw names.
    expect(disclosedContrastChecks(FAILING_BUILD)).toEqual([
      { role: '--signet-accent-text', against: '#2A2830', ratio: 3.214 },
      {
        role: '--signet-accent-text',
        against: '--signet-accent-subtle-bg',
        ratio: 4.4954,
      },
      {
        role: '--signet-accent-on-primary',
        against: '--signet-accent-hover',
        ratio: 4.1,
      },
    ]);
  });

  it('never discloses a fill check', () => {
    expect(
      disclosedContrastChecks({ ...FAILING_BUILD, failedContrastChecks: [] }),
    ).toEqual([]);
  });
});

describe('logChapterPaletteWarnings', () => {
  it('logs failed checks under the engine’s role names', () => {
    const warn = jest.fn();
    logChapterPaletteWarnings(
      { warn },
      'for chapter ch-1',
      '#222222',
      FAILING_BUILD,
    );
    expect(warn.mock.calls).toEqual([
      [
        'Chapter accent contrast below AA for chapter ch-1: --accent-text on #2A2830 = 3.21:1, --accent-text on --accent-subtle-bg = 4.49:1, --accent-on-primary on --accent-hover = 4.10:1',
      ],
      [
        'Chapter accent fill below 3:1 for chapter ch-1: --accent-primary on --popover = 2.99:1',
      ],
    ]);
  });

  it('logs nothing for a clean build', () => {
    const warn = jest.fn();
    logChapterPaletteWarnings(
      { warn },
      'during onboarding',
      '#8B0000',
      buildChapterPalette({ accent: '#8B0000' }),
    );
    expect(warn).not.toHaveBeenCalled();
  });
});
