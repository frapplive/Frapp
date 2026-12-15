import {
  AgendaItemsSuggestionKind,
  EventChangeSuggestionKind,
  agendaItemId,
  readAgendaItemsPayload,
} from './ai-suggestion-event-edit-kinds';

const CHAPTER = 'chapter-1';
const USER = 'user-1';
const DAY_ONE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const DAY_TWO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const ELSEWHERE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';
const SUGGESTION = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const ref = (id: string, name: string, day: string) => ({
  id,
  name,
  start_time: `${day}T14:00:00.000Z`,
  end_time: `${day}T22:00:00.000Z`,
  start_date: null,
  end_date: null,
});

const agendaProposal = {
  items: ['3rd floor bathroom fan'],
  events: [
    ref(DAY_ONE, 'Work Week Day 1', '2027-01-09'),
    ref(DAY_TWO, 'Work Week Day 2', '2027-01-10'),
  ],
  event_id: DAY_ONE,
};

describe('AgendaItemsSuggestionKind (#7997)', () => {
  const agendas = { addAgendaItem: jest.fn(async () => ({})) };
  const kind = new AgendaItemsSuggestionKind(agendas as never);
  beforeEach(() => agendas.addAgendaItem.mockClear());

  it('keeps a proposal with items and an event, and nothing without', () => {
    expect(kind.normalizeProposal(agendaProposal)).toEqual(agendaProposal);
    expect(kind.normalizeProposal({ ...agendaProposal, items: [] })).toBeNull();
    expect(
      kind.normalizeProposal({ ...agendaProposal, events: [] }),
    ).toBeNull();
  });

  it('lets the member pick only an event the card offered', () => {
    const payload = kind.normalizeProposal(agendaProposal)!;
    expect(
      readAgendaItemsPayload(kind.applyEdits(payload, { event_id: DAY_TWO }))
        .event_id,
    ).toBe(DAY_TWO);
    expect(() => kind.applyEdits(payload, { event_id: ELSEWHERE })).toThrow(
      'Pick one of the events on the card.',
    );
  });

  it('adds each item through the agenda route’s own rules, with ids from the card', async () => {
    const payload = kind.applyEdits(
      kind.normalizeProposal({ ...agendaProposal, items: ['Fan', 'Lights'] })!,
      { event_id: DAY_TWO },
    );
    await expect(
      kind.commit({
        chapterId: CHAPTER,
        userId: USER,
        suggestionId: SUGGESTION,
        payload,
      }),
    ).resolves.toEqual({ resultId: DAY_TWO });
    expect(agendas.addAgendaItem.mock.calls).toEqual([
      [
        DAY_TWO,
        CHAPTER,
        USER,
        { id: agendaItemId(SUGGESTION, 'Fan'), text: 'Fan' },
      ],
      [
        DAY_TWO,
        CHAPTER,
        USER,
        { id: agendaItemId(SUGGESTION, 'Lights'), text: 'Lights' },
      ],
    ]);
  });

  it('gives the same words on the same card the same id, whatever their place', () => {
    expect(agendaItemId(SUGGESTION, 'Fan')).toBe(
      agendaItemId(SUGGESTION, 'Fan'),
    );
    expect(agendaItemId(SUGGESTION, 'Fan')).not.toBe(
      agendaItemId(SUGGESTION, 'Lights'),
    );
    // A server-made id, never a UUID a member could send, and within the
    // route's 64 characters.
    expect(agendaItemId(SUGGESTION, 'Fan')).toMatch(/^a-/);
    expect(agendaItemId(SUGGESTION, 'Fan').length).toBeLessThanOrEqual(64);
  });
});

