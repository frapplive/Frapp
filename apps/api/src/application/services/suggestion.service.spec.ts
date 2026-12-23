import {
  assertContentFreeProperties,
  SUGGESTION_WORDS,
  type AnalyticsProperties,
  type Suggestion,
  type SuggestionCard,
} from '@repo/validation';
import type {
  SuggestionCommentRow,
  SuggestionRow,
  SuggestionViewer,
} from '#domain/entities/suggestion.entity';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { ISuggestionRepository } from '#domain/repositories/suggestion.repository.interface';
import type { AnalyticsService } from './analytics.service';
import type { ChatBlockService } from './chat-block.service';
import type { ProfilePhotoUrlService } from './profile-photo-url.service';
import type { SuggestionMailService } from './suggestion-mail.service';
import { SuggestionService } from './suggestion.service';

const OWN = 'chapter-own';
const OTHER = 'chapter-other';
const ME = 'user-me';
const WRITER = 'user-writer';

const viewer: SuggestionViewer = { chapterId: OWN, userId: ME, team: false };
const team: SuggestionViewer = { ...viewer, team: true };

const row = (over: Partial<SuggestionRow> = {}): SuggestionRow => ({
  id: 'suggestion-1',
  chapter_id: OTHER,
  author_id: WRITER,
  title: 'Pin messages in a channel',
  details: 'They scroll away.',
  state: 'open',
  state_at: null,
  built_told_at: null,
  merged_into_id: null,
  edited_at: null,
  mail_due_at: null,
  mail_attempts: 0,
  created_at: '2026-12-21T16:12:00Z',
  ...over,
});

const comment = (
  over: Partial<SuggestionCommentRow> = {},
): SuggestionCommentRow => ({
  id: 'comment-1',
  suggestion_id: 'suggestion-1',
  chapter_id: OTHER,
  author_id: WRITER,
  from_team: false,
  body: 'Yes please',
  created_at: '2026-12-22T16:12:00Z',
  ...over,
});

const card = (over: Partial<SuggestionCard> = {}): SuggestionCard => ({
  id: 'suggestion-1',
  title: 'Pin messages in a channel',
  state: 'open',
  created_at: '2026-12-21T16:12:00Z',
  mine: false,
  author: null,
  upvotes: 3,
  upvoted: false,
  own_chapter_upvotes: 0,
  own_chapter_upvoters: [],
  upvote_chapters: null,
  comments: 0,
  answered: false,
  ...over,
});

const shown = (over: Partial<Suggestion> = {}): Suggestion => ({
  ...card(),
  details: null,
  edited_at: null,
  thread: [],
  chapters: null,
  ...over,
});

function setup() {
  const repo = {
    list: jest.fn().mockResolvedValue({
      items: [],
      matching: 0,
      total: 0,
      unanswered: null,
    }),
    read: jest.fn().mockResolvedValue(shown()),
    matches: jest.fn().mockResolvedValue([]),
    find: jest.fn().mockResolvedValue(row()),
    create: jest.fn().mockResolvedValue('suggestion-9'),
    edit: jest.fn().mockResolvedValue(true),
    delete: jest.fn().mockResolvedValue(true),
    addUpvote: jest.fn().mockResolvedValue(undefined),
    removeUpvote: jest.fn().mockResolvedValue(undefined),
    addComment: jest.fn().mockResolvedValue(undefined),
    findComment: jest.fn().mockResolvedValue(comment()),
    deleteComment: jest.fn().mockResolvedValue(undefined),
    report: jest.fn().mockResolvedValue('report-1'),
    block: jest.fn().mockResolvedValue(undefined),
    findBlocks: jest.fn().mockResolvedValue([]),
    unblock: jest.fn().mockResolvedValue(undefined),
  };
  const members = { findByUserAndChapter: jest.fn().mockResolvedValue(null) };
  const chatBlocks = { blockMember: jest.fn().mockResolvedValue({}) };
  const photos = {
    signRows: jest.fn((people: { avatar_url: string | null }[]) =>
      Promise.resolve(
        people.map((person) => ({
          ...person,
          avatar_url: person.avatar_url && `signed:${person.avatar_url}`,
        })),
      ),
    ),
  };
  const mail = { sendNew: jest.fn().mockResolvedValue(undefined) };
  const analytics = {
    trackForChapter: jest.fn(
      (name: string, _chapter: string, properties?: AnalyticsProperties) => {
        assertContentFreeProperties({ name, properties });
        return Promise.resolve();
      },
    ),
  };
  const service = new SuggestionService(
    repo as unknown as ISuggestionRepository,
    members as unknown as IMemberRepository,
    chatBlocks as unknown as ChatBlockService,
    photos as unknown as ProfilePhotoUrlService,
    mail as unknown as SuggestionMailService,
    analytics as unknown as AnalyticsService,
  );
  return { service, repo, members, chatBlocks, photos, mail, analytics };
}

