import type {
  OutsideChapterRow,
  OutsidePersonCardRow,
  OutsidePersonRow,
} from '#domain/entities/shared-conversation.entity';
import { OtherChaptersService } from './other-chapters.service';

const CHAPTER = 'chapter-1';
const ME = 'user-1';

const chapter = (over: Partial<OutsideChapterRow> = {}): OutsideChapterRow => ({
  chapter_id: 'chapter-2',
  name: 'Beta',
  kind: 'chapter',
  branding: { primary: '#112233', secret: 'raw branding' },
  school_name: 'Northern State',
  ...over,
});

/** Columns no other chapter may see, as if a query had begun to answer them. */
const PRIVATE = {
  email: 'jordan@example.com',
  phone: '555-0100',
  birthday: '2004-02-01',
  nickname: 'Sparky',
  last_active_at: '2026-12-21T00:00:00Z',
};

const person = (over: Partial<OutsidePersonRow> = {}): OutsidePersonRow => ({
  user_id: 'user-2',
  name: 'Jordan Lee',
  avatar_url: 'profiles/user-2/a.jpg',
  title: 'Archon',
  jobs: ['president'],
  chapter_id: 'chapter-2',
  chapter_name: 'Beta',
  chapter_kind: 'chapter',
  branding: { primary: '#112233', secret: 'raw branding' },
  reach: 'open',
  can_group: true,
  ...PRIVATE,
  ...over,
});

const card = (
  over: Partial<OutsidePersonCardRow> = {},
): OutsidePersonCardRow => ({
  user_id: 'user-2',
  name: 'Jordan Lee',
  avatar_url: null,
  class_year: 2027,
  bio: 'Ask me about formal.',
  title: 'Archon',
  chapter_id: 'chapter-2',
  chapter_name: 'Beta',
  chapter_kind: 'chapter',
  branding: { primary: '#112233', secret: 'raw branding' },
  channel_id: null,
  blocked: false,
  reach: 'open',
  can_group: true,
  ...PRIVATE,
  ...over,
});

function setup() {
  const shared = {
    finderState: jest.fn().mockResolvedValue('open'),
    findChaptersInReach: jest.fn().mockResolvedValue([chapter()]),
    findChapterInReach: jest.fn().mockResolvedValue(chapter()),
    findPeopleInReach: jest.fn().mockResolvedValue([person()]),
    findPersonCard: jest.fn().mockResolvedValue(card()),
    findGroupPeople: jest.fn().mockResolvedValue(['user-3']),
    setFindable: jest.fn(),
  };
  const photos = {
    signRows: jest.fn((rows: object[], ownerOf: (row: object) => string) =>
      Promise.resolve(
        rows.map((row) => ({ ...row, avatar_url: `signed:${ownerOf(row)}` })),
      ),
    ),
    signRow: jest.fn((row: object) =>
      Promise.resolve({ ...row, avatar_url: 'signed' }),
    ),
  };
  return {
    shared,
    service: new OtherChaptersService(shared as never, photos as never),
  };
}

const TENANT_KEYS = ['color', 'id', 'kind', 'mark_text', 'name'];
const PERSON_KEYS = [
  'avatar_url',
  'can_group',
  'chapter',
  'name',
  'reach',
  'title',
  'user_id',
];

const refusalOf = async (answer: Promise<unknown>) => {
  const error = await answer.then(
    () => {
      throw new Error('It answered');
    },
    (caught: unknown) => caught as { kind: string; body: unknown },
  );
  return JSON.stringify([error.kind, error.body]);
};

