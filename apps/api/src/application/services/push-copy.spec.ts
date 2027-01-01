import {
  eventLine,
  findTimeEndedLine,
  formatClosesAt,
  formatDueDate,
  formatEventDays,
  formatEventWhen,
  joinFacts,
  serviceLoggedCopy,
  taskSubmittedCopy,
  taskExtensionAskedCopy,
  taskExtensionDecidedCopy,
} from './push-copy';

const NOW = new Date('2026-11-06T12:00:00Z');
const NY = { timeZone: 'America/New_York', now: NOW };

describe('formatEventWhen', () => {
  it('writes a same-day event the way a calendar does', () => {
    expect(
      formatEventWhen('2026-11-10T01:00:00Z', '2026-11-10T02:00:00Z', NY),
    ).toBe('Monday, November 9, 8–9 PM');
  });

  it('keeps minutes only when there are some', () => {
    expect(
      formatEventWhen('2026-11-10T01:30:00Z', '2026-11-10T02:45:00Z', NY),
    ).toBe('Monday, November 9, 8:30–9:45 PM');
  });

  it('names both halves of the day when the span crosses noon', () => {
    expect(
      formatEventWhen('2026-11-09T16:00:00Z', '2026-11-09T18:00:00Z', NY),
    ).toBe('Monday, November 9, 11 AM–1 PM');
  });

  it("renders in the reader's zone, so the day can change", () => {
    // 04:30Z is Monday night in Los Angeles and Tuesday morning in London.
    const start = '2026-11-10T04:30:00Z';
    const end = '2026-11-10T05:30:00Z';
    expect(
      formatEventWhen(start, end, {
        timeZone: 'America/Los_Angeles',
        now: NOW,
      }),
    ).toBe('Monday, November 9, 8:30–9:30 PM');
    expect(
      formatEventWhen(start, end, { timeZone: 'Europe/London', now: NOW }),
    ).toBe('Tuesday, November 10, 4:30–5:30 AM');
  });

  it('writes both ends of an event that spans days', () => {
    expect(
      formatEventWhen('2026-11-07T23:00:00Z', '2026-11-09T17:00:00Z', NY),
    ).toBe('Saturday, November 7, 6 PM – Monday, November 9, 12 PM');
  });

  it('adds the year only when it is not this year', () => {
    expect(
      formatEventWhen('2027-01-15T23:00:00Z', '2027-01-16T00:00:00Z', NY),
    ).toBe('Friday, January 15, 2027, 6–7 PM');
  });

  it('labels the zone when it is a guess', () => {
    expect(
      formatEventWhen('2026-11-10T01:00:00Z', '2026-11-10T02:00:00Z', {
        ...NY,
        labelZone: true,
      }),
    ).toBe('Monday, November 9, 8–9 PM EST');
  });

  it('writes a series as its pattern', () => {
    const start = '2026-11-10T01:00:00Z';
    const end = '2026-11-10T02:00:00Z';
    expect(formatEventWhen(start, end, { ...NY, recurrence: 'WEEKLY' })).toBe(
      'Every Monday, 8–9 PM, from November 9',
    );
    expect(formatEventWhen(start, end, { ...NY, recurrence: 'BIWEEKLY' })).toBe(
      'Every other Monday, 8–9 PM, from November 9',
    );
    expect(formatEventWhen(start, end, { ...NY, recurrence: 'MONTHLY' })).toBe(
      'Monthly on the 9th, 8–9 PM, from November 9',
    );
  });

  it('writes a structured repeat rule as its pattern (#4488)', () => {
    const start = '2026-11-10T01:00:00Z';
    const end = '2026-11-10T02:00:00Z';
    expect(
      formatEventWhen(start, end, {
        ...NY,
        recurrence:
          'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TH;COUNT=10;TZID=America/New_York',
      }),
    ).toBe('Every Monday and Thursday, 8–9 PM, from November 9');
    expect(
      formatEventWhen(start, end, {
        ...NY,
        recurrence:
          'FREQ=MONTHLY;INTERVAL=1;BYDAY=2MO;COUNT=4;TZID=America/New_York',
      }),
    ).toBe('Every month on the second Monday, 8–9 PM, from November 9');
  });

  it("names a structured rule's days as the recipient's calendar has them", () => {
    // Mon 10 PM in Los Angeles is Tue 1 AM in New York.
    expect(
      formatEventWhen('2026-11-10T06:00:00Z', '2026-11-10T07:00:00Z', {
        ...NY,
        recurrence:
          'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TH;COUNT=10;TZID=America/Los_Angeles',
      }),
    ).toBe('Every Tuesday and Friday, 1–2 AM, from November 10');
  });

  it('keeps the pattern for a weekly event that runs past midnight', () => {
    expect(
      formatEventWhen('2026-11-14T03:00:00Z', '2026-11-14T07:00:00Z', {
        ...NY,
        recurrence: 'WEEKLY',
      }),
    ).toBe('Every Friday, 10 PM–2 AM, from November 13');
  });

  it('writes a start alone when the end is missing or not after it', () => {
    expect(formatEventWhen('2026-11-10T01:00:00Z', null, NY)).toBe(
      'Monday, November 9, 8 PM',
    );
    expect(
      formatEventWhen('2026-11-10T01:00:00Z', '2026-11-10T01:00:00Z', NY),
    ).toBe('Monday, November 9, 8 PM');
  });

  it('writes midnight and noon as a clock does', () => {
    expect(
      formatEventWhen('2026-11-10T05:00:00Z', '2026-11-10T17:00:00Z', NY),
    ).toBe('Tuesday, November 10, 12 AM–12 PM');
  });
});

