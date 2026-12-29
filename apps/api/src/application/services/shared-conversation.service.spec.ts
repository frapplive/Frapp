import type { SharedConversationRow } from '#domain/entities/shared-conversation.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import { SharedConversationService } from './shared-conversation.service';

const CHAPTER = 'chapter-1';
const COUNCIL = 'council-1';
const ME = 'user-1';

const row = (
  over: Partial<SharedConversationRow> = {},
): SharedConversationRow => ({
  channel_id: 'presidents',
  council_id: COUNCIL,
  type: 'COUNCIL_JOB',
  council_job: 'president',
  name: 'presidents',
  speaks_for_council: false,
  since: null,
  officers: 17,
  council_officers: 2,
  chapters: 16,
  unread_count: 3,
  mention_count: 1,
  last_read_at: '2026-12-20T00:00:00Z',
  first_unread_at: '2026-12-21T00:00:00Z',
  latest: null,
  ...over,
});
const announcements = row({
  channel_id: 'announcements',
  type: 'COUNCIL_ANNOUNCEMENTS',
  council_job: null,
  name: 'announcements',
});
const branded = (id: string, name: string) => ({
  id,
  name,
  branding: { primary: '#112233', secret: 'raw branding' },
});

function setup(rows: SharedConversationRow[]) {
  const shared = {
    findForPerson: jest.fn().mockResolvedValue(rows),
    findStop: jest.fn().mockResolvedValue(null),
    findPeople: jest.fn(),
  };
  const access = { assertChannelAccess: jest.fn() };
  const affiliations = {
    findListings: jest.fn((ids: string[]) =>
      Promise.resolve(ids.map((id) => branded(id, `The ${id}`))),
    ),
  };
  const preferences = {
    findPreferencesForUser: jest.fn().mockResolvedValue([]),
  };
  const rbac = { memberHasAnyPermission: jest.fn().mockResolvedValue(true) };
  const photos = {
    signRows: jest.fn((people: object[], ownerOf: (row: object) => string) =>
      Promise.resolve(
        people.map((p) => ({ ...p, avatar_url: `signed:${ownerOf(p)}` })),
      ),
    ),
  };
  const service = new SharedConversationService(
    shared as never,
    access as never,
    affiliations as never,
    preferences as never,
    rbac as never,
    photos as never,
  );
  return { service, shared, access, affiliations, preferences, rbac, photos };
}

