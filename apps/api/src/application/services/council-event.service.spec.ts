import type { ConfigService } from '@nestjs/config';
import {
  AFFILIATION_NOT_FOUND_CODE,
  assertContentFreeProperties,
  type AnalyticsProperties,
  COUNCIL_EVENT_REFUSAL,
} from '@repo/validation';
import type {
  CouncilEvent,
  CouncilEventCount,
} from '#domain/entities/council-event.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { ICouncilEventRepository } from '#domain/repositories/council-event.repository.interface';
import type { AnalyticsService } from './analytics.service';
import {
  CouncilEventService,
  type CouncilEventInput,
} from './council-event.service';
import type { MemberService } from './member.service';

const COUNCIL = 'council-1';
const HOUR = 3_600_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

const event = (over: Partial<CouncilEvent> = {}): CouncilEvent => ({
  id: 'event-1',
  council_id: COUNCIL,
  name: 'Risk round table',
  description: null,
  location: 'Union 214',
  starts_at: at(-HOUR),
  ends_at: at(HOUR),
  chapter_ids: null,
  need_kind: 'number',
  need_value: 8,
  need_roles: [],
  check_in_until: null,
  check_in_opened_at: null,
  screen_key: 'screen-key',
  created_by: 'user-officer',
  created_at: at(-24 * HOUR),
  updated_at: at(-24 * HOUR),
  ...over,
});

const input = (over: Partial<CouncilEventInput> = {}): CouncilEventInput => ({
  name: '  Risk round table ',
  description: ' ',
  location: 'Union 214',
  starts_at: at(HOUR),
  ends_at: at(2 * HOUR),
  chapter_ids: null,
  need_kind: 'number',
  need_value: 8,
  need_roles: [],
  ...over,
});

const count = (
  chapterId: string,
  over: Partial<CouncilEventCount> = {},
): CouncilEventCount => ({
  event_id: 'event-1',
  chapter_id: chapterId,
  needed: 8,
  here: 0,
  people: 0,
  ...over,
});

function setup(
  options: {
    event?: CouncilEvent | null;
    events?: CouncilEvent[];
    counts?: CouncilEventCount[];
    joined?: boolean;
  } = {},
) {
  const current = options.event === undefined ? event() : options.event;
  const repo = {
    findByCouncil: jest.fn().mockResolvedValue(options.events ?? []),
    findForCouncil: jest.fn().mockResolvedValue(current),
    create: jest.fn((row: Partial<CouncilEvent>) =>
      Promise.resolve(event(row)),
    ),
    update: jest.fn((_c: string, _id: string, row: Partial<CouncilEvent>) =>
      Promise.resolve(current && { ...current, ...row }),
    ),
    extendOpenCheckIn: jest.fn((_c: string, _id: string, until: string) =>
      Promise.resolve<CouncilEvent | null>(
        current && { ...current, check_in_until: until },
      ),
    ),
    delete: jest.fn().mockResolvedValue(current !== null),
    removeTyped: jest.fn().mockResolvedValue(true),
    counts: jest.fn().mockResolvedValue(options.counts ?? []),
    sheet: jest.fn().mockResolvedValue([
      {
        id: 'in-1',
        chapter_id: 'lambda',
        user_id: 'user-1',
        name: 'Morgan Ellis',
        typed: false,
        roles: [],
        checked_in_at: at(0),
      },
      {
        id: 'in-2',
        chapter_id: 'lambda',
        user_id: null,
        name: 'Cam Rusk',
        typed: true,
        roles: [],
        checked_in_at: at(0),
      },
    ]),
  };
  const track = jest.fn(
    (name: string, _chapter: string, properties?: AnalyticsProperties) => {
      assertContentFreeProperties({ name, properties });
      return Promise.resolve();
    },
  );
  const service = new CouncilEventService(
    repo as unknown as ICouncilEventRepository,
    {
      findLiveLinksForCouncil: jest
        .fn()
        .mockResolvedValue([
          ...(options.joined === false
            ? []
            : [{ chapter_id: 'lambda', status: 'accepted' }]),
          { chapter_id: 'asked', status: 'invited' },
        ]),
    } as unknown as IAffiliationRepository,
    {
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({
            id,
            name: `Chapter ${id}`,
            branding:
              id === 'lambda' ? { colors: { accent: '#3E7BD6' } } : null,
          })),
        ),
      ),
    } as unknown as IChapterRepository,
    {
      findRosterByChapter: jest
        .fn()
        .mockResolvedValue([{ user_id: 'user-1', title: 'Risk manager' }]),
    } as unknown as MemberService,
    { trackForChapter: track } as unknown as AnalyticsService,
    {
      get: jest.fn().mockReturnValue('https://app.example.test'),
    } as unknown as ConfigService,
  );
  return { service, repo, track };
}

