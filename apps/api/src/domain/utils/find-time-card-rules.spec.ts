import {
  findTimeOption,
  isFindTimeScheduled,
  normalizeAvailabilityAnswers,
  normalizeFindTimeCard,
  readUnendedFindTime,
} from './find-time-card-rules';

const NOW = Date.parse('2026-11-30T12:00:00.000Z');

const card = (over: Record<string, unknown> = {}) => ({
  title: '  Formal planning  ',
  duration_minutes: 60,
  options: [
    { id: 'b', starts_at: '2026-12-03T00:00:00.000Z' },
    { id: 'a', starts_at: '2026-12-02T00:00:00.000Z' },
    { id: 'c', starts_at: '2026-12-04T00:00:00.000Z' },
  ],
  ...over,
});

describe('normalizeFindTimeCard (#6335)', () => {
  it('trims, sorts the times earliest first and keeps only known fields', () => {
    const result = normalizeFindTimeCard(
      card({
        note: '  ',
        closes_at: '2026-12-01T12:00:00Z',
        closed_at: '2026-11-30T00:00:00Z',
        closed_by: 'someone',
        event_id: 'forged',
        scheduled_option_id: 'a',
        ended_at: '2026-11-30T00:00:00Z',
      }),
      NOW,
    );
    expect(result).toEqual({
      card: {
        title: 'Formal planning',
        duration_minutes: 60,
        options: [
          { id: 'a', starts_at: '2026-12-02T00:00:00.000Z' },
          { id: 'b', starts_at: '2026-12-03T00:00:00.000Z' },
          { id: 'c', starts_at: '2026-12-04T00:00:00.000Z' },
        ],
        closes_at: '2026-12-01T12:00:00.000Z',
      },
    });
  });

  it.each([
    ['no title', card({ title: ' ' }), 'needs a title'],
    ['too few times', card({ options: card().options.slice(0, 2) }), '3 to 8'],
    [
      'too many times',
      card({
        options: Array.from({ length: 9 }, (_, i) => ({
          id: `o${i}`,
          starts_at: new Date(NOW + (i + 1) * 3_600_000).toISOString(),
        })),
      }),
      '3 to 8',
    ],
    [
      'a repeated id',
      card({
        options: [
          ...card().options.slice(0, 2),
          { id: 'a', starts_at: '2026-12-05T00:00:00Z' },
        ],
      }),
      'share an id',
    ],
    [
      'a repeated time',
      card({
        options: [
          ...card().options.slice(0, 2),
          { id: 'z', starts_at: '2026-12-02T00:00:00Z' },
        ],
      }),
      'listed twice',
    ],
    [
      'an unreadable time',
      card({
        options: [
          ...card().options.slice(0, 2),
          { id: 'z', starts_at: 'friday' },
        ],
      }),
      'start date and time',
    ],
    [
      'a time more than a year out',
      card({
        options: [
          ...card().options.slice(0, 2),
          { id: 'z', starts_at: '2028-01-01T00:00:00Z' },
        ],
      }),
      'a year from now',
    ],
    ['a length under 15 minutes', card({ duration_minutes: 10 }), 'length'],
    ['a fractional length', card({ duration_minutes: 30.5 }), 'length'],
    ['a length over a day', card({ duration_minutes: 1_500 }), 'length'],
    ['no payload', null, 'needs a title'],
  ])('refuses %s', (_label, payload, message) => {
    const result = normalizeFindTimeCard(payload, NOW);
    expect('error' in result && result.error).toContain(message);
  });

  it.each(['make', 'ask'])('keeps what happens at the end: %s', (onEnd) => {
    expect(normalizeFindTimeCard(card({ on_end: onEnd }), NOW)).toMatchObject({
      card: { on_end: onEnd },
    });
  });

  it('refuses an ending it doesn’t know', () => {
    expect(normalizeFindTimeCard(card({ on_end: 'vote' }), NOW)).toEqual({
      error: 'Find a time ends by making the event or by asking',
    });
  });

  it('keeps a time already past, for a card queued offline', () => {
    const result = normalizeFindTimeCard(
      card({
        options: [
          ...card().options.slice(0, 2),
          { id: 'z', starts_at: '2026-11-01T00:00:00Z' },
        ],
      }),
      NOW,
    );
    expect('card' in result && result.card.options[0].id).toBe('z');
  });
});

describe('normalizeAvailabilityAnswers (#6335)', () => {
  const stored = normalizeFindTimeCard(card(), NOW);
  const payload = 'card' in stored ? stored.card : null;

  it('keeps known times with known answers', () => {
    expect(
      normalizeAvailabilityAnswers(payload, {
        answers: { a: 'yes', b: 'maybe', c: 'no' },
      }),
    ).toEqual({ answers: { a: 'yes', b: 'maybe', c: 'no' } });
  });

  it('takes an empty map, which clears every answer', () => {
    expect(normalizeAvailabilityAnswers(payload, { answers: {} })).toEqual({
      answers: {},
    });
  });

  it('refuses a card it cannot read', () => {
    expect(
      normalizeAvailabilityAnswers({ title: 'x' }, { answers: { a: 'yes' } }),
    ).toEqual({ error: 'Malformed Find a time card' });
  });
});

describe('readUnendedFindTime (#9181)', () => {
  it('reads a card whose ending is still to come, open or closed', () => {
    const open = card({ on_end: 'make' });
    expect(readUnendedFindTime(open)).toEqual(open);
    const closed = card({ on_end: 'ask', closed_at: 'x', closed_by: 'u' });
    expect(readUnendedFindTime(closed)).toEqual(closed);
  });

  it.each([
    ['posted before the choice', card()],
    ['already ended', card({ on_end: 'make', ended_at: 'x' })],
    ['already scheduled', card({ on_end: 'make', event_id: 'evt' })],
    ['with no times', card({ on_end: 'make', options: [] })],
    ['that can’t be read', null],
  ])('leaves a card %s alone', (_what, payload) => {
    expect(readUnendedFindTime(payload)).toBeNull();
  });
});

describe('findTimeOption and isFindTimeScheduled', () => {
  it('finds a listed time and reads the link', () => {
    expect(findTimeOption(card(), 'a')).toEqual({
      id: 'a',
      starts_at: '2026-12-02T00:00:00.000Z',
    });
    expect(findTimeOption(card(), 'nope')).toBeNull();
    expect(isFindTimeScheduled(card())).toBe(false);
    expect(isFindTimeScheduled(card({ event_id: 'ev-1' }))).toBe(true);
  });
});
