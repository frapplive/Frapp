import type { ConfigService } from '@nestjs/config';
import {
  assertContentFreeProperties,
  type AnalyticsProperties,
  COUNCIL_CHECK_IN_REFUSAL,
  COUNCIL_EVENT_REFUSAL,
  councilCheckInTarget,
} from '@repo/validation';
import type {
  CouncilCheckInResult,
  CouncilEvent,
} from '#domain/entities/council-event.entity';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { ICouncilEventRepository } from '#domain/repositories/council-event.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  COUNCIL_PASS_MS,
  councilPictureCode,
} from '#domain/utils/council-check-in-code';
import type { AnalyticsService } from './analytics.service';
import { CouncilCheckInService } from './council-check-in.service';

const SECRET = 'test-secret';
const NOW = Date.parse('2027-02-03T00:01:00Z');

const event = (open: boolean): CouncilEvent => ({
  id: 'event-1',
  council_id: 'council-1',
  name: 'Risk round table',
  description: null,
  location: null,
  starts_at: '2027-02-03T00:00:00Z',
  ends_at: '2027-02-03T01:00:00Z',
  chapter_ids: null,
  need_kind: 'number',
  need_value: 1,
  need_roles: [],
  check_in_until: open ? '2027-02-03T04:00:00Z' : null,
  check_in_opened_at: open ? '2027-02-03T00:00:00Z' : null,
  screen_key: 'screen-key',
  created_by: null,
  created_at: '2027-01-01T00:00:00Z',
  updated_at: '2027-01-01T00:00:00Z',
});

const added: CouncilCheckInResult = {
  id: 'in-1',
  chapter_id: 'lambda',
  checked_in_at: '2027-02-03T00:01:00Z',
  already: false,
};

function setup(
  options: {
    open?: boolean;
    found?: boolean;
    chaptersOfCaller?: string[];
    result?: CouncilCheckInResult;
    sheet?: { id: string; user_id: string | null }[];
  } = {},
) {
  const found = options.found === false ? null : event(options.open ?? true);
  const repo = {
    findById: jest.fn().mockResolvedValue(found),
    findByScreenKey: jest.fn().mockResolvedValue(found),
    counts: jest.fn().mockResolvedValue([
      {
        event_id: 'event-1',
        chapter_id: 'lambda',
        needed: 1,
        here: 1,
        people: 2,
      },
      {
        event_id: 'event-1',
        chapter_id: 'sigma',
        needed: 1,
        here: 0,
        people: 0,
      },
    ]),
    sheet: jest.fn().mockResolvedValue(options.sheet ?? []),
    checkIn: jest.fn().mockResolvedValue(options.result ?? added),
  };
  const track = jest.fn(
    (name: string, _chapter: string, properties?: AnalyticsProperties) => {
      assertContentFreeProperties({ name, properties });
      return Promise.resolve();
    },
  );
  const tenant = (id: string) => ({
    id,
    name: `Name ${id}`,
    branding: id === 'lambda' ? { colors: { accent: '#3E7BD6' } } : null,
  });
  const service = new CouncilCheckInService(
    repo as unknown as ICouncilEventRepository,
    {
      findById: jest.fn((id: string) => Promise.resolve(tenant(id))),
      findByIds: jest.fn((ids: string[]) => Promise.resolve(ids.map(tenant))),
    } as unknown as IChapterRepository,
    {
      findByUser: jest.fn().mockResolvedValue(
        (options.chaptersOfCaller ?? ['lambda']).map((chapter_id) => ({
          chapter_id,
        })),
      ),
    } as unknown as IMemberRepository,
    { trackForChapter: track } as unknown as AnalyticsService,
    {
      get: jest.fn().mockReturnValue('https://app.example.test'),
    } as unknown as ConfigService,
  );
  return { service, repo, track };
}

/** What the big screen's code holds right now. */
async function scanned(service: CouncilCheckInService): Promise<string> {
  const { code } = await service.screen('screen-key');
  const params = new URL(code!.url).searchParams;
  return councilCheckInTarget(params.get('council'), params.get('t'))!.token;
}

