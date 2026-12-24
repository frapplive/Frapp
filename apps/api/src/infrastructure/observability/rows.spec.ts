import { Logger } from '@nestjs/common';
import { trustedWord, type Row } from '@repo/observability';
import { rowsIn } from '#test/helpers/written-rows';
import { pseudonymizeChapterId, pseudonymizeUserId } from './pseudonyms';
import * as report from './report-caught-failure';
import { currentTrips, runCountingTrips } from './request-trips';
import {
  allowedRow,
  record,
  recordEvent,
  setRecordingRules,
  writeRow,
  writeRows,
  type NewRow,
} from './rows';

const REQUEST: NewRow = {
  kind: 'request',
  name: 'POST /v1/things',
  outcome: 'ok',
  ms: 12,
  app: 'mobile',
  version: '1.2.0',
  visit: 'v1',
  seq: 1,
  target: 1,
  request_id: 'req_1',
  sentry_id: 'sentry-1',
  facts: { pushed: { sent: 3 } },
};
const REPORTED: NewRow = {
  kind: 'fact',
  name: 'message-reported',
  facts: { reason: 'spam' },
};
const MEMBER = { userId: 'user-1', chapterId: 'chapter-1' };
const DAY = /^\d{4}-\d\d-\d\dT00:00:00\.000Z$/;

let written: Row[];
const rows = () => written;

beforeEach(() => {
  process.env.ANALYTICS_HMAC_SALT = 'rows-spec-salt';
  setRecordingRules({
    off: new Set(['chapter-off', 'user-off']),
    team: new Set(['user-team']),
  });
  jest.useFakeTimers({ now: new Date('2026-12-24T19:03:07.123Z') });
  written = [];
  jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    written.push(...rowsIn(chunk));
    return true;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  setRecordingRules(undefined);
  delete process.env.ANALYTICS_HMAC_SALT;
});

/** Everything that leads to a person. */
const LEADS = [
  'person',
  'team',
  'visit',
  'seq',
  'target',
  'request_id',
  'sentry_id',
] as const;

describe('who a row may name', () => {
  it('says nothing that leads to a member, and keeps the time and the chapter', () => {
    const row = allowedRow(REQUEST, MEMBER)!;
    for (const key of LEADS) expect(row[key]).toBeUndefined();
    expect(row).toMatchObject({
      at: '2026-12-24T19:03:07.123Z',
      chapter: pseudonymizeChapterId('chapter-1'),
      facts: '{"pushed":{"sent":3}}',
    });
  });

  it.each([
    ['the team, with the switch off', 'user-team', false, true],
    ['the team, with the switch on', 'user-team', true, true],
    ['a member, with the switch on', 'user-1', true, false],
  ])('says everything about %s, by code', (_who, userId, switchedOn, team) => {
    const who = { userId, chapterId: 'chapter-1' };
    const row = allowedRow(REQUEST, who, switchedOn)!;
    expect(row).toMatchObject({
      person: pseudonymizeUserId(userId),
      team,
      request_id: 'req_1',
      sentry_id: 'sentry-1',
    });
    expect(JSON.stringify(row)).not.toContain(userId);
  });

  it.each([true, false])(
    'keeps a quiet feature to its chapter, its ending and its day, the team’s too (switch %s)',
    (switchedOn) => {
      const who = { userId: 'user-team', chapterId: 'chapter-1', quiet: true };
      const refused = {
        ...REQUEST,
        // An app's, from two days back: the day it came is the one it says.
        at: '2026-12-22T08:00:00.000Z',
        outcome: 'refused',
        code: 'no',
      } as const;
      expect(allowedRow(refused, who, switchedOn)).toEqual({
        id: expect.any(String) as string,
        at: '2026-12-24T00:00:00.000Z',
        kind: 'request',
        name: 'POST /v1/things',
        outcome: 'refused',
        code: 'no',
        chapter: pseudonymizeChapterId('chapter-1'),
      });
    },
  );

  it('keeps a quiet event to its day outside a request, and leaves it out beside another request’s row', () => {
    const row = allowedRow(REPORTED, MEMBER)!;
    expect(row.at).toMatch(DAY);
    expect(row.facts).toBeUndefined();
    expect(allowedRow(REPORTED, { ...MEMBER, quiet: true })?.at).toMatch(DAY);
    expect(allowedRow(REPORTED, { ...MEMBER, quiet: false })).toBeNull();
    const told = {
      ...REQUEST,
      kind: 'request',
      facts: { 'message-reported': { reason: 'spam' }, pushed: { sent: 3 } },
    } as const;
    expect(allowedRow(told, { ...MEMBER, quiet: false })?.facts).toBe(
      '{"pushed":{"sent":3}}',
    );
  });

  it('names nobody, chapter or person, until the rules have loaded', () => {
    setRecordingRules(undefined);
    const row = allowedRow(REQUEST, { ...MEMBER, userId: 'user-team' }, true)!;
    for (const key of [...LEADS, 'chapter'] as const) {
      expect(row[key]).toBeUndefined();
    }
  });
});

