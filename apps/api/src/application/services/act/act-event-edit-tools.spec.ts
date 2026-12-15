import {
  AddAgendaItemsActTool,
  EditEventActTool,
} from './act-event-edit-tools';
import type { ActEventEditPlan } from './act-prompt';
import { CHAPTER, OFFICER, ZONE, plan, toolContext } from './act-test-kit';

const DAY_ONE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const DAY_TWO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const PAST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa0';

function event(over: Record<string, unknown> = {}) {
  return {
    id: DAY_ONE,
    chapter_id: CHAPTER,
    name: 'Work Week Day 1',
    description: 'House projects',
    location: 'House',
    notes: 'Bring gloves.',
    start_time: '2027-01-09T14:00:00.000Z',
    end_time: '2027-01-09T22:00:00.000Z',
    timing: 'timed',
    start_date: null,
    end_date: null,
    recurrence_rule: null,
    parent_event_id: null,
    agenda: [],
    ...over,
  };
}

const dayOne = event();
const dayTwo = event({
  id: DAY_TWO,
  name: 'Work Week Day 2',
  start_time: '2027-01-10T14:00:00.000Z',
  end_time: '2027-01-10T22:00:00.000Z',
});
// Over before NOW (2026-11-12): a work party whose name fits too.
const past = event({
  id: PAST,
  name: 'Work Party',
  start_time: '2026-11-08T15:00:00.000Z',
  end_time: '2026-11-08T19:00:00.000Z',
});

function editPlan(over: Partial<ActEventEditPlan>) {
  return plan({
    event_edit: {
      events: [],
      items: [],
      name: null,
      details: null,
      location: null,
      notes_add: null,
      notes: null,
      date: null,
      start_time: null,
      end_time: null,
      all_meetings: false,
      ...over,
    },
  });
}

function services(calendar = [past, dayOne, dayTwo]) {
  const events = {
    findByChapter: jest.fn(async () => calendar),
    findById: jest.fn(),
  };
  return events;
}

describe('add_agenda_items (#7997)', () => {
  it('offers every event it could be, likeliest first, and never one that is over', async () => {
    const events = services();
    const tool = new AddAgendaItemsActTool(events as never);
    const draft = await tool.draft(
      editPlan({
        events: [
          { name: 'Work Party', on: '2026-11-08' },
          { name: 'Work Week Day 1', on: '2027-01-09' },
          { name: 'Work Week Day 2', on: '2027-01-10' },
        ],
        items: ['3rd floor bathroom fan', '3rd floor bathroom fan'],
      }),
      toolContext([]),
    );
    expect(draft).toEqual({
      status: 'draft',
      payload: {
        items: ['3rd floor bathroom fan'],
        events: [
          expect.objectContaining({ id: DAY_ONE, name: 'Work Week Day 1' }),
          expect.objectContaining({ id: DAY_TWO, name: 'Work Week Day 2' }),
        ],
        event_id: DAY_ONE,
      },
      notes: [],
    });
    // Read from the member's own calendar, as the member.
    expect(events.findByChapter).toHaveBeenCalledWith(
      CHAPTER,
      OFFICER,
      expect.any(Object),
    );
  });

  it('asks which event when every one that fits is over', async () => {
    const tool = new AddAgendaItemsActTool(services([past]) as never);
    await expect(
      tool.draft(
        editPlan({
          events: [{ name: 'Work Party', on: '2026-11-08' }],
          items: ['Fan'],
        }),
        toolContext([]),
      ),
    ).resolves.toEqual({ status: 'unclear', missing: 'event' });
  });

  it('offers a meeting under way only to a member who can edit events', async () => {
    // Started at NOW (2026-11-12) and not over: only an editor adds now.
    const live = event({
      start_time: '2026-11-12T00:00:00.000Z',
      end_time: '2027-11-12T00:00:00.000Z',
    });
    const draft = (held: string[]) =>
      new AddAgendaItemsActTool(services([live]) as never).draft(
        editPlan({
          events: [{ name: 'Work Week Day 1', on: '' }],
          items: ['Fan'],
        }),
        toolContext(held),
      );
    await expect(draft([])).resolves.toEqual({
      status: 'unclear',
      missing: 'event',
    });
    await expect(draft(['events:update'])).resolves.toMatchObject({
      status: 'draft',
      payload: { event_id: DAY_ONE },
    });
  });

  it('needs an item', async () => {
    const tool = new AddAgendaItemsActTool(services() as never);
    await expect(
      tool.draft(
        editPlan({
          events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
          items: ['   '],
        }),
        toolContext([]),
      ),
    ).resolves.toEqual({ status: 'unclear', missing: 'title' });
  });
});

