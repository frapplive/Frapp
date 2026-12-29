import { emailList, validateEmailList } from './email-list';

type Env = Record<string, unknown>;

const NAME = 'AI_CONNECTION_EMAILS';

/**
 * Who may connect their own AI app to Frapp (#8039; `spec/behavior/ai.md`
 * § Connected AI apps): the addresses they sign in with. Unset, nobody may, and
 * a connection already made stops at its next question.
 */
export function aiConnectionEmails(
  env: Env = process.env,
): ReadonlySet<string> {
  return new Set(emailList(env, NAME));
}

/** Boot-time check, called from `validateEnv`. Never echoes a value. */
export function validateAiConnectionsEnv(env: Env): string[] {
  return validateEmailList(env, NAME);
}
