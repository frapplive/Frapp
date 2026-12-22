import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

// Same shape `all-exceptions.filter.spec.ts` uses.
jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
}));
const captureException = Sentry.captureException as jest.Mock;
import {
  AUTHOR_LINK_RETURN_PATH,
  DiscordOAuthService,
} from './discord-oauth.service';
import {
  DISCORD_OAUTH_CLIENT,
  DiscordApiError,
} from '#domain/adapters/discord.interface';
import { DISCORD_OAUTH_STATE_REPOSITORY } from '#domain/repositories/discord-oauth-state.repository.interface';
import type { DiscordOAuthState } from '#domain/entities/discord-author-link.entity';
import { SupabaseQueryError } from '../../infrastructure/supabase/supabase-query-error';

const CHAPTER = 'chapter-1';
const USER = 'user-1';
const DISCORD_ID = '3000000000000000003';
const STATE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REDIRECT_URI = 'https://api.example.test/v1/discord/connect/callback';
const NOW = new Date('2026-08-24T12:00:00Z');

/**
 * What the repository actually throws when the table is not there: the exact
 * PostgREST payload the deployed staging incident produced, wrapped the way
 * every repository wraps a failed query (#1264).
 *
 * Before that wrap, `if (error) throw error` rethrew the parsed response body
 * as a plain object, because `postgrest-js` constructs a real `PostgrestError`
 * only under `shouldThrowOnError`, which nothing in this codebase enables.
 */
const PGRST_TABLE_MISSING = new SupabaseQueryError({
  code: 'PGRST205',
  details: null,
  hint: "Perhaps you meant the table 'public.discord_oauth_states'",
  message:
    "Could not find the table 'public.discord_oauth_states' in the schema cache",
});

function stateRow(
  overrides: Partial<DiscordOAuthState> = {},
): DiscordOAuthState {
  return {
    id: STATE,
    chapter_id: CHAPTER,
    purpose: 'author_link',
    created_by: USER,
    return_path: AUTHOR_LINK_RETURN_PATH,
    expires_at: new Date(NOW.getTime() + 60_000).toISOString(),
    consumed_at: null,
    created_at: NOW.toISOString(),
    pending_discord_user_id: null,
    pending_discord_username: null,
    pending_scopes: null,
    confirm_token: null,
    confirm_expires_at: null,
    confirmed_at: null,
    ...overrides,
  };
}

let repo: Record<string, jest.Mock>;
let oauth: Record<string, jest.Mock>;

async function build(config: Record<string, string | undefined> = {}) {
  repo = {
    createState: jest.fn(async () => stateRow()),
    consumeState: jest.fn(async () => stateRow()),
    attachPendingAuthorLink: jest.fn(async () => stateRow()),
    consumeAuthorLinkConfirmToken: jest.fn(async () => null),
    findStateReturnPath: jest.fn(async () => null),
    deleteExpiredStates: jest.fn(async () => 0),
  };
  oauth = {
    isConfigured: jest.fn(() => true),
    buildAuthorizeUrl: jest.fn(
      ({ state, redirectUri }: { state: string; redirectUri: string }) =>
        `https://discord.com/oauth2/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`,
    ),
    exchangeCode: jest.fn(async () => ({
      accessToken: 'member-token',
      scope: 'identify',
    })),
    fetchAuthorizingUser: jest.fn(async () => ({
      id: DISCORD_ID,
      username: 'jkslayer',
    })),
    revokeToken: jest.fn(async () => undefined),
  };

  const settings: Record<string, string | undefined> = {
    API_URL: 'https://api.example.test',
    APP_URL: 'https://app.example.test',
    ...config,
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      DiscordOAuthService,
      { provide: DISCORD_OAUTH_STATE_REPOSITORY, useValue: repo },
      { provide: DISCORD_OAUTH_CLIENT, useValue: oauth },
      {
        provide: ConfigService,
        useValue: { get: (key: string) => settings[key] },
      },
    ],
  }).compile();
  return moduleRef.get(DiscordOAuthService);
}