describe('eventLine', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  const event = {
    name: 'Chapter',
    location: 'The Lodge',
    start_time: '2026-11-09T20:00:00.000Z',
    timing: 'timed' as const,
    start_date: null,
    end_date: null,
    is_tentative: false,
  };

  it('says what, when and where, in a zone it names', () => {
    expect(eventLine(event)).toBe(
      '"Chapter" — Nov 9, 2026, 8:00 PM UTC at The Lodge',
    );
    expect(eventLine({ ...event, location: null })).toBe(
      '"Chapter" — Nov 9, 2026, 8:00 PM UTC',
    );
  });

  it('names a dated event’s day, never a time', () => {
    expect(
      eventLine({
        ...event,
        timing: 'all_day',
        start_date: '2026-11-09',
        end_date: '2026-11-09',
      }),
    ).toBe('"Chapter" — Monday, November 9 · All day at The Lodge');
  });
});

describe('formatClosesAt', () => {
  const NEW_YORK = 'America/New_York';
  // 3:00 PM on Friday, November 13 in New York.
  const now = new Date('2026-11-13T20:00:00Z');
  const at = (iso: string, timeZone = NEW_YORK, labelZone = false) =>
    formatClosesAt(new Date(iso), { timeZone, labelZone, now });

  it('names today and tomorrow, and any other day by its date', () => {
    expect(at('2026-11-14T01:30:00Z')).toBe('today at 8:30 PM');
    expect(at('2026-11-15T01:00:00Z')).toBe('tomorrow at 8:00 PM');
    expect(at('2026-11-16T01:00:00Z')).toBe('Sunday, November 15 at 8:00 PM');
  });

  it("reads the day on the reader's own calendar", () => {
    expect(at('2026-11-14T05:00:00Z', 'America/Los_Angeles')).toBe(
      'today at 9:00 PM',
    );
    expect(at('2026-11-14T05:00:00Z')).toBe('tomorrow at 12:00 AM');
  });

  it('names the zone for a reader whose own is unknown', () => {
    expect(at('2026-11-15T01:00:00Z', NEW_YORK, true)).toBe(
      'tomorrow at 8:00 PM EST',
    );
  });
});

describe('findTimeEndedLine (#9181)', () => {
  // 6 PM on Sunday, January 3, 2027 in New York.
  const won = { starts_at: '2027-01-03T23:00:00.000Z' };
  const line = (
    ended: Partial<Parameters<typeof findTimeEndedLine>[0]>,
    options: Partial<Parameters<typeof findTimeEndedLine>[1]> = {},
  ) =>
    findTimeEndedLine(
      { everyone: true, verdict: 'won', best: [won], ...ended },
      { ...NY, now: new Date('2027-01-01T12:00:00Z'), ...options },
    );

  it('names the time that won and asks for the event', () => {
    expect(line({})).toBe(
      'Everyone answered. Sunday, January 3 at 6 PM has the most yeses. Make it an event?',
    );
  });

  it('says answers closed when someone never answered', () => {
    expect(line({ everyone: false })).toBe(
      'Answers closed. Sunday, January 3 at 6 PM has the most yeses. Make it an event?',
    );
  });

  it('adds the year in another year, and the zone when it is a guess', () => {
    expect(line({}, { now: new Date('2026-12-28T12:00:00Z') })).toContain(
      'Sunday, January 3, 2027 at 6 PM has',
    );
    expect(line({}, { labelZone: true })).toContain('at 6 PM EST has');
  });

  it('says why no time won', () => {
    expect(line({ verdict: 'tied', best: [won, won] })).toBe(
      'Everyone answered, and two times tied. Pick one to make the event.',
    );
    expect(line({ verdict: 'tied', best: Array(8).fill(won) })).toBe(
      'Everyone answered, and eight times tied. Pick one to make the event.',
    );
    expect(line({ verdict: 'no_yes', best: [], everyone: false })).toBe(
      'Answers closed, and nobody said yes to any time.',
    );
    expect(line({ verdict: 'passed' })).toBe(
      'Everyone answered, but the time with the most yeses has passed. Pick another to make the event.',
    );
    // None left to pick.
    expect(line({ verdict: 'passed', best: [] })).toBe(
      'Everyone answered, but the time with the most yeses has passed.',
    );
  });
});

