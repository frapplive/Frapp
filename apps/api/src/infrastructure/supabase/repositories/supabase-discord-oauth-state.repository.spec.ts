import { SupabaseDiscordOAuthStateRepository } from './supabase-discord-oauth-state.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for the handshake a member links their Discord account with.
 *
 * `consumeState` is deliberately not chapter-scoped and cannot be. Discord's
 * callback is an unauthenticated top-level browser redirect: no session, no
 * bearer token, no `x-chapter-id`. The state row is what *establishes* the
 * chapter rather than something checked against it. Its safety is three other
 * properties: the id is an unguessable server-minted uuid, it is single-use,
 * and it expires. **Two of the three are tested below.** The first cannot be:
 * `createState` never sets an id, relying on the migration's
 * `default gen_random_uuid()`, and the tenant harness fabricates ids, so a
 * change that made the id predictable would pass this file green. The state id
 * IS the CSRF token; if you touch how it is generated, the proof is the
 * migration, not this suite.
 */

const STATE_A = '0a000000-0000-4000-8000-0000000002a1';
const STATE_B = '0b000000-0000-4000-8000-0000000002a1';
const NOBODY = '0c000000-0000-4000-8000-00000000ffff';
const RETURN_PATH = '/preferences?section=apps';

const NOW = new Date('2026-08-24T12:00:00Z');
const LATER = new Date(NOW.getTime() + 60_000).toISOString();
const EARLIER = new Date(NOW.getTime() - 60_000).toISOString();

describe('SupabaseDiscordOAuthStateRepository — the OAuth state', () => {
  /**
   * Built per test rather than in a shared `beforeEach`: `harness.rows()` hands
   * back a CLONE, so expiry has to be seeded, not patched afterwards.
   */
  function build(
    seed: { expiresA?: string; purposeA?: 'connect' | 'author_link' } = {},
  ) {
    const harness = createTenantHarness({
      collisionExempt: { discord_oauth_states: ['expires_at', 'purpose'] },
      tables: {
        discord_oauth_states: [
          inA({
            id: STATE_A,
            purpose: seed.purposeA ?? 'author_link',
            expires_at: seed.expiresA ?? LATER,
            consumed_at: null,
            return_path: RETURN_PATH,
          }),
          inB({
            id: STATE_B,
            purpose: 'author_link',
            expires_at: LATER,
            consumed_at: null,
            return_path: RETURN_PATH,
          }),
        ],
      },
    });
    return {
      harness,
      repo: new SupabaseDiscordOAuthStateRepository(harness.client),
    };
  }

  it('spends a live state and returns the chapter it names', async () => {
    const { repo } = build();
    const consumed = await repo.consumeState(STATE_A, NOW);
    expect(consumed?.chapter_id).toBe(CHAPTER_A);
  });

  it('is SINGLE-USE: a replayed callback gets nothing', async () => {
    // Both conditions live in the UPDATE rather than in a read before it. A
    // read-then-write would let two callbacks replaying one state each see it
    // unspent.
    const { repo } = build();
    expect(await repo.consumeState(STATE_A, NOW)).not.toBeNull();
    expect(await repo.consumeState(STATE_A, NOW)).toBeNull();
  });

  it('refuses an expired state', async () => {
    const { repo } = build({ expiresA: EARLIER });
    expect(await repo.consumeState(STATE_A, NOW)).toBeNull();
  });

  it('refuses a state id that does not exist', async () => {
    const { repo } = build();
    expect(await repo.consumeState(NOBODY, NOW)).toBeNull();
  });

  it('never spends or reads a handshake the old server import left behind', async () => {
    const { repo } = build({ purposeA: 'connect' });
    expect(await repo.consumeState(STATE_A, NOW)).toBeNull();
    expect(await repo.findStateReturnPath(STATE_A)).toBeNull();
  });

  it('spending one chapter’s state leaves another chapter’s untouched', async () => {
    const { harness, repo } = build();
    await repo.consumeState(STATE_A, NOW);
    const other = harness
      .rows('discord_oauth_states')
      .find((row) => row.id === STATE_B);
    expect(other?.consumed_at).toBeNull();
  });

  it('createState records the chapter that will be recovered on callback', async () => {
    const { repo } = build();
    const created = await repo.createState({
      chapter_id: CHAPTER_B,
      purpose: 'author_link',
      created_by: 'user-1',
      return_path: RETURN_PATH,
      expires_at: LATER,
    });
    expect(created.chapter_id).toBe(CHAPTER_B);
    expect(created.consumed_at ?? null).toBeNull();
  });

  it('findStateReturnPath reads where a spent handshake was going, without consuming anything', async () => {
    const { harness, repo } = build({ expiresA: EARLIER });
    expect(await repo.findStateReturnPath(STATE_A)).toBe(RETURN_PATH);
    expect(await repo.findStateReturnPath(NOBODY)).toBeNull();
    const row = harness
      .rows('discord_oauth_states')
      .find((entry) => entry.id === STATE_A);
    expect(row?.consumed_at).toBeNull();
  });

  it('deleteExpiredStates deletes only what is past its expiry', async () => {
    const { harness, repo } = build({ expiresA: EARLIER });
    expect(await repo.deleteExpiredStates(NOW)).toBe(1);
    expect(harness.rows('discord_oauth_states').map((row) => row.id)).toEqual([
      STATE_B,
    ]);
  });
});