beforeEach(() => {
  process.env.EVENT_CHECK_IN_TOKEN_SECRET = SECRET;
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => {
  delete process.env.EVENT_CHECK_IN_TOKEN_SECRET;
  jest.useRealTimers();
});

describe('the big screen', () => {
  it('shows the code while check-in is open, and lights a chapter that is full', async () => {
    const { service } = setup();
    const screen = await service.screen('screen-key');
    expect(screen.open).toBe(true);
    expect(screen.code?.url).toContain('/check-in?council=event-1&t=');
    expect(screen.people).toBe(2);
    expect(screen.chapters.map(({ id, lit }) => [id, lit])).toEqual([
      ['lambda', true],
      ['sigma', false],
    ]);
    expect(screen.chapters.map(({ color }) => color)).toEqual([
      '#3E7BD6',
      '#DDB844',
    ]);
    expect(screen.chapters[0]).not.toHaveProperty('people');
  });

  it('records the page opening, not every read of it', async () => {
    const { service, track } = setup();
    await service.screen('screen-key', true);
    await service.screen('screen-key');
    expect(track.mock.calls).toEqual([
      ['council_code_screen_opened', 'council-1', { open: true }],
    ]);
  });

  it('shows none while it is closed', async () => {
    const { service } = setup({ open: false });
    await expect(service.screen('screen-key')).resolves.toMatchObject({
      open: false,
      code: null,
    });
  });

  it('answers 404 for a key that names nothing', async () => {
    const { service } = setup({ found: false });
    await expect(service.screen('nope')).rejects.toMatchObject({
      body: { code: COUNCIL_EVENT_REFUSAL.notFound },
    });
  });
});

describe('a scan', () => {
  it('turns the live code into a pass that outlasts it', async () => {
    const { service, repo } = setup();
    const token = await scanned(service);
    const { pass, chapters } = await service.start('event-1', token);
    expect(chapters.map(({ id, color }) => [id, color])).toEqual([
      ['lambda', '#3E7BD6'],
      ['sigma', '#DDB844'],
    ]);

    jest.setSystemTime(NOW + 5 * 60_000);
    await expect(service.start('event-1', token)).rejects.toMatchObject({
      body: { code: COUNCIL_CHECK_IN_REFUSAL.code },
    });
    await service.typed({
      eventId: 'event-1',
      pass,
      name: '  Cam   Rusk ',
      chapterId: 'lambda',
      role: null,
    });
    expect(repo.checkIn).toHaveBeenCalledWith({
      eventId: 'event-1',
      chapterId: 'lambda',
      userId: null,
      name: 'Cam Rusk',
      role: null,
    });

    jest.setSystemTime(NOW + COUNCIL_PASS_MS + 1);
    await expect(service.mine('event-1', pass, 'user-1')).rejects.toMatchObject(
      { body: { code: COUNCIL_CHECK_IN_REFUSAL.code } },
    );
  });

  it('takes the picture, which never changes, while check-in is open', async () => {
    const picture = councilPictureCode('event-1', SECRET);
    await expect(
      setup().service.start('event-1', picture),
    ).resolves.toHaveProperty('pass');
    await expect(
      setup({ open: false }).service.start('event-1', picture),
    ).rejects.toMatchObject({
      body: { code: COUNCIL_CHECK_IN_REFUSAL.closed },
    });
  });

  it('tells nobody who types a name that it was already here', async () => {
    const { service, track } = setup({
      result: {
        id: 'in-1',
        chapter_id: 'lambda',
        checked_in_at: '2027-02-02T23:40:00Z',
        already: true,
      },
    });
    const { pass } = await service.start('event-1', await scanned(service));
    await expect(
      service.typed({
        eventId: 'event-1',
        pass,
        name: 'Morgan Ellis',
        chapterId: 'lambda',
        role: null,
      }),
    ).resolves.toMatchObject({
      already: false,
      checked_in_at: new Date(NOW).toISOString(),
    });
    expect(track).toHaveBeenCalledWith(
      'council_event_checked_in',
      'council-1',
      { way: 'form', already: true },
    );
  });

  it("says why it refused, in analytics, with nobody's name", async () => {
    const { service, track } = setup();
    await expect(service.start('event-1', 'made-up')).rejects.toBeDefined();
    expect(track).toHaveBeenCalledWith(
      'council_check_in_refused',
      'council-1',
      { reason: 'code' },
    );
  });
});

describe('checking in as yourself', () => {
  const pass = async (service: CouncilCheckInService) =>
    (await service.start('event-1', await scanned(service))).pass;

  it("counts for the event's chapter the caller is in", async () => {
    const { service, repo } = setup({
      chaptersOfCaller: ['elsewhere', 'lambda'],
    });
    const here = await service.mine('event-1', await pass(service), 'user-1');
    expect(repo.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ chapterId: 'lambda', userId: 'user-1' }),
    );
    expect(here).toMatchObject({ check_in_id: 'in-1', needed: 1, here: 1 });
  });

  it('shows someone who has left that chapter only their own line', async () => {
    const { service } = setup({
      chaptersOfCaller: ['sigma'],
      result: { ...added, already: true } as CouncilCheckInResult,
      sheet: [
        { id: 'in-1', user_id: 'user-1' },
        { id: 'in-2', user_id: 'user-2' },
        { id: 'in-3', user_id: null },
      ],
    });
    const here = await service.mine('event-1', await pass(service), 'user-1');
    expect(here?.here_people.map((person) => person.id)).toEqual(['in-1']);
  });

  it('puts nobody on the sheet from a chapter that is not in it', async () => {
    const { service, repo } = setup({ chaptersOfCaller: ['elsewhere'] });
    await expect(
      service.mine('event-1', await pass(service), 'user-1'),
    ).resolves.toBeNull();
    expect(repo.checkIn).not.toHaveBeenCalled();
  });

  it('passes on what the database refused', async () => {
    const { service } = setup({ result: { refused: 'closed' } });
    await expect(
      service.mine('event-1', await pass(service), 'user-1'),
    ).rejects.toMatchObject({
      body: { code: COUNCIL_CHECK_IN_REFUSAL.closed },
    });
  });
});
