// The controllers pull in services that import the ESM-only @repo packages.
// Mock them so the module graph loads under jest, as
// `subscription.decorator.spec.ts` does.
jest.mock('@repo/org-archetypes', () => ({
  // @repo/validation builds its config schema from the real key list (#4394).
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

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import {
  VERIFY_SESSION_LOCALLY_KEY,
  VERIFY_SESSION_LOCALLY_WHEN_KEY,
} from './session-check.decorator';
import {
  LOCAL_SAFE_BOOTSTRAP_SECTIONS,
  type LocalSafeBootstrapSectionName,
} from '../../application/services/bootstrap.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';

/**
 * Every route that verifies its session locally instead of calling
 * `auth.getUser` (#5043, Paul 2026-11-16). Adding one is a security decision a
 * reviewer should see in the diff, so the roster is spelled out here: a route
 * that returns credentials, a signed URL to a private file, an export or
 * account data, or admin and audit records never joins it.
 *
 * `GET bootstrap` is on {@link CONDITIONAL_ROSTER} below: it verifies locally
 * only when `include` is present and every section is in
 * `LOCAL_SAFE_BOOTSTRAP_SECTIONS` (all mapped to standalone routes on this
 * roster); any other section or an omitted `include` still calls `getUser`.
 *
 * Deliberately left off (they look like app-open reads but are not): `GET
 * members` and `GET members/roster` (contact details and signed `profiles`
 * URLs), `GET chapters/current` (a signed `branding` URL), and the
 * admin-permission reads `GET points/transactions` (the audit ledger), `GET
 * polls` and `GET goals`.
 */
const ROSTER = [
  'GET activity',
  // The caller's own due tasks, unanswered polls and sign-ups in channels they can read, and reminders: titles and times, a narrower read than `GET activity`; no credentials, signed URLs, account data, or admin records.
  'GET activity/needs-you',
  'GET activity/now',
  'GET ai/suggestions',
  // Caller's own bookmarked chat message projections (inaccessible channels redacted, blocked senders masked); no credentials, signed URLs, account data, or admin records.
  'GET bookmarks',
  'GET channels',
  'GET channels/:id',
  'GET channels/:id/access-names',
  'GET channels/:id/members',
  'GET channels/:id/messages',
  'GET channels/:id/pins',
  'GET channels/:id/threads/:rootId',
  'GET channels/:id/threads/:rootId/messages',
  'GET channels/:id/threads/followed',
  'GET channels/categories/list',
  'GET channels/latest',
  'GET channels/mention-roles',
  'GET channels/messages/:messageId/reactions',
  // Caller's own per-channel notification level enums; no credentials, signed URLs, account data, or admin records.
  'GET channels/notification-preferences',
  'GET channels/unread',
  'GET chat-sidebar',
  // Caller's own blocked user UUIDs in the chapter; no credentials, signed URLs, account data, or admin records.
  'GET chat/blocks',
  // Single boolean (`{ any }`) indicating whether the caller sees at least one document; no credentials, signed URLs, account data, or admin records.
  'GET documents/any',
  'GET events',
  'GET events/:id',
  'GET events/channel-meetings',
  // Chapter study zone polygons/circles and point settings; no credentials, signed URLs, account data, or admin records.
  'GET geofences',
  // Static boolean and GIF provider name; no credentials, signed URLs, account data, or admin records.
  'GET gifs/availability',
  'GET goals/mine',
  'GET groups',
  'GET meetings',
  'GET meetings/:id',
  'GET meetings/:id/action-item-tasks',
  'GET meetings/live-recordings',
  'GET notifications',
  'GET points/leaderboard',
  'GET points/me',
  'GET role-tiers',
  'GET search',
  'GET semesters',
  'GET tasks',
  'GET tasks/mentions',
  'GET threads',
  'GET users/me/permissions',
];

/**
 * Routes carrying `@VerifySessionLocallyWhen(predicate)`: local verification
 * runs only when the route's predicate returns `true` for the request.
 */
const CONDITIONAL_ROSTER = ['GET bootstrap'];

/**
 * Explicit reviewed mapping of every section in `LOCAL_SAFE_BOOTSTRAP_SECTIONS`
 * to its standalone route on {@link ROSTER}. Adding a section to
 * `LOCAL_SAFE_BOOTSTRAP_SECTIONS` requires adding its standalone route to
 * `ROSTER` and naming it here so the security diff is explicit.
 */
const LOCAL_SAFE_BOOTSTRAP_ROUTES: Readonly<
  Record<LocalSafeBootstrapSectionName, string>
> = {
  permissions: 'GET users/me/permissions',
  channels: 'GET channels',
  channel_unread: 'GET channels/unread',
  channel_categories: 'GET channels/categories/list',
  channel_notification_preferences: 'GET channels/notification-preferences',
  mention_roles: 'GET channels/mention-roles',
  chat_sidebar: 'GET chat-sidebar',
  chat_blocks: 'GET chat/blocks',
  gif_availability: 'GET gifs/availability',
  bookmarks: 'GET bookmarks',
  events: 'GET events',
  geofences: 'GET geofences',
  documents_any: 'GET documents/any',
  notifications: 'GET notifications',
};

interface MarkedRoute {
  label: string;
  method: unknown;
  guards: unknown[];
  conditional: boolean;
}

function joinPath(base: unknown, path: unknown): string {
  return [base, path]
    .map((part) => (typeof part === 'string' ? part : ''))
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
}

/** Every handler, on every controller in the app, that carries either marker. */
function markedRoutes(): MarkedRoute[] {
  const reflector = new Reflector();
  const dir = join(__dirname, '..', 'controllers');
  const found: MarkedRoute[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.controller.ts')) continue;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const exported = require(join(dir, file)) as Record<string, unknown>;
    for (const candidate of Object.values(exported)) {
      if (typeof candidate !== 'function') continue;
      const controller = candidate as new (...args: never[]) => unknown;
      const base: unknown = Reflect.getMetadata(PATH_METADATA, controller);
      if (base === undefined) continue;
      const proto = controller.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const marked: unknown = Reflect.getMetadata(
          VERIFY_SESSION_LOCALLY_KEY,
          handler,
        );
        const predicate: unknown = Reflect.getMetadata(
          VERIFY_SESSION_LOCALLY_WHEN_KEY,
          handler,
        );
        const isUnconditional = marked === true;
        const isConditional = typeof predicate === 'function';
        if (!isUnconditional && !isConditional) continue;
        const method: unknown = Reflect.getMetadata(METHOD_METADATA, handler);
        const path: unknown = Reflect.getMetadata(PATH_METADATA, handler);
        found.push({
          label: `${RequestMethod[method as RequestMethod]} ${joinPath(base, path)}`,
          method,
          guards: reflector.getAllAndMerge<unknown[]>(GUARDS_METADATA, [
            handler as () => unknown,
            controller,
          ]),
          conditional: isConditional && !isUnconditional,
        });
      }
    }
  }
  return found;
}

describe('@VerifySessionLocally() roster (#5043)', () => {
  const routes = markedRoutes();

  it('is exactly the reviewed roster', () => {
    expect(
      routes
        .filter((r) => !r.conditional)
        .map((r) => r.label)
        .sort(),
    ).toEqual([...ROSTER].sort());
  });

  it('lists every conditionally verified route in CONDITIONAL_ROSTER', () => {
    expect(
      routes
        .filter((r) => r.conditional)
        .map((r) => r.label)
        .sort(),
    ).toEqual([...CONDITIONAL_ROSTER].sort());
  });

  it('pins LOCAL_SAFE_BOOTSTRAP_SECTIONS to the reviewed list and maps every section to a standalone route on ROSTER', () => {
    expect([...LOCAL_SAFE_BOOTSTRAP_SECTIONS].sort()).toEqual(
      Object.keys(LOCAL_SAFE_BOOTSTRAP_ROUTES).sort(),
    );
    const rosterSet = new Set(ROSTER);
    for (const section of LOCAL_SAFE_BOOTSTRAP_SECTIONS) {
      const standaloneRoute = LOCAL_SAFE_BOOTSTRAP_ROUTES[section];
      expect(rosterSet.has(standaloneRoute)).toBe(true);
    }
  });

  it('marks only GET handlers', () => {
    for (const route of routes) {
      expect([route.label, route.method]).toEqual([
        route.label,
        RequestMethod.GET,
      ]);
    }
  });

  // Without `ChapterGuard` the guard ignores the marker and calls `getUser`,
  // so a marked route without it would read as faster than it is; and it is
  // `ChapterGuard` that refuses a deleted user or removed member at once.
  it('marks only routes that ChapterGuard and SupabaseAuthGuard guard', () => {
    for (const route of routes) {
      expect([route.label, route.guards]).toEqual([
        route.label,
        expect.arrayContaining([SupabaseAuthGuard, ChapterGuard]),
      ]);
    }
  });
});
