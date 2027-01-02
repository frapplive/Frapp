import type {
  ChapterDocument,
  ChapterDocumentFolder,
} from '#domain/entities/chapter-document.entity';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import { SystemPermissions } from '#domain/constants/permissions';
import { ChapterDocumentService } from './chapter-document.service';
import { DocumentChannelService } from './document-channel.service';
import type { ChannelAccessService } from './channel-access.service';
import type { ChapterDocumentTypeService } from './chapter-document-type.service';
import type { RbacService } from './rbac.service';
import type { ChannelAccessListService } from './channel-access-list.service';
import type { EventService } from './event.service';
import type { MeetingService } from './meeting.service';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';

/**
 * How many in a channel can open a file sent there (#8187): the file's own
 * rule per reader, against the folder lists read once, with every reader's
 * entries resolved once for the chapter. And sending reads only: nothing a
 * reach or a send touches writes to a file or a folder.
 */
describe('DocumentChannelService', () => {
  const holder = (
    entries: string[] = [],
    wildcard = false,
  ): ChannelAccessHolder => ({
    entries: new Set(entries),
    wildcard,
    holdsMembersView: true,
  });

  const file: ChapterDocument = {
    id: 'doc-1',
    chapter_id: 'ch-1',
    title: 'Budget',
    description: null,
    folder: 'Exec',
    storage_path: 'chapters/ch-1/documents/doc-1/budget.pdf',
    uploaded_by: 'uploader',
    created_at: '2026-01-01T00:00:00.000Z',
    content_type: 'application/pdf',
    byte_size: 1024,
    document_type: null,
    effective_date: null,
    pinned_at: null,
    drive_file_id: null,
    drive_modified_at: null,
    drive_url: null,
    drive_held_folder_id: null,
    drive_link_status: null,
    drive_synced_at: null,
    who_can_see: null,
    also_seen_by: null,
    meeting_id: null,
    event_id: null,
  };

  const execFolder: ChapterDocumentFolder = {
    id: 'folder-exec',
    chapter_id: 'ch-1',
    name: 'Exec',
    sort_order: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    pinned_at: null,
    who_can_see: ['tier:exec'],
    can_edit: [],
    can_manage: [],
    drive_folder_id: null,
    drive_parent_id: null,
    minutes_series_key: null,
  };

  const VIEW = new Set([SystemPermissions.MEMBERS_VIEW]);
  const reader = (
    user_id: string,
    entries: string[] = [],
    permissions: Set<string> = VIEW,
    wildcard = false,
  ) => ({
    user_id,
    permissions,
    role_ids: [],
    top_role_rank: null,
    top_role: null,
    top_tier: null,
    channel_access: holder(entries, wildcard),
  });

  let documentRepo: Record<string, jest.Mock>;
  let folderRepo: Record<string, jest.Mock>;
  let rbac: { getChannelAccessHolder: jest.Mock };
  let channelAccess: {
    readableOrNotFound: jest.Mock;
    channelReaders: jest.Mock;
  };
  let visibleToEach: jest.Mock;
  let documents: ChapterDocumentService;
  let service: DocumentChannelService;

  beforeEach(() => {
    documentRepo = {
      findById: jest.fn().mockResolvedValue(file),
      create: jest.fn(),
      updateFiling: jest.fn(),
      setAccess: jest.fn(),
      moveMany: jest.fn(),
      delete: jest.fn(),
    };
    folderRepo = {
      findByChapter: jest.fn().mockResolvedValue([execFolder]),
      findAmong: jest.fn().mockResolvedValue([execFolder]),
      setAccess: jest.fn(),
      update: jest.fn(),
    };
    // The caller sits in the exec tier, so they see the file.
    rbac = {
      getChannelAccessHolder: jest
        .fn()
        .mockResolvedValue(holder(['tier:exec'])),
    };
    channelAccess = {
      readableOrNotFound: jest
        .fn()
        .mockResolvedValue({ id: 'chan-1', type: 'PUBLIC' }),
      channelReaders: jest.fn(),
    };
    visibleToEach = jest.fn().mockResolvedValue(new Map());
    documents = new ChapterDocumentService(
      documentRepo as never,
      folderRepo as never,
      {} as never,
      {} as never,
      {} as ChapterDocumentTypeService,
      {
        findByUserAndChapter: jest.fn().mockResolvedValue({ id: 'm-1' }),
      } as never,
      rbac as unknown as RbacService,
      {} as ChannelAccessListService,
      { readablePosted: jest.fn() } as unknown as MeetingService,
      {
        visibleToEach,
        findVisibleByIds: jest.fn().mockResolvedValue([]),
      } as unknown as EventService,
      { findById: jest.fn() } as never,
      {} as never,
    );
    service = new DocumentChannelService(
      documents,
      channelAccess as unknown as ChannelAccessService,
    );
  });

  it('counts the readers the folder’s and file’s lists leave out, with groups read for every reader once', async () => {
    documentRepo.findById.mockResolvedValue({
      ...file,
      who_can_see: ['group:budget'],
      also_seen_by: ['role:advisor'],
    });
    channelAccess.channelReaders.mockResolvedValue([
      reader('caller', ['tier:exec', 'group:budget']),
      // In the folder's tier but not the file's group.
      reader('exec-only', ['tier:exec']),
      // Neither list, but an added reader.
      reader('advisor', ['role:advisor']),
      // Neither list.
      reader('member', ['role:member']),
      // The uploader always sees their own file.
      reader('uploader', []),
      // The President passes every list.
      reader('president', [], new Set(['*']), true),
      // Passes the lists but can't open Documents at all.
      reader('no-view', ['tier:exec', 'group:budget'], new Set()),
    ]);
    rbac.getChannelAccessHolder.mockResolvedValue(
      holder(['tier:exec', 'group:budget']),
    );

    await expect(
      service.reach('ch-1', 'caller', 'doc-1', 'chan-1'),
    ).resolves.toEqual({ members: 7, cant_open: 3 });

    expect(channelAccess.readableOrNotFound).toHaveBeenCalledWith(
      'chan-1',
      'ch-1',
      'caller',
    );
    // One resolve for the whole channel, groups included whatever the
    // channel's lists name; no per-member holder read.
    expect(channelAccess.channelReaders).toHaveBeenCalledTimes(1);
    expect(channelAccess.channelReaders).toHaveBeenCalledWith(
      { id: 'chan-1', type: 'PUBLIC' },
      'ch-1',
      false,
      true,
    );
    expect(rbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
  });

  it("counts out of an event's file the readers the event leaves out (#7974)", async () => {
    documentRepo.findById.mockResolvedValue({
      ...file,
      uploaded_by: 'caller',
      event_id: 'event-1',
    });
    const readers = [
      reader('caller'),
      reader('invited', ['role:member']),
      // The folder's list lets them in; the event doesn't.
      reader('exec', ['tier:exec']),
    ];
    channelAccess.channelReaders.mockResolvedValue(readers);
    visibleToEach.mockResolvedValue(
      new Map([['invited', new Set(['event-1'])]]),
    );
    await expect(
      service.reach('ch-1', 'caller', 'doc-1', 'chan-1'),
    ).resolves.toEqual({ members: 3, cant_open: 1 });
    expect(visibleToEach).toHaveBeenCalledWith(['event-1'], 'ch-1', readers);
  });

  it('counts nobody out of an open file', async () => {
    documentRepo.findById.mockResolvedValue({ ...file, folder: null });
    channelAccess.channelReaders.mockResolvedValue([
      reader('caller'),
      reader('a', ['role:member']),
    ]);
    await expect(
      service.reach('ch-1', 'caller', 'doc-1', 'chan-1'),
    ).resolves.toEqual({ members: 2, cant_open: 0 });
  });

  it('is a 404 when the caller can’t see the file, reading no channel', async () => {
    rbac.getChannelAccessHolder.mockResolvedValue(holder(['role:member']));
    await expect(
      service.reach('ch-1', 'caller', 'doc-1', 'chan-1'),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(channelAccess.readableOrNotFound).not.toHaveBeenCalled();
    expect(channelAccess.channelReaders).not.toHaveBeenCalled();
  });

  it('is a 404, not a 403, when the caller can’t read the channel', async () => {
    channelAccess.readableOrNotFound.mockRejectedValue(
      new NotFoundError('Channel not found'),
    );
    await expect(
      service.reach('ch-1', 'caller', 'doc-1', 'chan-1'),
    ).rejects.toMatchObject({ status: 404, message: 'Channel not found' });
    expect(channelAccess.channelReaders).not.toHaveBeenCalled();
  });

  it('refuses a minutes row: minutes are sent from their meeting', async () => {
    documentRepo.findById.mockResolvedValue({
      ...file,
      folder: null,
      storage_path: null,
      uploaded_by: null,
      meeting_id: 'mtg-1',
    });
    const meetings = (documents as unknown as { meetings: MeetingService })
      .meetings as unknown as { readablePosted: jest.Mock };
    meetings.readablePosted.mockResolvedValue(new Map([['mtg-1', {}]]));
    await expect(
      service.reach('ch-1', 'caller', 'doc-1', 'chan-1'),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('changes nobody’s access: a reach and a send’s check write nothing', async () => {
    channelAccess.channelReaders.mockResolvedValue([reader('caller')]);
    await service.reach('ch-1', 'caller', 'doc-1', 'chan-1');
    await documents.sendableDocument('doc-1', 'ch-1', 'caller');
    for (const write of [
      documentRepo.create,
      documentRepo.updateFiling,
      documentRepo.setAccess,
      documentRepo.moveMany,
      documentRepo.delete,
      folderRepo.setAccess,
      folderRepo.update,
    ]) {
      expect(write).not.toHaveBeenCalled();
    }
  });
});
