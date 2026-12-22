import type { AiTextKeyRing } from '#domain/utils/ai-text-cipher';
import { keyRingProblems, keyRingSetting } from './key-ring-config';

type Env = Record<string, unknown>;

/**
 * The keys that seal stored AI text (`spec/behavior/ai.md` § Stored AI
 * text): `AI_STORED_TEXT_KEY`, `<key id>:<base64 of 32 bytes>`, older keys
 * after it separated by commas. Null when unset, and then nothing is ever
 * stored: there is no plaintext fallback. Throws when it is set and wrong;
 * `validateAiStoredTextEnv` turns that into a boot failure.
 */
export function aiStoredTextKeyRing(
  env: Env = process.env,
): AiTextKeyRing | null {
  return keyRingSetting(env, 'AI_STORED_TEXT_KEY');
}

/** Boot-time checks, called from `validateEnv`. Never echoes a value. */
export function validateAiStoredTextEnv(env: Env): string[] {
  return keyRingProblems(env, 'AI_STORED_TEXT_KEY');
}