describe('formatDueDate', () => {
  it('writes a calendar date as written, in no zone', () => {
    expect(formatDueDate('2026-11-14', NOW)).toBe('Saturday, November 14');
    expect(formatDueDate('2027-03-01', NOW)).toBe('Monday, March 1, 2027');
  });

  it('passes an unreadable value through', () => {
    expect(formatDueDate('soon', NOW)).toBe('soon');
  });
});

describe('joinFacts', () => {
  it('drops empty facts', () => {
    expect(joinFacts('Required', null, '', undefined, false, 'The Lodge')).toBe(
      'Required · The Lodge',
    );
  });
});

describe('taskSubmittedCopy (a task marked done, to its officer)', () => {
  const task = {
    title: 'Clean his room',
    point_reward: 10,
    proof_kind: 'photo',
    proof_link: null,
    completion_note: null,
  };

  it('leads with who and the action, then what came with it, and asks nothing (#5732)', () => {
    expect(
      taskSubmittedCopy('Shawn Klein', task, {
        photoCount: 1,
        resubmitted: false,
      }),
    ).toEqual({
      title: 'Shawn Klein submitted: Clean his room',
      body: '1 photo · 10 points',
    });
  });

  it('quotes the reply on a resubmission, the thing that changed', () => {
    expect(
      taskSubmittedCopy(
        'Shawn Klein',
        { ...task, completion_note: 'Did the closet too' },
        { photoCount: 2, resubmitted: true },
      ),
    ).toEqual({
      title: 'Shawn Klein resubmitted: Clean his room',
      body: 'Replied "Did the closet too" · 2 photos · 10 points',
    });
  });

  it('names a link, and nothing more when there are no points', () => {
    expect(
      taskSubmittedCopy(
        'Marcus Hill',
        {
          ...task,
          title: 'Submit the IFC form',
          point_reward: null,
          proof_kind: 'link',
          proof_link: 'https://forms.example/ifc',
        },
        { photoCount: 0, resubmitted: false },
      ).body,
    ).toBe('Link attached');
  });

  it('says finished, and Done, for a task that needed no sign-off', () => {
    expect(
      taskSubmittedCopy(
        'Sam Ortiz',
        { ...task, point_reward: 0, proof_kind: 'none' },
        { photoCount: 0, resubmitted: false },
      ),
    ).toEqual({
      title: 'Sam Ortiz finished: Clean his room',
      body: 'Done',
    });
  });

  it('cuts a long note', () => {
    const { body } = taskSubmittedCopy(
      'Shawn Klein',
      { ...task, completion_note: 'x'.repeat(200) },
      { photoCount: 0, resubmitted: false },
    );
    expect(body.startsWith(`"${'x'.repeat(59)}…"`)).toBe(true);
  });

  it('never splits an emoji at the cut', () => {
    const { body } = taskSubmittedCopy(
      'Shawn Klein',
      { ...task, completion_note: `${'x'.repeat(58)}👍 thanks for the help` },
      { photoCount: 0, resubmitted: false },
    );
    expect(body.startsWith(`"${'x'.repeat(58)}👍…"`)).toBe(true);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(body)).toBe(false);
  });
});

