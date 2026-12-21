import { NotFoundException } from '@nestjs/common';
import { AiEnabledGuard } from './ai-enabled.guard';

/** The settings `isAiEnabled` reads: any one configured turns AI on. */
const AI_PROVIDER_KEYS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
] as const;

describe('AiEnabledGuard', () => {
  const original = Object.fromEntries(
    AI_PROVIDER_KEYS.map((key) => [key, process.env[key]]),
  );
  beforeEach(() => {
    for (const key of AI_PROVIDER_KEYS) delete process.env[key];
  });
  afterEach(() => {
    for (const key of AI_PROVIDER_KEYS) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  it('lets the request through when a provider is configured', () => {
    process.env.AI_PROVIDER = 'scripted';
    expect(new AiEnabledGuard().canActivate()).toBe(true);
  });

  it.each<[string, Partial<Record<(typeof AI_PROVIDER_KEYS)[number], string>>]>(
    [
      ['with no AI provider configured', {}],
      [
        'with every provider setting blank',
        { AI_PROVIDER: '', ANTHROPIC_API_KEY: '' },
      ],
      ['with AI_PROVIDER=live and no credential', { AI_PROVIDER: 'live' }],
    ],
  )('answers 404 ai.not_available %s', (_label, settings) => {
    Object.assign(process.env, settings);

    let thrown: unknown;
    try {
      new AiEnabledGuard().canActivate();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(NotFoundException);
    expect((thrown as NotFoundException).getResponse()).toEqual({
      code: 'ai.not_available',
      message: 'AI features are not available.',
    });
  });
});
