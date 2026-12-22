import {
  addedReadersAdmit,
  defaultFolderList,
  documentListsAdmit,
  minutesListsAdmit,
  NO_READABLE_MINUTES,
  canSeeDocument,
  canSeeFolder,
  documentListAdmits,
  entriesOutranking,
  folderListsByName,
  levelAtLeast,
  listNoWiderThan,
  levelOfSeer,
  listsInPlay,
  loweredOutranking,
  mayAddAt,
  settledFolderAccess,
  tiersAFolderKeeps,
  tiersAListKeeps,
} from './document-access';
import type { ChannelAccessHolder } from './channel-access';
import { OUTSIDE_TIERS_RANK } from './role-rank';

const holder = (
  entries: string[] = [],
  wildcard = false,
): ChannelAccessHolder => ({
  entries: new Set(entries),
  wildcard,
  alumniEntries: new Set(),
  // Documents read no `members:view` off it; chat does (#5643).
  holdsMembersView: true,
});

/** `canSeeDocument` for a viewer who may see `events` (none unless said). */
const sees = (
  document: Parameters<typeof canSeeDocument>[0],
  lists: Parameters<typeof canSeeDocument>[1],
  viewer: Parameters<typeof canSeeDocument>[2],
  minutes: Parameters<typeof canSeeDocument>[3],
  events: string[] = [],
) => canSeeDocument(document, lists, viewer, minutes, new Set(events));

