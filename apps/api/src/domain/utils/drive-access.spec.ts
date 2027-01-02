import {
  driveAccountNames,
  driveRoleOn,
  driveWantOn,
  mailboxOf,
  type DriveSeer,
} from './drive-access';

const holder = (
  entries: string[],
  over: Partial<DriveSeer['holder']> = {},
): DriveSeer['holder'] => ({
  entries: new Set(entries),
  wildcard: false,
  holdsMembersView: true,
  ...over,
});
const lists = (
  who_can_see: string[] | null,
  can_edit: string[] = [],
  can_manage: string[] = [],
) => ({ who_can_see, can_edit, can_manage });

describe('mailboxOf', () => {
  it.each([
    ['Ann.Lee+frapp@Gmail.com', 'annlee@gmail.com'],
    ['annlee@googlemail.com', 'annlee@gmail.com'],
    [' Ann.Lee+x@School.edu ', 'ann.lee+x@school.edu'],
    ['nonsense', 'nonsense'],
  ])('%s is %s', (typed, mailbox) => {
    expect(mailboxOf(typed)).toBe(mailbox);
  });
});

describe('driveAccountNames', () => {
  const NOW = new Date('2027-01-02T12:00:00Z');
  const stored = (over: object) => ({
    email: 'ann@school.test',
    permission_id: null,
    refused_at: null,
    ...over,
  });
  const entry = (id: string, address: string) => ({
    id,
    type: 'user' as const,
    address,
  });

  it('goes by Google’s id, kept or listed, and by the mailbox until there is one', () => {
    const names = driveAccountNames(
      [stored({ permission_id: '11' })],
      [entry('22', 'be.n@gmail.com')],
      NOW,
    );
    expect(names('Ann@School.test')).toBe('11');
    expect(names('ben+x@gmail.com')).toBe('22');
    expect(names('new@school.test')).toBe('mailbox:new@school.test');
  });

  it('believes what Google lists now over what was kept', () => {
    const names = driveAccountNames(
      [stored({ permission_id: '11', refused_at: NOW.toISOString() })],
      [entry('33', 'ann@school.test')],
      NOW,
    );
    expect(names('ann@school.test')).toBe('33');
  });

  it('leaves a refused address alone for less than a day', () => {
    const at = (hours: number) =>
      driveAccountNames(
        [
          stored({
            refused_at: new Date(
              NOW.getTime() - hours * 3_600_000,
            ).toISOString(),
          }),
        ],
        [],
        NOW,
      )('ann@school.test');
    expect(at(1)).toBeNull();
    expect(at(18)).toBe('mailbox:ann@school.test');
  });
});

describe('driveRoleOn', () => {
  const on = (
    folder: ReturnType<typeof lists>,
    who: DriveSeer['holder'],
    manage = false,
  ) => driveRoleOn(folder, { holder: who, manage });

  it('is a Viewer for Can view, and an Editor for Can edit and Can manage', () => {
    const folder = lists(
      ['role:a', 'role:b', 'role:c'],
      ['role:b'],
      ['role:c'],
    );
    expect(on(folder, holder(['role:a']))).toBe('reader');
    expect(on(folder, holder(['role:b']))).toBe('writer');
    expect(on(folder, holder(['role:c']))).toBe('writer');
    expect(on(folder, holder(['role:z']))).toBeNull();
  });

  it('follows the folder list even for someone who manages documents', () => {
    expect(on(lists(['role:a']), holder(['role:z']), true)).toBeNull();
    expect(on(lists(['role:a']), holder(['role:a']), true)).toBe('writer');
  });

  it('gives the President everything, and nobody anything without members:view', () => {
    expect(on(lists(['role:a']), holder([], { wildcard: true }))).toBe(
      'writer',
    );
    expect(
      on(lists(null), holder(['role:a'], { holdsMembersView: false })),
    ).toBeNull();
  });
});

describe('driveWantOn', () => {
  it('gives one account reached two ways the higher role', () => {
    const names = driveAccountNames([], [], new Date());
    const seer = (entries: string[], emails: string[]): DriveSeer => ({
      holder: holder(entries),
      manage: false,
      emails,
    });
    const want = driveWantOn(
      lists(null, ['role:chair']),
      [
        seer(['role:chair'], ['ann@gmail.com']),
        seer([], ['a.nn@gmail.com', 'ann@school.test']),
      ],
      names,
    );
    expect([...want].map(([name, { role }]) => [name, role])).toEqual([
      ['mailbox:ann@gmail.com', 'writer'],
      ['mailbox:ann@school.test', 'reader'],
    ]);
  });
});