beforeEach(() => {
  process.env.EVENT_CHECK_IN_TOKEN_SECRET = 'test-secret';
});
afterEach(() => {
  jest.useRealTimers();
  delete process.env.EVENT_CHECK_IN_TOKEN_SECRET;
});

describe('making an event', () => {
  it('keeps what was typed, trimmed, for every chapter', async () => {
    const { service, repo, track } = setup();
    await service.create(COUNCIL, 'user-officer', input());
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        council_id: COUNCIL,
        created_by: 'user-officer',
        name: 'Risk round table',
        description: null,
        chapter_ids: null,
        need_kind: 'number',
        need_value: 8,
      }),
    );
    expect(track).toHaveBeenCalledWith('council_event_created', COUNCIL, {
      need: 'number',
      chapters: 'all',
    });
  });

  it('asks nobody of an event for the council alone', async () => {
    const { service, repo } = setup();
    await service.create(COUNCIL, 'user-officer', input({ chapter_ids: [] }));
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ need_kind: 'anyone', need_value: null }),
    );
  });

  it.each([
    ['times', { ends_at: at(0) }],
    ['need', { need_kind: 'percent' as const, need_value: 101 }],
    ['need', { need_kind: 'roles' as const, need_roles: [] }],
    ['chapters', { chapter_ids: ['lambda', 'asked'] }],
  ] as const)('refuses bad %s', async (refusal, over) => {
    const { service, repo } = setup();
    await expect(
      service.create(
        COUNCIL,
        'user-officer',
        input(over as Partial<CouncilEventInput>),
      ),
    ).rejects.toMatchObject({ body: { code: COUNCIL_EVENT_REFUSAL[refusal] } });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('keeps a chapter picked before it left the council', async () => {
    const { service, repo } = setup({
      event: event({ chapter_ids: ['left'] }),
    });
    await service.change(
      COUNCIL,
      'event-1',
      input({ chapter_ids: ['left', 'lambda'] }),
    );
    expect(repo.update.mock.calls[0][2].chapter_ids).toEqual([
      'left',
      'lambda',
    ]);
  });
});

