import {
  frappTeamEmails,
  isFrappTeam,
  teamAccountEmails,
  validateFrappTeamEnv,
} from './frapp-team-config';

describe('FRAPP_TEAM_EMAILS', () => {
  it('reads addresses in any case, with spaces around the commas', () => {
    const team = frappTeamEmails({
      FRAPP_TEAM_EMAILS: ' One@Example.com, two@example.com ,',
    });
    expect([...team]).toEqual(['one@example.com', 'two@example.com']);
  });

  it('knows one of them in any case, and nobody without an address or a list', () => {
    const env = { FRAPP_TEAM_EMAILS: 'one@example.com' };
    expect(isFrappTeam(' One@Example.com', env)).toBe(true);
    expect(isFrappTeam('two@example.com', env)).toBe(false);
    expect(isFrappTeam(null, env)).toBe(false);
    expect(isFrappTeam('', {})).toBe(false);
  });

  it('is nobody when unset or blank', () => {
    expect(frappTeamEmails({}).size).toBe(0);
    expect(frappTeamEmails({ FRAPP_TEAM_EMAILS: ' , ' }).size).toBe(0);
    expect(validateFrappTeamEnv({})).toEqual([]);
  });

  it('refuses an entry that is not an address, without repeating it', () => {
    const [problem] = validateFrappTeamEnv({
      FRAPP_TEAM_EMAILS: 'one@example.com; two@example.com',
    });
    expect(problem).toContain('FRAPP_TEAM_EMAILS');
    expect(problem).not.toContain('example.com');
  });
});

describe('TEAM_ACCOUNT_EMAILS', () => {
  it('is read the same way, and is nobody when unset', () => {
    expect(
      teamAccountEmails({ TEAM_ACCOUNT_EMAILS: ' One@Example.com,,two@e.co ' }),
    ).toEqual(['one@example.com', 'two@e.co']);
    expect(teamAccountEmails({})).toEqual([]);
  });
});
