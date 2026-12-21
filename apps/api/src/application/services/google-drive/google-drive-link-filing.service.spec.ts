import type { ChapterDocument } from '#domain/entities/chapter-document.entity';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import {
  GoogleDriveLinkFilingService,
  titleWords,
} from './google-drive-link-filing.service';

const FILE_ID = '1AbCdEfGhIjKlMnOpQrStUv';
const LINK = `https://drive.google.com/file/d/${FILE_ID}/view?usp=sharing`;
const CHANNEL = 'channel-1';

const EXEC = 'tier:exec';
const ACTIVES = 'tier:actives';
const TREASURER = 'role:treasurer';

const holder = (
  entries: string[],
  over: Partial<ChannelAccessHolder> = {},
): ChannelAccessHolder => ({
  entries: new Set(entries),
  wildcard: false,
  alumniEntries: null,
  holdsMembersView: true,
  ...over,
});

/** A president, two exec officers, two brothers and an alumnus shut out. */
const PEOPLE = [
  { user_id: 'president', channel_access: holder([], { wildcard: true }) },
  { user_id: 'treasurer', channel_access: holder([EXEC, TREASURER]) },
  { user_id: 'secretary', channel_access: holder([EXEC]) },
  { user_id: 'brother-1', channel_access: holder([ACTIVES]) },
  { user_id: 'brother-2', channel_access: holder([ACTIVES]) },
  {
    user_id: 'former',
    channel_access: holder([], { holdsMembersView: false }),
  },
];

const folder = (
  id: string,
  name: string,
  who_can_see: string[] | null = null,
) => ({ id, name, who_can_see, my_can_add: true });

const doc = (over: Partial<ChapterDocument>) =>
  ({
    id: 'doc-1',
    title: 'Budget',
    folder: null,
    ...over,
  }) as ChapterDocument;

const execChannel = (over: Record<string, unknown> = {}) => ({
  id: CHANNEL,
  name: 'exec-board',
  type: 'ROLE_GATED',
  member_ids: null,
  who_can_see: [EXEC],
  who_can_post: null,
  ...over,
});