describe('check-in', () => {
  it('opens until after the end, and remembers it was opened', async () => {
    const { service, repo } = setup();
    const opened = await service.setCheckIn(COUNCIL, 'event-1', true);
    expect(opened).toMatchObject({ check_in_open: true, check_in_used: true });
    const changes = repo.update.mock.calls[0][2];
    expect(Date.parse(changes.check_in_until ?? '')).toBeGreaterThan(
      Date.now() + HOUR,
    );
  });

  it('closes at once', async () => {
    const { service } = setup({
      event: event({
        check_in_until: at(HOUR),
        check_in_opened_at: at(-HOUR),
      }),
    });
    await expect(
      service.setCheckIn(COUNCIL, 'event-1', false),
    ).resolves.toMatchObject({ check_in_open: false, check_in_used: true });
  });

  it('changes nothing when it already is', async () => {
    const { service, repo, track } = setup();
    await service.setCheckIn(COUNCIL, 'event-1', false);
    expect(repo.update).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('stays open past a later end', async () => {
    const { service, repo } = setup({
      event: event({ check_in_until: at(HOUR), check_in_opened_at: at(0) }),
    });
    await service.change(COUNCIL, 'event-1', input({ ends_at: at(5 * HOUR) }));
    expect(Date.parse(repo.extendOpenCheckIn.mock.calls[0][2])).toBeGreaterThan(
      Date.now() + 5 * HOUR,
    );
  });

  it("isn't opened again by an edit saved as someone closes it", async () => {
    const { service, repo } = setup({
      event: event({ check_in_until: at(HOUR), check_in_opened_at: at(0) }),
    });
    repo.extendOpenCheckIn.mockResolvedValue(null);
    repo.findForCouncil.mockResolvedValueOnce(
      event({ check_in_until: at(HOUR), check_in_opened_at: at(0) }),
    );
    repo.findForCouncil.mockResolvedValueOnce(
      event({ check_in_until: at(-1), check_in_opened_at: at(0) }),
    );
    await expect(
      service.change(COUNCIL, 'event-1', input({ ends_at: at(5 * HOUR) })),
    ).resolves.toMatchObject({ check_in_open: false });
    expect(repo.update.mock.calls[0][2]).not.toHaveProperty('check_in_until');
  });

  it('links to the big screen by its key, and to a picture by a code', async () => {
    const { service } = setup();
    const links = await service.links(COUNCIL, 'event-1');
    expect(links.screen).toBe('https://app.example.test/event-code/screen-key');
    expect(links.picture).toContain('/check-in?council=event-1&t=');
    expect(links.picture).not.toContain('screen-key');
  });
});

describe('who came', () => {
  it('counts each chapter, A to Z', async () => {
    const { service } = setup({
      counts: [
        count('sigma', { here: 3, people: 3 }),
        count('lambda', { here: 8, people: 9 }),
      ],
    });
    const detail = await service.get(COUNCIL, 'event-1');
    expect(detail.people).toBe(12);
    expect(detail.chapters.find(({ id }) => id === 'lambda')?.color).toBe(
      '#3E7BD6',
    );
    expect(detail.chapters.map((chapter) => chapter.id)).toEqual([
      'lambda',
      'sigma',
    ]);
  });

  it("names a chapter's people, never their accounts", async () => {
    const { service } = setup();
    const { people } = await service.chapter(COUNCIL, 'event-1', 'lambda');
    expect(
      people.map(({ name, title, typed }) => [name, title, typed]),
    ).toEqual([
      ['Morgan Ellis', 'Risk manager', false],
      ['Cam Rusk', null, true],
    ]);
    expect(people.every((person) => !('user_id' in person))).toBe(true);
  });

  it("doesn't read titles from a chapter that has left the council", async () => {
    const { service } = setup({ joined: false });
    const { people } = await service.chapter(COUNCIL, 'event-1', 'lambda');
    expect(people.map(({ name, title }) => [name, title])).toEqual([
      ['Morgan Ellis', null],
      ['Cam Rusk', null],
    ]);
  });

  it('counts in the semester only what is over, asked for someone and used check-in', async () => {
    // Inside one semester, whatever day this runs.
    jest.useFakeTimers({ now: Date.parse('2026-10-14T20:00:00Z') });
    const over = { starts_at: at(-3 * HOUR), ends_at: at(-HOUR) };
    const done = {
      ...over,
      check_in_opened_at: at(-HOUR),
      check_in_until: at(-1),
    };
    const events = [
      event({ id: 'full', ...done }),
      event({ id: 'never-opened', ...over }),
      // Check-in was tried out the day before.
      event({
        id: 'tomorrow',
        ...done,
        starts_at: at(24 * HOUR),
        ends_at: at(25 * HOUR),
      }),
      event({ id: 'anyone', need_kind: 'anyone', need_value: null, ...done }),
      event({
        id: 'open',
        ...over,
        check_in_opened_at: at(0),
        check_in_until: at(HOUR),
      }),
      event({
        id: 'last-semester',
        ...done,
        starts_at: '2026-03-02T00:00:00Z',
        ends_at: '2026-03-02T01:00:00Z',
      }),
    ];
    const { service, repo } = setup({
      events,
      counts: [count('lambda', { event_id: 'full', here: 8 })],
    });
    const { semester } = await service.chapter(COUNCIL, 'event-1', 'lambda');
    expect(repo.counts).toHaveBeenCalledWith(['full'], 'lambda');
    expect(semester).toMatchObject([{ id: 'full', needed: 8, here: 8 }]);

    // The chapter's own page reads the same, with no event to stand on.
    await expect(service.chapterSemester(COUNCIL, 'lambda')).resolves.toEqual(
      semester,
    );
    expect(repo.counts).toHaveBeenLastCalledWith(['full'], 'lambda');

    // Looked at from an event last semester, none of this one's count.
    const earlier = setup({
      events,
      event: event({ starts_at: '2026-03-02T00:00:00Z' }),
    });
    await earlier.service.chapter(COUNCIL, 'event-1', 'lambda');
    expect(earlier.repo.counts).toHaveBeenCalledWith(
      ['last-semester'],
      'lambda',
    );
  });

  it("reads no semester of a chapter that isn't the council's", async () => {
    const { service, repo } = setup({ joined: false });
    await expect(
      service.chapterSemester(COUNCIL, 'lambda'),
    ).rejects.toMatchObject({ body: { code: AFFILIATION_NOT_FOUND_CODE } });
    expect(repo.counts).not.toHaveBeenCalled();
  });

  it('says so when a typed name is already gone', async () => {
    const { service, repo } = setup();
    repo.removeTyped.mockResolvedValue(false);
    await expect(
      service.removeTyped(COUNCIL, 'event-1', 'in-2'),
    ).rejects.toMatchObject({ body: { code: COUNCIL_EVENT_REFUSAL.notTyped } });
  });
});

it("answers 404 for another council's event", async () => {
  const { service } = setup({ event: null });
  await expect(service.get(COUNCIL, 'event-1')).rejects.toMatchObject({
    body: { code: COUNCIL_EVENT_REFUSAL.notFound },
  });
  await expect(service.delete(COUNCIL, 'event-1')).rejects.toMatchObject({
    body: { code: COUNCIL_EVENT_REFUSAL.notFound },
  });
});
