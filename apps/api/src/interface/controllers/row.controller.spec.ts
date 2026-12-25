import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Row } from '@repo/observability';
import request from 'supertest';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { listenForTests } from '#test/helpers/listen-app';
import { rowsIn } from '#test/helpers/written-rows';
import { ClientRowsService } from '../../application/services/client-rows.service';
import { configureApp } from '../../bootstrap';
import {
  pseudonymizeChapterId,
  pseudonymizeUserId,
} from '../../infrastructure/observability/pseudonyms';
import { setRecordingRules } from '../../infrastructure/observability/rows';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import type { RequestContext } from '../types/request-context.types';
import { RowController } from './row.controller';

const id = (n: number) =>
  `0c000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MINE = id(1);
const THEIRS = id(2);
const OFF = id(3);
const AUTH = id(4);
const VISIT = 'v0123456789abcdef';

/** Whoever `x-user` names, whose Auth id is always the same. */
class SignedIn implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestContext>();
    req.supabaseUser = { id: AUTH } as RequestContext['supabaseUser'];
    req.appUser = { id: String(req.headers['x-user'] ?? 'user-team') };
    return true;
  }
}

describe('POST /v1/rows', () => {
  let app: INestApplication;
  let rows: Row[];
  const now = () => new Date().toISOString();
  const row = (more: Record<string, unknown> = {}) => ({
    id: id(9),
    at: now(),
    kind: 'act',
    name: 'POST /v1/tasks',
    outcome: 'refused',
    code: 'task.closed',
    chapter: MINE,
    visit: VISIT,
    seq: 4,
    target: 2,
    screen: 'tasks/[id]',
    version: '1.2.0',
    update_id: '0a1b2c3d',
    request_id: `req_${id(8)}`,
    ...more,
  });
  const send = (
    sent: readonly unknown[],
    { sent_at = now(), account = AUTH, user = 'user-team' } = {},
  ) =>
    request(app.getHttpServer())
      .post('/v1/rows')
      .set('x-user', user)
      .set('x-client-version', 'ios/1.3.0+20')
      .send({ account, sent_at, rows: sent });

  beforeAll(async () => {
    process.env.ANALYTICS_HMAC_SALT = 'rows-route-salt';
    const moduleRef = await Test.createTestingModule({
      controllers: [RowController],
      providers: [
        ClientRowsService,
        {
          provide: MEMBER_REPOSITORY,
          useValue: {
            findByUser: () =>
              Promise.resolve([{ chapter_id: MINE }, { chapter_id: OFF }]),
          },
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useClass(SignedIn)
      .overrideInterceptor(AuthSyncInterceptor)
      .useValue({
        intercept: (_: unknown, next: { handle(): unknown }) => next.handle(),
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await listenForTests(app);
  });
  afterAll(async () => {
    setRecordingRules(undefined);
    delete process.env.ANALYTICS_HMAC_SALT;
    await app.close();
  });

  let answer: Error | undefined;
  beforeEach(() => {
    rows = [];
    answer = undefined;
    setRecordingRules({ off: new Set([OFF]), team: new Set(['user-team']) });
    jest.spyOn(process.stderr, 'write').mockReturnValue(true);
    jest.spyOn(process.stdout, 'write').mockImplementation(((
      chunk: string,
      done?: (error?: Error) => void,
    ) => {
      rows.push(...rowsIn(chunk));
      done?.(answer);
      return true;
    }) as typeof process.stdout.write);
  });
  afterEach(() => jest.restoreAllMocks());

  it('writes what an app recorded, as whoever is signed in and from the app that sent it', async () => {
    const sent = row({ facts: { away: true } });
    await send([
      { ...sent, person: 'someone-else', app: 'admin', platform: 'toaster' },
    ]).expect(204);
    expect(rows).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f]{32}$/) as string,
        at: expect.any(String) as string,
        kind: 'act',
        name: 'POST /v1/tasks',
        outcome: 'refused',
        code: 'task.closed',
        person: pseudonymizeUserId('user-team'),
        team: true,
        chapter: pseudonymizeChapterId(MINE),
        visit: VISIT,
        seq: 4,
        target: 2,
        screen: 'tasks/[id]',
        app: 'mobile',
        platform: 'ios',
        version: '1.2.0',
        update_id: '0a1b2c3d',
        request_id: `req_${id(8)}`,
        facts: '{"away":true}',
      },
    ]);
  });

  it('names nobody but the team, nor anything that ties one row to another', async () => {
    await send([row()], { user: 'user-1' }).expect(204);
    for (const key of [
      'person',
      'team',
      'visit',
      'seq',
      'target',
      'request_id',
    ]) {
      expect(rows[0]).not.toHaveProperty(key);
    }
    expect(rows[0]).toMatchObject({ screen: 'tasks/[id]', version: '1.2.0' });
  });

  it('drops only the rows it can’t keep', async () => {
    await send([
      row({ chapter: THEIRS }),
      row({ kind: 'request' }),
      row({ name: 'what Bob typed' }),
      'nonsense',
      null,
      [],
      row({ chapter: OFF }),
      row({ kind: 'screen', name: 'chat', chapter: MINE.toUpperCase() }),
      row({ kind: 'shown', name: 'error-card', chapter: undefined }),
      row({ kind: 'fact', name: 'contact-email', somethingNew: 1 }),
      row({ kind: 'check', name: 'real-names' }),
      row({ kind: 'check', name: 'a-check-of-their-own' }),
    ]).expect(204);
    expect(rows.map(({ name, chapter }) => [name, chapter])).toEqual([
      ['chat', pseudonymizeChapterId(MINE)],
      ['error-card', undefined],
      ['contact-email', pseudonymizeChapterId(MINE)],
      ['real-names', pseudonymizeChapterId(MINE)],
    ]);
    await send([]).expect(204);
    expect(rows).toHaveLength(4);
  });

  it('keeps a quiet feature to its chapter, its ending and the day it came, whoever sent it', async () => {
    const twoDaysAgo = new Date(Date.now() - 48 * 3_600_000).toISOString();
    await send([
      row({ name: 'POST /v1/chat/reports', at: twoDaysAgo }),
      row({ name: 'POST /v1/chat/reports' }),
      row({ screen: 'rush' }),
      row({ kind: 'shown', name: 'sheet-opened', facts: { sheet: 'Block' } }),
      row({ kind: 'check', name: 'real-names', screen: 'bid-vote' }),
      row({
        kind: 'fact',
        name: 'notification-opened',
        facts: { category: 'rush' },
      }),
      // Only the app saw the body that makes this one quiet.
      row({ name: 'PUT /v1/events/{id}', quiet: true }),
    ]).expect(204);
    expect(rows).toHaveLength(7);
    for (const quiet of rows) {
      expect(quiet.at).toBe(`${now().slice(0, 10)}T00:00:00.000Z`);
      expect(Object.keys(quiet).sort()).toEqual(
        ['at', 'chapter', 'code', 'id', 'kind', 'name', 'outcome'].sort(),
      );
    }
  });

  it.each([
    ['a clock an hour behind', -60, -61, -1],
    ['a clock a year ahead', 525_600, 525_590, -10],
    ['a post that was half a minute on its way', -0.5, -1.5, -1.5],
    ['a row from after it was sent', 0, 5, 0],
    ['a row older than a device keeps', 0, -60 * 24 * 9, 0],
  ])('puts the time right for %s', async (_what, clock, said, minutes) => {
    const at = (offset: number) =>
      new Date(Date.now() + offset * 60_000).toISOString();
    await send([row({ at: at(said) })], { sent_at: at(clock) }).expect(204);
    const off = Date.parse(rows[0].at) - (Date.now() + minutes * 60_000);
    expect(Math.abs(off)).toBeLessThan(5_000);
  });

  it('gives a row sent twice one id, and nobody else’s', async () => {
    await send([row()]).expect(204);
    await send([row()]).expect(204);
    await send([row()], { user: 'user-1' }).expect(204);
    const [first, again, theirs] = rows.map((each) => each.id);
    expect(again).toBe(first);
    expect(theirs).not.toBe(first);
    expect(first).not.toContain(id(9));
  });

  it('refuses another account’s rows, and a body that isn’t a batch', async () => {
    await send([row()], { account: id(5) }).expect(409);
    await send(Array.from({ length: 51 }, () => row())).expect(400);
    await send([row()], { sent_at: 'yesterday' }).expect(400);
    await request(app.getHttpServer()).post('/v1/rows').send({}).expect(400);
    expect(rows).toEqual([]);
  });

  it('asks for them again when they could not be written', async () => {
    answer = new Error('EPIPE');
    await send([row()]).expect(503);
    Object.defineProperty(process.stdout, 'writableLength', {
      value: 1_000_001,
      configurable: true,
    });
    await send([row()]).expect(503);
    Reflect.deleteProperty(process.stdout, 'writableLength');
    answer = undefined;
    // Who turned recording off isn't known yet.
    setRecordingRules(undefined);
    await send([row()]).expect(503);
  });
});
