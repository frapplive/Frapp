import type { ExecutionContext } from '@nestjs/common';
import { NotAllowedError } from '#domain/errors/domain-error';
import { FrappTeamGuard } from './frapp-team.guard';

function signedInAs(supabaseUser: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ supabaseUser }) }),
  } as unknown as ExecutionContext;
}

const verified = (email: string) =>
  signedInAs({ email, email_confirmed_at: '2026-01-01T00:00:00Z' });

describe('FrappTeamGuard', () => {
  const guard = new FrappTeamGuard();
  const before = process.env.FRAPP_TEAM_EMAILS;
  beforeEach(() => {
    process.env.FRAPP_TEAM_EMAILS = 'team@example.com';
  });
  afterEach(() => {
    if (before === undefined) delete process.env.FRAPP_TEAM_EMAILS;
    else process.env.FRAPP_TEAM_EMAILS = before;
  });

  it('lets in an address on the list, in any case', () => {
    expect(guard.canActivate(verified('Team@Example.com'))).toBe(true);
  });

  it.each([
    ['another address', verified('member@example.com')],
    ['one nobody verified', signedInAs({ email: 'team@example.com' })],
    ['a session checked without Auth', signedInAs(undefined)],
  ])('refuses %s with the code the page reads', (_name, context) => {
    let refusal: unknown;
    try {
      guard.canActivate(context);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(NotAllowedError);
    expect(JSON.stringify(refusal)).toContain('frapp.team_only');
  });

  it('refuses everyone while the setting is empty', () => {
    delete process.env.FRAPP_TEAM_EMAILS;
    expect(() => guard.canActivate(verified('team@example.com'))).toThrow(
      NotAllowedError,
    );
  });
});
