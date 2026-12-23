import type { StandingStudy } from '../../../activity-standing.service';
import { studyLines } from './study-lines';

const study = (overrides: Partial<StandingStudy> = {}): StandingStudy => ({
  minutes: 90,
  week_start: '2026-12-20T05:00:00.000Z',
  goal_minutes: null,
  semester_minutes: 1245,
  owed: null,
  ...overrides,
});

const NOW = new Date('2026-12-22T17:00:00.000Z');

const text = (value: StandingStudy, zone = 'America/New_York', now = NOW) =>
  studyLines(value, { now, timeZone: zone }).join('\n');

describe('studyLines', () => {
  it('says what was done, and that nothing is owed', () => {
    expect(
      studyLines(study(), { now: NOW, timeZone: 'America/New_York' }),
    ).toEqual([
      'Your study time this week: 1 hour 30 minutes.',
      'Your study time this semester: 20 hours 45 minutes.',
      'You owe no study hours.',
    ]);
  });

  it('says what is left of weekly hours', () => {
    const words = text(
      study({
        goal_minutes: 180,
        owed: { kind: 'weekly', minutes: 180, due_on: null, done_minutes: 90 },
      }),
    );
    expect(words).toContain('You owe 3 hours of study every week.');
    expect(words).toContain('You need 1 hour 30 minutes more of study this');
    expect(words).not.toContain('owe no study hours');
  });

  it.each([180, 240])(
    'says weekly hours are done, never that less than none are left (%d of 180)',
    (done) => {
      const words = text(
        study({
          owed: {
            kind: 'weekly',
            minutes: 180,
            due_on: null,
            done_minutes: done,
          },
        }),
      );
      expect(words).toContain('You have done the study hours you owe this');
      expect(words).not.toContain('You need');
    },
  );

  it('names the day a one-time amount is due, the same day in every zone', () => {
    const owed = {
      kind: 'once',
      minutes: 600,
      due_on: '2027-01-31',
      done_minutes: 240,
    } as const;
    for (const zone of ['America/Los_Angeles', 'UTC', 'Pacific/Auckland']) {
      const words = text(study({ owed }), zone);
      expect(words).toContain(
        'You owe 10 hours of study by Sunday, January 31, 2027, and have done 4 hours of it.',
      );
      expect(words).toContain(
        'You need 6 hours more of study by Sunday, January 31, 2027.',
      );
      expect(words).not.toContain('every week');
    }
  });

  it('says a one-time amount is done', () => {
    const words = text(
      study({
        owed: {
          kind: 'once',
          minutes: 600,
          due_on: '2027-01-31',
          done_minutes: 600,
        },
      }),
    );
    expect(words).toContain('You have done the study hours you owe.');
    expect(words).not.toContain('You need');
  });

  it('says a one-time amount past its day as over, where the reader is', () => {
    const owed = {
      kind: 'once',
      minutes: 600,
      due_on: '2026-12-22',
      done_minutes: 240,
    } as const;
    // Still December 22 in New York, already December 23 in UTC.
    const lateEvening = new Date('2026-12-23T03:00:00.000Z');
    expect(text(study({ owed }), 'America/New_York', lateEvening)).toContain(
      'You need 6 hours more of study by Tuesday, December 22, 2026.',
    );
    const after = text(study({ owed }), 'UTC', lateEvening);
    expect(after).toContain(
      'You owed 10 hours of study by Tuesday, December 22, 2026, and did 4 hours of it.',
    );
    expect(after).not.toContain('You need');
    expect(after).not.toContain('You owe ');
  });
});