describe('SupabaseDiscordOAuthStateRepository — parking and confirming an account (#2878)', () => {
  const TOKEN_A = '0a000000-0000-4000-8000-0000000003ff';
  const TOKEN_B = '0b000000-0000-4000-8000-0000000003ff';
  const MEMBER = '0a000000-0000-4000-8000-0000000003aa';
  const OTHER_MEMBER = '0a000000-0000-4000-8000-0000000003bb';

  function parked(confirmExpiresA: string = LATER) {
    const harness = createTenantHarness({
      collisionExempt: {
        discord_oauth_states: [
          'confirm_token',
          'confirm_expires_at',
          'pending_discord_user_id',
        ],
      },
      tables: {
        discord_oauth_states: [
          inA({
            id: STATE_A,
            purpose: 'author_link',
            created_by: MEMBER,
            expires_at: LATER,
            consumed_at: NOW.toISOString(),
            confirm_token: TOKEN_A,
            confirm_expires_at: confirmExpiresA,
            confirmed_at: null,
            pending_discord_user_id: '3000000000000000001',
          }),
          inB({
            id: STATE_B,
            purpose: 'author_link',
            created_by: MEMBER,
            expires_at: LATER,
            consumed_at: NOW.toISOString(),
            confirm_token: TOKEN_B,
            confirm_expires_at: LATER,
            confirmed_at: null,
            pending_discord_user_id: '3000000000000000002',
          }),
        ],
      },
    });
    return {
      harness,
      repo: new SupabaseDiscordOAuthStateRepository(harness.client),
    };
  }

  it('spends only the starter’s token, in its own chapter, once', async () => {
    const { harness, repo } = parked();

    // Another chapter: refused.
    expect(
      await repo.consumeAuthorLinkConfirmToken(TOKEN_A, CHAPTER_B, MEMBER, NOW),
    ).toBeNull();
    // Another member holding the token (it reached their browser): refused.
    // This is the confused-deputy control for the link flow.
    expect(
      await repo.consumeAuthorLinkConfirmToken(
        TOKEN_A,
        CHAPTER_A,
        OTHER_MEMBER,
        NOW,
      ),
    ).toBeNull();
    // The member who started it, in its chapter: accepted, once.
    const ok = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.consumeAuthorLinkConfirmToken(TOKEN_A, CHAPTER_A, MEMBER, NOW),
    );
    expect(ok?.pending_discord_user_id).toBe('3000000000000000001');
    expect(
      await repo.consumeAuthorLinkConfirmToken(TOKEN_A, CHAPTER_A, MEMBER, NOW),
    ).toBeNull();
  });

  it('refuses a token past its expiry', async () => {
    const { repo } = parked(EARLIER);
    expect(
      await repo.consumeAuthorLinkConfirmToken(TOKEN_A, CHAPTER_A, MEMBER, NOW),
    ).toBeNull();
  });

  it('parks one account per handshake', async () => {
    const harness = createTenantHarness({
      tables: {
        discord_oauth_states: [
          inA({
            id: STATE_A,
            purpose: 'author_link',
            expires_at: LATER,
            consumed_at: NOW.toISOString(),
            confirm_token: null,
          }),
          inB({
            id: STATE_B,
            purpose: 'author_link',
            expires_at: LATER,
            consumed_at: NOW.toISOString(),
            confirm_token: null,
          }),
        ],
      },
    });
    const repo = new SupabaseDiscordOAuthStateRepository(harness.client);
    const account = {
      discord_user_id: '3000000000000000009',
      discord_username: 'jkslayer',
      scopes: 'identify',
      confirm_token: '0a000000-0000-4000-8000-0000000004ff',
      confirm_expires_at: LATER,
    };

    const first = await repo.attachPendingAuthorLink(STATE_A, account);
    expect(first?.pending_discord_user_id).toBe('3000000000000000009');
    expect(await repo.attachPendingAuthorLink(STATE_A, account)).toBeNull();
  });
});
