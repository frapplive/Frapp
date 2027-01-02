import type {
  GoogleDriveAccessEntry,
  GoogleDriveRole,
} from '../adapters/google-drive.interface';
import { driveAccountNames, driveWantOn } from './drive-access';
import {
  reviewDriveAccess,
  type DriveReviewDocumentFolder,
  type DriveReviewPart,
  type DriveReviewSeer,
} from './drive-access-review';

const FRAPP = 'frapp@drive.test';
const NOW = new Date('2027-01-02T12:00:00Z');

const entry = (
  address: string | null,
  role: GoogleDriveRole,
  type: GoogleDriveAccessEntry['type'] = 'user',
): GoogleDriveAccessEntry => ({
  id: address ? `id-${address}` : 'anyoneWithLink',
  type,
  role,
  address,
  inherited: false,
});

const folder = (
  id: string,
  name: string,
  who_can_see: string[] | null,
  can_edit: string[] = [],
): DriveReviewDocumentFolder => ({
  id: `doc-${id}`,
  drive_folder_id: id,
  name,
  who_can_see,
  can_edit,
  can_manage: [],
});

const PARENT: Record<string, string | null> = {
  top: null,
  finance: 'top',
  old: 'finance',
  exec: 'top',
};
const FOLDERS = [
  folder('top', 'Chapter files', ['role:actives', 'role:treasurer']),
  folder(
    'finance',
    'Chapter files / Finance',
    ['role:treasurer'],
    ['role:treasurer'],
  ),
  folder(
    'old',
    'Chapter files / Finance / 2025',
    ['role:treasurer'],
    ['role:treasurer'],
  ),
  folder('exec', 'Chapter files / Exec', ['role:treasurer']),
];

const seer = (
  who: Partial<DriveReviewSeer> & { roles: string[] },
): DriveReviewSeer => {
  const entries = new Set(who.roles.map((role) => `role:${role}`));
  return {
    userId: null,
    roleId: null,
    roleName: null,
    emails: [],
    manage: false,
    holder: { entries, wildcard: false, holdsMembersView: true },
    ...who,
  };
};
const ROLES: DriveReviewPart[] = ['treasurer', 'actives'].map((id) => ({
  kind: 'role',
  id,
  name: id,
  color: null,
  tierId: null,
  wildcard: false,
  manage: false,
}));

const review = (
  seers: DriveReviewSeer[],
  on: Record<string, GoogleDriveAccessEntry[]>,
  refused: string[] = [],
) => {
  const entries = Object.values(on).flat();
  const nameOf = driveAccountNames(
    refused.map((email) => ({
      email,
      permission_id: null,
      refused_at: NOW.toISOString(),
    })),
    entries,
    NOW,
  );
  return reviewDriveAccess({
    documents: FOLDERS,
    folders: FOLDERS.map((each) => ({
      id: each.drive_folder_id,
      parentId: PARENT[each.drive_folder_id],
      want: driveWantOn(each, seers, nameOf),
    })),
    now: new Map(
      FOLDERS.map((each) => [
        each.drive_folder_id,
        { limited: false, entries: on[each.drive_folder_id] ?? [], added: [] },
      ]),
    ),
    frappEmail: FRAPP,
    seers,
    parts: ROLES,
    nameOf,
  });
};

const KEEPERS = [entry('chapter@drive.test', 'owner'), entry(FRAPP, 'writer')];
const ann = seer({
  userId: 'ann',
  roleName: 'Actives',
  roles: ['actives'],
  emails: ['ann@gmail.com'],
});
const tre = seer({
  userId: 'tre',
  roleName: 'Treasurer',
  roles: ['actives', 'treasurer'],
  emails: ['tre@gmail.com'],
});
const treasury = seer({
  roleId: 'treasurer',
  roleName: 'Treasurer',
  roles: ['treasurer'],
  emails: ['treasurer@school.test'],
});

const named = (folders: { name: string; can: string }[]) =>
  folders.map(({ name, can }) => `${name}:${can}`);