describe('a chapter that turned recording off', () => {
  it('leaves no row, nor do its people where no chapter is named', () => {
    writeRow(REQUEST, { userId: 'user-1', chapterId: 'chapter-off' });
    writeRow(REQUEST, { userId: 'user-off' });
    writeRow(REQUEST, { chapterId: 'chapter-off', quiet: true });
    expect(rows()).toEqual([]);
    writeRow(REQUEST, { userId: 'user-off', chapterId: 'chapter-1' });
    expect(rows()).toHaveLength(1);
  });

  it('is known by its id however a caller wrote it', () => {
    const id = '0c0000ab-0000-4000-8000-0000000000cd';
    setRecordingRules({ off: new Set([id]), team: new Set() });
    writeRow(REQUEST, { userId: 'user-1', chapterId: id.toUpperCase() });
    writeRow(REQUEST, { userId: id.toUpperCase() });
    expect(rows()).toEqual([]);
    setRecordingRules({ off: new Set(), team: new Set([id]) });
    writeRow(REQUEST, { userId: id.toUpperCase(), chapterId: 'chapter-1' });
    expect(rows()[0].person).toBe(pseudonymizeUserId(id));
  });
});

describe('writing', () => {
  it('keeps a prompt’s version, and no address', () => {
    record('ai-called', {
      prompt_version: trustedWord('minutes.draft@v3'),
      to: trustedWord('bob@v3.example'),
    });
    expect(rows()[0].facts).toBe('{"prompt_version":"minutes.draft@v3"}');
  });

  it('gives up a row when stdout is far behind', () => {
    Object.defineProperty(process.stdout, 'writableLength', {
      value: 1_000_001,
      configurable: true,
    });
    writeRow(REQUEST, MEMBER);
    Reflect.deleteProperty(process.stdout, 'writableLength');
    expect(process.stdout.write).not.toHaveBeenCalled();
  });

  it('throws nothing whatever breaks, and tells someone', () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const told = jest.spyOn(report, 'reportCaughtFailure');
    const broken = () => {
      throw new Error('gone');
    };
    jest.mocked(process.stdout.write).mockImplementation(broken);
    expect(() => writeRow(REQUEST, MEMBER)).not.toThrow();
    runCountingTrips(() => {
      Object.assign(currentTrips()!.row, { about: broken, written: true });
      expect(() => record('late', { ok: true })).not.toThrow();
      expect(() => recordEvent('late', MEMBER, {})).not.toThrow();
    });
    expect(told.mock.calls.map(([, { site }]) => site)).toEqual([
      'row-write',
      'row-write',
      'row-write',
    ]);
    told.mockImplementation(broken);
    expect(() => writeRow(REQUEST, MEMBER)).not.toThrow();
  });

  it('adds to the open row once a name, and makes its own row otherwise', () => {
    runCountingTrips(() => {
      const row = currentTrips()!.row;
      row.about = () => ({ userId: 'user-team', chapterId: 'chapter-1' });
      record('pushed', { sent: 3 });
      expect(row.facts).toEqual({ pushed: { sent: 3 } });
      record('pushed', { sent: 4 });
      row.written = true;
      record('late', { ok: true });
      row.about = () => ({ chapterId: 'chapter-off' });
      record('unwanted', { ok: true });
    });
    record('outside', {});
    expect(
      rows().map(({ kind, name, facts, person }) => [
        kind,
        name,
        facts,
        person !== undefined,
      ]),
    ).toEqual([
      ['fact', 'pushed', '{"sent":4}', true],
      ['fact', 'late', '{"ok":true}', true],
      ['fact', 'outside', undefined, false],
    ]);
  });

  it('writes a named event about whoever it names, quietly on a quiet route', () => {
    const event = {
      properties: { feature: 'tasks', count: 2 },
      app: 'web',
      appVersion: { version: '1.2.0' },
    };
    recordEvent('task-created', { userId: 'user-team' }, event);
    recordEvent('chapter-ready', { chapterId: 'chapter-1' }, {});
    runCountingTrips(() => {
      currentTrips()!.row.about = () => ({ quiet: true });
      recordEvent('nudge-seen', { userId: 'user-team' }, event);
    });
    const [task, activation, quiet] = rows();
    expect(task).toMatchObject({
      kind: 'fact',
      name: 'task-created',
      person: pseudonymizeUserId('user-team'),
      app: 'web',
      version: '1.2.0',
      facts: '{"feature":"tasks","count":2}',
    });
    expect(activation.chapter).toBe(pseudonymizeChapterId('chapter-1'));
    expect(activation).not.toHaveProperty('person');
    expect(quiet).not.toHaveProperty('person');
    expect(quiet.at).toMatch(DAY);
  });
});