describe('OtherChaptersService', () => {
  it('lists the chapters with the school they share', async () => {
    const { service } = setup();
    const { state, chapters } = await service.list(CHAPTER, ME);
    expect(state).toBe('open');
    expect(chapters).toEqual([
      expect.objectContaining({
        id: 'chapter-2',
        name: 'Beta',
        kind: 'chapter',
        school: { name: 'Northern State' },
      }),
    ]);
    expect(Object.keys(chapters[0]).sort()).toEqual([...TENANT_KEYS, 'school']);
  });

  it.each(['none', 'unchecked'])(
    'looks for nobody when the finder is %s',
    async (state) => {
      const { service, shared } = setup();
      shared.finderState.mockResolvedValue(state);
      await expect(service.list(CHAPTER, ME)).resolves.toEqual({
        state,
        chapters: [],
      });
      expect(shared.findChaptersInReach).not.toHaveBeenCalled();
    },
  );

  it('finds at most 20 people, as another chapter may see them', async () => {
    const { service, shared } = setup();
    const { people } = await service.search(CHAPTER, ME, '100%');
    expect(shared.findPeopleInReach).toHaveBeenCalledWith(CHAPTER, ME, {
      query: '100%',
      limit: 20,
    });
    expect(Object.keys(people[0]).sort()).toEqual(PERSON_KEYS);
    expect(Object.keys(people[0].chapter).sort()).toEqual(TENANT_KEYS);
    expect(people[0].avatar_url).toBe('signed:user-2');
  });

  it("puts each person in one of a chapter's three lists", async () => {
    const { service, shared } = setup();
    shared.findPeopleInReach.mockResolvedValue([
      person({ user_id: 'president', jobs: ['president', 'social chair'] }),
      person({ user_id: 'exec', jobs: ['exec board'] }),
      person({ user_id: 'social', jobs: ['social chair'] }),
      person({ user_id: 'member', jobs: null, title: null }),
    ]);
    const answer = await service.chapter(CHAPTER, ME, 'chapter-2');
    expect(answer.exec.map((p) => p.user_id)).toEqual(['president', 'exec']);
    expect(answer.officers.map((p) => p.user_id)).toEqual(['social']);
    expect(answer.members.map((p) => [p.user_id, p.title])).toEqual([
      ['member', null],
    ]);
    expect(answer.school).toEqual({ name: 'Northern State' });
    expect(Object.keys(answer.chapter).sort()).toEqual(TENANT_KEYS);
    // A whole chapter, or its page would leave people out and not say so.
    expect(shared.findPeopleInReach).toHaveBeenCalledWith(CHAPTER, ME, {
      targetChapterId: 'chapter-2',
      limit: 500,
    });
  });

  it("passes on who can be in a group, and who in the caller's own chapter can", async () => {
    const { service, shared } = setup();
    shared.findPeopleInReach.mockResolvedValue([
      person({ user_id: 'can', reach: 'request', can_group: true }),
      person({ user_id: 'cannot', reach: 'request', can_group: false }),
    ]);
    const { people } = await service.search(CHAPTER, ME, 'jo');
    expect(people.map((p) => p.can_group)).toEqual([true, false]);

    await expect(service.groupPeople(CHAPTER, ME)).resolves.toEqual({
      user_ids: ['user-3'],
    });
    expect(shared.findGroupPeople).toHaveBeenCalledWith(CHAPTER, ME);
  });

  it('says who is written to straight in, who is asked, and who has been', async () => {
    const { service, shared } = setup();
    shared.findPeopleInReach.mockResolvedValue([
      person({ user_id: 'open', reach: 'open' }),
      person({ user_id: 'request', reach: 'request' }),
      person({ user_id: 'sent', reach: 'sent' }),
    ]);
    const { people } = await service.search(CHAPTER, ME, 'jo');
    const { exec } = await service.chapter(CHAPTER, ME, 'chapter-2');
    for (const list of [people, exec]) {
      expect(list.map(({ reach }) => reach)).toEqual([
        'open',
        'request',
        'sent',
      ]);
    }

    shared.findPersonCard.mockResolvedValue(card({ reach: 'none' }));
    const met = await service.person(CHAPTER, ME, {
      user_id: 'user-2',
      chapter_id: 'chapter-2',
    });
    expect(met.reach).toBe('none');
  });

  it("lists a council's people as officers", async () => {
    const { service, shared } = setup();
    shared.findChapterInReach.mockResolvedValue(chapter({ kind: 'council' }));
    shared.findPeopleInReach.mockResolvedValue([
      person({ jobs: null, chapter_kind: 'council' }),
    ]);
    const answer = await service.chapter(CHAPTER, ME, 'council-1');
    expect(answer.exec).toEqual([]);
    expect(answer.officers).toHaveLength(1);
    expect(answer.members).toEqual([]);
  });

  it('answers what the switch now is, and nothing once it is no longer offered', async () => {
    const { service, shared } = setup();
    const setting = {
      offered: true,
      findable: true,
      schools: ['NS'],
      officer: false,
      ...PRIVATE,
    };
    shared.setFindable.mockResolvedValue(setting);
    await expect(service.setFindable(CHAPTER, ME, true)).resolves.toEqual({
      on: true,
      schools: ['NS'],
      officer: false,
    });
    expect(shared.setFindable).toHaveBeenCalledWith(CHAPTER, ME, true);

    shared.setFindable.mockResolvedValue({
      ...setting,
      offered: false,
      findable: false,
      schools: [],
    });
    await expect(service.setFindable(CHAPTER, ME, false)).resolves.toBeNull();
  });

  it("says a switch they can't turn on isn't there, and not why", async () => {
    const { service, shared } = setup();
    shared.setFindable.mockResolvedValue(null);
    const refusal = await refusalOf(service.setFindable(CHAPTER, ME, true));
    expect(refusal).toContain('Setting not found');
  });

  it("answers a card with these keys and no others, whatever the query's row holds", async () => {
    const { service } = setup();
    const view = await service.person(CHAPTER, ME, {
      user_id: 'user-2',
      chapter_id: 'chapter-2',
    });
    expect(Object.keys(view).sort()).toEqual(
      [...PERSON_KEYS, 'bio', 'blocked', 'channel_id', 'class_year'].sort(),
    );
    const sent = JSON.stringify(view);
    for (const secret of [...Object.values(PRIVATE), 'raw branding']) {
      expect(sent).not.toContain(secret);
    }
  });

  it('gives one answer for a chapter and a person it finds nobody for', async () => {
    const { service, shared } = setup();
    shared.findPersonCard.mockResolvedValue(null);
    shared.findPeopleInReach.mockResolvedValue([]);
    const empty = await refusalOf(service.chapter(CHAPTER, ME, 'chapter-2'));
    shared.findChapterInReach.mockResolvedValue(null);
    const unknown = await refusalOf(service.chapter(CHAPTER, ME, 'nowhere'));
    const nobody = await refusalOf(
      service.person(CHAPTER, ME, { user_id: 'x', chapter_id: 'y' }),
    );
    expect(new Set([empty, unknown, nobody]).size).toBe(1);
    expect(empty).toContain("They can't be found.");
  });
});
