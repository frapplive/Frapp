type Env = Record<string, unknown>;

const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/** The addresses in a comma-separated setting, lower case. */
export function emailList(env: Env, name: string): string[] {
  const value = env[name];
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Why a list setting can't be read: an entry that isn't an address would
 * leave someone out with nothing to say so. Never echoes a value.
 */
export function validateEmailList(env: Env, name: string): string[] {
  const wrong = emailList(env, name).filter(
    (entry) => !EMAIL.test(entry),
  ).length;
  return wrong === 0
    ? []
    : [
        `${name} has ${wrong} ${wrong === 1 ? 'entry that is not an email address' : 'entries that are not email addresses'}. Separate addresses with commas.`,
      ];
}
