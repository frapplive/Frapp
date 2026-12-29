import { emailList, validateEmailList } from './email-list';

type Env = Record<string, unknown>;

const TEAM_EMAILS = 'FRAPP_TEAM_EMAILS';

/**
 * Who answers the suggestions board as Frapp (#8869;
 * `spec/behavior/suggestions.md` § Frapp's team) and reads what's reported
 * between chapters: `FRAPP_TEAM_EMAILS`, the addresses the team signs in with,
 * separated by commas. Unset, nobody is on the team.
 */
export function frappTeamEmails(env: Env = process.env): ReadonlySet<string> {
  return new Set(emailList(env, TEAM_EMAILS));
}

/**
 * Whether this is one of them. Pass only an address Auth verified
 * (`verifiedEmailOf`), or null: anyone can type an email.
 */
export function isFrappTeam(
  email: string | null,
  env: Env = process.env,
): boolean {
  return !!email && frappTeamEmails(env).has(email.trim().toLowerCase());
}

/**
 * The team's own sign-in emails (`TEAM_ACCOUNT_EMAILS`), whose rows may say
 * who they are about (`spec/behavior/observability.md` § Records). Apart from
 * `frappTeamEmails`, which gives rights.
 */
export function teamAccountEmails(env: Env = process.env): string[] {
  return emailList(env, 'TEAM_ACCOUNT_EMAILS');
}

/** Boot-time check, called from `validateEnv`. Never echoes a value. */
export function validateFrappTeamEnv(env: Env): string[] {
  return validateEmailList(env, TEAM_EMAILS);
}