describe('EventChangeSuggestionKind (#7997)', () => {
  const current = {
    id: DAY_ONE,
    name: 'Work Week Day 1',
    description: 'House projects',
    location: 'House',
    notes: 'Bring gloves.\nPizza at noon.',
    start_time: '2027-01-09T14:00:00.000Z',
    end_time: '2027-01-09T22:00:00.000Z',
  };
  const events = {
    findById: jest.fn(async () => current),
    update: jest.fn(async () => current),
  };
  const kind = new EventChangeSuggestionKind(events as never);
  beforeEach(() => {
    events.findById.mockClear();
    events.update.mockClear();
  });

  const proposal = (changes: unknown[], over: Record<string, unknown> = {}) =>
    kind.normalizeProposal({
      event: ref(DAY_ONE, 'Work Week Day 1', '2027-01-09'),
      repeats: false,
      scope: 'instance',
      changes,
      time_zone: 'America/New_York',
      ...over,
    })!;

  it('adds to the notes as they stand at Confirm, keeping an edit made since', async () => {
    const payload = proposal([
      {
        field: 'notes',
        before: 'Bring gloves.',
        after: 'Bring gloves.\nFan',
        added: 'Fan',
      },
    ]);
    await kind.commit({
      chapterId: CHAPTER,
      userId: USER,
      suggestionId: SUGGESTION,
      payload,
    });
    expect(events.findById).toHaveBeenCalledWith(DAY_ONE, CHAPTER, USER);
    expect(events.update).toHaveBeenCalledWith(
      DAY_ONE,
      CHAPTER,
      { notes: 'Bring gloves.\nPizza at noon.\nFan' },
      'instance',
      USER,
      'America/New_York',
    );
  });

  it('refuses rather than overwrite a field someone changed since', async () => {
    const payload = proposal([
      { field: 'location', before: 'Library', after: 'Chapter room' },
    ]);
    await expect(
      kind.commit({
        chapterId: CHAPTER,
        userId: USER,
        suggestionId: SUGGESTION,
        payload,
      }),
    ).rejects.toThrow('The event changed after this card was made.');
    expect(events.update).not.toHaveBeenCalled();
  });

  it('changes every meeting only for a repeating event the member chose that for', async () => {
    const change = [{ field: 'location', before: 'House', after: 'Lodge' }];
    const once = proposal(change, { repeats: false });
    expect(kind.applyEdits(once, { scope: 'series' })).toMatchObject({
      scope: 'instance',
    });
    const series = kind.applyEdits(proposal(change, { repeats: true }), {
      scope: 'series',
    });
    await kind.commit({
      chapterId: CHAPTER,
      userId: USER,
      suggestionId: SUGGESTION,
      payload: series,
    });
    expect(events.update).toHaveBeenCalledWith(
      DAY_ONE,
      CHAPTER,
      { location: 'Lodge' },
      'series',
      USER,
      'America/New_York',
    );
  });

  it('reads a field saved empty or with spaces as the card did', async () => {
    events.findById.mockResolvedValueOnce({
      ...current,
      location: '',
      description: 'House projects\n',
    });
    const payload = proposal([
      { field: 'location', before: null, after: 'Chapter room' },
      { field: 'description', before: 'House projects', after: 'Fans' },
    ]);
    await kind.commit({
      chapterId: CHAPTER,
      userId: USER,
      suggestionId: SUGGESTION,
      payload,
    });
    expect(events.update).toHaveBeenCalledWith(
      DAY_ONE,
      CHAPTER,
      { location: 'Chapter room', description: 'Fans' },
      'instance',
      USER,
      'America/New_York',
    );
  });

  it('keeps a new time and added notes to this meeting', () => {
    for (const change of [
      {
        field: 'start_time',
        before: '2027-01-09T14:00:00.000Z',
        after: '2027-01-09T15:00:00.000Z',
      },
      { field: 'notes', before: null, after: 'Fan', added: 'Fan' },
    ]) {
      const stored = proposal([change], { repeats: true, scope: 'series' });
      expect(stored).toMatchObject({ scope: 'instance' });
      expect(kind.applyEdits(stored, { scope: 'series' })).toMatchObject({
        scope: 'instance',
      });
    }
  });

  it('logs whether the change went to every meeting', () => {
    const change = [{ field: 'location', before: 'House', after: 'Lodge' }];
    expect(
      kind.changeLog.view(proposal(change, { repeats: true, scope: 'series' })),
    ).toEqual({ all_meetings: true });
  });

  it('needs the permission the event form needs', () => {
    expect(kind.requiredPermission).toBe('events:update');
  });
});
