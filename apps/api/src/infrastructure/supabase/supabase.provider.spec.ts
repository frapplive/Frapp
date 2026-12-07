import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { supabaseProvider } from './supabase.provider';
import { createSupabaseFetch } from './supabase-fetch';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('./supabase-fetch', () => ({
  SUPABASE_CALL_TIMEOUT_MS: 30_000,
  createSupabaseDispatcher: jest.fn(() => 'the pool'),
  createSupabaseFetch: jest.fn(() => 'the pooled fetch'),
}));

describe('supabaseProvider', () => {
  it('builds the client on the pooled fetch, so its connections outlive a burst', () => {
    const config = {
      getOrThrow: (key: string) => `value of ${key}`,
    } as unknown as ConfigService;
    const { useFactory } = supabaseProvider as unknown as {
      useFactory: (config: ConfigService) => unknown;
    };

    useFactory(config);

    // Bounded (#3771): a stalled PostgREST or Auth call gives up at 30 s
    // instead of waiting out undici's 300 s.
    expect(createSupabaseFetch).toHaveBeenCalledWith('the pool', 30_000);
    expect(createClient).toHaveBeenCalledWith(
      'value of SUPABASE_URL',
      'value of SUPABASE_SERVICE_ROLE_KEY',
      expect.objectContaining({ global: { fetch: 'the pooled fetch' } }),
    );
  });
});