describe('reviewDriveAccess', () => {
  it('names who loses what, a stranger and a link before members', () => {
    const { losing } = review([ann, tre], {
      top: [
        ...KEEPERS,
        entry('a.n.n@gmail.com', 'writer'),
        entry('gone@x.test', 'reader'),
      ],
      exec: [entry(null, 'reader', 'anyone')],
    });
    expect(
      losing.map((each) => [
        each.kind,
        each.user_id ?? each.address,
        each.every_folder,
        named(each.folders),
        named(each.view_only),
      ]),
    ).toEqual([
      ['link', null, false, ['Exec:reader'], []],
      ['account', 'gone@x.test', true, ['Chapter files:reader'], []],
      // Finance stands for the folder inside it.
      [
        'member',
        'ann',
        false,
        ['Finance:reader', 'Exec:reader'],
        ['Chapter files:reader'],
      ],
    ]);
  });

  it('names the role whose email loses a folder, and no role for a member', () => {
    const { losing } = review(
      [
        { ...treasury, holder: seer({ roles: ['actives'] }).holder },
        seer({
          userId: 'pat',
          roleName: 'Secretary',
          roles: [],
          emails: ['pat@gmail.com'],
        }),
      ],
      {
        top: [
          ...KEEPERS,
          entry('treasurer@school.test', 'writer'),
          entry('pat@gmail.com', 'reader'),
        ],
      },
    );
    expect(losing).toMatchObject([
      {
        kind: 'role',
        user_id: null,
        role_id: 'treasurer',
        role_name: 'Treasurer',
        address: 'treasurer@school.test',
        view_only: [{ name: 'Chapter files' }],
      },
      { kind: 'member', user_id: 'pat', role_id: null, role_name: null },
    ]);
  });

  it('calls an account both a member’s and a role’s the member’s', () => {
    const both = { ...treasury, emails: ['tre@gmail.com'] };
    for (const seers of [
      [both, tre],
      [tre, both],
    ]) {
      const { losing } = review(seers, {
        top: [...KEEPERS, entry('tre@gmail.com', 'writer')],
      });
      expect(losing).toMatchObject([
        { kind: 'member', user_id: 'tre', role_id: null, role_name: null },
      ]);
    }
  });

  it('says who gets what by role, with the role’s email, and only what is new', () => {
    const { getting } = review([ann, tre, treasury], {
      top: [...KEEPERS, entry('ann@gmail.com', 'reader')],
      exec: [entry('tre@gmail.com', 'reader')],
    });
    expect(
      getting.map((each) => [
        each.name,
        each.user_ids,
        each.email,
        named(each.folders),
      ]),
    ).toEqual([
      [
        'treasurer',
        ['tre'],
        'treasurer@school.test',
        ['Chapter files:reader', 'Finance:writer', 'Exec:reader'],
      ],
      ['actives', ['tre'], null, ['Chapter files:reader']],
    ]);
  });

  it('lists a member with no Google account, and a role’s email Google refused', () => {
    const bob = seer({
      userId: 'bob',
      roleName: 'Actives',
      roles: ['actives'],
    });
    const pledge = seer({ userId: 'new', roleName: 'New', roles: ['new'] });
    const { no_account, getting } = review(
      [bob, pledge, treasury],
      { top: KEEPERS },
      ['treasurer@school.test'],
    );
    expect(no_account).toEqual([
      { user_id: 'bob', role_id: null, role_name: 'Actives', address: null },
      {
        user_id: null,
        role_id: 'treasurer',
        role_name: 'Treasurer',
        address: 'treasurer@school.test',
      },
    ]);
    expect(getting).toEqual([]);
  });

  it('counts the folders a folder passes someone on to', () => {
    const { losing, getting } = review([ann], {
      top: [...KEEPERS, entry('ann@gmail.com', 'reader')],
    });
    expect(named(losing[0].folders)).toEqual(['Finance:reader', 'Exec:reader']);
    expect(getting).toEqual([]);
  });
});