describe('edit_event (#7997)', () => {
  it('adds to the end of the notes, keeping what is there', async () => {
    const tool = new EditEventActTool(services() as never);
    const draft = await tool.draft(
      editPlan({
        events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
        notes_add: 'Fix the 3rd floor bathroom fan.',
      }),
      toolContext([]),
    );
    expect(draft).toEqual({
      status: 'draft',
      payload: expect.objectContaining({
        event: expect.objectContaining({ id: DAY_ONE }),
        repeats: false,
        scope: 'instance',
        time_zone: ZONE,
        changes: [
          {
            field: 'notes',
            before: 'Bring gloves.',
            after: 'Bring gloves.\nFix the 3rd floor bathroom fan.',
            added: 'Fix the 3rd floor bathroom fan.',
          },
        ],
      }),
      notes: [],
    });
  });

  it('moves a timed event in the member’s zone, keeping its length', async () => {
    const tool = new EditEventActTool(services() as never);
    const draft = await tool.draft(
      editPlan({
        events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
        start_time: '10:00',
      }),
      toolContext([]),
    );
    expect(draft.status === 'draft' && draft.payload.changes).toEqual([
      {
        field: 'start_time',
        before: '2027-01-09T14:00:00.000Z',
        after: '2027-01-09T15:00:00.000Z',
        added: null,
      },
      {
        field: 'end_time',
        before: '2027-01-09T22:00:00.000Z',
        after: '2027-01-09T23:00:00.000Z',
        added: null,
      },
    ]);
  });

  it('asks which meetings only for a repeating event', async () => {
    const tool = new EditEventActTool(
      services([event({ recurrence_rule: 'FREQ=WEEKLY' })]) as never,
    );
    const draft = await tool.draft(
      editPlan({
        events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
        location: 'Chapter room',
        all_meetings: true,
      }),
      toolContext([]),
    );
    expect(draft.status === 'draft' && draft.payload).toMatchObject({
      repeats: true,
      scope: 'series',
    });
  });

  it('picks no event when differently named ones fit', async () => {
    const tool = new EditEventActTool(services() as never);
    await expect(
      tool.draft(
        editPlan({
          events: [{ name: 'Work', on: '' }],
          location: 'Chapter room',
        }),
        toolContext([]),
      ),
    ).resolves.toEqual({ status: 'unclear', missing: 'which_event' });
  });

  it('moves no all-day event, which its form moves', async () => {
    const tool = new EditEventActTool(
      services([
        event({
          timing: 'all_day',
          start_date: '2027-01-09',
          end_date: '2027-01-09',
        }),
      ]) as never,
    );
    await expect(
      tool.draft(
        editPlan({
          events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
          date: '2027-01-10',
        }),
        toolContext([]),
      ),
    ).resolves.toEqual({ status: 'unclear', missing: 'no_time' });
  });

  it('keeps a new time to the one meeting', async () => {
    const tool = new EditEventActTool(
      services([event({ recurrence_rule: 'FREQ=WEEKLY' })]) as never,
    );
    const draft = await tool.draft(
      editPlan({
        events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
        start_time: '10:00',
        all_meetings: true,
      }),
      toolContext([]),
    );
    expect(draft.status === 'draft' && draft.payload).toMatchObject({
      scope: 'instance',
    });
  });

  it('makes no card when nothing would change', async () => {
    const tool = new EditEventActTool(services() as never);
    await expect(
      tool.draft(
        editPlan({
          events: [{ name: 'Work Week Day 1', on: '2027-01-09' }],
          location: 'House',
        }),
        toolContext([]),
      ),
    ).resolves.toEqual({ status: 'unclear', missing: 'changes' });
  });

  it('is not offered to a typed request', () => {
    expect(new EditEventActTool(services() as never).loopOnly).toBe(true);
    expect(new AddAgendaItemsActTool(services() as never).loopOnly).toBe(true);
  });
});