describe('document-access (#3642 piece 1)', () => {
  describe('documentListAdmits', () => {
    it('admits everyone to a null list', () => {
      expect(documentListAdmits(null, holder())).toBe(true);
    });

    it('admits a member on any entry, and nobody else', () => {
      const list = ['tier:exec', 'role:treasurer'];
      expect(documentListAdmits(list, holder(['role:treasurer']))).toBe(true);
      expect(documentListAdmits(list, holder(['tier:member']))).toBe(false);
    });

    it('admits * to any list, an empty one included', () => {
      expect(documentListAdmits([], holder([], true))).toBe(true);
      expect(documentListAdmits([], holder(['tier:exec']))).toBe(false);
    });
  });

  describe('canSeeDocument', () => {
    const lists = folderListsByName([
      { name: 'Exec', who_can_see: ['tier:exec'] },
      { name: 'Open', who_can_see: null },
    ]);
    const viewer = (entries: string[]) => ({
      userId: 'u-1',
      holder: holder(entries),
    });
    const file = (
      folder: string | null,
      who_can_see: string[] | null,
      uploaded_by = 'u-2',
      drive_file_id: string | null = null,
      drive_link_status: 'active' | 'no_access' | null = null,
    ) => ({
      folder,
      who_can_see,
      also_seen_by: null,
      uploaded_by,
      drive_file_id,
      drive_link_status,
      meeting_id: null,
      event_id: null,
    });

    it('follows its folder while its own list is null', () => {
      expect(
        sees(file('Exec', null), lists, viewer([]), NO_READABLE_MINUTES),
      ).toBe(false);
      expect(
        sees(
          file('Exec', null),
          lists,
          viewer(['tier:exec']),
          NO_READABLE_MINUTES,
        ),
      ).toBe(true);
    });

    it('narrows its folder with its own list: a member passes both', () => {
      const budget = file('Exec', ['role:treasurer']);
      expect(
        sees(budget, lists, viewer(['tier:exec']), NO_READABLE_MINUTES),
      ).toBe(false);
      expect(
        sees(budget, lists, viewer(['role:treasurer']), NO_READABLE_MINUTES),
      ).toBe(false);
      expect(
        sees(
          budget,
          lists,
          viewer(['tier:exec', 'role:treasurer']),
          NO_READABLE_MINUTES,
        ),
      ).toBe(true);
    });

    it('lets the uploader see their file whatever the lists say', () => {
      expect(
        sees(
          file('Exec', ['role:x'], 'u-1'),
          lists,
          viewer([]),
          NO_READABLE_MINUTES,
        ),
      ).toBe(true);
    });

    it("gives whoever connected Google Drive no way past a copy's lists", () => {
      // Copies are filed as uploaded by the connecting officer.
      expect(
        sees(
          file('Exec', null, 'u-1', 'drive-file-1'),
          lists,
          viewer([]),
          NO_READABLE_MINUTES,
        ),
      ).toBe(false);
    });

    it('lets a member who added a Drive file by its link see it, as an upload (#5434)', () => {
      expect(
        sees(
          file('Exec', null, 'u-1', 'drive-file-1', 'active'),
          lists,
          viewer([]),
          NO_READABLE_MINUTES,
        ),
      ).toBe(true);
    });

    // #5949: a row that files a meeting's minutes is seen by the meeting's
    // own rule, which the caller hands in as the minutes the viewer may read.
    describe("a meeting's minutes row (#5949)", () => {
      const minutes = (
        folder: string | null,
        who_can_see: string[] | null = null,
        also_seen_by: string[] | null = null,
      ) => ({
        folder,
        who_can_see,
        also_seen_by,
        uploaded_by: null,
        drive_file_id: null,
        drive_link_status: null,
        meeting_id: 'mtg-1',
        event_id: null,
      });
      const invited = new Set(['mtg-1']);

      it('is hidden from a member the meeting leaves out, whatever its lists say', () => {
        expect(
          sees(minutes(null), lists, viewer([]), NO_READABLE_MINUTES),
        ).toBe(false);
        expect(
          sees(
            minutes('Open'),
            lists,
            viewer(['tier:exec']),
            new Set(['some-other-meeting']),
          ),
        ).toBe(false);
      });

      it('is hidden from * too when the meeting rule leaves them out of the set', () => {
        expect(
          sees(
            minutes(null),
            lists,
            { userId: 'u-1', holder: holder([], true) },
            NO_READABLE_MINUTES,
          ),
        ).toBe(false);
      });

      it('shows to a member the meeting invites', () => {
        expect(sees(minutes(null), lists, viewer([]), invited)).toBe(true);
        expect(sees(minutes('Open'), lists, viewer([]), invited)).toBe(true);
      });

      it('is never open to more people than its folder or its own list', () => {
        expect(sees(minutes('Exec'), lists, viewer([]), invited)).toBe(false);
        expect(
          sees(minutes('Exec'), lists, viewer(['tier:exec']), invited),
        ).toBe(true);
        expect(
          sees(minutes(null, ['role:x']), lists, viewer([]), invited),
        ).toBe(false);
      });

      it('opens to the readers it adds, but only within the invite (#7889)', () => {
        const widened = minutes('Exec', null, ['role:new']);
        expect(sees(widened, lists, viewer(['role:new']), invited)).toBe(true);
        expect(
          sees(widened, lists, viewer(['role:new']), NO_READABLE_MINUTES),
        ).toBe(false);
        expect(sees(widened, lists, viewer(['role:alumni']), invited)).toBe(
          false,
        );
      });

      it('gives nobody an uploader’s pass: the row has no uploader', () => {
        expect(
          sees(
            { ...minutes(null), uploaded_by: 'u-1' },
            lists,
            viewer([]),
            NO_READABLE_MINUTES,
          ),
        ).toBe(false);
      });
    });

    describe('a file uploaded to an event (#7974)', () => {
      const eventFile = {
        ...file('Exec', null),
        event_id: 'event-1' as string | null,
      };

      it("is opened by whoever sees the event, past its folder's list", () => {
        expect(
          sees(eventFile, lists, viewer([]), NO_READABLE_MINUTES, ['event-1']),
        ).toBe(true);
      });

      it("is hidden from a member the event leaves out, one its folder's list admits included", () => {
        for (const entries of [[], ['tier:exec']]) {
          expect(
            sees(eventFile, lists, viewer(entries), NO_READABLE_MINUTES, [
              'event-2',
            ]),
          ).toBe(false);
        }
        expect(
          sees(
            { ...eventFile, folder: null },
            lists,
            viewer([]),
            NO_READABLE_MINUTES,
          ),
        ).toBe(false);
      });

      it('stays open to its uploader, its added readers and *, once the event is gone', () => {
        expect(
          sees(
            { ...eventFile, uploaded_by: 'u-1' },
            lists,
            viewer([]),
            NO_READABLE_MINUTES,
          ),
        ).toBe(true);
        const widened = { ...eventFile, also_seen_by: ['role:new'] };
        expect(
          sees(widened, lists, viewer(['role:new']), NO_READABLE_MINUTES),
        ).toBe(true);
        expect(
          sees(
            eventFile,
            lists,
            { userId: 'u-1', holder: holder([], true) },
            NO_READABLE_MINUTES,
          ),
        ).toBe(true);
      });
    });

    it('reads a top-level file, or one under a name no folder claims, by its own list alone', () => {
      expect(
        sees(file(null, null), lists, viewer([]), NO_READABLE_MINUTES),
      ).toBe(true);
      expect(
        sees(file('Gone', null), lists, viewer([]), NO_READABLE_MINUTES),
      ).toBe(true);
      expect(
        sees(file(null, ['role:x']), lists, viewer([]), NO_READABLE_MINUTES),
      ).toBe(false);
    });
  });

  it('canSeeFolder reads the folder list', () => {
    expect(
      canSeeFolder(
        { who_can_see: ['group:g'] },
        {
          userId: 'u',
          holder: holder(['group:g']),
        },
      ),
    ).toBe(true);
  });

  describe('listsInPlay', () => {
    it('reads nothing when no list is set', () => {
      expect(listsInPlay([null, undefined, null])).toEqual({
        any: false,
        groups: false,
      });
    });

    it('reads groups only when a list names one', () => {
      expect(listsInPlay([null, ['tier:t']])).toEqual({
        any: true,
        groups: false,
      });
      expect(listsInPlay([['tier:t'], ['group:g']])).toEqual({
        any: true,
        groups: true,
      });
    });
  });

  describe('tiersAListKeeps', () => {
    const tiers = [
      { id: 'president', position: 0 },
      { id: 'exec', position: 1 },
      { id: 'member', position: 2 },
    ];

    it("keeps the setter's tier and every tier above it", () => {
      expect(tiersAListKeeps({ rank: 1, wildcard: false }, tiers)).toEqual([
        'tier:president',
        'tier:exec',
      ]);
    });

    it('keeps none for *', () => {
      expect(
        tiersAListKeeps({ rank: OUTSIDE_TIERS_RANK, wildcard: true }, tiers),
      ).toEqual([]);
    });

    it('answers null for a member outside every tier', () => {
      expect(
        tiersAListKeeps({ rank: OUTSIDE_TIERS_RANK, wildcard: false }, tiers),
      ).toBeNull();
    });
  });

  describe('listNoWiderThan (#5220)', () => {
    it('lets anything into an open place, and nothing open into a limited one', () => {
      expect(listNoWiderThan(null, null)).toBe(true);
      expect(listNoWiderThan(['tier:exec'], null)).toBe(true);
      expect(listNoWiderThan(null, ['tier:exec'])).toBe(false);
    });

    it('allows a list whose every entry the current list already has', () => {
      expect(listNoWiderThan(['tier:exec'], ['tier:exec', 'role:r1'])).toBe(
        true,
      );
      expect(listNoWiderThan([], ['tier:exec'])).toBe(true);
    });

    it('refuses a list that names anyone the current list does not', () => {
      expect(listNoWiderThan(['role:r2'], ['tier:exec'])).toBe(false);
      expect(
        listNoWiderThan(['tier:exec', 'tier:members'], ['tier:exec']),
      ).toBe(false);
    });
  });
});

