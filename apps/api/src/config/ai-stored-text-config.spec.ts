import { randomBytes } from 'node:crypto';
import {
  aiStoredTextKeyRing,
  validateAiStoredTextEnv,
} from './ai-stored-text-config';

const KEY = `k1:${randomBytes(32).toString('base64')}`;

describe('stored AI text settings', () => {
  it('has no key ring when nothing is set', () => {
    expect(aiStoredTextKeyRing({})).toBeNull();
    expect(validateAiStoredTextEnv({})).toEqual([]);
  });

  it('reads the key', () => {
    const env = { AI_STORED_TEXT_KEY: KEY };
    expect(aiStoredTextKeyRing(env)).not.toBeNull();
    expect(validateAiStoredTextEnv(env)).toEqual([]);
  });

  it('refuses to boot on a malformed key, without echoing it', () => {
    const problems = validateAiStoredTextEnv({
      AI_STORED_TEXT_KEY: 'k1:not-a-real-key',
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).not.toContain('not-a-real-key');
  });
});
