type Env = Record<string, unknown>;

const TEAM_EMAILS = 'FRAPP_TEAM_EMAILS';
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

function entries(env: Env, name: string): string[] {
  const value = env[name];
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Who answers the suggestions board as Frapp (#8869;
 * `spec/behavior/suggestions.md` § Frapp's team): `FRAPP_TEAM_EMAILS`, the
 * addresses the team signs in with, separated by commas. Unset, nobody is on
 * the team and the board has no team view.
 */
export function frappTeamEmails(env: Env = process.env): ReadonlySet<string> {
  return new Set(entries(env, TEAM_EMAILS));
}

/**
 * The team's own sign-in emails (`TEAM_ACCOUNT_EMAILS`), whose rows may say
 * who they are about (`spec/behavior/observability.md` § Records). Apart from
 * `frappTeamEmails`, which gives a right on the suggestions board.
 */
export function teamAccountEmails(env: Env = process.env): string[] {
  return entries(env, 'TEAM_ACCOUNT_EMAILS');
}

/**
 * Boot-time check, called from `validateEnv`: an entry that isn't an address
 * would leave someone off the team with nothing to say so. Never echoes a
 * value.
 */
export function validateFrappTeamEnv(env: Env): string[] {
  const wrong = entries(env, TEAM_EMAILS).filter(
    (entry) => !EMAIL.test(entry),
  ).length;
  return wrong === 0
    ? []
    : [
        `${TEAM_EMAILS} has ${wrong} ${wrong === 1 ? 'entry that is not an email address' : 'entries that are not email addresses'}. Separate addresses with commas.`,
      ];
}
