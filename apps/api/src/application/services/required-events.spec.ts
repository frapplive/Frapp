import type { Event } from '#domain/entities/event.entity';
import { requiredEventMark, tallyRequiredEvents } from './required-events';

// Reading the events and filtering them to the ones that hold a member is
// covered through `ActivityStandingService` (`activity-standing.service.spec.ts`),
// where the count and the list run over the same fixtures. This pins the
// mark itself, which both are built from.

const NOW = new Date('2026-11-12T20:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const at = (offsetMs: number) =>
  new Date(NOW.getTime() + offsetMs).toISOString();

const event = (start: number, end: number): Event =>
  ({
    id: 'event-1',
    start_time: at(start),
    end_time: at(end),
    check_in_opens_minutes: 10,
  }) as Event;

const CLOSED = event(-3 * HOUR, -2 * HOUR);
const OPEN = event(-HOUR, HOUR);
const AHEAD = event(24 * HOUR, 25 * HOUR);
const OFFICER = 'user-officer';

describe('requiredEventMark', () => {
  it.each(['PRESENT', 'LATE', 'EXCUSED'] as const)(
    'keeps %s whenever it was written, with who wrote it',
    (status) => {
      for (const when of [CLOSED, OPEN, AHEAD]) {
        expect(
          requiredEventMark(when, { status, marked_by: OFFICER }, NOW),
        ).toEqual({ status, marked_by: OFFICER });
      }
    },
  );

  it('is a miss once check-in has closed, with or without a row', () => {
    expect(requiredEventMark(CLOSED, undefined, NOW)).toEqual({
      status: 'ABSENT',
      marked_by: null,
    });
    expect(
      requiredEventMark(CLOSED, { status: 'ABSENT', marked_by: OFFICER }, NOW),
    ).toEqual({ status: 'ABSENT', marked_by: OFFICER });
  });

  it('is nothing yet while check-in is open or the event is ahead', () => {
    for (const when of [OPEN, AHEAD]) {
      expect(requiredEventMark(when, undefined, NOW)).toEqual({
        status: null,
        marked_by: null,
      });
      expect(
        requiredEventMark(when, { status: 'ABSENT', marked_by: OFFICER }, NOW),
      ).toEqual({ status: null, marked_by: null });
    }
  });

  it('is no miss while an excuse is pending, however long ago it closed', () => {
    expect(requiredEventMark(CLOSED, undefined, NOW, true)).toEqual({
      status: null,
      marked_by: null,
    });
    // A late excuse: the sweep already wrote its absent row.
    expect(
      requiredEventMark(
        CLOSED,
        { status: 'ABSENT', marked_by: null },
        NOW,
        true,
      ),
    ).toEqual({ status: null, marked_by: null });
  });

  it('keeps a settled mark over a pending excuse', () => {
    expect(
      requiredEventMark(
        CLOSED,
        { status: 'PRESENT', marked_by: null },
        NOW,
        true,
      ).status,
    ).toBe('PRESENT');
  });

  it('is nothing before the event ends, and a miss once the window has shut', () => {
    const ending = event(-2 * HOUR, 0);
    const closesAt = new Date(ending.end_time).getTime();
    const before = requiredEventMark(ending, undefined, new Date(closesAt - 1));
    expect(before.status).toBeNull();
    // Whatever grace the window gives past the end, a day later it has shut.
    expect(
      requiredEventMark(ending, undefined, new Date(closesAt + 24 * HOUR))
        .status,
    ).toBe('ABSENT');
  });

  it('never calls an event with unreadable times a miss', () => {
    const broken: Event = { ...CLOSED, start_time: 'not a date' };
    expect(requiredEventMark(broken, undefined, NOW).status).toBeNull();
  });
});

describe('tallyRequiredEvents', () => {
  it('counts held events, the attended among them, and excused apart', () => {
    expect(
      tallyRequiredEvents([
        { status: 'PRESENT' },
        { status: 'LATE' },
        { status: 'ABSENT' },
        { status: 'EXCUSED' },
        { status: null },
      ]),
    ).toEqual({ required: 3, attended: 2, excused: 1 });
  });

  it('is all zeros for no events', () => {
    expect(tallyRequiredEvents([])).toEqual({
      required: 0,
      attended: 0,
      excused: 0,
    });
  });
});
