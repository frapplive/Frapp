import { frappTeamEmails, validateFrappTeamEnv } from './frapp-team-config';

describe('FRAPP_TEAM_EMAILS', () => {
  it('reads addresses in any case, with spaces around the commas', () => {
    const team = frappTeamEmails({
      FRAPP_TEAM_EMAILS: ' One@Example.com, two@example.com ,',
    });
    expect([...team]).toEqual(['one@example.com', 'two@example.com']);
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