const gone = { body: { code: 'suggestion.not_found' } };

/** `double` was merged into `kept`: two people's, from two chapters. */
const merged = (id: string) =>
  Promise.resolve(
    id === 'double'
      ? row({
          id,
          author_id: 'user-double',
          chapter_id: 'chapter-double',
          title: 'Keep a message at the top',
          details: null,
          state: 'merged',
          merged_into_id: 'kept',
        })
      : row({ id }),
  );

describe('SuggestionService', () => {
  describe('who is on the team', () => {
    const before = process.env.FRAPP_TEAM_EMAILS;
    afterEach(() => {
      if (before === undefined) delete process.env.FRAPP_TEAM_EMAILS;
      else process.env.FRAPP_TEAM_EMAILS = before;
    });

    it('is told by the address Auth verified, in any case', () => {
      process.env.FRAPP_TEAM_EMAILS = 'Team@Example.com, two@example.com';
      const { service } = setup();
      expect(service.viewer(OWN, ME, 'team@example.COM').team).toBe(true);
      expect(service.viewer(OWN, ME, 'member@example.com').team).toBe(false);
      expect(service.viewer(OWN, ME, null).team).toBe(false);
    });

    it('is nobody while the setting is empty', () => {
      delete process.env.FRAPP_TEAM_EMAILS;
      const { service } = setup();
      expect(service.viewer(OWN, ME, '').team).toBe(false);
      expect(service.viewer(OWN, ME, 'team@example.com').team).toBe(false);
    });
  });

  describe('reading', () => {
    it('says where the next page starts, and stops at the last', async () => {
      const { service, repo } = setup();
      repo.list.mockResolvedValue({
        items: [card({ id: 'a' }), card({ id: 'b' })],
        matching: 5,
        total: 9,
        unanswered: null,
      });
      const page = { view: 'top' as const, query: null };
      expect(
        (await service.list(viewer, { ...page, offset: 0 })).next_offset,
      ).toBe(2);
      expect(
        (await service.list(viewer, { ...page, offset: 3 })).next_offset,
      ).toBeNull();
    });

    it("opens on what waits for Frapp's team, and on Top for anyone else", async () => {
      const { service, repo } = setup();
      repo.list.mockResolvedValue({
        items: [],
        matching: 0,
        total: 0,
        unanswered: null,
      });
      const page = { view: null, query: null, offset: 0 };
      expect((await service.list(viewer, page)).view).toBe('top');
      expect((await service.list(team, page)).view).toBe('unanswered');
      expect(
        (await service.list(team, { ...page, view: 'yours' as const })).view,
      ).toBe('yours');
      // Unanswered is the team's: a member asking for it gets Top.
      expect(
        (await service.list(viewer, { ...page, view: 'unanswered' as const }))
          .view,
      ).toBe('top');
      expect(repo.list.mock.calls.map(([, asked]) => asked.view)).toEqual([
        'top',
        'unanswered',
        'yours',
        'top',
      ]);
    });

    it('signs each face once, wherever it is drawn, and leaves no name where there was none', async () => {
      const { service, repo, photos } = setup();
      const jordan = {
        user_id: 'jordan',
        name: 'Jordan',
        avatar_url: 'profiles/jordan.jpg',
        chapter_name: null,
      };
      repo.read.mockResolvedValue(
        shown({
          author: jordan,
          own_chapter_upvoters: [jordan],
          thread: [
            {
              id: 'c1',
              body: 'Yes',
              created_at: '2026-12-22T16:12:00Z',
              mine: false,
              from_team: false,
              person: 1,
              author: null,
            },
            {
              id: 'c2',
              body: 'Same',
              created_at: '2026-12-22T16:13:00Z',
              mine: false,
              from_team: false,
              person: 0,
              author: jordan,
            },
          ],
        }),
      );
      const read = await service.read(viewer, 'suggestion-1');
      expect(photos.signRows).toHaveBeenCalledTimes(1);
      expect(photos.signRows.mock.calls[0][0]).toHaveLength(1);
      expect(read.author?.avatar_url).toBe('signed:profiles/jordan.jpg');
      expect(read.own_chapter_upvoters[0].avatar_url).toBe(
        'signed:profiles/jordan.jpg',
      );
      expect(read.thread.map(({ author }) => author?.avatar_url)).toEqual([
        undefined,
        'signed:profiles/jordan.jpg',
      ]);
    });

    it('says one it cannot show is gone', async () => {
      const { service, repo } = setup();
      repo.read.mockResolvedValue(null);
      await expect(service.read(viewer, 'suggestion-1')).rejects.toMatchObject(
        gone,
      );
    });
  });

  describe('posting', () => {
    it('sends it tidied, tells the team, and answers it open', async () => {
      const { service, repo, mail, analytics } = setup();
      await service.post(viewer, {
        title: '  Pin   messages ',
        details: '  ',
      });
      expect(repo.create).toHaveBeenCalledWith(
        viewer,
        { title: 'Pin messages', details: null },
        10,
      );
      expect(mail.sendNew).toHaveBeenCalledWith('suggestion-9', OWN);
      expect(repo.read).toHaveBeenCalledWith(viewer, 'suggestion-9');
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'suggestion-posted',
        OWN,
        { has_details: false },
      );
    });

    it('refuses a blank one before the database sees it', async () => {
      const { service, repo } = setup();
      await expect(
        service.post(viewer, { title: '  ', details: 'Something' }),
      ).rejects.toThrow(SUGGESTION_WORDS.titleNeeded);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('refuses past the daily limit, recorded, with no email', async () => {
      const { service, repo, mail, analytics } = setup();
      repo.create.mockResolvedValue(null);
      await expect(
        service.post(viewer, { title: 'One more', details: '' }),
      ).rejects.toMatchObject({
        body: { code: 'suggestion.daily_limit' },
      });
      expect(mail.sendNew).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'suggestion-refused',
        OWN,
        { reason: 'daily_limit' },
      );
    });

    it("answers someone else's edit or delete as gone", async () => {
      const { service, repo } = setup();
      repo.edit.mockResolvedValue(false);
      repo.delete.mockResolvedValue(false);
      await expect(
        service.edit(viewer, 'suggestion-1', { title: 'Mine', details: '' }),
      ).rejects.toMatchObject(gone);
      await expect(
        service.delete(viewer, 'suggestion-1'),
      ).rejects.toMatchObject(gone);
      expect(repo.edit).toHaveBeenCalledWith(
        'suggestion-1',
        ME,
        expect.anything(),
      );
      expect(repo.delete).toHaveBeenCalledWith('suggestion-1', ME);
    });
  });

  it('puts an upvote or a comment on what a merged one went into', async () => {
    const { service, repo } = setup();
    repo.find.mockImplementation(merged);
    await service.upvote(viewer, 'double');
    await service.comment(viewer, 'double', ' Yes ');
    expect(repo.addUpvote).toHaveBeenCalledWith('kept', viewer);
    expect(repo.addComment).toHaveBeenCalledWith({
      suggestion_id: 'kept',
      chapter_id: OWN,
      author_id: ME,
      from_team: false,
      body: 'Yes',
    });
    expect(repo.read).toHaveBeenLastCalledWith(viewer, 'kept');
  });

  it('answers what a removed one took with it as gone', async () => {
    const { service, repo } = setup();
    repo.find.mockImplementation((id: string) =>
      id === 'double' ? merged(id) : Promise.resolve(null),
    );
    await expect(service.upvote(viewer, 'double')).rejects.toMatchObject(gone);
    expect(repo.addUpvote).not.toHaveBeenCalled();
  });

  it.each<
    [
      string,
      (s: SuggestionService) => Promise<unknown>,
      AnalyticsProperties | undefined,
    ]
  >([
    [
      'suggestion-edited',
      (s) => s.edit(viewer, 'suggestion-1', { title: 'Pins', details: '' }),
      undefined,
    ],
    ['suggestion-deleted', (s) => s.delete(viewer, 'suggestion-1'), undefined],
    ['suggestion-upvoted', (s) => s.upvote(viewer, 'suggestion-1'), undefined],
    [
      'suggestion-upvote-removed',
      (s) => s.removeUpvote(viewer, 'suggestion-1'),
      undefined,
    ],
    [
      'suggestion-commented',
      (s) => s.comment(viewer, 'suggestion-1', 'Yes'),
      { as_frapp: false },
    ],
    [
      'suggestion-comment-deleted',
      (s) => s.deleteComment(team, 'suggestion-1', 'comment-1'),
      { own: false },
    ],
    [
      'suggestion-reported',
      (s) =>
        s.report(viewer, 'suggestion-1', {
          comment_id: 'comment-1',
          reason: 'spam',
          details: null,
        }),
      { of: 'comment', reason: 'spam', again: false },
    ],
    [
      'suggestion-person-blocked',
      (s) => s.block(viewer, 'suggestion-1', null),
      { own_chapter: false },
    ],
    [
      'suggestion-person-unblocked',
      (s) => s.unblock(viewer, 'block-1'),
      undefined,
    ],
  ])('records %s', async (name, act, properties) => {
    const { service, analytics } = setup();
    await act(service);
    expect(analytics.trackForChapter).toHaveBeenCalledTimes(1);
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      name,
      OWN,
      properties,
    );
  });

  describe('taking a comment back', () => {
    it.each([
      ['their own', viewer, { author_id: ME }, true],
      ["someone else's", viewer, {}, false],
      // Written by this person, but as Frapp: off the team, it isn't theirs.
      ["Frapp's", viewer, { author_id: ME, from_team: true }, false],
      ["anyone's, on the team", team, {}, true],
      ["Frapp's, on the team", team, { from_team: true }, true],
    ])('%s', async (_name, who, over, allowed) => {
      const { service, repo } = setup();
      repo.findComment.mockResolvedValue(comment(over));
      const call = service.deleteComment(who, 'suggestion-1', 'comment-1');
      if (allowed) {
        await call;
        expect(repo.deleteComment).toHaveBeenCalledWith('comment-1');
      } else {
        await expect(call).rejects.toMatchObject(gone);
        expect(repo.deleteComment).not.toHaveBeenCalled();
      }
    });
  });

  describe('reporting', () => {
    it("keeps the words as they are, and emails Frapp's team", async () => {
      const { service, repo, mail } = setup();
      await service.report(viewer, 'suggestion-1', {
        comment_id: null,
        reason: 'harassment',
        details: ' ',
      });
      expect(repo.report).toHaveBeenCalledWith({
        suggestion_id: 'suggestion-1',
        comment_id: null,
        about_id: 'suggestion-1',
        chapter_id: OWN,
        reporter_user_id: ME,
        reported_user_id: WRITER,
        reported_text: 'Pin messages in a channel\n\nThey scroll away.',
        reason: 'harassment',
        details: null,
      });
      expect(mail.sendNew).toHaveBeenCalledWith('report-1', OWN);
    });

    it('is about the comment when one is named', async () => {
      const { service, repo } = setup();
      repo.findComment.mockResolvedValue(comment({ author_id: 'someone' }));
      await service.report(viewer, 'suggestion-1', {
        comment_id: 'comment-1',
        reason: 'harassment',
        details: 'Rude',
      });
      expect(repo.report).toHaveBeenCalledWith(
        expect.objectContaining({
          comment_id: 'comment-1',
          about_id: 'comment-1',
          reported_user_id: 'someone',
          reported_text: 'Yes please',
          details: 'Rude',
        }),
      );
    });

    it('emails nobody about the same words again', async () => {
      const { service, repo, mail, analytics } = setup();
      repo.report.mockResolvedValue(null);
      await service.report(viewer, 'suggestion-1', {
        comment_id: null,
        reason: 'spam',
        details: null,
      });
      expect(mail.sendNew).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'suggestion-reported',
        OWN,
        { of: 'suggestion', reason: 'spam', again: true },
      );
    });

    it('of one merged since is about its own words, not the one it went into', async () => {
      const { service, repo } = setup();
      repo.find.mockImplementation(merged);
      await service.report(viewer, 'double', {
        comment_id: null,
        reason: 'spam',
        details: null,
      });
      expect(repo.report).toHaveBeenCalledWith(
        expect.objectContaining({
          suggestion_id: 'double',
          reported_user_id: 'user-double',
          reported_text: 'Keep a message at the top',
        }),
      );
    });

    it('refuses a comment that is not on that suggestion', async () => {
      const { service, repo } = setup();
      repo.findComment.mockResolvedValue(null);
      await expect(
        service.report(viewer, 'suggestion-1', {
          comment_id: 'elsewhere',
          reason: 'harassment',
          details: null,
        }),
      ).rejects.toMatchObject(gone);
      expect(repo.report).not.toHaveBeenCalled();
    });
  });

  describe('blocking', () => {
    it('someone in your own chapter is blocked in chat', async () => {
      const { service, repo, members, chatBlocks } = setup();
      repo.find.mockResolvedValue(row({ chapter_id: OWN }));
      members.findByUserAndChapter.mockResolvedValue({ id: 'member-1' });
      await service.block(viewer, 'suggestion-1', null);
      expect(chatBlocks.blockMember).toHaveBeenCalledWith(OWN, ME, WRITER);
      expect(repo.block).not.toHaveBeenCalled();
    });

    it.each([
      ['someone at another chapter', OTHER],
      ['someone who left your chapter', OWN],
    ])('%s is blocked here alone', async (_name, chapterId) => {
      const { service, repo, chatBlocks } = setup();
      repo.find.mockResolvedValue(row({ chapter_id: chapterId }));
      await service.block(viewer, 'suggestion-1', null);
      expect(repo.block).toHaveBeenCalledWith(ME, {
        userId: WRITER,
        chapterId,
      });
      expect(chatBlocks.blockMember).not.toHaveBeenCalled();
    });

    it('blocks who wrote one merged since, not who wrote the one it went into', async () => {
      const { service, repo } = setup();
      repo.find.mockImplementation(merged);
      await service.block(viewer, 'double', null);
      expect(repo.block).toHaveBeenCalledWith(ME, {
        userId: 'user-double',
        chapterId: 'chapter-double',
      });
    });

    it.each([
      ['yourself', { author_id: ME }],
      ["Frapp's answer", { from_team: true }],
    ])('refuses %s', async (_name, over) => {
      const { service, repo, chatBlocks } = setup();
      repo.findComment.mockResolvedValue(comment(over));
      await expect(
        service.block(viewer, 'suggestion-1', 'comment-1'),
      ).rejects.toMatchObject({
        body: { code: 'suggestion.block_refused' },
      });
      expect(repo.block).not.toHaveBeenCalled();
      expect(chatBlocks.blockMember).not.toHaveBeenCalled();
    });
  });
});
