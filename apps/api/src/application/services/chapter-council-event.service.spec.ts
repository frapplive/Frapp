import { COUNCIL_EVENT_REFUSAL } from '@repo/validation';
import type { ChapterCouncilEvent } from '#domain/entities/council-event.entity';
import type { ICouncilEventRepository } from '#domain/repositories/council-event.repository.interface';
import type { AnalyticsService } from './analytics.service';
import { ChapterCouncilEventService } from './chapter-council-event.service';
import type { MemberService } from './member.service';

const CHAPTER = 'lambda';
const ME = 'user-me';

const event = (
  over: Partial<ChapterCouncilEvent> = {},
): ChapterCouncilEvent => ({
  id: 'event-1',
  council_id: 'council-1',
  council_name: 'Interfraternity Council',
  council_branding: null,
  name: 'Risk round table',
  description: null,
  location: null,
  starts_at: '2027-02-02T00:00:00Z',
  ends_at: '2027-02-02T01:00:00Z',
  need_kind: 'roles',
  need_value: null,
  need_roles: ['President', 'Social chair'],
  check_in_until: null,
  check_in_opened_at: null,
  needed: 2,
  here: 0,
  people: 0,
  going: 1,
  my_pick: { cant: true, picked_by: 'user-1' },
  my_roles: [],
  open_roles: ['Social chair'],
  my_check_in_at: null,
  ...over,
});

function setup(found: ChapterCouncilEvent[] = [event()]) {
  const repo = {
    findForChapter: jest.fn().mockResolvedValue(found),
    going: jest.fn().mockResolvedValue([
      { user_id: 'user-1', picked_by: ME, cant: false },
      { user_id: 'user-left', picked_by: ME, cant: false },
    ]),
    roleHolders: jest
      .fn()
      .mockResolvedValue([
        { label: 'President', user_id: 'user-1', chosen: false },
      ]),
    sheet: jest.fn().mockResolvedValue([]),
    addGoing: jest.fn().mockResolvedValue(undefined),
    removeGoing: jest.fn().mockResolvedValue(undefined),
    setCant: jest.fn().mockResolvedValue(undefined),
    setRoleHolder: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ChapterCouncilEventService(
    repo as unknown as ICouncilEventRepository,
    {
      findRosterByChapter: jest.fn().mockResolvedValue([
        { user_id: ME, display_name: 'Morgan Ellis', title: null },
        { user_id: 'user-1', display_name: 'Alex Kim', title: 'President' },
      ]),
    } as unknown as MemberService,
    {
      trackForChapter: jest.fn().mockResolvedValue(undefined),
    } as unknown as AnalyticsService,
  );
  return { service, repo };
}

it("reads who's going, less anyone who left, and each role in order", async () => {
  const { service } = setup();
  const detail = await service.get(CHAPTER, ME, 'event-1');
  expect(detail.my_pick).toBe('cant');
  expect(detail.going_people).toEqual([
    {
      user_id: 'user-1',
      name: 'Alex Kim',
      title: 'President',
      cant: false,
      picked_by_name: 'Morgan Ellis',
    },
  ]);
  expect(detail.roles).toEqual([
    {
      label: 'President',
      people: [{ user_id: 'user-1', name: 'Alex Kim' }],
      chosen: false,
    },
    { label: 'Social chair', people: [], chosen: false },
  ]);
});

it('picks people once each, only from the chapter', async () => {
  const { service, repo } = setup();
  await service.addGoing(CHAPTER, ME, 'event-1', ['user-1', 'user-1']);
  expect(repo.addGoing).toHaveBeenCalledWith(
    CHAPTER,
    'event-1',
    ['user-1'],
    ME,
  );
  await expect(
    service.addGoing(CHAPTER, ME, 'event-1', ['user-elsewhere']),
  ).rejects.toMatchObject({ body: { code: COUNCIL_EVENT_REFUSAL.person } });
  expect(repo.addGoing).toHaveBeenCalledTimes(1);
});

it('answers only for the caller', async () => {
  const { service, repo } = setup();
  await service.answer(CHAPTER, ME, 'event-1', true);
  expect(repo.setCant).toHaveBeenCalledWith(CHAPTER, 'event-1', ME, true);
});

it('chooses someone for a role it asks for, and no other', async () => {
  const { service, repo } = setup();
  await service.chooseRole(CHAPTER, ME, 'event-1', 'Social chair', 'user-1');
  await service.chooseRole(CHAPTER, ME, 'event-1', 'Social chair', null);
  expect(repo.setRoleHolder.mock.calls).toEqual([
    [CHAPTER, 'Social chair', 'user-1', ME],
    [CHAPTER, 'Social chair', null, ME],
  ]);
  await expect(
    service.chooseRole(CHAPTER, ME, 'event-1', 'Treasurer', 'user-1'),
  ).rejects.toMatchObject({ body: { code: COUNCIL_EVENT_REFUSAL.role } });
  await expect(
    service.chooseRole(CHAPTER, ME, 'event-1', 'President', 'user-elsewhere'),
  ).rejects.toMatchObject({ body: { code: COUNCIL_EVENT_REFUSAL.person } });
});

it('answers 404, and writes nothing, for an event the chapter has no part in', async () => {
  const { service, repo } = setup([]);
  const gone = { body: { code: COUNCIL_EVENT_REFUSAL.notFound } };
  await expect(service.get(CHAPTER, ME, 'x')).rejects.toMatchObject(gone);
  await expect(
    service.addGoing(CHAPTER, ME, 'x', ['user-1']),
  ).rejects.toMatchObject(gone);
  await expect(service.answer(CHAPTER, ME, 'x', true)).rejects.toMatchObject(
    gone,
  );
  expect(repo.addGoing).not.toHaveBeenCalled();
  expect(repo.setCant).not.toHaveBeenCalled();
});
