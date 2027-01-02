import type {
  GoogleDriveAccessEntry,
  GoogleDriveRole,
} from '../adapters/google-drive.interface';
import type { DriveRole, DriveWant } from './drive-access';
import { planDriveAccess, type DriveAccessStep } from './drive-access-plan';
import type { DriveFolderNow, DriveFolderPlan } from './drive-access-tree';

const FRAPP = 'frapp@drive.test';
const OWNER = 'chapter@drive.test';
const RANK: Record<GoogleDriveRole, number> = {
  reader: 1,
  commenter: 2,
  writer: 3,
  fileOrganizer: 4,
  organizer: 5,
  owner: 6,
};
const ROLES = Object.keys(RANK) as GoogleDriveRole[];

const user = (
  id: string,
  role: GoogleDriveRole,
  inherited = false,
): GoogleDriveAccessEntry => ({
  id,
  type: 'user',
  role,
  address: id === 'frapp' ? FRAPP : id === 'owner' ? OWNER : `${id}@x.test`,
  inherited,
});
const link = (role: GoogleDriveRole = 'reader'): GoogleDriveAccessEntry => ({
  id: 'anyoneWithLink',
  type: 'anyone',
  role,
  address: null,
  inherited: false,
});

/**
 * Google's rules, written apart from the plan: a folder passes its people on,
 * limited access stops that, an entry only ever adds, and one that isn't on the
 * folder itself can't be changed or taken off there.
 */
class ModelDrive {
  readonly parents = new Map<string, string | null>();
  readonly limited = new Set<string>();
  readonly on = new Map<string, Map<string, GoogleDriveAccessEntry>>();
  /** Who reaches the connected folder from above it. */
  readonly above = new Map<string, GoogleDriveAccessEntry[]>();

  constructor(
    folders: readonly DriveFolderPlan[],
    now: ReadonlyMap<string, DriveFolderNow>,
  ) {
    for (const folder of folders) this.parents.set(folder.id, folder.parentId);
    for (const [id, state] of now) {
      if (state.limited) this.limited.add(id);
      this.on.set(
        id,
        new Map(
          state.entries
            .filter((entry) => !entry.inherited)
            .map((entry) => [entry.id, entry] as const),
        ),
      );
      this.above.set(
        id,
        state.entries.filter((entry) => entry.inherited),
      );
    }
  }

  apply(step: DriveAccessStep): void {
    const here = this.on.get(step.folderId)!;
    // Without an entry of its own, limiting a folder shuts Frapp out for good.
    if (step.kind === 'limit') {
      if (RANK[here.get('frapp')?.role ?? 'reader'] < RANK.writer) {
        throw new Error(`Frapp shut itself out of ${step.folderId}`);
      }
      this.limited.add(step.folderId);
    } else if (step.kind === 'open') {
      this.limited.delete(step.folderId);
    } else if (step.kind === 'give') {
      const id = step.account.replace(/^mailbox:(\w+)@.*$/, '$1');
      if (here.has(id)) throw new Error(`${id} is already on it`);
      here.set(id, user(id, step.role));
    } else {
      const entry = here.get(step.account);
      if (!entry) throw new Error('Nothing to change there');
      if (RANK[entry.role] > RANK.writer) throw new Error('Not Frapp’s');
      if (step.kind === 'take') here.delete(step.account);
      else here.set(step.account, { ...entry, role: step.role });
    }
  }

  can(id: string, who: string): number {
    let best = 0;
    let at: string | null = id;
    while (at !== null) {
      const entry = this.on.get(at)!.get(who);
      if (entry) best = Math.max(best, RANK[entry.role]);
      if (this.limited.has(at)) return best;
      for (const from of this.above.get(at)!) {
        if (from.id === who) best = Math.max(best, RANK[from.role]);
      }
      at = this.parents.get(at) ?? null;
    }
    return best;
  }

  now(): Map<string, DriveFolderNow> {
    return new Map(
      [...this.on].map(([id, entries]) => [
        id,
        {
          limited: this.limited.has(id),
          entries: [...entries.values(), ...this.above.get(id)!],
          added: [],
        },
      ]),
    );
  }
}

