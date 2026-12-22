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
import { KEEPS_GUARD_READS_KEY } from './keeps-guard-reads.decorator';

/**
 * Every write whose handler reuses the membership and roles its guards read.
 * None of these changes a membership or a role. Adding one that does would
 * hand it the row as it was before its own write, so the list is spelled out
 * for a reviewer to see.
 */
const ROSTER = [
  'POST channels/:id/messages',
  'POST channels/:id/read',
  'POST channels/:id/threads/:rootId/read',
  'POST channels/messages/:messageId/reactions',
];

describe('@KeepsGuardReads() roster', () => {
  const routes = controllerRoutes().filter(
    ({ handler }) =>
      Reflect.getMetadata(KEEPS_GUARD_READS_KEY, handler) === true,
  );

  it('is exactly the reviewed roster', () => {
    expect(routes.map((route) => route.label).sort()).toEqual(ROSTER);
  });

  // `ChapterGuard` makes the read being kept, afresh for every write.
  it('marks only routes ChapterGuard guards', () => {
    for (const route of routes) {
      expect([route.label, route.guards]).toEqual([
        route.label,
        expect.arrayContaining([ChapterGuard]),
      ]);
    }
  });
});