describe('SharedConversationService', () => {
  describe('list', () => {
    it('is empty for someone with no place in one, and reads nothing else', async () => {
      const { service, shared, affiliations, preferences } = setup([]);

      await expect(service.list(CHAPTER, ME)).resolves.toEqual({
        stopped: null,
        councils: [],
      });
      expect(shared.findStop).not.toHaveBeenCalled();
      expect(affiliations.findListings).not.toHaveBeenCalled();
      expect(preferences.findPreferencesForUser).not.toHaveBeenCalled();
    });

    it('groups by council, announcements first, then the jobs in order', async () => {
      const { service } = setup([
        row({ channel_id: 'treasurers', council_job: 'treasurer' }),
        row({ channel_id: 'other', council_id: 'a-council' }),
        row(),
        announcements,
      ]);

      const { councils } = await service.list(CHAPTER, ME);
      expect(
        councils.map((c) => [c.name, c.channels.map(({ id }) => id)]),
      ).toEqual([
        ['The a-council', ['other']],
        ['The council-1', ['announcements', 'presidents', 'treasurers']],
      ]);
    });

    it("answers a row in the shapes a chapter's own channel has", async () => {
      const { service, rbac } = setup([
        row({
          latest: {
            message_id: 'm-1',
            sender_id: 'user-2',
            sender_name: 'Jordan Lee',
            from_chapter_id: 'chapter-2',
            content: 'Budgets are due',
            kind: 'text',
            attachment_count: 0,
            has_gif: false,
            created_at: '2026-12-21T00:00:00Z',
          },
        }),
      ]);

      const { councils } = await service.list(CHAPTER, ME);
      expect(councils[0]).toMatchObject({ id: COUNCIL, name: 'The council-1' });
      expect(JSON.stringify(councils)).not.toContain('raw branding');
      expect(councils[0].channels[0]).toEqual({
        id: 'presidents',
        type: 'COUNCIL_JOB',
        job: 'President',
        name: 'presidents',
        can_post: true,
        can_remove: false,
        officers: 17,
        council_officers: 2,
        chapters: 16,
        unread: {
          channel_id: 'presidents',
          unread_count: 3,
          mention_count: 1,
          last_read_at: '2026-12-20T00:00:00Z',
          first_unread_at: '2026-12-21T00:00:00Z',
        },
        latest: {
          channel_id: 'presidents',
          message_id: 'm-1',
          sender_id: 'user-2',
          sender_name: 'Jordan Lee',
          from_chapter_id: 'chapter-2',
          author_name: null,
          content: 'Budgets are due',
          kind: 'text',
          payload: null,
          attachment_count: 0,
          has_gif: false,
          created_at: '2026-12-21T00:00:00Z',
          forwarded_from: null,
          read_status: null,
        },
        notification: {
          channel_id: 'presidents',
          level: 'all',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: true,
          muted_until: null,
        },
      });
      // A chapter's officer never removes another's words, so there is nothing
      // to look up.
      expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
    });

    it("takes the level the person set, for the chapter they're using", async () => {
      const { service, preferences } = setup([row()]);
      preferences.findPreferencesForUser.mockResolvedValue([
        {
          scope: 'channel',
          scope_id: 'presidents',
          scope_kind: null,
          level: 'off',
          muted_until: null,
        },
      ]);

      const { councils } = await service.list(CHAPTER, ME);
      expect(preferences.findPreferencesForUser).toHaveBeenCalledWith(
        ME,
        CHAPTER,
      );
      expect(councils[0].channels[0].notification).toMatchObject({
        level: 'off',
        set_on_channel: true,
        follow_level: 'all',
      });
    });

    it("only the council posts announcements, and only who manages its channels removes others' messages", async () => {
      const mine = setup([announcements, row()]);
      const [forChapter] = (await mine.service.list(CHAPTER, ME)).councils;
      expect(forChapter.channels.map((c) => c.can_post)).toEqual([false, true]);

      const theirs = setup([{ ...announcements, speaks_for_council: true }]);
      const [forCouncil] = (await theirs.service.list(COUNCIL, ME)).councils;
      expect(forCouncil.channels[0]).toMatchObject({
        can_post: true,
        can_remove: true,
      });
      expect(theirs.rbac.memberHasAnyPermission).toHaveBeenCalledWith(
        COUNCIL,
        ME,
        ['channels:manage'],
      );

      theirs.rbac.memberHasAnyPermission.mockResolvedValue(false);
      const [without] = (await theirs.service.list(COUNCIL, ME)).councils;
      expect(without.channels[0].can_remove).toBe(false);
    });

    it('says when Frapp stopped them, and nothing takes a message', async () => {
      const { service, shared } = setup([row()]);
      shared.findStop.mockResolvedValue({ until: null });

      const { stopped, councils } = await service.list(CHAPTER, ME);
      expect(stopped).toEqual({ until: null });
      expect(councils[0].channels[0].can_post).toBe(false);
    });
  });

  describe('people', () => {
    const person = {
      user_id: 'user-2',
      name: 'Jordan Lee',
      avatar_url: 'profiles/user-2/a.jpg',
      chapter_id: 'chapter-2',
      here: true,
      council: false,
      title: 'President',
    };

    it('answers them with signed photos, and their chapters without the raw branding', async () => {
      const { service, shared, access } = setup([]);
      access.assertChannelAccess.mockResolvedValue({ seat: {} });
      shared.findPeople.mockResolvedValue({
        people: [person],
        chapters: [branded('chapter-2', 'Beta')],
      });

      const view = await service.people('presidents', CHAPTER, ME);
      expect(access.assertChannelAccess).toHaveBeenCalledWith(
        'presidents',
        CHAPTER,
        ME,
        'read',
        { between: true },
      );
      expect(shared.findPeople).toHaveBeenCalledWith('presidents', ME);
      expect(view.people).toEqual([{ ...person, avatar_url: 'signed:user-2' }]);
      expect(Object.keys(view.chapters[0]).sort()).toEqual([
        'color',
        'id',
        'mark_text',
        'name',
      ]);
    });

    it("never lists a chapter's own channel", async () => {
      const { service, shared, access } = setup([]);
      access.assertChannelAccess.mockResolvedValue({ id: 'general' });

      await expect(service.people('general', CHAPTER, ME)).rejects.toThrow(
        NotFoundError,
      );
      expect(shared.findPeople).not.toHaveBeenCalled();
    });

    it('is not found when they lost their place meanwhile', async () => {
      const { service, shared, access } = setup([]);
      access.assertChannelAccess.mockResolvedValue({ seat: {} });
      shared.findPeople.mockResolvedValue(null);

      await expect(service.people('presidents', CHAPTER, ME)).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