const want = (people: Record<string, DriveRole>): Map<string, DriveWant> =>
  new Map(
    Object.entries(people).map(([id, role]) => [
      id,
      { role, email: `${id}@x.test` },
    ]),
  );

const on = (...entries: GoogleDriveAccessEntry[]): DriveFolderNow => ({
  limited: false,
  entries,
  added: [],
});
const TOP = [user('owner', 'owner'), user('frapp', 'writer')];
const BY_LINK = [user('owner', 'owner'), link('writer')];

const words = (steps: readonly DriveAccessStep[]) =>
  steps.map((step) =>
    [
      step.kind,
      'account' in step ? step.account : null,
      step.folderId,
      'role' in step ? step.role : null,
    ]
      .filter(Boolean)
      .join(' '),
  );

describe('planDriveAccess', () => {
  it('shares the top folder, and lets a folder as wide take its people from there', () => {
    const plan = planDriveAccess({
      folders: [
        { id: 'top', parentId: null, want: want({ ann: 'reader' }) },
        { id: 'in', parentId: 'top', want: want({ ann: 'reader' }) },
      ],
      now: new Map([
        ['top', on(...TOP)],
        ['in', on()],
      ]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual(['give ann top reader']);
    expect(plan.foldersLeft).toBe(2);
  });

  it('limits a narrower folder before anyone is added above it', () => {
    const plan = planDriveAccess({
      folders: [
        {
          id: 'top',
          parentId: null,
          want: want({ ann: 'reader', pat: 'writer' }),
        },
        { id: 'exec', parentId: 'top', want: want({ pat: 'writer' }) },
      ],
      now: new Map([
        ['top', on(...TOP)],
        ['exec', on()],
      ]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual([
      'give owner exec writer',
      'give frapp exec writer',
      'give pat exec writer',
      'limit exec',
      'give ann top reader',
      'give pat top writer',
    ]);
  });

  it('takes off whoever left first, then lists people where they stay before taking them off where they don’t', () => {
    const plan = planDriveAccess({
      folders: [
        { id: 'top', parentId: null, want: want({ ann: 'reader' }) },
        {
          id: 'money',
          parentId: 'top',
          want: want({ ann: 'reader', tre: 'writer' }),
        },
      ],
      now: new Map([
        [
          'top',
          on(
            ...TOP,
            user('tre', 'writer'),
            user('ann', 'writer'),
            user('gone', 'writer'),
            link(),
          ),
        ],
        ['money', on()],
      ]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual([
      'take gone top',
      'give tre money writer',
      'take tre top',
      'change ann top reader',
      'take anyoneWithLink top',
    ]);
    expect(plan.leaving).toBe(1);
  });

  it('opens a folder limited by hand again, and leaves the people on it', () => {
    const plan = planDriveAccess({
      folders: [
        { id: 'top', parentId: null, want: want({ ann: 'reader' }) },
        { id: 'in', parentId: 'top', want: want({ ann: 'reader' }) },
      ],
      now: new Map([
        ['top', on(...TOP, user('ann', 'reader'))],
        ['in', { ...on(...TOP, user('ann', 'reader')), limited: true }],
      ]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual(['open in']);
    expect(plan.foldersLeft).toBe(0);
  });

  it('never touches Frapp, the Drive’s owner or a folder’s own owner', () => {
    const plan = planDriveAccess({
      folders: [
        { id: 'top', parentId: null, want: want({ ann: 'reader' }) },
        { id: 'theirs', parentId: 'top', want: want({ ann: 'reader' }) },
      ],
      now: new Map([
        ['top', on(...TOP, user('ann', 'reader'))],
        [
          'theirs',
          on(
            user('sam', 'owner'),
            user('owner', 'writer'),
            user('frapp', 'writer'),
          ),
        ],
      ]),
      frappEmail: FRAPP,
    });
    expect(plan).toEqual({
      steps: [],
      leaving: 0,
      foldersLeft: 0,
      someone: true,
    });
  });

  it('puts Frapp on the folder itself before taking off the link it came in by', () => {
    const plan = planDriveAccess({
      folders: [
        { id: 'top', parentId: null, want: want({ ann: 'reader' }) },
        { id: 'exec', parentId: 'top', want: want({}) },
      ],
      now: new Map([
        ['top', on(...BY_LINK)],
        ['exec', { ...on(...BY_LINK), limited: true }],
      ]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual([
      `give mailbox:${FRAPP} top writer`,
      `give mailbox:${FRAPP} exec writer`,
      'give ann top reader',
      'take anyoneWithLink top',
      'take anyoneWithLink exec',
    ]);
  });

  it('limits the connected folder while someone reaches it from above', () => {
    const plan = planDriveAccess({
      folders: [{ id: 'top', parentId: null, want: want({ ann: 'reader' }) }],
      now: new Map([['top', on(...TOP, user('out', 'writer', true))]]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual(['give ann top reader', 'limit top']);
  });

  it('adds nobody above a folder Google won’t limit, and still adds the rest', () => {
    const plan = planDriveAccess({
      folders: [
        {
          id: 'top',
          parentId: null,
          want: want({ ann: 'reader', pat: 'writer' }),
        },
        { id: 'exec', parentId: 'top', want: want({ pat: 'writer' }) },
      ],
      now: new Map([
        ['top', on(...TOP, user('gone', 'reader'))],
        ['exec', on(user('gone', 'writer'))],
      ]),
      frappEmail: FRAPP,
      stuck: new Set(['exec']),
    });
    expect(words(plan.steps)).toEqual(['take gone top', 'give pat top writer']);
  });

  it('takes whoever Frapp added off a folder that left the connected one, whoever left first', () => {
    const plan = planDriveAccess({
      folders: [{ id: 'top', parentId: null, want: want({ ann: 'reader' }) }],
      now: new Map([
        ['top', on(...TOP, user('ann', 'reader'))],
        [
          'moved',
          {
            ...on(
              user('ann', 'writer'),
              user('gone', 'writer'),
              user('accountant', 'writer'),
              user('frapp', 'writer'),
            ),
            added: ['ann', 'gone', 'frapp'],
          },
        ],
      ]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual(['take gone moved', 'take ann moved']);
    expect(plan.leaving).toBe(1);
  });

  it('only adds people until Google has taken one of them', () => {
    const wanted: DriveWant = { role: 'reader', email: 'new@x.test' };
    const plan = planDriveAccess({
      folders: [
        {
          id: 'top',
          parentId: null,
          want: new Map([['mailbox:new@x.test', wanted]]),
        },
      ],
      now: new Map([['top', on(...TOP, user('gone', 'writer'), link())]]),
      frappEmail: FRAPP,
    });
    expect(words(plan.steps)).toEqual(['give mailbox:new@x.test top reader']);
    expect(plan).toMatchObject({ someone: false, leaving: 0, foldersLeft: 1 });
  });

  it('limits the folders in someone’s way when nobody can be added without that', () => {
    const wanted = (name: string): [string, DriveWant] => [
      `mailbox:${name}@x.test`,
      { role: 'reader', email: `${name}@x.test` },
    ];
    const folders: DriveFolderPlan[] = [
      {
        id: 'top',
        parentId: null,
        want: new Map([wanted('ann')]),
      },
      { id: 'exec', parentId: 'top', want: new Map() },
      { id: 'minutes', parentId: 'exec', want: new Map() },
    ];
    const now = new Map([
      ['top', on(...TOP, link())],
      ['exec', on()],
      ['minutes', on()],
    ]);
    const plan = planDriveAccess({ folders, now, frappEmail: FRAPP });
    expect(words(plan.steps)).toEqual([
      'give owner exec writer',
      'give frapp exec writer',
      'limit exec',
      'give mailbox:ann@x.test top reader',
    ]);
    expect(plan).toMatchObject({ someone: false, leaving: 0 });

    // Google won't limit it, so nobody can be added above it.
    const held = planDriveAccess({
      folders,
      now,
      frappEmail: FRAPP,
      stuck: new Set(['exec']),
    });
    expect(held.steps).toEqual([]);
  });

  it('changes nothing when nobody should open any folder', () => {
    const plan = planDriveAccess({
      folders: [{ id: 'top', parentId: null, want: want({}) }],
      now: new Map([['top', on(...TOP, user('gone', 'writer'))]]),
      frappEmail: FRAPP,
    });
    expect(plan).toMatchObject({ steps: [], someone: false });
  });
});

/** A small, seeded generator, so a failure names the case that broke. */
function random(seed: number): () => number {
  let state = seed * 2654435761;
  return () => {
    state = (state ^ (state << 13)) | 0;
    state = (state ^ (state >>> 17)) | 0;
    state = (state ^ (state << 5)) | 0;
    return (state >>> 0) / 4294967296;
  };
}

const PEOPLE = ['ann', 'ben', 'cam', 'dee', 'eli'];

/** A tree, who should open it and who can now, all drawn at random. */
function drawn(seed: number) {
  const next = random(seed + 1);
  const pick = <T>(of: readonly T[]) => of[Math.floor(next() * of.length)];
  const people = PEOPLE;
  const strangers = ['gone', 'out'];
  const folders: DriveFolderPlan[] = [];
  const now = new Map<string, DriveFolderNow>();
  const count = 1 + Math.floor(next() * 7);
  for (let i = 0; i < count; i += 1) {
    const wanted: Record<string, DriveRole> = {};
    const parent = i === 0 ? null : folders[Math.floor(next() * i)];
    // Half the folders want what the one above does, as most in a chapter do.
    if (parent && next() < 0.5) {
      for (const [id, { role }] of parent.want) wanted[id] = role;
    } else {
      for (const person of people) {
        if (next() < 0.5) wanted[person] = pick(['reader', 'writer'] as const);
      }
    }
    // The Drive's own account can be a role's email too.
    if (next() < 0.2) wanted.owner = 'writer';
    folders.push({
      id: `f${i}`,
      parentId: parent?.id ?? null,
      want: want(wanted),
    });
    const limited = i > 0 && next() < 0.3;
    const entries =
      i === 0 || limited
        ? [...(next() < 0.1 ? BY_LINK : TOP)]
        : next() < 0.2
          ? [user('sam', 'owner')]
          : [];
    for (const who of [...people, ...strangers]) {
      if (next() < 0.3) {
        entries.push(
          user(
            who,
            pick(ROLES.slice(0, 3)),
            i === 0 && !limited && next() < 0.3,
          ),
        );
      }
    }
    if (!entries.some((entry) => entry.type === 'anyone') && next() < 0.2) {
      entries.push(link(pick(['reader', 'writer'] as const)));
    }
    now.set(`f${i}`, { limited, entries, added: [] });
  }
  const stuck = new Set(
    folders.filter(() => next() < 0.15).map((folder) => folder.id),
  );
  return { folders, now, stuck };
}

const EVERYONE = [...PEOPLE, 'gone', 'out', 'anyoneWithLink'];

/** Plays a plan, checking every promise after every change. */
function play(
  seed: number,
  input: { folders: DriveFolderPlan[]; now: Map<string, DriveFolderNow> },
  stuck: ReadonlySet<string>,
): ModelDrive {
  const drive = new ModelDrive(input.folders, input.now);
  const view = () =>
    input.folders.flatMap((folder) => {
      const byLink = drive.can(folder.id, 'anyoneWithLink');
      if (Math.max(byLink, drive.can(folder.id, 'frapp')) < RANK.writer) {
        throw new Error(`Frapp lost ${folder.id} in case ${seed}`);
      }
      return EVERYONE.map((who) => {
        const can = drive.can(folder.id, who);
        return {
          where: `${who} on ${folder.id} in case ${seed}`,
          can,
          // What they can do with the link counted too.
          opens: Math.max(can, byLink),
          should: RANK[folder.want.get(who)?.role as DriveRole] ?? 0,
        };
      });
    });
  let before = view();
  const plan = planDriveAccess({ ...input, frappEmail: FRAPP, stuck });
  for (const step of plan.steps) {
    if (stuck.has(step.folderId)) throw new Error('Changed a stuck folder');
    drive.apply(step);
    const after = view();
    after.forEach((seat, i) => {
      const { can: was, opens: opened } = before[i];
      if (seat.can > Math.max(seat.should, was)) {
        throw new Error(`Let in: ${seat.where}, by ${JSON.stringify(step)}`);
      }
      if (stuck.size === 0 && seat.opens < Math.min(seat.should, opened)) {
        throw new Error(`Shut out: ${seat.where}, by ${JSON.stringify(step)}`);
      }
    });
    before = after;
  }
  return drive;
}

describe('a plan, played against Google’s rules', () => {
  const CASES = Array.from({ length: 3000 }, (_, seed) => seed);

  it('ends with exactly the right people, and nothing left to do', () => {
    for (const seed of CASES) {
      const { folders, now } = drawn(seed);
      const drive = play(seed, { folders, now }, new Set());
      // With nobody to leave the Drive to, it is left as it is.
      if (folders.every((folder) => folder.want.size === 0)) continue;
      for (const folder of folders) {
        for (const who of EVERYONE) {
          const should = RANK[folder.want.get(who)?.role as DriveRole] ?? 0;
          const can = drive.can(folder.id, who);
          if (can !== should) {
            throw new Error(
              `${who} on ${folder.id} in case ${seed}: ${can}, not ${should}`,
            );
          }
        }
      }
      const again = planDriveAccess({
        folders,
        now: drive.now(),
        frappEmail: FRAPP,
      });
      if (again.steps.length > 0 || again.foldersLeft > 0) {
        throw new Error(
          `Case ${seed} isn't settled: ${words(again.steps).join(', ')}`,
        );
      }
    }
  });

  // As a run does it: worked out again after each change and each address
  // Google refuses, with Google's id for an account only once it lists it.
  it('gets there from knowing nobody’s account, and empties no Drive when Google takes nobody', () => {
    for (const seed of CASES) {
      const { folders, now } = drawn(seed);
      const next = random(seed + 7);
      const refused = new Set(PEOPLE.filter(() => next() < 0.5));
      const strangers = new Map(
        [...now].map(([id, { entries, ...folder }]) => [
          id,
          {
            ...folder,
            entries: entries.filter((entry) => !PEOPLE.includes(entry.id)),
          },
        ]),
      );
      const drive = new ModelDrive(folders, strangers);
      const seats = folders.flatMap((folder) =>
        EVERYONE.map((who) => ({
          where: `${who} on ${folder.id} in case ${seed}`,
          can: () => drive.can(folder.id, who),
          before: drive.can(folder.id, who),
          should: refused.has(who)
            ? 0
            : (RANK[folder.want.get(who)?.role as DriveRole] ?? 0),
        })),
      );
      const aside = new Set<string>();
      for (let changes = 0; ; changes += 1) {
        if (changes > 300) throw new Error(`Case ${seed} never ends`);
        const known = new Set(
          [...drive.on.values()].flatMap((entries) => [...entries.keys()]),
        );
        const plan = planDriveAccess({
          folders: folders.map((folder) => ({
            ...folder,
            want: new Map(
              [...folder.want]
                .filter(([id]) => !aside.has(id))
                .map(([id, each]) => [
                  PEOPLE.includes(id) && !known.has(id)
                    ? `mailbox:${each.email}`
                    : id,
                  each,
                ]),
            ),
          })),
          now: drive.now(),
          frappEmail: FRAPP,
        });
        const [step] = plan.steps;
        if (!step) break;
        const who = step.kind === 'give' ? step.email.split('@')[0] : '';
        if (refused.has(who)) {
          aside.add(who);
          continue;
        }
        if (!plan.someone && step.kind !== 'give' && step.kind !== 'limit') {
          throw new Error(`Took someone off first in case ${seed}`);
        }
        drive.apply(step);
        const wrong = seats.find(
          ({ can, before, should }) => can() > Math.max(before, should),
        );
        if (wrong) throw new Error(`Let in: ${wrong.where}`);
      }
      const taken = folders.some((folder) =>
        [...folder.want.keys()].some((id) => !refused.has(id)),
      );
      const wrong = taken
        ? seats.find(({ can, should }) => can() !== should)
        : drive.now().get('f0')!.entries.length !==
            strangers.get('f0')!.entries.length && seats[0];
      if (wrong) throw new Error(`Not as it should be: ${wrong.where}`);
    }
  });

  it('lets nobody in while Google refuses some folders, and finishes once it doesn’t', () => {
    for (const seed of CASES) {
      const { folders, now, stuck } = drawn(seed);
      const held = play(seed, { folders, now }, stuck);
      play(seed, { folders, now: held.now() }, new Set());
    }
  });
});
