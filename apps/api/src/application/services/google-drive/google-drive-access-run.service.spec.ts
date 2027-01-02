import {
  GoogleDriveApiError,
  type GoogleDriveAccessEntry,
  type GoogleDriveFolderAccess,
  type GoogleDriveRole,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import type {
  ChapterDriveAccess,
  ChapterDriveAccessAccount,
  ChapterDriveAccessFolder,
} from '#domain/entities/chapter-drive-access.entity';
import type { IChapterDriveRepository } from '#domain/repositories/chapter-drive.repository.interface';
import type { IChapterDriveAccessRepository } from '#domain/repositories/chapter-drive-access.repository.interface';
import type { DriveReviewSeer } from '#domain/utils/drive-access-review';
import { googleDriveApi } from '#test/helpers/google-drive-api.stub';
import type {
  DriveAccessFolder,
  DriveAccessInputs,
  GoogleDriveAccessInputsService,
} from './google-drive-access-inputs.service';
import { GoogleDriveAccessRunService } from './google-drive-access-run.service';

const FRAPP = 'frapp@drive.test';
const OWNER = 'chapter@drive.test';
const START = new Date('2027-01-02T12:00:00Z');
const MINUTE = 60_000;

/** Google Drive as far as sharing goes: folders, who is on each, and limits. */
class FakeDrive {
  readonly folders = new Map<
    string,
    {
      parent: string | null;
      limited: boolean;
      on: Map<string, { address: string | null; role: GoogleDriveRole }>;
    }
  >();
  /** Every change made, in order. */
  readonly changes: string[] = [];
  readonly reads: string[] = [];
  readonly ids = new Map<string, string>();
  refuses: (change: string) => GoogleDriveApiError | null = () => null;
  limitsIgnored = new Set<string>();
  /** Folders Frapp is only a Viewer on. */
  viewOnly = new Set<string>();
  facts: Partial<GoogleDriveFolderAccess> = {};
  /** Runs before each change, as someone else would act meanwhile. */
  before: (change: string) => void = () => undefined;

  add(
    id: string,
    parent: string | null,
    on: Record<string, GoogleDriveRole>,
    limited = false,
  ): this {
    this.folders.set(id, {
      parent,
      limited,
      // Whoever owns the folder above owns the ones in it, in a My Drive.
      on: new Map(
        Object.entries({ [OWNER]: 'owner', ...on } as typeof on).map(
          ([address, role]) => [
            address === 'link' ? 'anyoneWithLink' : this.idOf(address),
            { address: address === 'link' ? null : address, role },
          ],
        ),
      ),
    });
    return this;
  }

  idOf(address: string): string {
    const key = address.toLowerCase();
    if (!this.ids.has(key)) this.ids.set(key, `id-${this.ids.size}`);
    return this.ids.get(key)!;
  }

  /** Who can open the folder now, by address, with the most they can do. */
  opens(id: string): Record<string, GoogleDriveRole> {
    const out: Record<string, GoogleDriveRole> = {};
    const rank = ['reader', 'commenter', 'writer', 'owner'];
    let at = this.folders.get(id);
    while (at) {
      for (const { address, role } of at.on.values()) {
        const who = address ?? 'link';
        if (who === FRAPP || who === OWNER) continue;
        if (rank.indexOf(role) > rank.indexOf(out[who])) out[who] = role;
      }
      if (at.limited || at.parent === null) break;
      at = this.folders.get(at.parent);
    }
    return out;
  }

  private folder(id: string) {
    const folder = this.folders.get(id);
    if (!folder) throw new GoogleDriveApiError('not_found', 404, 'notFound');
    return folder;
  }

  private change(what: string): void {
    this.before(what);
    const refusal = this.refuses(what);
    if (refusal) throw refusal;
    this.changes.push(what);
  }

  api(): jest.Mocked<IGoogleDriveApi> {
    return googleDriveApi({
      readAccess: jest.fn(async (id: string) => {
        this.reads.push(id);
        const folder = this.folder(id);
        const entries: GoogleDriveAccessEntry[] = [];
        // Google lists who comes from the folders above too, and on a limited
        // folder those open nothing.
        const seen = new Set<string>();
        for (
          let at: typeof folder | undefined = folder;
          at;
          at = at.parent === null ? undefined : this.folders.get(at.parent)
        ) {
          for (const [entry, { address, role }] of at.on) {
            if (seen.has(entry)) continue;
            seen.add(entry);
            entries.push({
              id: entry,
              type: address ? 'user' : 'anyone',
              role,
              address,
              inherited: at !== folder,
            });
          }
        }
        return {
          limited: folder.limited,
          canShare: !this.viewOnly.has(id),
          canLimit: true,
          inSharedDrive: false,
          trashed: false,
          entries: this.viewOnly.has(id) ? [] : entries,
          ...this.facts,
        };
      }),
      giveAccess: jest.fn(async (id: string, email: string, role) => {
        this.change(`give ${id} ${email} ${role}`);
        this.folder(id).on.set(this.idOf(email), { address: email, role });
        return this.idOf(email);
      }),
      changeAccess: jest.fn(async (id: string, who: string, role) => {
        this.change(`change ${id} ${this.nameOf(who)} ${role}`);
        this.entry(id, who).role = role;
      }),
      takeAccess: jest.fn(async (id: string, who: string) => {
        this.change(`take ${id} ${this.nameOf(who)}`);
        this.entry(id, who);
        this.folder(id).on.delete(who);
      }),
      setLimited: jest.fn(async (id: string, limited: boolean) => {
        this.change(`${limited ? 'limit' : 'open'} ${id}`);
        if (!this.limitsIgnored.has(id)) this.folder(id).limited = limited;
      }),
    });
  }

  private entry(id: string, who: string) {
    const entry = this.folder(id).on.get(who);
    if (!entry) throw new GoogleDriveApiError('not_found', 404, 'notFound');
    return entry;
  }

  private nameOf(id: string): string {
    return [...this.ids].find(([, each]) => each === id)?.[0] ?? 'link';
  }
}

/** The chapter's row and what is kept with it, as the database would. */
class FakeAccess {
  row: ChapterDriveAccess | null;
  readonly folders = new Map<string, ChapterDriveAccessFolder>();
  readonly accounts = new Map<string, ChapterDriveAccessAccount>();

  constructor(over: Partial<ChapterDriveAccess> = {}) {
    this.row = {
      chapter_id: 'chapter',
      folder_id: 'top',
      state: 'on',
      requested_by: 'officer',
      revision: 1,
      due_at: START.toISOString(),
      check_due_at: new Date(START.getTime() + 20 * 60 * MINUTE).toISOString(),
      read_since: START.toISOString(),
      lease_until: null,
      lease_token: 'lease',
      folders_total: 0,
      folders_left: 0,
      checked_at: null,
      problem: null,
      problem_folder_id: null,
      problem_since: null,
      created_at: START.toISOString(),
      ...over,
    };
  }

  /** Something changed in Frapp. */
  touch(): void {
    this.row!.revision += 1;
    this.row!.due_at = START.toISOString();
  }

  repo(): IChapterDriveAccessRepository {
    return {
      renew: async (_chapter, token, until, progress) => {
        if (this.row?.lease_token !== token) return null;
        Object.assign(this.row, progress, { lease_until: until.toISOString() });
        return this.row.revision;
      },
      finish: async (_chapter, token, revision, result) => {
        if (this.row?.lease_token !== token) return;
        if (this.row.revision === revision) Object.assign(this.row, result);
        this.row.lease_token = null;
      },
      end: async (_chapter, token) => {
        if (this.row?.lease_token === token) this.row = null;
      },
      findFolders: async () =>
        [...this.folders.values()].map((each) => structuredClone(each)),
      saveFolder: async (folder) => {
        if (!this.row) throw new Error('violates foreign key constraint');
        this.folders.set(folder.drive_folder_id, structuredClone(folder));
      },
      deleteFolder: async (_chapter, id) => {
        this.folders.delete(id);
      },
      findAccounts: async () => [...this.accounts.values()],
      saveAccount: async (account) => {
        this.accounts.set(account.email, account);
      },
      forgetAccount: async (_chapter, mailbox) => {
        this.accounts.delete(mailbox);
      },
    } as Partial<IChapterDriveAccessRepository> as IChapterDriveAccessRepository;
  }
}

const seer = (email: string | null, ...roles: string[]): DriveReviewSeer => ({
  userId: email ?? 'nobody',
  roleId: null,
  roleName: null,
  emails: email ? [email] : [],
  manage: false,
  holder: {
    entries: new Set(roles.map((role) => `role:${role}`)),
    wildcard: false,
    holdsMembersView: true,
  },
});

const folder = (
  id: string,
  parent: string | null,
  who_can_see: string[] | null,
  can_edit: string[] = [],
): DriveAccessFolder => ({
  id: `doc-${id}`,
  name: id,
  drive_folder_id: id,
  drive_parent_id: parent,
  who_can_see,
  can_edit,
  can_manage: [],
});

describe('GoogleDriveAccessRunService', () => {
  let drive: FakeDrive;
  let api: jest.Mocked<IGoogleDriveApi>;
  let access: FakeAccess;
  let inputs: DriveAccessInputs;
  let connection: { status: string; folder_id: string } | null;
  let markDue: jest.Mock;
  let clock: number;
  let service: GoogleDriveAccessRunService;

  const connect = () => {
    service = new GoogleDriveAccessRunService(
      api,
      {
        findAny: async () => connection,
        markDue,
      } as unknown as IChapterDriveRepository,
      access.repo(),
      { load: async () => inputs } as unknown as GoogleDriveAccessInputsService,
    );
    service.now = () => new Date(clock);
  };
  const run = async () => {
    const claimed = structuredClone({ ...access.row!, lease_token: 'lease' });
    access.row!.lease_token = 'lease';
    return service.process(claimed);
  };
  /** The next claim, as `claim_chapter_drive_access` makes it. */
  const later = (minutes: number) => {
    clock += minutes * MINUTE;
    const now = new Date(clock).toISOString();
    if (clock - Date.parse(access.row!.read_since) > 10 * MINUTE) {
      access.row!.read_since = now;
    }
  };

  const fresh = () => {
    clock = START.getTime();
    drive = new FakeDrive()
      .add('top', null, {
        [FRAPP]: 'writer',
        'ann@gmail.com': 'writer',
        'old@gmail.com': 'writer',
      })
      .add('finance', 'top', {});
    api = drive.api();
    access = new FakeAccess();
    inputs = {
      documents: [
        folder('top', null, ['role:actives'], ['role:treasurer']),
        folder('finance', 'top', ['role:treasurer'], ['role:treasurer']),
      ],
      unplaced: 0,
      seers: [
        seer('ann@gmail.com', 'actives'),
        seer('tom@gmail.com', 'actives', 'treasurer'),
        seer(null, 'actives'),
      ],
      parts: [],
    };
    connection = { status: 'active', folder_id: 'top' };
    markDue = jest.fn().mockResolvedValue(true);
    connect();
  };

  beforeEach(fresh);

  it('makes every folder open to who sees it in Frapp, and to nobody else', async () => {
    await expect(run()).resolves.toBe('done');

    expect(drive.opens('top')).toEqual({
      'ann@gmail.com': 'reader',
      'tom@gmail.com': 'writer',
    });
    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
    // Whoever left goes first, and Frapp is on a folder before it is limited.
    expect(drive.changes[0]).toBe('take top old@gmail.com');
    expect(drive.changes.indexOf(`give finance ${FRAPP} writer`)).toBeLessThan(
      drive.changes.indexOf('limit finance'),
    );
    expect(access.row).toMatchObject({
      due_at: null,
      folders_total: 2,
      folders_left: 0,
      checked_at: START.toISOString(),
      problem: null,
      lease_token: null,
    });
  });

  it('changes nothing the second time, and reads nothing read just now', async () => {
    await run();
    const { length } = drive.changes;
    drive.reads.length = 0;

    await expect(run()).resolves.toBe('done');

    expect(drive.changes).toHaveLength(length);
    expect(drive.reads).toEqual([]);
  });

  it('keeps Frapp in a folder it only reached by the link', async () => {
    drive = new FakeDrive()
      .add('top', null, { link: 'writer' })
      .add('finance', 'top', {});
    api = drive.api();
    connect();

    await expect(run()).resolves.toBe('done');

    expect(drive.changes.indexOf(`give top ${FRAPP} writer`)).toBeLessThan(
      drive.changes.indexOf('take top link'),
    );
    expect(drive.opens('top')).toEqual({
      'ann@gmail.com': 'reader',
      'tom@gmail.com': 'writer',
    });
  });

  it('puts right what someone changed by hand in Drive at the next check', async () => {
    await run();
    drive.folders.get('finance')!.on.set('anyoneWithLink', {
      address: null,
      role: 'reader',
    });
    later(60);

    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it('reads the folders for a review and changes nothing', async () => {
    access = new FakeAccess({ state: 'review' });
    connect();

    await expect(run()).resolves.toBe('done');

    expect(drive.changes).toEqual([]);
    expect([...access.folders.keys()].sort()).toEqual(['finance', 'top']);
    expect(access.row).toMatchObject({
      state: 'review',
      due_at: null,
      checked_at: START.toISOString(),
      folders_total: 2,
      folders_left: 0,
    });
  });

  it('drops a review nobody answered', async () => {
    access.row!.state = 'review';
    access.row!.check_due_at = START.toISOString();

    await expect(run()).resolves.toBe('off');

    expect(access.row).toBeNull();
    expect(drive.reads).toEqual([]);
  });

  it.each([
    ['is gone', null],
    ['is leaving', { status: 'disconnecting', folder_id: 'top' }],
    ['is another folder', { status: 'active', folder_id: 'other' }],
  ])('ends when the connection %s', async (_, now) => {
    connection = now;

    await expect(run()).resolves.toBe('off');

    expect(access.row).toBeNull();
    expect(drive.changes).toEqual([]);
  });

  it('works out the rest again when Frapp changes meanwhile', async () => {
    // Tom stops being treasurer as the first change goes out.
    let told = false;
    drive.before = () => {
      if (told) return;
      told = true;
      inputs = {
        ...inputs,
        seers: [
          seer('ann@gmail.com', 'actives'),
          seer('tom@gmail.com', 'actives'),
        ],
      };
      access.touch();
    };

    await expect(run()).resolves.toBe('done');

    expect(drive.changes.filter((each) => each.includes('tom'))).toEqual([
      'give top tom@gmail.com reader',
    ]);
    expect(drive.opens('finance')).toEqual({});
  });

  it('stays due when Frapp changes during the last change', async () => {
    await run();
    const last = drive.changes.at(-1);
    fresh();
    drive.before = (change) => {
      if (change === last) access.touch();
    };

    await expect(run()).resolves.toBe('done');

    expect(access.row).toMatchObject({
      checked_at: null,
      due_at: START.toISOString(),
      lease_token: null,
    });
  });

  it('stops writing once another replica has the chapter', async () => {
    drive.before = () => {
      access.row!.lease_token = 'theirs';
    };

    await expect(run()).resolves.toBe('lost');

    expect(drive.changes).toHaveLength(1);
    expect(access.row!.lease_token).toBe('theirs');
  });

  it('stops without a word when it is turned off while a change goes out', async () => {
    const error = jest
      .spyOn(service['logger'], 'error')
      .mockImplementation(() => undefined);
    drive.before = () => {
      access.row = null;
    };

    await expect(run()).resolves.toBe('lost');

    expect(drive.changes).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
  });

  it('gives the chapter back after the change it is making when the server stops', async () => {
    drive.before = () => service.stop();

    await expect(run()).resolves.toBe('more');

    expect(drive.changes).toHaveLength(1);
    expect(access.row).toMatchObject({
      due_at: START.toISOString(),
      lease_token: null,
      problem: null,
    });
  });

  it('carries on at the next tick when it runs out of time', async () => {
    drive.before = () => {
      clock += 5 * MINUTE;
    };

    await expect(run()).resolves.toBe('more');
    let runs = 1;
    while ((await run()) === 'more') runs += 1;

    expect(runs).toBeGreaterThan(2);
    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it('remembers who has no Google account, and asks again a day later', async () => {
    drive.refuses = (change) =>
      change.includes('tom')
        ? new GoogleDriveApiError('failed', 400, 'cannotInviteNonGoogleUser')
        : null;

    await expect(run()).resolves.toBe('done');

    expect(access.accounts.get('tom@gmail.com')).toMatchObject({
      permission_id: null,
      refused_at: START.toISOString(),
    });
    expect(api.giveAccess.mock.calls.filter(([, to]) => to !== FRAPP)).toEqual([
      ['finance', 'tom@gmail.com', 'writer'],
    ]);

    drive.refuses = () => null;
    later(24 * 60);
    await expect(run()).resolves.toBe('done');
    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it('forgets the address of someone who left once they are off every folder', async () => {
    await run();
    expect([...access.accounts.keys()]).toContain('tom@gmail.com');
    for (const [email, permission_id] of [
      ['ann@gmail.com', drive.idOf('ann@gmail.com')],
      ['ray@campus.edu', null],
    ] as const) {
      access.accounts.set(email, {
        chapter_id: 'chapter',
        email,
        permission_id,
        refused_at: permission_id ? null : START.toISOString(),
      });
    }
    inputs = { ...inputs, seers: [seer('Ann@gmail.com', 'actives')] };
    drive.refuses = (change) =>
      change.startsWith('take') && change.includes('tom')
        ? new GoogleDriveApiError('forbidden', 403, 'forbidden')
        : null;
    access.touch();

    await expect(run()).resolves.toBe('folder');
    expect([...access.accounts.keys()]).toContain('tom@gmail.com');

    drive.refuses = () => null;
    access.touch();
    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({});
    expect([...access.accounts.keys()].sort()).toEqual([
      'ann@gmail.com',
      FRAPP,
    ]);
  });

  it('forgets them while another folder is refused, and keeps whoever is still on one', async () => {
    await run();
    inputs = { ...inputs, seers: [seer('ann@gmail.com', 'actives')] };
    // Tom comes off both folders, and Google refuses another change.
    drive.add('exec', 'top', { link: 'reader' });
    inputs.documents.push(folder('exec', 'top', ['role:actives']));
    drive.refuses = (change) =>
      change.includes(' exec')
        ? new GoogleDriveApiError('forbidden', 403, 'cannotShare')
        : null;
    access.touch();

    await expect(run()).resolves.toBe('folder');

    expect([...access.accounts.keys()]).not.toContain('tom@gmail.com');
  });

  it('goes on with the others when Google refuses one address for a reason of its own', async () => {
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    drive.folders.get('top')!.on.set('anyoneWithLink', {
      address: null,
      role: 'reader',
    });
    drive.refuses = (change) =>
      change.startsWith('give') && change.includes('tom')
        ? new GoogleDriveApiError('failed', 400, 'invalidSharingRequest')
        : null;

    await expect(run()).resolves.toBe('done');

    expect(drive.folders.get('finance')!.limited).toBe(true);
    expect(drive.opens('top')).toEqual({ 'ann@gmail.com': 'reader' });
    expect(access.row).toMatchObject({ problem: null, due_at: null });
    expect(access.accounts.get('tom@gmail.com')).toMatchObject({
      refused_at: START.toISOString(),
    });
  });

  it('forgets that Google refused an address it lists on a folder by now', async () => {
    access.accounts.set('tom@gmail.com', {
      chapter_id: 'chapter',
      email: 'tom@gmail.com',
      permission_id: null,
      refused_at: START.toISOString(),
    });
    drive.folders.get('finance')!.on.set(drive.idOf('tom@gmail.com'), {
      address: 'Tom@gmail.com',
      role: 'writer',
    });

    await expect(run()).resolves.toBe('done');

    expect(access.accounts.get('tom@gmail.com')).toMatchObject({
      permission_id: drive.idOf('tom@gmail.com'),
      refused_at: null,
    });
  });

  it('asks Google again about an address confirmed meanwhile', async () => {
    access.accounts.set('tom@gmail.com', {
      chapter_id: 'chapter',
      email: 'tom@gmail.com',
      permission_id: null,
      refused_at: START.toISOString(),
    });
    drive.before = () => {
      if (!access.accounts.delete('tom@gmail.com')) return;
      access.touch();
    };

    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it('leaves one folder Google refuses as it is, and does the rest', async () => {
    drive.add('exec', 'top', { 'old@gmail.com': 'reader' });
    inputs.documents.push(folder('exec', 'top', ['role:treasurer']));
    drive.refuses = (change) =>
      change.includes(' finance')
        ? new GoogleDriveApiError('forbidden', 403, 'cannotShare')
        : null;

    await expect(run()).resolves.toBe('folder');

    expect(drive.opens('exec')).toEqual({ 'tom@gmail.com': 'reader' });
    expect(access.row).toMatchObject({
      problem: 'folder',
      problem_folder_id: 'finance',
      checked_at: null,
      folders_left: 1,
      due_at: new Date(clock + 2 * MINUTE).toISOString(),
    });
  });

  it('tries a stubborn folder less and less often', async () => {
    drive.refuses = (change) =>
      change.includes(' finance')
        ? new GoogleDriveApiError('forbidden', 403, 'cannotShare')
        : null;
    await run();
    const waits: number[] = [];
    for (let tries = 0; tries < 12; tries += 1) {
      const wait = (Date.parse(access.row!.due_at!) - clock) / MINUTE;
      waits.push(wait);
      later(wait);
      await run();
    }

    expect(waits.slice(0, 5)).toEqual([2, 2, 2, 2, 2]);
    expect(waits[6]).toBe(10);
    expect(waits.at(-1)).toBe(60);
  });

  it('tries at least every ten minutes while someone who left is still on it', async () => {
    drive.refuses = (change) =>
      change.startsWith('take')
        ? new GoogleDriveApiError('forbidden', 403, 'cannotShare')
        : null;
    jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    await run();
    later(3 * 60);
    await run();

    expect(Date.parse(access.row!.due_at!) - clock).toBe(10 * MINUTE);
  });

  it('says when Frapp was made a Viewer, and looks again within minutes', async () => {
    drive.refuses = () => {
      drive.facts = { canShare: false, entries: [] };
      return new GoogleDriveApiError('forbidden', 403, 'insufficient');
    };

    await expect(run()).resolves.toBe('make_editor');

    expect(access.row!.problem).toBe('make_editor');

    drive.refuses = () => null;
    drive.facts = {};
    later(2);
    expect(access.row!.due_at).toBe(new Date(clock).toISOString());
    await expect(run()).resolves.toBe('done');
    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it.each([
    ['make_editor', { canShare: false }],
    ['shared_drive', { inSharedDrive: true }],
    ['no_access', { trashed: true }],
  ])('stops at %s before changing anything', async (problem, facts) => {
    drive.facts = facts;

    await expect(run()).resolves.toBe(problem);

    expect(drive.changes).toEqual([]);
    expect(access.row!.problem).toBe(problem);
  });

  it('has the copy look again when the connected folder is out of reach', async () => {
    drive.folders.delete('top');

    await expect(run()).resolves.toBe('no_access');

    expect(markDue).toHaveBeenCalledWith('chapter', START);
    // The copy may find it right away and have nothing to say.
    expect(access.row!.due_at).toBe(new Date(clock + 2 * MINUTE).toISOString());
  });

  it('leaves it to the copy to say when it sees the folder again', async () => {
    connection!.status = 'no_access';

    await expect(run()).resolves.toBe('no_access');

    expect(drive.reads).toEqual([]);
    expect(access.row).toMatchObject({ problem: 'no_access', due_at: null });
  });

  it('changes nothing while nobody in the chapter has a Google account', async () => {
    inputs.seers = [seer(null, 'actives')];

    await expect(run()).resolves.toBe('nobody');

    expect(drive.changes).toEqual([]);
    expect(drive.reads).toEqual([]);
  });

  it('changes nothing while Google takes none of the addresses it has', async () => {
    drive.refuses = (change) =>
      change.startsWith('give') && !change.includes(FRAPP)
        ? new GoogleDriveApiError('failed', 403, 'cannotInviteNonGoogleUser')
        : null;
    inputs.seers = [seer('president@campus.edu', 'actives', 'treasurer')];

    await expect(run()).resolves.toBe('nobody');

    expect(drive.changes).toEqual([]);
    expect(drive.opens('top')).toEqual({
      'ann@gmail.com': 'writer',
      'old@gmail.com': 'writer',
    });
    expect(access.row).toMatchObject({ problem: 'nobody', due_at: null });
  });

  it('changes nothing while whoever sees the folders has no Google account', async () => {
    inputs.seers = [
      seer(null, 'actives', 'treasurer'),
      seer('ann@gmail.com', 'alumni'),
    ];

    await expect(run()).resolves.toBe('nobody');

    expect(drive.changes).toEqual([]);
  });

  it('adds someone before it takes the first one off, when it knows no account yet', async () => {
    drive = new FakeDrive()
      .add('top', null, { [FRAPP]: 'writer', 'old@gmail.com': 'writer' })
      .add('finance', 'top', {});
    api = drive.api();
    connect();

    await expect(run()).resolves.toBe('done');

    // Ann would get into finance, which isn't limited yet, so Tom is first.
    expect(drive.changes.slice(0, 2)).toEqual([
      'give top tom@gmail.com writer',
      'take top old@gmail.com',
    ]);
    expect(drive.opens('top')).toEqual({
      'ann@gmail.com': 'reader',
      'tom@gmail.com': 'writer',
    });
    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it('limits a folder first when everyone with an account would get into it', async () => {
    drive = new FakeDrive()
      .add('top', null, { [FRAPP]: 'writer', link: 'writer' })
      .add('finance', 'top', {});
    api = drive.api();
    connect();
    inputs.seers = [
      seer('ann@gmail.com', 'actives'),
      seer(null, 'actives', 'treasurer'),
    ];

    await expect(run()).resolves.toBe('done');

    expect(drive.changes).toEqual([
      `give finance ${FRAPP} writer`,
      'limit finance',
      'give top ann@gmail.com reader',
      'take top link',
    ]);
  });

  it('waits for the copy to say where a new folder sits', async () => {
    inputs.unplaced = 1;

    await expect(run()).resolves.toBe('waiting');

    expect(markDue).toHaveBeenCalled();
    expect(drive.changes).toEqual([]);
    expect(access.row).toMatchObject({ problem: 'waiting' });
  });

  it('does the rest when one folder was deleted in Drive', async () => {
    drive.folders.delete('finance');

    await expect(run()).resolves.toBe('waiting');

    expect(drive.opens('top')).toEqual({
      'ann@gmail.com': 'reader',
      'tom@gmail.com': 'writer',
    });
    expect(markDue).toHaveBeenCalled();
    expect(access.folders.has('finance')).toBe(false);
  });

  it('takes whoever it added off a folder moved out of the connected one, and then leaves it alone', async () => {
    await run();
    const finance = drive.folders.get('finance')!;
    finance.parent = null;
    finance.on.set('accountant', { address: 'cpa@firm.test', role: 'writer' });
    inputs = { ...inputs, documents: [inputs.documents[0]] };
    later(60);

    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({ 'cpa@firm.test': 'writer' });
    expect(access.folders.has('finance')).toBe(false);

    // Shared with a member again, by its owner.
    finance.on.set(drive.idOf('tom@gmail.com'), {
      address: 'tom@gmail.com',
      role: 'reader',
    });
    later(24 * 60);
    await expect(run()).resolves.toBe('done');
    expect(drive.opens('finance')).toEqual({
      'cpa@firm.test': 'writer',
      'tom@gmail.com': 'reader',
    });
  });

  it('leaves whoever the owner put on a folder that left, though Frapp added them to another', async () => {
    drive.folders.get('finance')!.on.set(drive.idOf('tom@gmail.com'), {
      address: 'tom@gmail.com',
      role: 'writer',
    });
    await run();
    expect(drive.changes).toContain('give top tom@gmail.com writer');
    expect(drive.changes).not.toContain('give finance tom@gmail.com writer');
    drive.folders.get('finance')!.parent = null;
    inputs = { ...inputs, documents: [inputs.documents[0]] };
    later(60);

    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({ 'tom@gmail.com': 'writer' });
  });

  it('takes the others off a folder that left when one is off it already', async () => {
    inputs.seers.push(seer('ben@gmail.com', 'actives', 'treasurer'));
    await run();
    const finance = drive.folders.get('finance')!;
    finance.parent = null;
    inputs = { ...inputs, documents: [inputs.documents[0]] };
    // Read minutes ago, so the plan doesn't know that Tom is off it.
    finance.on.delete(drive.idOf('tom@gmail.com'));
    later(3);
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);

    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({});
    expect(access.folders.has('finance')).toBe(false);
  });

  it('takes off someone it added when Google broke on the answer', async () => {
    const give = api.giveAccess.getMockImplementation()!;
    let broke = false;
    api.giveAccess.mockImplementation(async (id, email, role) => {
      const account = await give(id, email, role);
      if (broke || id !== 'finance' || email !== 'tom@gmail.com') {
        return account;
      }
      broke = true;
      throw new GoogleDriveApiError('failed', 500, 'backendError');
    });
    access.accounts.set('tom@gmail.com', {
      chapter_id: 'chapter',
      email: 'tom@gmail.com',
      permission_id: drive.idOf('tom@gmail.com'),
      refused_at: null,
    });
    await expect(run()).resolves.toBe('google');
    later(3);
    await expect(run()).resolves.toBe('done');
    drive.folders.get('finance')!.parent = null;
    inputs = { ...inputs, documents: [inputs.documents[0]] };
    later(60);

    await expect(run()).resolves.toBe('done');

    expect(drive.opens('finance')).toEqual({});
  });

  it('leaves the folders inside one that is gone until the copy catches up', async () => {
    drive.add('exec', 'finance', {});
    inputs.documents.push(folder('exec', 'finance', ['role:actives']));
    await run();
    drive.changes.length = 0;
    drive.folders.delete('finance');
    later(60);

    await expect(run()).resolves.toBe('waiting');

    expect(drive.changes).toEqual([]);
    expect(access.folders.has('exec')).toBe(true);
  });

  it('lets go of a folder moved to where Frapp can’t change it', async () => {
    await run();
    drive.folders.get('finance')!.parent = null;
    drive.viewOnly.add('finance');
    inputs = { ...inputs, documents: [inputs.documents[0]] };
    later(60);

    await expect(run()).resolves.toBe('done');

    expect(access.folders.has('finance')).toBe(false);
    expect(access.row).toMatchObject({ problem: null, due_at: null });
  });

  it('never limits a folder it was just taken off', async () => {
    await run();
    drive.changes.length = 0;
    // The folder is open again, and someone took Frapp off it since.
    const finance = drive.folders.get('finance')!;
    finance.limited = false;
    access.folders.get('finance')!.limited = false;
    finance.on.delete(drive.idOf(FRAPP));

    await expect(run()).resolves.toBe('done');

    expect(drive.changes).toEqual([
      `give finance ${FRAPP} writer`,
      'limit finance',
    ]);
  });

  it('looks again at who is above a folder before it opens it', async () => {
    await run();
    clock += 5 * MINUTE;
    drive.folders.get('top')!.on.set('stranger', {
      address: 'stranger@x.test',
      role: 'reader',
    });
    inputs.documents[1] = folder(
      'finance',
      'top',
      ['role:actives'],
      ['role:treasurer'],
    );
    access.touch();
    drive.before = (change) => {
      if (change === 'open finance') {
        expect(drive.opens('top')).not.toHaveProperty(['stranger@x.test']);
      }
    };

    await expect(run()).resolves.toBe('done');

    expect(drive.changes).toContain('open finance');
    expect(drive.opens('finance')).toEqual({
      'ann@gmail.com': 'reader',
      'tom@gmail.com': 'writer',
    });
  });

  it('keeps the Drive’s owner when a role’s email is another address of theirs', async () => {
    drive.ids.set('alias@drive.test', drive.idOf(OWNER));
    const give = api.giveAccess.getMockImplementation()!;
    api.giveAccess.mockImplementation(async (id, email, role) => {
      if (email !== 'alias@drive.test') return give(id, email, role);
      drive.changes.push(`give ${id} ${email} ${role}`);
      // Google keeps the higher role an account has.
      return drive.idOf(OWNER);
    });
    inputs.seers.push(seer('alias@drive.test', 'actives'));

    await expect(run()).resolves.toBe('done');

    expect(drive.changes.filter((each) => each.includes(OWNER))).toEqual([]);
    expect(access.folders.get('top')!.entries).toContainEqual(
      expect.objectContaining({ address: OWNER, role: 'owner' }),
    );
    later(24 * 60);
    drive.changes.length = 0;
    await expect(run()).resolves.toBe('done');
    expect(drive.changes).toEqual([]);
  });

  it('counts an entry someone else took off first as done', async () => {
    drive.before = (change) => {
      if (change === 'take top old@gmail.com') {
        drive.folders.get('top')!.on.delete(drive.idOf('old@gmail.com'));
      }
    };
    drive.refuses = (change) =>
      change === 'take top old@gmail.com'
        ? new GoogleDriveApiError('not_found', 404, 'notFound')
        : null;
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);

    await expect(run()).resolves.toBe('done');

    expect(access.row).toMatchObject({ problem: null });
  });

  it('counts on a limit only once Google shows it', async () => {
    drive.limitsIgnored.add('finance');

    await expect(run()).resolves.toBe('folder');

    expect(access.row).toMatchObject({ problem_folder_id: 'finance' });
  });

  it('backs off when Google says it is too much, and says so once it lasts', async () => {
    drive.refuses = () =>
      new GoogleDriveApiError('rate_limited', 403, 'sharingRateLimitExceeded');

    await expect(run()).resolves.toBe('google');

    expect(drive.changes).toEqual([]);
    expect(api.takeAccess).toHaveBeenCalledTimes(1);
    expect(access.row).toMatchObject({
      problem: 'google',
      problem_since: START.toISOString(),
      due_at: new Date(clock + 2 * MINUTE).toISOString(),
      // `old` can still open both.
      folders_left: 2,
    });
  });

  it('gives up on an outage after three folders, and reads them again next time', async () => {
    for (const id of ['a', 'b', 'c', 'd']) {
      drive.add(id, 'top', { 'old@gmail.com': 'reader' });
      inputs.documents.push(folder(id, 'top', ['role:actives']));
    }
    drive.refuses = () => new GoogleDriveApiError('failed', 503, 'backend');

    await expect(run()).resolves.toBe('google');

    expect(api.takeAccess).toHaveBeenCalledTimes(3);
    drive.reads.length = 0;
    drive.refuses = () => null;
    await expect(run()).resolves.toBe('done');
    expect(drive.reads).toEqual(expect.arrayContaining(['top', 'a', 'b']));
    expect(drive.opens('a')).toEqual({
      'ann@gmail.com': 'reader',
      'tom@gmail.com': 'reader',
    });
  });

  it('alerts when someone who left can still open a folder after a quarter of an hour', async () => {
    const error = jest
      .spyOn(service['logger'], 'error')
      .mockImplementation(() => undefined);
    drive.refuses = (change) =>
      change.startsWith('take')
        ? new GoogleDriveApiError('forbidden', 403, 'cannotShare')
        : null;
    await run();
    expect(error).not.toHaveBeenCalled();
    later(16);
    await run();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('People who left chapter chapter'),
    );
    expect(JSON.stringify(error.mock.calls)).not.toContain('old@gmail.com');
  });

  it('writes back a failure of our own, so it is not tried every minute', async () => {
    jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
    api.readAccess.mockRejectedValueOnce(new Error('database away'));

    await expect(run()).resolves.toBe('google');

    expect(access.row).toMatchObject({
      problem: 'google',
      due_at: new Date(clock + 2 * MINUTE).toISOString(),
    });
  });
});
