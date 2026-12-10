import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { JoinWaitlistDto, SaveWaitlistDetailsDto } from './waitlist.dto';

function errorsFor<T extends object>(cls: new () => T, body: object): string[] {
  return validateSync(plainToInstance(cls, body)).map((e) => e.property);
}

describe('JoinWaitlistDto', () => {
  it('takes an address and a version stamp', () => {
    expect(
      errorsFor(JoinWaitlistDto, {
        email: 'president@example.com',
        siteVersion: '2026-12-a',
      }),
    ).toEqual([]);
  });

  it('refuses a non-address, a missing stamp and a stamp with spaces or markup', () => {
    expect(
      errorsFor(JoinWaitlistDto, { email: 'nope', siteVersion: 'v1' }),
    ).toEqual(['email']);
    expect(errorsFor(JoinWaitlistDto, { email: 'a@example.com' })).toEqual([
      'siteVersion',
    ]);
    expect(
      errorsFor(JoinWaitlistDto, {
        email: 'a@example.com',
        siteVersion: '<b>v1</b>',
      }),
    ).toEqual(['siteVersion']);
    expect(
      errorsFor(JoinWaitlistDto, {
        email: 'a@example.com',
        siteVersion: 'x'.repeat(41),
      }),
    ).toEqual(['siteVersion']);
  });
});

describe('SaveWaitlistDetailsDto', () => {
  it('takes a token with optional school and organization', () => {
    expect(errorsFor(SaveWaitlistDetailsDto, { token: 't' })).toEqual([]);
    expect(
      errorsFor(SaveWaitlistDetailsDto, {
        token: 't',
        school: 'University of Iowa',
        organization: null,
      }),
    ).toEqual([]);
  });

  it('refuses a missing token and over-long details', () => {
    expect(errorsFor(SaveWaitlistDetailsDto, { school: 'X' })).toEqual([
      'token',
    ]);
    expect(
      errorsFor(SaveWaitlistDetailsDto, {
        token: 't',
        organization: 'x'.repeat(121),
      }),
    ).toEqual(['organization']);
  });
});
