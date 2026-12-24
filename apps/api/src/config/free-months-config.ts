import type { FreeMonthsRule } from '#domain/repositories/plan-credit.repository.interface';

type Env = Record<string, unknown>;

const RULE = 'FREE_MONTHS_RULE';
const THREE_NUMBERS = /^\d{1,4},\d{1,4},\d{1,4}$/;

function setting(env: Env): string {
  const value = env[RULE];
  return typeof value === 'string' ? value.replace(/\s/g, '') : '';
}

/**
 * When a chapter that was brought in counts as up and running (#8877). Its
 * numbers are private, so they are a setting and never written here, in an
 * issue or on a screen (Paul, 2026-12-23). Null while it is unset: who brought
 * whom is still kept, and nobody gets free months until it is.
 */
export function freeMonthsRule(env: Env = process.env): FreeMonthsRule | null {
  const value = setting(env);
  if (!THREE_NUMBERS.test(value)) return null;
  const [members, weeks, yearly] = value.split(',').map(Number);
  return { members, weeks, yearly };
}

/** Boot-time check, called from `validateEnv`. Never echoes the value. */
export function validateFreeMonthsEnv(env: Env): string[] {
  const value = setting(env);
  return value === '' || THREE_NUMBERS.test(value)
    ? []
    : [`${RULE} must be three whole numbers separated by commas.`];
}
