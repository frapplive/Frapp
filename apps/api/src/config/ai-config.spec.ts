import { PRODUCTION_SUPABASE_PROJECT_REF } from '@repo/validation';
import {
  aiProviderMode,
  googleVertexSettings,
  isAiEnabled,
  validateAiEnv,
} from './ai-config';

/** Shaped like a key file. Not a real key, and nothing here makes a request. */
const SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  client_email: 'unit-test@example.invalid',
  private_key: 'unit-test-value',
});

describe('isAiEnabled', () => {
  it('is off with no provider configured', () => {
    expect(isAiEnabled({})).toBe(false);
  });

  it('is off when every provider setting is blank', () => {
    expect(
      isAiEnabled({
        AI_PROVIDER: '',
        ANTHROPIC_API_KEY: '  ',
        GOOGLE_VERTEX_PROJECT: '',
        GOOGLE_VERTEX_CREDENTIALS_JSON: ' ',
      }),
    ).toBe(false);
  });

  it('is on with the scripted adapter', () => {
    expect(isAiEnabled({ AI_PROVIDER: 'scripted' })).toBe(true);
  });

  it('is off with AI_PROVIDER=live and no credential', () => {
    expect(isAiEnabled({ AI_PROVIDER: 'live' })).toBe(false);
  });

  it('is off with only a transcriber key, which has no language model', () => {
    expect(isAiEnabled({ ASSEMBLYAI_API_KEY: 'unit-test-value' })).toBe(false);
  });

  it('is on with an Anthropic key', () => {
    expect(isAiEnabled({ ANTHROPIC_API_KEY: 'unit-test-value' })).toBe(true);
  });

  it('is on with a Google Vertex project and key file', () => {
    expect(
      isAiEnabled({
        GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging',
        GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT,
      }),
    ).toBe(true);
  });

  it('is on with a Google Vertex project alone on Cloud Run', () => {
    expect(
      isAiEnabled({
        GOOGLE_VERTEX_PROJECT: 'cs-project-6vw9f5xp',
        K_SERVICE: 'frapp-api',
      }),
    ).toBe(true);
  });

  it('is off with a Google Vertex project but no usable key file', () => {
    expect(isAiEnabled({ GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging' })).toBe(
      false,
    );
    expect(
      isAiEnabled({
        GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging',
        GOOGLE_VERTEX_CREDENTIALS_JSON: '{"type":"authorized_user"}',
      }),
    ).toBe(false);
  });
});

describe('aiProviderMode', () => {
  it('is live unless scripted is asked for by name', () => {
    expect(aiProviderMode({})).toBe('live');
    expect(aiProviderMode({ AI_PROVIDER: 'live' })).toBe('live');
    expect(aiProviderMode({ AI_PROVIDER: 'Scripted' })).toBe('live');
    expect(aiProviderMode({ AI_PROVIDER: 'scripted' })).toBe('scripted');
  });
});

describe('validateAiEnv', () => {
  it('accepts an environment that sets nothing', () => {
    expect(validateAiEnv({})).toEqual([]);
    expect(validateAiEnv({ AI_PROVIDER: '' })).toEqual([]);
  });

  it('accepts the documented values', () => {
    expect(validateAiEnv({ AI_PROVIDER: 'scripted' })).toEqual([]);
    expect(validateAiEnv({ AI_PROVIDER: 'live' })).toEqual([]);
  });

  it('refuses a typo instead of reading it as off', () => {
    expect(validateAiEnv({ AI_PROVIDER: 'fake' })).toEqual([
      'AI_PROVIDER must be "live" or "scripted" when set.',
    ]);
  });

  // Canned replies must never be shown to a real chapter as a model's work.
  it('refuses the scripted adapter against the production database', () => {
    const production = `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`;
    expect(
      validateAiEnv({ AI_PROVIDER: 'scripted', SUPABASE_URL: production }),
    ).toHaveLength(1);
    expect(
      validateAiEnv({ AI_PROVIDER: 'live', SUPABASE_URL: production }),
    ).toEqual([]);
    expect(
      validateAiEnv({
        AI_PROVIDER: 'scripted',
        SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).toEqual([]);
  });
});

describe('googleVertexSettings', () => {
  it('is null unless the project and the key file are both set', () => {
    expect(googleVertexSettings({})).toBeNull();
    expect(
      googleVertexSettings({ GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging' }),
    ).toBeNull();
    expect(
      googleVertexSettings({ GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT }),
    ).toBeNull();
  });

  it('reads the project, the key file and a default location', () => {
    expect(
      googleVertexSettings({
        GOOGLE_VERTEX_PROJECT: ' frapp-ai-staging ',
        GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT,
      }),
    ).toEqual({
      project: 'frapp-ai-staging',
      location: 'global',
      credentials: JSON.parse(SERVICE_ACCOUNT),
    });
  });

  it('on Cloud Run, reads the project alone and signs in as the service', () => {
    expect(
      googleVertexSettings({
        GOOGLE_VERTEX_PROJECT: 'cs-project-6vw9f5xp',
        K_SERVICE: 'frapp-api',
      }),
    ).toEqual({
      project: 'cs-project-6vw9f5xp',
      location: 'global',
      credentials: null,
    });
  });

  it('on Cloud Run, still uses a key file when one is set', () => {
    expect(
      googleVertexSettings({
        GOOGLE_VERTEX_PROJECT: 'cs-project-6vw9f5xp',
        GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT,
        K_SERVICE: 'frapp-api',
      })?.credentials,
    ).toEqual(JSON.parse(SERVICE_ACCOUNT));
  });

  it('is null for a key file that is not a service account', () => {
    expect(
      googleVertexSettings({
        GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging',
        GOOGLE_VERTEX_CREDENTIALS_JSON: '{"type":"authorized_user"}',
      }),
    ).toBeNull();
  });
});

describe('validateAiEnv, Google', () => {
  it('refuses the project without the key file, and the reverse', () => {
    expect(
      validateAiEnv({ GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging' }),
    ).toHaveLength(1);
    expect(
      validateAiEnv({ GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT }),
    ).toHaveLength(1);
  });

  it('accepts the project alone on Cloud Run, but never the key file alone', () => {
    expect(
      validateAiEnv({
        GOOGLE_VERTEX_PROJECT: 'cs-project-6vw9f5xp',
        K_SERVICE: 'frapp-api',
      }),
    ).toEqual([]);
    expect(
      validateAiEnv({
        GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT,
        K_SERVICE: 'frapp-api',
      }),
    ).toHaveLength(1);
  });

  it('refuses a key file that does not parse, without echoing it', () => {
    const problems = validateAiEnv({
      GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging',
      GOOGLE_VERTEX_CREDENTIALS_JSON: 'secret-looking-text',
    });
    expect(problems).toHaveLength(1);
    expect(problems.join(' ')).not.toContain('secret-looking-text');
  });

  it('accepts both together', () => {
    expect(
      validateAiEnv({
        GOOGLE_VERTEX_PROJECT: 'frapp-ai-staging',
        GOOGLE_VERTEX_CREDENTIALS_JSON: SERVICE_ACCOUNT,
      }),
    ).toEqual([]);
  });
});