describe('DiscordOAuthService — availability', () => {
  it('needs the Discord application and both of its own addresses', async () => {
    expect((await build()).isAvailable()).toBe(true);
    expect((await build({ API_URL: undefined })).isAvailable()).toBe(false);
    expect((await build({ APP_URL: undefined })).isAvailable()).toBe(false);
    const service = await build();
    oauth.isConfigured.mockReturnValue(false);
    expect(service.isAvailable()).toBe(false);
  });
});

describe('DiscordOAuthService — the redirect URI it sends Discord', () => {
  it('builds one /v1 when API_URL carries its own (staging, 2026-09-28)', async () => {
    // Infisical `staging` held `https://api-staging.frapp.live/v1`. Appended
    // verbatim that made `/v1/v1/discord/connect/callback`, which no portal
    // row matched, and every handshake landed on Discord's
    // "Invalid OAuth2 redirect_uri" page.
    for (const apiUrl of [
      'https://api.example.test/v1',
      'https://api.example.test/v1/',
      'https://api.example.test/',
      ' https://api.example.test ',
    ]) {
      const service = await build({ API_URL: apiUrl });
      const result = await service.beginAuthorLink(CHAPTER, USER);
      expect(oauth.buildAuthorizeUrl).toHaveBeenCalledWith(
        expect.objectContaining({ redirectUri: REDIRECT_URI }),
      );
      expect(result.authorize_url).toContain(encodeURIComponent(REDIRECT_URI));
    }
  });

  it('exchanges the code against the same URI it authorized with', async () => {
    // Discord refuses a token exchange whose redirect_uri differs from the
    // authorize request's, so the two must come from one derivation.
    const service = await build({ API_URL: 'https://api.example.test/v1' });
    await service.handleCallback({ code: 'c', state: STATE });
    expect(oauth.exchangeCode).toHaveBeenCalledWith(
      expect.objectContaining({ redirectUri: REDIRECT_URI }),
    );
  });

  it('says once at boot that API_URL has drifted from the documented origin', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      await build({ API_URL: 'https://api.example.test/v1' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('ends in /v1'));
      warn.mockClear();
      await build();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('DiscordOAuthService — the callback’s trust boundary', () => {
  it('REDIRECTS rather than throwing when the handshake store fails', async () => {
    // Found on deployed staging, not here: the callback answered a raw 500 to a
    // browser that had just completed an OAuth handshake, because
    // `consumeState` was awaited outside the try/catch and the environment's
    // migration had not been promoted yet — so the table it queries did not
    // exist. Any repository failure does this: a transient PostgREST error, an
    // exhausted pool, a schema behind the code.
    //
    // This method's whole contract is that it RETURNS where to send the
    // browser. A mocked repository that always resolves never exercises the
    // path where it rejects, which is why the suite was green while staging
    // was not.
    //
    // The rejected value is what the repository ACTUALLY throws, which is the
    // second half of the same lesson: a `SupabaseQueryError` carrying
    // PostgREST's own code and hint (#1264). Until that wrap it was the parsed
    // body itself, a plain object, and a test rejecting with `new Error(...)`
    // stayed green while exercising a branch production never reached.
    const service = await build();
    repo.consumeState.mockRejectedValue(PGRST_TABLE_MISSING);

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('failed');
    // The code on the query string is the one the dashboard actually reads —
    // the controller returns only `returnUrl` — so assert it there too, not
    // just on the field.
    const url = new URL(outcome.returnUrl);
    expect(url.origin).toBe('https://app.example.test');
    expect(url.searchParams.get('discord')).toBe('failed');
    expect(repo.attachPendingAuthorLink).not.toHaveBeenCalled();
  });

  it('LOGS the cause, by its code and hint, without the handshake id', async () => {
    // The redirect is only half the fix. If the browser is told nothing and the
    // log is told nothing either, a promoted-schema regression is invisible
    // from both ends — so this asserts the one place the cause survives.
    //
    // Before #1264 the repository threw a plain PostgREST object, whose cause
    // a hand-rolled `error instanceof Error ? … : …` lost entirely. `hint` is
    // the field that names the actual problem, so it is what the test demands.
    const service = await build();
    repo.consumeState.mockRejectedValue(PGRST_TABLE_MISSING);
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await service.handleCallback({ code: 'c', state: STATE });

    expect(logged).toHaveBeenCalledTimes(1);
    // Since #2460 `logThrowable` puts the cause on the message line itself.
    // The repository throws a real `SupabaseQueryError` since #1264, so the
    // only thing after the line is that error's own stack, in Nest's stack
    // slot, and no raw record reaches ConsoleLogger to be inspected.
    const [message, ...rest] = logged.mock.calls[0] as [string, ...unknown[]];
    expect(rest).toEqual([PGRST_TABLE_MISSING.stack]);

    // This assertion was inverted by #1260, deliberately. It previously read
    // `expect(message).toContain(STATE)`. The state id is the CSRF token, and
    // on this branch it is *live* — `consumeState` rejected, so the conditional
    // UPDATE never committed and the row stays unspent for the rest of its TTL.
    // Logging it put an unspent handshake id into the application log stream.
    //
    // Nothing this test is actually about is lost: its subject is that the
    // *cause* survives where a plain PostgREST object would hide it, and both
    // cause assertions below are untouched. The id was never diagnostic here —
    // the service's own comment notes this branch is a function of store health
    // alone and fires identically for every state id.
    expect(message).not.toContain(STATE);
    expect(message).toContain('PGRST205');
    expect(message).toContain('public.discord_oauth_states');
    logged.mockRestore();
  });

  it('does NOT tell a store failure that its link expired', async () => {
    // These two must not collapse together, which is the opposite of what this
    // test asserted when it was written.
    //
    // `expired` renders as "that link had expired or was already used — start
    // again". Under a store failure both halves are false: the
    // conditional UPDATE never committed, so the state is neither spent nor out
    // of time. And the prescribed recovery is the one thing that cannot work,
    // because starting again writes a NEW state row to the same table that just
    // refused one — so the member loops, re-authorizing on Discord each time.
    const service = await build();

    repo.consumeState.mockResolvedValue(null);
    const expired = await service.handleCallback({ code: 'c', state: STATE });

    // A network failure rather than a schema one, and again in the shape the
    // repository really throws: postgrest-js's fetch-rejection branch also
    // resolves an error record rather than rejecting with a `TypeError`, and
    // the repository wraps it like any other.
    repo.consumeState.mockRejectedValue(
      new SupabaseQueryError({
        code: '',
        details: 'TypeError: fetch failed',
        hint: '',
        message: 'connection terminated',
      }),
    );
    const failed = await service.handleCallback({ code: 'c', state: STATE });

    expect(expired.code).toBe('expired');
    expect(failed.code).toBe('failed');
    expect(failed.returnUrl).not.toBe(expired.returnUrl);
    // Both still end at the dashboard: telling the causes apart must not turn
    // one of them into an unhandled throw or an off-site redirect.
    expect(new URL(failed.returnUrl).origin).toBe('https://app.example.test');
  });

  it('REPORTS the failure it swallows, or nobody ever learns of it', async () => {
    // The redirect is the fix for the member and, by itself, a regression for
    // the operator. `AllExceptionsFilter` is the only `captureException` in the
    // API and it fires on `status >= 500`, so alerting was coupled to the user
    // seeing an error page — and this change removes the error page. Without
    // the explicit capture, every Discord link could fail while the 5xx rate
    // stayed flat and Sentry stayed empty.
    const service = await build();
    captureException.mockClear();
    repo.consumeState.mockRejectedValue(PGRST_TABLE_MISSING);

    await service.handleCallback({ code: 'c', state: STATE });

    expect(captureException).toHaveBeenCalledTimes(1);
    const [reported, options] = captureException.mock.calls[0] as [
      Error,
      { level?: string; tags: Record<string, string> },
    ];
    // `new Error(String(plainObject))` would report "[object Object]" — the
    // cause has to survive into the message.
    expect(reported.message).toContain('PGRST205');
    expect(options.level).toBe('error');
    expect(options.tags).toEqual({
      route: 'discord/connect/callback',
      swallowed_as: 'failed',
    });
  });

  it('still redirects when Sentry itself throws while reporting it (#1739)', async () => {
    // This report used to be the one unguarded copy, so a Sentry fault escaped
    // the very path whose purpose is to swallow: the member got an unhandled
    // error in place of the redirect.
    const service = await build();
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    captureException.mockImplementationOnce(() => {
      throw new Error('Sentry transport down');
    });
    repo.consumeState.mockRejectedValue(PGRST_TABLE_MISSING);

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('failed');
    expect(new URL(outcome.returnUrl).origin).toBe('https://app.example.test');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Sentry transport down'),
    );
    warn.mockRestore();
  });

  it('fingerprints what it swallows by code, so two faults are two issues (#2131)', async () => {
    // Both fail at the same query, so they share a stack (#1264): the
    // fingerprint is what keeps a missing table and a timeout apart.
    const service = await build();
    captureException.mockClear();
    repo.consumeState.mockRejectedValueOnce(PGRST_TABLE_MISSING);
    await service.handleCallback({ code: 'c', state: STATE });
    repo.consumeState.mockRejectedValueOnce(
      new SupabaseQueryError({
        code: '57014',
        message: 'canceling statement due to statement timeout',
      }),
    );
    await service.handleCallback({ code: 'c', state: STATE });

    const fingerprints = captureException.mock.calls.map(
      ([, options]) => (options as { fingerprint?: string[] }).fingerprint,
    );
    expect(fingerprints).toEqual([
      ['{{ default }}', 'SupabaseQueryError:PGRST205'],
      ['{{ default }}', 'SupabaseQueryError:57014'],
    ]);
  });

  it('reports the hint but never the offending row values', async () => {
    // `hint` is the half that answers the question, so it has to survive.
    // `details` is where Postgres puts the values that broke the constraint,
    // and this path sends its message to Sentry — where `redactFreeText` is
    // best-effort by its own docblock and lets a phone number through. The
    // constraint is already named in `message`, so `details` buys nothing worth
    // that. See `reportable-error.ts`.
    const service = await build();
    captureException.mockClear();
    repo.consumeState.mockRejectedValue({
      code: '23505',
      message: 'duplicate key value violates unique constraint "x_phone_key"',
      details: 'Key (phone)=(+1-555-0142) already exists.',
      hint: 'Perhaps you meant to update the existing row',
    });

    await service.handleCallback({ code: 'c', state: STATE });

    const [reported] = captureException.mock.calls[0] as [Error];
    expect(reported.message).toContain('23505');
    expect(reported.message).toContain('Perhaps you meant to update');
    expect(reported.message).not.toContain('+1-555-0142');
  });

  it('separating the two opens no state-existence oracle', async () => {
    // The reason `expired` collapses nonexistent, spent and out-of-time
    // together is that telling them apart would let anyone holding a callback
    // URL probe which state ids are real. Splitting `failed` out does not
    // reopen that, and this pins why: the store-failure branch is a function of
    // store HEALTH, never of whether the id resolves — so it answers the same
    // way for a fabricated id as for a live one.
    const service = await build();
    repo.consumeState.mockRejectedValue(PGRST_TABLE_MISSING);

    const real = await service.handleCallback({ code: 'c', state: STATE });
    const fabricated = await service.handleCallback({
      code: 'c',
      state: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });

    expect(fabricated.code).toBe(real.code);
    expect(fabricated.returnUrl).toBe(real.returnUrl);
  });

  it('does not even ask the repository about a non-uuid state', async () => {
    const service = await build();
    const outcome = await service.handleCallback({
      code: 'c',
      state: "' or 1=1--",
    });
    expect(outcome.code).toBe('expired');
    expect(repo.consumeState).not.toHaveBeenCalled();
  });

  it('spends the state even when Discord reports a denial', async () => {
    // Otherwise a cancelled attempt leaves a live state that could be replayed
    // later with a code obtained some other way.
    const service = await build();
    const outcome = await service.handleCallback({
      state: STATE,
      error: 'access_denied',
    });

    expect(repo.consumeState).toHaveBeenCalledWith(STATE, expect.any(Date));
    expect(outcome.code).toBe('declined');
    expect(repo.attachPendingAuthorLink).not.toHaveBeenCalled();
  });

  it('still logs a reason when Discord repeats the error parameter', async () => {
    // Express's query parser yields an ARRAY for a repeated key, so
    // `?error=a&error=b` reaches this call site as `['a','b']` despite the
    // `string` annotation. `logSafe` returned '' for any non-string, which
    // blanked the line to `Discord link declined in chapter <uuid>:` —
    // dropping the cause on exactly the branch whose only job is to record it.
    // Sanitizing must not become erasing.
    const service = await build();
    const logged = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await service.handleCallback({
      state: STATE,
      error: ['access_denied', 'x'] as unknown as string,
      error_description: 'User cancelled',
    });

    const declined = logged.mock.calls
      .map((call) => String(call[0]))
      .filter((message) => message.includes('declined'));
    expect(declined).toHaveLength(1);
    expect(declined[0]).toContain('access_denied,x');
    expect(declined[0]).toContain('User cancelled');
    logged.mockRestore();
  });

  it('still reads a repeated error parameter as a cancellation', async () => {
    // The word "declined" in the assertion above is hardcoded in the log
    // template and is emitted for `failed` too, so that test alone proves
    // nothing about the outcome. The same array also reaches
    // `query.error === 'access_denied'`, where array-vs-string is silently
    // false: the member cancelled, but Settings showed the `failed` sentence
    // rather than the cancel one.
    const service = await build();

    const outcome = await service.handleCallback({
      state: STATE,
      error: ['access_denied', 'access_denied'] as unknown as string,
    });

    expect(outcome.code).toBe('declined');
    expect(outcome.returnUrl).toContain('discord=declined');
  });

  it('answers failed, and still revokes the token, when Discord refuses a read', async () => {
    const service = await build();
    captureException.mockClear();
    oauth.fetchAuthorizingUser.mockRejectedValue(
      new DiscordApiError('Discord refused the token', 401),
    );

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('failed');
    expect(repo.attachPendingAuthorLink).not.toHaveBeenCalled();
    expect(oauth.revokeToken).toHaveBeenCalledWith('member-token');
    // Discord's answer, not a fault of ours: logged, never paged.
    expect(captureException).not.toHaveBeenCalled();
  });

  it('answers invalid when Discord sends no code', async () => {
    const service = await build();
    const outcome = await service.handleCallback({ state: STATE });
    expect(outcome.code).toBe('invalid');
    expect(oauth.exchangeCode).not.toHaveBeenCalled();
  });
});

describe('DiscordOAuthService — the redirect back', () => {
  it('sends the browser to the configured app origin, never elsewhere', async () => {
    const service = await build();
    // Even a stored path that somehow got past validation is resolved against
    // APP_URL, so it cannot leave the origin.
    repo.consumeState.mockResolvedValue(
      stateRow({ return_path: 'https://evil.example.com/phish' }),
    );

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(new URL(outcome.returnUrl).origin).toBe('https://app.example.test');
  });

  it('carries only an enumerated code, never supplied error text', async () => {
    const service = await build();
    const outcome = await service.handleCallback({
      state: STATE,
      error: 'server_error',
      error_description: '<script>alert(1)</script> contact evil.example.com',
    });

    const url = new URL(outcome.returnUrl);
    expect(url.searchParams.get('discord')).toBe('failed');
    // Nothing an outside party wrote reaches the dashboard's own chrome.
    expect(outcome.returnUrl).not.toContain('evil.example.com');
    expect(outcome.returnUrl).not.toContain('script');
  });
});

describe('DiscordOAuthService — a member linking their Discord account (#2878)', () => {
  it('mints an author_link handshake returning to Settings', async () => {
    const service = await build();
    await service.beginAuthorLink(CHAPTER, USER);

    expect(repo.createState).toHaveBeenCalledWith(
      expect.objectContaining({
        chapter_id: CHAPTER,
        created_by: USER,
        purpose: 'author_link',
        return_path: '/preferences?section=apps',
      }),
    );
    expect(oauth.buildAuthorizeUrl).toHaveBeenCalledWith(
      expect.objectContaining({ state: STATE, redirectUri: REDIRECT_URI }),
    );
  });

  it('refuses to begin a link it cannot finish, in words for a member', async () => {
    const service = await build({ APP_URL: undefined });
    const error = await service
      .beginAuthorLink(CHAPTER, USER)
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 503 });
    expect((error as Error).message).toBe(
      "Linking a Discord account isn't available right now. Try again later.",
    );
    expect(repo.createState).not.toHaveBeenCalled();
  });

  it('sends an expired link attempt back to Settings, where it started', async () => {
    const service = await build();
    repo.consumeState.mockResolvedValue(null);
    repo.findStateReturnPath.mockResolvedValue(AUTHOR_LINK_RETURN_PATH);

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('expired');
    const url = new URL(outcome.returnUrl);
    expect(url.pathname).toBe('/preferences');
    expect(url.searchParams.get('section')).toBe('apps');
    expect(url.searchParams.get('discord')).toBe('expired');
  });

  it('falls back to Settings when the expired state cannot be read', async () => {
    const service = await build();
    repo.consumeState.mockResolvedValue(null);
    repo.findStateReturnPath.mockRejectedValue(new Error('down'));

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(new URL(outcome.returnUrl).pathname).toBe('/preferences');
  });

  it('sends a link attempt the store failed to consume back to Settings', async () => {
    const service = await build();
    repo.consumeState.mockRejectedValue(PGRST_TABLE_MISSING);
    repo.findStateReturnPath.mockResolvedValue(AUTHOR_LINK_RETURN_PATH);

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('failed');
    const url = new URL(outcome.returnUrl);
    expect(url.pathname).toBe('/preferences');
    expect(url.searchParams.get('section')).toBe('apps');
    expect(url.searchParams.get('discord')).toBe('failed');
  });

  it('parks the approving account and binds nothing on the callback', async () => {
    const service = await build();

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('pending');
    const url = new URL(outcome.returnUrl);
    expect(url.origin + url.pathname).toBe(
      'https://app.example.test/preferences',
    );
    expect(url.searchParams.get('section')).toBe('apps');
    expect(url.searchParams.get('discord')).toBe('pending');
    expect(url.searchParams.get('handshake')).toMatch(/^[0-9a-f-]{36}$/);

    expect(repo.attachPendingAuthorLink).toHaveBeenCalledWith(
      STATE,
      expect.objectContaining({
        discord_user_id: DISCORD_ID,
        discord_username: 'jkslayer',
        scopes: 'identify',
        confirm_token: url.searchParams.get('handshake'),
      }),
    );
    expect(oauth.revokeToken).toHaveBeenCalledWith('member-token');
  });

  it('answers expired when the handshake already carries a parked account', async () => {
    const service = await build();
    repo.attachPendingAuthorLink.mockResolvedValue(null);

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('expired');
    expect(new URL(outcome.returnUrl).pathname).toBe('/preferences');
    expect(oauth.revokeToken).toHaveBeenCalledWith('member-token');
  });

  it('sends a declined link back to Settings', async () => {
    const service = await build();

    const outcome = await service.handleCallback({
      state: STATE,
      error: 'access_denied',
    });

    expect(outcome.code).toBe('declined');
    expect(new URL(outcome.returnUrl).pathname).toBe('/preferences');
    expect(oauth.exchangeCode).not.toHaveBeenCalled();
  });
});

describe('DiscordOAuthService — a member linking from the phone (#5414)', () => {
  const APP_RETURN = 'frapp://preferences';
  const PROD_SUPABASE = 'https://unttyvyfezddlyafcydh.supabase.co';

  function phoneLinkState(returnPath: string = APP_RETURN) {
    return stateRow({ purpose: 'author_link', return_path: returnPath });
  }

  it("stores the app's Settings address as the handshake's return", async () => {
    const service = await build();
    await service.beginAuthorLink(CHAPTER, USER, APP_RETURN);

    expect(repo.createState).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: 'author_link',
        return_path: APP_RETURN,
      }),
    );
  });

  it.each([
    ['since the flip (#6460)', 'frapp://settings-page?page=linked-apps'],
    ['on the preview address', 'frapp://x/settings-page?page=linked-apps'],
  ])(
    "stores the new look's Linked apps address as the return (#7555), %s",
    async (_label, back) => {
      const service = await build();
      await service.beginAuthorLink(CHAPTER, USER, back);

      expect(repo.createState).toHaveBeenCalledWith(
        expect.objectContaining({ purpose: 'author_link', return_path: back }),
      );
    },
  );

  it.each([
    ['a web address', 'https://evil.example/preferences'],
    ['another app screen', 'frapp://chat'],
    ['another new-look screen', 'frapp://x/chat'],
    ['a path past the new Settings', 'frapp://x/settings-page/../chat'],
    ['a path past Settings since the flip', 'frapp://settings-page/../chat'],
    ['a path past Settings', 'frapp://preferences/../chat'],
    ['an empty address', ''],
    ['a fragment', 'frapp://preferences#x'],
    ['a fragment after a query', 'frapp://preferences?a=1#x'],
    ['a newline', 'frapp://preferences\n'],
    ['a public Expo Go server', 'exp://203.0.113.9:8081/--/preferences'],
  ])('refuses %s before minting anything', async (_label, returnUrl) => {
    const service = await build();
    await expect(
      service.beginAuthorLink(CHAPTER, USER, returnUrl),
    ).rejects.toMatchObject({ status: 400 });
    expect(repo.createState).not.toHaveBeenCalled();
  });

  it('takes the staging app outside production only', async () => {
    const dev = await build();
    await expect(
      dev.beginAuthorLink(CHAPTER, USER, 'frapp-staging://preferences'),
    ).resolves.toBeDefined();

    const prod = await build({ SUPABASE_URL: PROD_SUPABASE });
    await expect(
      prod.beginAuthorLink(CHAPTER, USER, 'frapp-staging://preferences'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      prod.beginAuthorLink(CHAPTER, USER, APP_RETURN),
    ).resolves.toBeDefined();
  });

  it('never takes Expo Go, even on a local network', async () => {
    // A member can send the authorize link to someone else to approve; on a
    // shared network their own Expo Go server would catch the token.
    const dev = await build();
    await expect(
      dev.beginAuthorLink(
        CHAPTER,
        USER,
        'exp://192.168.1.5:8081/--/preferences',
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(repo.createState).not.toHaveBeenCalled();
  });

  it('hands the parked account back to the app with the confirm token', async () => {
    const service = await build();
    repo.consumeState.mockResolvedValue(phoneLinkState());

    const outcome = await service.handleCallback({ code: 'c', state: STATE });

    expect(outcome.code).toBe('pending');
    expect(outcome.returnUrl).toMatch(
      /^frapp:\/\/preferences\?discord=pending&handshake=[0-9a-f-]{36}$/,
    );
  });

  it('sends a declined or expired phone link back to the app', async () => {
    const service = await build();
    repo.consumeState.mockResolvedValue(phoneLinkState());
    const declined = await service.handleCallback({
      state: STATE,
      error: 'access_denied',
    });
    expect(declined.returnUrl).toBe('frapp://preferences?discord=declined');

    repo.consumeState.mockResolvedValue(null);
    repo.findStateReturnPath.mockResolvedValue(APP_RETURN);
    const expired = await service.handleCallback({ code: 'c', state: STATE });
    expect(expired.returnUrl).toBe('frapp://preferences?discord=expired');
  });

  it('never follows a stored app address production would not take', async () => {
    // Stored on a dev server, read back by production: the web page wins.
    const prod = await build({ SUPABASE_URL: PROD_SUPABASE });
    repo.consumeState.mockResolvedValue(
      phoneLinkState('frapp-staging://preferences'),
    );
    const outcome = await prod.handleCallback({
      state: STATE,
      error: 'access_denied',
    });
    expect(outcome.returnUrl.startsWith('https://app.example.test/')).toBe(
      true,
    );
  });
});