describe('formatEventWhen, dated events (#6098)', () => {
  const NEW_YEAR = new Date('2027-01-01T12:00:00Z');
  // A New York request's midnight bounds: never read as clock times.
  const start = '2027-01-11T05:00:00Z';
  const end = '2027-01-12T05:00:00Z';

  it('writes a one-day all-day event as its day, in any zone', () => {
    const dates = {
      timing: 'all_day',
      start_date: '2027-01-11',
      end_date: '2027-01-11',
    };
    for (const timeZone of ['America/Los_Angeles', 'Asia/Tokyo']) {
      expect(
        formatEventWhen(start, end, {
          timeZone,
          labelZone: true,
          now: NEW_YEAR,
          dates,
        }),
      ).toBe('Monday, January 11 · All day');
    }
  });

  it('writes a multi-day all-day event as its first and last days', () => {
    expect(
      formatEventDays(
        { timing: 'all_day', start_date: '2027-01-22', end_date: '2027-02-12' },
        NEW_YEAR,
      ),
    ).toBe('January 22 – February 12 · All day');
    expect(
      formatEventDays(
        { timing: 'all_day', start_date: '2026-12-28', end_date: '2027-01-03' },
        NEW_YEAR,
      ),
    ).toBe('December 28, 2026 – January 3, 2027 · All day');
  });

  it('writes a time-TBD event as its day and Time TBD', () => {
    expect(
      formatEventWhen(start, end, {
        timeZone: 'America/New_York',
        now: NEW_YEAR,
        dates: {
          timing: 'time_tbd',
          start_date: '2027-01-14',
          end_date: '2027-01-14',
        },
      }),
    ).toBe('Thursday, January 14 · Time TBD');
  });

  it('leaves a timed event to its clock times', () => {
    expect(formatEventDays({ timing: 'timed' })).toBeNull();
    expect(
      formatEventWhen('2026-11-10T01:00:00Z', '2026-11-10T02:00:00Z', {
        ...NY,
        dates: { timing: 'timed', start_date: null, end_date: null },
      }),
    ).toBe('Monday, November 9, 8–9 PM');
  });
});

describe('task extension pushes (#6096)', () => {
  it('names who asks, the task, the due asked for and the reason', () => {
    expect(
      taskExtensionAskedCopy(
        'Sam Lee',
        { title: 'Sweep the porch' },
        { reason: 'Shift ran late' },
        'Saturday, November 28',
      ),
    ).toEqual({
      title: 'Sam Lee asks for more time: Sweep the porch',
      body: 'To Saturday, November 28 · "Shift ran late"',
    });
  });

  it('cuts a long reason by character', () => {
    const { body } = taskExtensionAskedCopy(
      'Sam',
      { title: 'Sweep' },
      { reason: `${'a'.repeat(70)} 🎉` },
      'Saturday, November 28',
    );
    expect(body).toBe(`To Saturday, November 28 · "${'a'.repeat(59)}…"`);
  });

  it('tells the member the answer', () => {
    expect(
      taskExtensionDecidedCopy(
        { title: 'Sweep the porch' },
        { approved: true, due: 'Saturday, November 28' },
      ),
    ).toEqual({
      title: 'Sweep the porch',
      body: 'More time granted · now due Saturday, November 28',
    });
    expect(
      taskExtensionDecidedCopy(
        { title: 'Sweep the porch' },
        { approved: false, reason: 'The event is Friday' },
      ).body,
    ).toBe('Not extended · "The event is Friday"');
  });
});

describe('serviceLoggedCopy', () => {
  const entry = {
    memberName: 'Luke Anders',
    description: 'Campus cleanup',
    date: '2026-11-28',
    now: new Date('2026-11-30T15:00:00Z'),
  };

  it.each([
    [60, 'Luke Anders logged 1 service hour'],
    [120, 'Luke Anders logged 2 service hours'],
    [45, 'Luke Anders logged 45 minutes of service'],
    [1, 'Luke Anders logged 1 minute of service'],
    [90, 'Luke Anders logged 1 hour 30 minutes of service'],
    [121, 'Luke Anders logged 2 hours 1 minute of service'],
  ])('writes %i minutes out in words', (durationMinutes, title) => {
    expect(serviceLoggedCopy({ ...entry, durationMinutes }).title).toBe(title);
  });

  it('says what they did and the day, written out', () => {
    expect(serviceLoggedCopy({ ...entry, durationMinutes: 120 }).body).toBe(
      'Campus cleanup · Saturday, November 28',
    );
  });

  it('cuts a long description so the day still shows', () => {
    const body = serviceLoggedCopy({
      ...entry,
      durationMinutes: 60,
      description: 'x'.repeat(200),
    }).body;
    expect(body).toBe(`${'x'.repeat(79)}… · Saturday, November 28`);
  });

  it('never cuts through an emoji', () => {
    const body = serviceLoggedCopy({
      ...entry,
      durationMinutes: 60,
      // The 79th character is the emoji: two UTF-16 units, kept whole.
      description: `${'x'.repeat(78)}\u{1F331}${'y'.repeat(20)}`,
    }).body;
    expect(body).toBe(`${'x'.repeat(78)}\u{1F331}… · Saturday, November 28`);
  });
});