describe('GoogleDriveLinkFilingService (#8555)', () => {
  const drive = { isConfigured: jest.fn(), serviceAccountEmail: jest.fn() };
  const documentRepo = {
    findByDriveFileId: jest.fn(),
    findById: jest.fn(),
    findByTitleWords: jest.fn(),
    findLastFolderOf: jest.fn(),
  };
  const documents = {
    visibleTo: jest.fn(),
    placesToAdd: jest.fn(),
    listAsKept: jest.fn(),
    viewersOf: jest.fn(),
  };
  const channelAccess = { readable: jest.fn() };
  const rbac = { getChapterMemberAccess: jest.fn() };
  let service: GoogleDriveLinkFilingService;

  const filing = (over: Record<string, unknown> = {}) =>
    service.filingOf('ch-1', 'treasurer', {
      link: LINK,
      channel_id: CHANNEL,
      ...over,
    });

  beforeEach(() => {
    jest.resetAllMocks();
    drive.isConfigured.mockReturnValue(true);
    drive.serviceAccountEmail.mockReturnValue('frapp@example.com');
    documentRepo.findByDriveFileId.mockResolvedValue(null);
    documentRepo.findById.mockResolvedValue(null);
    documentRepo.findByTitleWords.mockResolvedValue([]);
    documentRepo.findLastFolderOf.mockResolvedValue(null);
    documents.visibleTo.mockImplementation(
      (_chapter: string, _user: string, rows: unknown[]) =>
        Promise.resolve(rows),
    );
    documents.placesToAdd.mockResolvedValue({ folders: [], top: true });
    // The caller's own tier and above are always kept.
    documents.listAsKept.mockImplementation(
      (_chapter: string, _user: string, list: string[]) =>
        Promise.resolve([...new Set([...list, EXEC])]),
    );
    // Everyone reads a document until a test says otherwise.
    documents.viewersOf.mockResolvedValue(
      new Set(PEOPLE.map(({ user_id }) => user_id)),
    );
    channelAccess.readable.mockResolvedValue(execChannel());
    rbac.getChapterMemberAccess.mockResolvedValue(PEOPLE);
    service = new GoogleDriveLinkFilingService(
      drive as never,
      documentRepo as never,
      documents as never,
      channelAccess as never,
      rbac as never,
    );
  });

  const NOWHERE = {
    document: null,
    places: [],
    suggested_folder_id: null,
    channel: null,
  };

  it('offers nowhere for a link that is not a Drive file, reading nothing', async () => {
    await expect(filing({ link: 'https://example.com/form' })).resolves.toEqual(
      NOWHERE,
    );
    await expect(
      filing({ link: `https://drive.google.com/drive/folders/${FILE_ID}` }),
    ).resolves.toEqual(NOWHERE);
    expect(documentRepo.findByDriveFileId).not.toHaveBeenCalled();
  });

  it('offers nowhere when Google Drive is not set up, or the caller may add nowhere', async () => {
    documents.placesToAdd.mockResolvedValue({ folders: [], top: false });
    await expect(filing()).resolves.toEqual(NOWHERE);
    drive.isConfigured.mockReturnValue(false);
    documents.placesToAdd.mockResolvedValue({ folders: [], top: true });
    await expect(filing()).resolves.toEqual(NOWHERE);
  });

  it('names the document it already is, and only to someone who sees it', async () => {
    documentRepo.findByDriveFileId.mockResolvedValue(doc({ id: 'doc-9' }));
    await expect(filing()).resolves.toEqual({
      ...NOWHERE,
      document: { id: 'doc-9', title: 'Budget' },
    });
    expect(documentRepo.findByDriveFileId).toHaveBeenCalledWith(
      'ch-1',
      FILE_ID,
    );
    documents.visibleTo.mockResolvedValue([]);
    await expect(filing()).resolves.toMatchObject({
      document: null,
      places: [{ folder_id: null, reach: 'wider' }],
    });
  });

  it('says of each place whether more, the same or fewer people see it than read the channel', async () => {
    documents.placesToAdd.mockResolvedValue({
      folders: [
        folder('all', 'Everyone'),
        folder('exec', 'Exec', [EXEC]),
        folder('money', 'Money', [TREASURER]),
        // Shows it to a brother and hides it from the secretary: more wins.
        folder('mixed', 'Mixed', [ACTIVES]),
      ],
      top: true,
    });
    const { places } = await filing();
    expect(places).toEqual([
      { folder_id: null, reach: 'wider' },
      { folder_id: 'all', reach: 'wider' },
      { folder_id: 'exec', reach: 'same' },
      { folder_id: 'money', reach: 'narrower' },
      { folder_id: 'mixed', reach: 'wider' },
    ]);
  });

  it('calls an open folder the same people as a channel everyone reads', async () => {
    channelAccess.readable.mockResolvedValue(
      execChannel({ type: 'PUBLIC', who_can_see: null }),
    );
    await expect(filing()).resolves.toMatchObject({
      places: [{ folder_id: null, reach: 'same' }],
      channel: { who_can_see: null },
    });
  });

  it('compares nothing with a channel the caller does not read, and never names it', async () => {
    channelAccess.readable.mockResolvedValue(null);
    await expect(filing()).resolves.toMatchObject({
      places: [{ folder_id: null, reach: null }],
      channel: null,
    });
    expect(rbac.getChapterMemberAccess).not.toHaveBeenCalled();
  });

  describe('the list that keeps a file to the channel', () => {
    it('is the channel’s own', async () => {
      await expect(filing()).resolves.toMatchObject({
        channel: { id: CHANNEL, name: 'exec-board', who_can_see: [EXEC] },
      });
    });

    it.each([
      ['a direct message', { type: 'DM', member_ids: ['treasurer'] }],
      ['one naming a person', { who_can_see: [EXEC, 'user:brother-1'] }],
      [
        'one the caller’s own tier would widen',
        { who_can_see: [TREASURER], name: 'treasury' },
      ],
    ])('is none for %s', async (_name, over) => {
      channelAccess.readable.mockResolvedValue(execChannel(over));
      const { channel } = await filing();
      expect(channel?.who_can_see).toBeNull();
    });

    it('is none for a caller who may not set a list', async () => {
      documents.listAsKept.mockResolvedValue(null);
      const { channel } = await filing();
      expect(channel?.who_can_see).toBeNull();
    });
  });

  describe('the folder to start on', () => {
    const suggestedOf = async (over: Record<string, unknown> = {}) =>
      (await filing(over)).suggested_folder_id;

    it('is the one named after the channel, the shallowest first', async () => {
      documents.placesToAdd.mockResolvedValue({
        folders: [
          folder('deep', 'Archive / Exec Board', [EXEC]),
          folder('exec', 'Exec Board', [EXEC]),
        ],
        top: true,
      });
      await expect(suggestedOf()).resolves.toBe('exec');
    });

    it('is never one more people see than read the channel', async () => {
      documents.placesToAdd.mockResolvedValue({
        folders: [folder('exec', 'Exec Board')],
        top: true,
      });
      documentRepo.findLastFolderOf.mockResolvedValue('Exec Board');
      await expect(suggestedOf()).resolves.toBeNull();
    });

    it('is the folder its document is in, when the caller sees that document', async () => {
      documents.placesToAdd.mockResolvedValue({
        folders: [folder('rush', 'Rush')],
        top: true,
      });
      documentRepo.findById.mockResolvedValue(doc({ folder: 'Rush' }));
      const origin = { channel_id: null, document_id: 'doc-3' };
      await expect(suggestedOf(origin)).resolves.toBe('rush');
      documents.visibleTo.mockResolvedValue([]);
      await expect(suggestedOf(origin)).resolves.toBeNull();
    });

    it('is never one more people see than the document the link was in', async () => {
      documents.placesToAdd.mockResolvedValue({
        folders: [folder('rush', 'Rush'), folder('exec', 'Exec', [EXEC])],
        top: true,
      });
      // An Exec-only file in a folder everyone sees.
      documentRepo.findById.mockResolvedValue(
        doc({ folder: 'Rush', who_can_see: [EXEC] }),
      );
      documentRepo.findLastFolderOf.mockResolvedValue('Exec');
      documents.viewersOf.mockResolvedValue(
        new Set(['president', 'treasurer', 'secretary']),
      );
      await expect(
        filing({ channel_id: null, document_id: 'doc-3' }),
      ).resolves.toMatchObject({
        places: [
          { folder_id: null, reach: 'wider' },
          { folder_id: 'rush', reach: 'wider' },
          { folder_id: 'exec', reach: 'same' },
        ],
        suggested_folder_id: 'exec',
        channel: null,
      });
    });

    it('is none for a link from anywhere there is no one to compare with', async () => {
      documents.placesToAdd.mockResolvedValue({
        folders: [folder('last', 'Last')],
        top: true,
      });
      documentRepo.findLastFolderOf.mockResolvedValue('Last');
      await expect(suggestedOf({ channel_id: null })).resolves.toBeNull();
      // Minutes are read by the meeting's rule, not the file's.
      documentRepo.findById.mockResolvedValue(
        doc({ folder: 'Last', meeting_id: 'meeting-1' }),
      );
      await expect(
        suggestedOf({ channel_id: null, document_id: 'doc-3' }),
      ).resolves.toBeNull();
      expect(documents.viewersOf).not.toHaveBeenCalled();
    });

    it('is where most files like it sit, before the last one used', async () => {
      documents.placesToAdd.mockResolvedValue({
        folders: [
          folder('a', 'Flyers', [EXEC]),
          folder('b', 'Budgets', [EXEC]),
          folder('c', 'Last', [EXEC]),
        ],
        top: true,
      });
      documentRepo.findLastFolderOf.mockResolvedValue('Last');
      documentRepo.findByTitleWords.mockResolvedValue([
        doc({ id: '1', title: 'Fall semester budget', folder: 'Budgets' }),
        doc({ id: '2', title: 'Spring semester budget', folder: 'Budgets' }),
        // One word in common is a coincidence.
        doc({ id: '3', title: 'Semester flyer', folder: 'Flyers' }),
      ]);
      await expect(
        suggestedOf({ title: 'Semester Budget 2027.xlsx' }),
      ).resolves.toBe('b');
      expect(documentRepo.findByTitleWords).toHaveBeenCalledWith(
        'ch-1',
        ['semester', 'budget'],
        200,
      );
      await expect(suggestedOf({ title: 'Untitled document' })).resolves.toBe(
        'c',
      );
    });
  });

  it('reads a title’s subject, not its file type, year or plain words', () => {
    expect(titleWords('Final copy of Rush_Budget 2027 (v2).xlsx')).toEqual([
      'rush',
      'budget',
    ]);
    expect(titleWords('Rush Rosters')).toEqual(['rush', 'roster']);
    expect(titleWords('')).toEqual([]);
  });
});
