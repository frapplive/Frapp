// The controllers pull in services that import the ESM-only @repo packages.
// Mock them so the module graph loads under jest, as
// `session-check.decorator.spec.ts` does.
jest.mock('@repo/org-archetypes', () => ({
  ARCHETYPE_KEYS: jest.requireActual<typeof import('@repo/org-archetypes')>(
    '@repo/org-archetypes',
  ).ARCHETYPE_KEYS,
  buildChapterConfigFromArchetype: jest.fn(() => ({})),
  getArchetype: jest.fn((key: string) => ({ key })),
}));
jest.mock('@repo/chapter-theme', () => ({
  deriveChapterPalette: jest.fn(() => ({})),
  withLegacyPaletteKeys: jest.fn((palette: object) => palette),
  CHAPTER_PALETTE_ENGINE_VERSION: 0,
}));

import { controllerRoutes } from '#test/helpers/controller-routes';
import { ChapterGuard } from '../guards/chapter.guard';
import { READS_EARLY_KEY } from './reads-early.decorator';

/**
 * Every route whose rows are fetched before its caller is checked. Each one's
 * handler has to run inside `runWithEarlyReads` and judge the rows itself, so
 * the list is spelled out for a reviewer to see.
 */
const ROSTER = [
  'GET bootstrap',
  'GET channels/:id/open',
  'GET documents',
  'GET documents/folders',
  'GET documents/summary',
  'POST channels/:id/messages',
  'POST channels/:id/read',
];

describe('@ReadsEarly() roster', () => {
  const routes = controllerRoutes().filter(
    ({ handler }) =>
      typeof Reflect.getMetadata(READS_EARLY_KEY, handler) === 'function',
  );

  it('is exactly the reviewed roster', () => {
    expect(routes.map((route) => route.label).sort()).toEqual(ROSTER);
  });

  // `SupabaseAuthGuard` starts the read only where `ChapterGuard` follows.
  it('marks only routes ChapterGuard guards', () => {
    for (const route of routes) {
      expect([route.label, route.guards]).toEqual([
        route.label,
        expect.arrayContaining([ChapterGuard]),
      ]);
    }
  });
});
