import {
  findPossibleExistingMember,
  normalizedFullName,
  possibleExistingMemberMessage,
  type ExistingMemberCandidate,
} from './possible-existing-member';

const member = (
  over: Partial<ExistingMemberCandidate> = {},
): ExistingMemberCandidate => ({
  user_id: 'user-9',
  display_name: 'Kamryn Gavin',
  email: 'kg@gmail.com',
  school_emails: [],
  contact_emails: [],
  ...over,
});

describe('normalizedFullName (#5775)', () => {
  it.each([
    ['Kamryn Gavin', 'kamryn gavin'],
    ['  KAMRYN   gavin ', 'kamryn gavin'],
    ['Zoë Saldaña', 'zoe saldana'],
    ["Sean O'Brien", 'sean obrien'],
    ['Mary-Kate Olsen', 'marykate olsen'],
    ['J. R. Smith', 'j r smith'],
  ])('%s reads as %s', (name, expected) => {
    expect(normalizedFullName(name)).toBe(expected);
  });

  it.each(['Kamryn', '', '   ', null, undefined, "O'Brien"])(
    'a single word or nothing (%p) is no full name',
    (name) => {
      expect(normalizedFullName(name)).toBeNull();
    },
  );
});

describe('findPossibleExistingMember (#5775)', () => {
  it('matches the same full name across case, spacing and accents', () => {
    const match = findPossibleExistingMember(
      { display_name: 'kamryn  GAVIN', email: null, verified_email: null },
      [member({ display_name: 'Kamryn Gavin' })],
    );
    expect(match?.user_id).toBe('user-9');
  });

  it('never matches on a first name alone', () => {
    expect(
      findPossibleExistingMember(
        { display_name: 'Kamryn', email: null, verified_email: null },
        [member({ display_name: 'Kamryn' })],
      ),
    ).toBeNull();
  });

  const matches = (joiner: string, existing: string) =>
    findPossibleExistingMember(
      { display_name: joiner, email: null, verified_email: null },
      [member({ display_name: existing })],
    ) !== null;

  it.each([
    ['Matthew Reyes', 'Matt Reyes'],
    ['Matt Reyes', 'Matthew Reyes'],
    ['Dave Reyes', 'David Reyes'],
    ['Stephen Reyes', 'Steve Reyes'],
    ['Michael Reyes', 'Mike Reyes'],
    ['Will Reyes', 'Bill Reyes'],
    ['Katie Reyes', 'Katherine Reyes'],
    ['MATTHEW O’Neil', 'matt oneil'],
    ['Matthew Reyes Jr.', 'Matt Reyes Jr'],
  ])('matches a short first name: %s and %s', (joiner, existing) => {
    expect(matches(joiner, existing)).toBe(true);
  });

  it.each([
    ['another last name', 'Matthew Reyes', 'Matt Lee'],
    ['a son and his father', 'Matthew Reyes Jr', 'Matt Reyes'],
    ['two juniors', 'Matthew Reyes Jr', 'Matt Lee Jr'],
    ['two long names', 'Christian Reyes', 'Christopher Reyes'],
    ['two names that start alike', 'Martin Reyes', 'Mark Reyes'],
    ['one name inside another', 'Erica Reyes', 'Eric Reyes'],
    ['a short name of another name', 'Joseph Reyes', 'Josh Reyes'],
    ['an initial', 'M Reyes', 'Matthew Reyes'],
    ['first names alone', 'Matthew', 'Matt'],
  ])('leaves %s alone', (_why, joiner, existing) => {
    expect(matches(joiner, existing)).toBe(false);
  });

  it('prefers the same name to a short form of it', () => {
    const match = findPossibleExistingMember(
      { display_name: 'Matthew Reyes', email: null, verified_email: null },
      [
        member({ user_id: 'short', display_name: 'Matt Reyes' }),
        member({ user_id: 'same', display_name: 'Matthew Reyes' }),
      ],
    );
    expect(match?.user_id).toBe('same');
  });

  it('matches a verified address on an email the member added', () => {
    const match = findPossibleExistingMember(
      { display_name: null, email: null, verified_email: 'Kam@home.dev' },
      [
        member({ user_id: 'a', display_name: 'Ann Lee', email: null }),
        member({ user_id: 'b', contact_emails: ['x@y.dev', 'kam@home.dev'] }),
      ],
    );
    expect(match?.user_id).toBe('b');
  });

  it('never matches a name the person never gave', () => {
    // The stand-in, and the email before the @.
    expect(
      findPossibleExistingMember(
        { display_name: 'Member', email: null, verified_email: null },
        [member({ display_name: 'Member' })],
      ),
    ).toBeNull();
    // An underscore splits into two words, so only the stand-in check stops it.
    expect(
      findPossibleExistingMember(
        {
          display_name: 'kamryn_gavin',
          email: 'kamryn_gavin@gmail.com',
          verified_email: null,
        },
        [member({ display_name: 'Kamryn Gavin' })],
      ),
    ).toBeNull();
  });

  it('never matches a member’s name the member never gave (their email’s first half)', () => {
    expect(
      findPossibleExistingMember(
        { display_name: 'Kamryn Gavin', email: null, verified_email: null },
        [
          member({
            display_name: 'kamryn_gavin',
            email: 'kamryn_gavin@uni.edu',
          }),
        ],
      ),
    ).toBeNull();
  });

  it('matches a member’s sign-in address their account no longer uses', () => {
    const match = findPossibleExistingMember(
      { display_name: null, email: null, verified_email: 'KG@gmail.com' },
      [member({ display_name: 'Kam G', email: 'kg@gmail.com' })],
    );
    expect(match?.user_id).toBe('user-9');
  });

  it('matches a verified address against any of a member’s, ignoring case', () => {
    const match = findPossibleExistingMember(
      {
        display_name: 'Member',
        email: null,
        verified_email: 'K.Gavin@Uni.edu',
      },
      [
        member({ user_id: 'a', display_name: 'Ann Lee', email: null }),
        member({
          user_id: 'b',
          display_name: 'Kam Gavin',
          email: 'kg@gmail.com',
          school_emails: ['k.gavin@uni.edu'],
        }),
      ],
    );
    expect(match?.user_id).toBe('b');
  });

  it('prefers the address match to a name match', () => {
    const match = findPossibleExistingMember(
      {
        display_name: 'Kamryn Gavin',
        email: 'kg2@uni.edu',
        verified_email: 'kg2@uni.edu',
      },
      [
        member({ user_id: 'name', email: null }),
        member({
          user_id: 'address',
          display_name: 'K Gavin',
          email: 'kg2@uni.edu',
        }),
      ],
    );
    expect(match?.user_id).toBe('address');
  });

  it('finds nobody in an empty chapter', () => {
    expect(
      findPossibleExistingMember(
        {
          display_name: 'Kamryn Gavin',
          email: null,
          verified_email: 'kg@gmail.com',
        },
        [],
      ),
    ).toBeNull();
  });
});

describe('possibleExistingMemberMessage (#5775)', () => {
  it('names the member and the chapter', () => {
    expect(
      possibleExistingMemberMessage(
        member({ display_name: 'Kamryn  Gavin' }),
        'Sigma Chi',
      ),
    ).toBe('Kamryn Gavin is already a member of Sigma Chi.');
  });

  it('says "someone with your email" for a member with no name', () => {
    expect(
      possibleExistingMemberMessage(
        member({ display_name: 'Member' }),
        'Sigma Chi',
      ),
    ).toBe('Someone with your email is already a member of Sigma Chi.');
  });

  it('never shows an email’s first half as the name', () => {
    expect(
      possibleExistingMemberMessage(
        member({ display_name: 'kgavin22', email: 'kgavin22@gmail.com' }),
        'Sigma Chi',
      ),
    ).toBe('Someone with your email is already a member of Sigma Chi.');
  });
});
