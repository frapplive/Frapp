import {
  aiConnectionEmails,
  validateAiConnectionsEnv,
} from './ai-connections-config';

describe('AI_CONNECTION_EMAILS', () => {
  it('is nobody when unset', () => {
    expect(aiConnectionEmails({}).size).toBe(0);
    expect(validateAiConnectionsEnv({})).toEqual([]);
  });

  it('reads addresses in any case', () => {
    expect([
      ...aiConnectionEmails({ AI_CONNECTION_EMAILS: ' One@Example.com,' }),
    ]).toEqual(['one@example.com']);
  });

  it('refuses an entry that is not an address, without repeating it', () => {
    const [problem] = validateAiConnectionsEnv({
      AI_CONNECTION_EMAILS: 'one@example.com; two@example.com',
    });
    expect(problem).toContain('AI_CONNECTION_EMAILS');
    expect(problem).not.toContain('example.com');
  });
});