describe('writing the rows an app sent', () => {
  const TEAM = { userId: 'user-team', chapterId: 'chapter-1' };
  /** What stdout does with a write. */
  let answer: (done: (error?: Error) => void) => void;
  let chunks: string[];
  beforeEach(() => {
    chunks = [];
    answer = (done) => done();
    jest.mocked(process.stdout.write).mockImplementation(((
      chunk: string,
      done: (error?: Error) => void,
    ) => {
      chunks.push(chunk);
      answer(done);
      return true;
    }) as typeof process.stdout.write);
  });
  const lines = () => chunks.join('').split('\n').filter(Boolean);

  it('puts each on a line of its own, so no line says which came from one person', async () => {
    const entries = Array.from({ length: 50 }, () => ({
      row: REQUEST,
      who: MEMBER,
    }));
    await expect(writeRows(entries)).resolves.toBe(true);
    expect(lines()).toHaveLength(50);
    for (const line of lines()) expect(rowsIn(line)).toHaveLength(1);
  });

  it('loses only the row that breaks', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const broken = Object.defineProperty({ ...REPORTED }, 'name', {
      get: () => {
        throw new Error('gone');
      },
    });
    const good = { kind: 'fact', name: 'noted' } as const;
    await expect(
      writeRows([broken, good].map((row) => ({ row, who: TEAM }))),
    ).resolves.toBe(true);
    expect(lines().flatMap(rowsIn)).toMatchObject([{ name: 'noted' }]);
  });

  it('says so when they did not go: stdout is behind, closed or gone, or who turned it off is unknown', async () => {
    const entries = [{ row: REQUEST, who: TEAM }];
    answer = (done) => done(new Error('EPIPE'));
    await expect(writeRows(entries)).resolves.toBe(false);
    answer = () => {
      throw new Error('gone');
    };
    await expect(writeRows(entries)).resolves.toBe(false);
    chunks = [];
    Object.defineProperty(process.stdout, 'writableLength', {
      value: 1_000_001,
      configurable: true,
    });
    await expect(writeRows(entries)).resolves.toBe(false);
    Reflect.deleteProperty(process.stdout, 'writableLength');
    setRecordingRules(undefined);
    await expect(writeRows(entries)).resolves.toBe(false);
    expect(chunks).toEqual([]);
  });
});

describe('what a fact may hold', () => {
  const ID = '0c000000-0000-4000-8000-000000000091';

  it('keeps numbers, yes or no, and short closed words, and drops the rest', () => {
    const properties = {
      count: 2,
      on: false,
      model: 'a-model.2:fast_1',
      sentence: 'my name is Bob',
      email: 'bob@example.com',
      id: ID,
      hidden_id: `t_${ID}`,
      bare_id: ID.replaceAll('-', ''),
      phone: '5125550100',
      long: 'a'.repeat(41),
      nothing: null,
      endless: Infinity,
      list: ['a'],
      'a key of words': 1,
      [ID]: 1,
    };
    recordEvent('search-completed', {}, { properties });
    expect(JSON.parse(rows()[0].facts!)).toEqual({
      count: 2,
      on: false,
      model: 'a-model.2:fast_1',
    });
  });

  it('writes no row under a name that is not such a word', () => {
    recordEvent(`opened-${ID}`, {}, {});
    recordEvent('a'.repeat(41), {}, {});
    record('what Bob typed', {});
    expect(rows()).toEqual([]);
  });

  it('keeps a code that names our own source, and no other', () => {
    const code = (value: string) =>
      allowedRow({ ...REQUEST, code: value }, MEMBER)?.code;
    const site = 'scheduled-sweep-candidate-read:task-series';
    expect(code(site)).toBe(site);
    expect(code('ThingService.remove')).toBe('ThingService.remove');
    expect(code('what Bob typed')).toBeUndefined();
    expect(code(`thing.${ID}`)).toBeUndefined();
  });

  it('refuses a plain string where it is written', () => {
    const typed: string = 'anything';
    const kind = 'poll' as 'poll' | 'vote';
    record('allowed', { kind, count: 1, on: true, word: 'closed' });
    record('allowed', { word: trustedWord(typed), missing: undefined });
    // @ts-expect-error a plain string could hold anything a member typed
    record('refused', { typed });
    // @ts-expect-error nor beside a value that is fine
    record('refused', { count: 1, typed: typed.trim() });
    // @ts-expect-error nor built into a longer one
    record('refused', { typed: `x-${typed}` as const });
    // @ts-expect-error nor as one choice of several
    record('refused', { typed: kind as 'poll' | `x-${string}` });
    // @ts-expect-error nor in the name
    record(`refused-${typed}` as const, {});
    // @ts-expect-error nor may it hold an object
    record('refused', { nested: { count: 1 } });
    expect.assertions(0);
  });
});