// #6449 item 6: Can view, Can edit and Can manage on a folder (Paul's pick of
// 2026-11-28). Seeing stays `who_can_see`'s; a level says what a member who
// sees a folder may do there.
describe('folder levels (#6449)', () => {
  const NEITHER = { upload: false, manage: false };
  const folder = (
    who_can_see: string[] | null,
    can_edit: string[] = [],
    can_manage: string[] = [],
  ) => ({ who_can_see, can_edit, can_manage });

  describe('levelOfSeer', () => {
    const lists = folder(null, ['tier:chairs'], ['role:treasurer']);

    it('is Can view for a member the folder names at no level', () => {
      expect(levelOfSeer(folder(null), holder(), NEITHER)).toBe('view');
      expect(levelOfSeer(lists, holder(['role:scribe']), NEITHER)).toBe('view');
    });

    it('is the level an entry they hold was given, the higher of two', () => {
      expect(levelOfSeer(lists, holder(['tier:chairs']), NEITHER)).toBe('edit');
      expect(
        levelOfSeer(lists, holder(['tier:chairs', 'role:treasurer']), NEITHER),
      ).toBe('manage');
    });

    it('is Can manage for chapter_docs:manage and for *, whatever the lists say', () => {
      expect(levelOfSeer(folder(null), holder(), { manage: true })).toBe(
        'manage',
      );
      expect(levelOfSeer(folder([]), holder([], true), NEITHER)).toBe('manage');
    });
  });

  describe('levelAtLeast and mayAddAt', () => {
    it('orders view, edit, manage, with no level below them all', () => {
      expect(levelAtLeast('manage', 'edit')).toBe(true);
      expect(levelAtLeast('edit', 'edit')).toBe(true);
      expect(levelAtLeast('view', 'edit')).toBe(false);
      expect(levelAtLeast(null, 'view')).toBe(false);
    });

    it('lets Can edit add, and chapter_docs:upload add wherever its holder sees', () => {
      expect(mayAddAt('edit', { upload: false })).toBe(true);
      expect(mayAddAt('view', { upload: false })).toBe(false);
      expect(mayAddAt('view', { upload: true })).toBe(true);
      // Upload is no way into a folder the member can't see.
      expect(mayAddAt(null, { upload: true })).toBe(false);
    });
  });

  const tiers = [
    { id: 'president', position: 0 },
    { id: 'exec', position: 1 },
    { id: 'chairs', position: 2 },
  ];
  const roles = [
    { id: 'president', tier_id: 'president', permissions: ['*'] },
    { id: 'treasurer', tier_id: 'exec', permissions: [] },
    { id: 'steward', tier_id: 'chairs', permissions: [] },
    { id: 'alumni', tier_id: null, permissions: [] },
    // `*` ranks above everything wherever its role sits.
    { id: 'founder', tier_id: null, permissions: ['*'] },
  ];
  const positions = new Map(tiers.map((tier) => [tier.id, tier.position]));

  describe('tiersAFolderKeeps', () => {
    it("keeps the caller's tier and those above, as a file's list does", () => {
      expect(tiersAFolderKeeps({ rank: 1, wildcard: false }, tiers)).toEqual([
        'tier:president',
        'tier:exec',
      ]);
      expect(tiersAFolderKeeps({ rank: 0, wildcard: true }, tiers)).toEqual([]);
    });

    it('keeps every tier for a caller outside them, whom they all outrank', () => {
      expect(
        tiersAFolderKeeps({ rank: OUTSIDE_TIERS_RANK, wildcard: false }, tiers),
      ).toEqual(['tier:president', 'tier:exec', 'tier:chairs']);
    });
  });

  describe('entriesOutranking', () => {
    const outranking = (rank: number, wildcard = false) =>
      entriesOutranking({ rank, wildcard }, tiers, roles, positions);

    it('names the tiers above the caller and the roles in them, never their own rank', () => {
      expect(outranking(2)).toEqual([
        'tier:president',
        'tier:exec',
        'role:president',
        'role:treasurer',
        'role:founder',
      ]);
      expect(outranking(1)).toEqual([
        'tier:president',
        'role:president',
        'role:founder',
      ]);
    });

    it('names every tier and tiered role for a caller outside the tiers, and none for *', () => {
      expect(outranking(OUTSIDE_TIERS_RANK)).toEqual([
        'tier:president',
        'tier:exec',
        'tier:chairs',
        'role:president',
        'role:treasurer',
        'role:steward',
        'role:founder',
      ]);
      expect(outranking(0, true)).toEqual([]);
    });
  });

  describe('settledFolderAccess', () => {
    it('gives an entry one level, Can manage over Can edit', () => {
      expect(
        settledFolderAccess(
          folder(null, ['role:b', 'role:a', 'role:a'], ['role:a']),
          [],
        ),
      ).toEqual({
        who_can_see: null,
        can_edit: ['role:b'],
        can_manage: ['role:a'],
      });
    });

    it('puts everyone given a level, and the kept tiers, on a limited list', () => {
      expect(
        settledFolderAccess(
          folder(['role:scribe'], ['role:chair'], ['role:treasurer']),
          ['tier:exec'],
        ),
      ).toEqual({
        who_can_see: [
          'role:chair',
          'role:scribe',
          'role:treasurer',
          'tier:exec',
        ],
        can_edit: ['role:chair'],
        can_manage: ['role:treasurer'],
      });
    });

    it('leaves an open folder open: the kept tiers already see it', () => {
      expect(
        settledFolderAccess(folder(null, ['role:chair']), ['tier:exec'])
          .who_can_see,
      ).toBeNull();
    });
  });

  describe('loweredOutranking', () => {
    const above = ['tier:exec', 'role:treasurer'];

    it('names an outranking entry that loses Can manage or Can edit, or steps down', () => {
      expect(
        loweredOutranking(
          folder(null, ['tier:exec'], ['role:treasurer']),
          folder(null, [], ['tier:exec']),
          above,
        ),
      ).toEqual(['role:treasurer']);
      expect(
        loweredOutranking(
          folder(null, [], ['role:treasurer']),
          folder(null, ['role:treasurer'], []),
          above,
        ),
      ).toEqual(['role:treasurer']);
    });

    it('lets them be raised, and anyone else be lowered', () => {
      expect(
        loweredOutranking(
          folder(null, ['tier:exec', 'role:steward'], []),
          folder(null, [], ['tier:exec']),
          above,
        ),
      ).toEqual([]);
    });

    // Limiting an open folder takes Can view from no one who outranks the
    // caller: the kept tiers put them all on the list.
    it("doesn't count leaving a list of who sees as lowering", () => {
      expect(
        loweredOutranking(folder(null), folder(['tier:chairs']), above),
      ).toEqual([]);
    });
  });

  describe('added readers (#7890)', () => {
    it('add nobody when null or empty, unlike a null who-can-see', () => {
      expect(addedReadersAdmit(null, holder(['role:new']))).toBe(false);
      expect(addedReadersAdmit([], holder(['role:new']))).toBe(false);
      expect(addedReadersAdmit(['role:new'], holder(['role:new']))).toBe(true);
      expect(addedReadersAdmit(['role:new'], holder([], true))).toBe(true);
    });

    it('pass a file past its folder and its own list', () => {
      const file = { who_can_see: ['tier:exec'], also_seen_by: ['role:new'] };
      expect(
        documentListsAdmit(file, ['role:actives'], holder(['role:new'])),
      ).toBe(true);
      expect(
        documentListsAdmit(file, ['role:actives'], holder(['role:actives'])),
      ).toBe(false);
      expect(
        documentListsAdmit(
          file,
          ['role:actives'],
          holder(['role:actives', 'tier:exec']),
        ),
      ).toBe(true);
    });
  });

  describe('minutesListsAdmit (#7889)', () => {
    const lists = folderListsByName([
      { name: 'Minutes', who_can_see: ['role:actives', 'tier:exec'] },
      { name: 'Minutes / Exec', who_can_see: ['tier:exec'] },
      { name: 'Open', who_can_see: null },
    ]);
    const row = (folder: string | null, also: string[] | null = null) => ({
      meeting_id: 'mtg-1',
      folder,
      who_can_see: null,
      also_seen_by: also,
    });

    it('reads the folder the minutes are filed in', () => {
      expect(
        minutesListsAdmit(
          row('Minutes'),
          lists,
          'Minutes',
          holder(['role:actives']),
        ),
      ).toBe(true);
      expect(
        minutesListsAdmit(
          row('Minutes'),
          lists,
          'Minutes',
          holder(['role:new']),
        ),
      ).toBe(false);
      expect(
        minutesListsAdmit(row('Open'), lists, 'Minutes', holder(['role:new'])),
      ).toBe(true);
    });

    it('lets the set add a group the folder leaves out', () => {
      expect(
        minutesListsAdmit(
          row('Minutes', ['role:new']),
          lists,
          'Minutes',
          holder(['role:new']),
        ),
      ).toBe(true);
    });

    it('judges minutes not filed yet by the Minutes folder, and closes them with none', () => {
      expect(
        minutesListsAdmit(null, lists, 'Minutes', holder(['role:actives'])),
      ).toBe(true);
      expect(
        minutesListsAdmit(null, lists, 'Minutes', holder(['role:new'])),
      ).toBe(false);
      expect(
        minutesListsAdmit(null, lists, null, holder(['role:actives'])),
      ).toBe(false);
    });
  });

  describe('defaultFolderList (#7889)', () => {
    const tiers = [
      { id: 'EXEC', position: 1 },
      { id: 'chairs', position: 2 },
    ];

    it('is Actives plus the tiers the maker keeps', () => {
      expect(
        defaultFolderList('ACTIVES', { rank: 2, wildcard: false }, tiers),
      ).toEqual(['role:actives', 'tier:chairs', 'tier:exec']);
    });

    it('keeps the top tier for the President, who keeps none by rank', () => {
      expect(
        defaultFolderList('actives', { rank: 0, wildcard: true }, tiers),
      ).toEqual(['role:actives', 'tier:exec']);
    });

    it('is null only for a chapter with neither', () => {
      expect(defaultFolderList(null, { rank: 0, wildcard: true }, [])).toBe(
        null,
      );
    });
  });
});
