import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  INestApplication,
  Injectable,
  Logger,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerException } from '@nestjs/throttler';
import { trustedWord, UNRECORDED_ROUTES, type Row } from '@repo/observability';
import { IsString } from 'class-validator';
import type { Response } from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { NotFoundError } from '#domain/errors/domain-error';
import { controllerRoutes } from '#test/helpers/controller-routes';
import { listenForTests } from '#test/helpers/listen-app';
import { rowsIn } from '#test/helpers/written-rows';
import { configureApp } from '../../bootstrap';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { captureSentryErrorCorrelated } from '../../infrastructure/analytics/posthog-runtime';
import {
  record,
  recordEvent,
  setRecordingRules,
} from '../../infrastructure/observability/rows';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  ...jest.requireActual<object>(
    '../../infrastructure/analytics/posthog-runtime',
  ),
  captureSentryErrorCorrelated: jest.fn(),
}));

@Injectable()
class MemberGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string>;
      appUser?: { id: string };
      chapterId?: string;
    }>();
    req.appUser = { id: req.headers['x-user'] ?? 'user-1' };
    req.chapterId = req.headers['x-chapter-id'];
    if (req.headers['x-hurry']) throw new ThrottlerException('Slow down');
    if (req.headers['x-refuse']) {
      throw new ForbiddenException({ message: 'No', code: 'chapter.locked' });
    }
    return true;
  }
}

class ThingDto {
  @IsString()
  title: string;
}

class MarkDto {
  @IsString()
  status: string;
}

const held = { begun: () => {}, release: () => {} };

class ThingService {
  remove(): void {
    throw new NotFoundError('Thing not found');
  }
}

@UseGuards(MemberGuard)
@Controller('things')
class ThingsController {
  @Post()
  create(@Body() body: ThingDto): { title: string } {
    record('thing-created', { long: body.title.length > 5 });
    return body;
  }
  @Get('counted')
  counted(): string {
    record('things-counted', { count: 2 });
    return 'ok';
  }
  @Get('slow')
  async slow(): Promise<string> {
    await new Promise((resolve) => setTimeout(resolve, 1_010));
    return 'ok';
  }
  @Get(':thingId')
  one(@Param('thingId') id: string): string {
    if (id === 'broken') throw new Error('boom');
    return id;
  }
  @Delete(':thingId')
  remove(): void {
    new ThingService().remove();
  }
  @Post('held')
  async hold(): Promise<void> {
    await new Promise<void>((resolve) => {
      held.release = resolve;
      held.begun();
    });
  }
  @Post('stream')
  stream(@Res() response: Response): void {
    response.status(200).flushHeaders();
    reportCaughtFailure(new Logger('Stream'), {
      level: 'error',
      site: 'thing-stream',
      message: 'cut off',
      error: new Error('cut off'),
    });
    response.end();
  }
}

/** A quiet feature's routes, routes that also do quiet things, and routes that leave no row. */
@UseGuards(MemberGuard)
@Controller()
class OtherController {
  @Post('chat/reports')
  report(): void {
    record('noted', { reason: 'spam' });
  }
  @Delete('chat/blocks/:userId')
  unblock(): void {
    throw new Error('boom');
  }
  @Post('events/:eventId/attendance/by-hand')
  mark(@Body() body: MarkDto): void {
    record('push-delivery', { attempted: 1, status: trustedWord(body.status) });
  }
  @Post('invites/redeem')
  redeem(): void {
    record('welcomed', { sent: 1 });
    recordEvent('invite-redeemed', { userId: 'user-team' }, {});
    recordEvent('rush-candidate-joined', { userId: 'user-team' }, {});
  }
  @Post('waitlist')
  join(): void {
    record('joined', { again: false });
  }
  @Post('analytics/events')
  event(): void {}
}

describe('the request row', () => {
  let app: INestApplication;
  let rows: Row[];
  /** What else the API wrote: its log lines. */
  let logged: string;
  const things = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.ANALYTICS_HMAC_SALT = 'row-spec-salt';
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController, OtherController],
      providers: [MemberGuard],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await listenForTests(app);
  });
  afterAll(async () => {
    setRecordingRules(undefined);
    delete process.env.ANALYTICS_HMAC_SALT;
    await app.close();
  });
  beforeEach(() => {
    rows = [];
    logged = '';
    setRecordingRules({
      off: new Set(['chapter-off']),
      team: new Set(['user-team']),
    });
    jest.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      logged += String(chunk);
      return true;
    });
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk: string) => {
      const written = rowsIn(chunk);
      rows.push(...written);
      if (written.length === 0) logged += chunk;
      return true;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [
      'a write that worked, with what the feature added',
      () => things().post('/v1/things').send({ title: 'A long one' }),
      {
        name: 'POST /v1/things',
        outcome: 'ok',
        facts: '{"thing-created":{"long":true}}',
      },
    ],
    [
      'a guard refusal, with why',
      () => things().post('/v1/things').set('x-refuse', '1'),
      {
        outcome: 'refused',
        code: 'chapter.locked',
        facts: '{"security-event":{"kind":"authorization_denied"}}',
      },
    ],
    [
      'one too many in a minute',
      () => things().get('/v1/things/counted').set('x-hurry', '1'),
      {
        outcome: 'refused',
        code: 'MemberGuard.canActivate',
        facts: '{"security-event":{"kind":"rate_limit_rejected"}}',
      },
    ],
    [
      'a form the API refused',
      () => things().post('/v1/things').send({}),
      { outcome: 'refused', code: 'request.validation_failed' },
    ],
    [
      'a refusal with no code of its own',
      () => things().delete('/v1/things/abc'),
      {
        name: 'DELETE /v1/things/{thingId}',
        outcome: 'refused',
        code: 'ThingService.remove',
      },
    ],
    [
      'a failed read',
      () => things().get('/v1/things/broken'),
      {
        name: 'GET /v1/things/{thingId}',
        outcome: 'failed',
        sentry_id: expect.any(String) as string,
      },
    ],
    [
      'a slow read',
      () => things().get('/v1/things/slow'),
      {
        name: 'GET /v1/things/slow',
        outcome: 'ok',
        ms: expect.any(Number) as number,
      },
    ],
    [
      'a quick read with something to say',
      () => things().get('/v1/things/counted'),
      { outcome: 'ok', facts: '{"things-counted":{"count":2}}' },
    ],
    [
      'an answer cut off after its 200',
      () => things().post('/v1/things/stream'),
      { outcome: 'ok', code: 'thing-stream' },
    ],
  ])('leaves one row for %s', async (_what, send, expected) => {
    await send().set('x-chapter-id', 'chapter-1').set('x-user', 'user-team');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'request', ...expected });
    expect(rows[0].person).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].chapter).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toMatch(/user-team|chapter-1|A long one/);
  });

  it.each([
    [
      { 'x-client-version': 'ios/0.13.2+41' },
      { app: 'mobile', platform: 'ios', version: '0.13.2' },
    ],
    [
      { origin: 'https://app.frapp.live', 'x-client-build': 'a1b2c3d' },
      { app: 'web', version: 'a1b2c3d' },
    ],
  ])('says which app sent it (%j)', async (headers, expected) => {
    await things().post('/v1/things').set(headers).send({ title: 'x' });
    expect(rows).toMatchObject([expected]);
  });

  it('leaves one row when the caller hangs up, and none more when it ends', async () => {
    const begun = new Promise<void>((resolve) => (held.begun = resolve));
    const { port } = app.getHttpServer().address() as AddressInfo;
    const call = http.request({
      port,
      path: '/v1/things/held',
      method: 'POST',
    });
    call.on('error', () => {});
    call.end();
    await begun;
    call.destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    held.release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe('abandoned');
  });

  it('says which visit and which update it came from, when an app says so', async () => {
    const send = (visit: string, update: string) =>
      things()
        .post('/v1/things')
        .set('x-user', 'user-team')
        .set('x-client-visit', visit)
        .set('x-client-update', update)
        .send({ title: 'x' });
    await send('v0123456789abcdef', '0a1b2c3d');
    await send('my name is Bob', 'Bob');
    expect(rows.map(({ visit, update_id }) => [visit, update_id])).toEqual([
      ['v0123456789abcdef', '0a1b2c3d'],
      [undefined, undefined],
    ]);
  });

  it('leaves out only routes that exist', () => {
    // The probes are served outside `/v1` (`configureApp`).
    const paths = controllerRoutes().map(({ label }) =>
      `/v1/${label.split(' ')[1]}`.replace('/v1/health', '/health'),
    );
    expect(paths).toEqual(expect.arrayContaining([...UNRECORDED_ROUTES]));
  });

  it('leaves none for a quick read, an unknown path, a preflight, the waitlist, an event, or a chapter that turned it off', async () => {
    await things().get('/v1/things/abc');
    await things().post('/v1/wp-login.php');
    await things()
      .options('/v1/things')
      .set('origin', 'https://app.frapp.live')
      .set('access-control-request-method', 'POST');
    await things().post('/v1/waitlist');
    await things().post('/v1/analytics/events');
    await things()
      .post('/v1/things')
      .set('x-chapter-id', 'chapter-off')
      .send({ title: 'x' });
    expect(rows).toEqual([]);
  });

  it.each([
    [
      'a body over the limit',
      () =>
        things()
          .post('/v1/things')
          .send({ title: 'a'.repeat(200_000) }),
      413,
      'entity.too.large',
    ],
    [
      'a body that is not JSON',
      () =>
        things()
          .post('/v1/things')
          .set('content-type', 'application/json')
          .send('{"title": my name is Bob'),
      400,
      'entity.parse.failed',
    ],
  ])(
    'leaves a row for %s, naming no route',
    async (_what, send, status, code) => {
      await send().set('x-user', 'user-team').expect(status);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        name: 'POST (unread)',
        outcome: 'refused',
        code,
      });
      expect(rows[0]).not.toHaveProperty('person');
      expect(JSON.stringify(rows)).not.toMatch(/things|Bob/);
    },
  );

  it('leaves a row for an upload cut off on the way', async () => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const call = http.request({
      port,
      path: '/v1/things',
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '500' },
    });
    call.on('error', () => {});
    call.write('{"title": "half');
    await new Promise((resolve) => setTimeout(resolve, 50));
    call.destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: 'POST (unread)',
      outcome: 'abandoned',
      code: 'request.aborted',
    });
  });

  it('answers as ever when the recorder itself breaks', async () => {
    setRecordingRules({
      off: {
        has: () => {
          throw new Error('gone');
        },
      } as unknown as ReadonlySet<string>,
      team: new Set(),
    });
    await things().post('/v1/things').send({ title: 'x' }).expect(201);
    await things().delete('/v1/things/abc').expect(404);
    expect(rows).toEqual([]);
  });

  describe('of a quiet feature', () => {
    const QUIET_KEYS = ['at', 'chapter', 'id', 'kind', 'name', 'outcome'];
    const send = (call: request.Test) =>
      call.set('x-user', 'user-team').set('x-chapter-id', 'chapter-1');

    it('says nothing that leads to whoever used it', async () => {
      await send(things().post('/v1/chat/reports'));
      expect(rows).toHaveLength(1);
      expect(Object.keys(rows[0]).sort()).toEqual(QUIET_KEYS);
      expect(rows[0].at).toMatch(/T00:00:00\.000Z$/);
    });

    it('is known by its body on a route that does more', async () => {
      const mark = '/v1/events/event-1/attendance/by-hand';
      await send(things().post(mark)).send({ status: 'EXCUSED' });
      await send(things().post(mark)).send({ status: 'LATE' });
      const [excused, late] = rows;
      expect(Object.keys(excused).sort()).toEqual(QUIET_KEYS);
      expect(late.person).toBeDefined();
      expect(late.facts).toContain('push-delivery');
    });

    it('is known by the screen that asked, when the app says it was a quiet one', async () => {
      const refused = things().post('/v1/things').set('x-refuse', '1');
      await send(refused).set('x-client-visit', 'quiet');
      expect(rows).toHaveLength(1);
      expect(Object.keys(rows[0]).sort()).toEqual(
        [...QUIET_KEYS, 'code'].sort(),
      );
    });

    it('is not told by a request that shows who', async () => {
      await send(things().post('/v1/invites/redeem'));
      expect(rows.map(({ name }) => name)).toEqual([
        'invite-redeemed',
        'POST /v1/invites/redeem',
      ]);
      expect(rows[1].facts).toBe('{"welcomed":{"sent":1}}');
    });

    it('names nobody in the log when it is refused, or fails', async () => {
      const CODE = /[0-9a-f]{64}/g;
      await send(things().post('/v1/chat/reports')).set('x-refuse', '1');
      const fromQuiet = things().post('/v1/things').set('x-refuse', '1');
      await send(fromQuiet).set('x-client-visit', 'quiet');
      await send(things().delete('/v1/chat/blocks/user-2'));
      const chapter = rows[0].chapter;
      expect(logged).toContain('"path":"/v1/chat/reports"');
      expect(logged).toContain('"path":"/v1/things"');
      expect(logged).toContain('"path":"/v1/chat/blocks/:userId"');
      expect(new Set(logged.match(CODE))).toEqual(new Set([chapter]));
      expect(logged).not.toMatch(/originHash|user-2/);
      expect(captureSentryErrorCorrelated).toHaveBeenLastCalledWith(
        chapter,
        expect.objectContaining({ route: 'DELETE /v1/chat/blocks/:userId' }),
      );
    });
  });

  it('sends PostHog no mark of a failure where recording is off', async () => {
    jest.mocked(captureSentryErrorCorrelated).mockClear();
    const fail = () => things().get('/v1/things/broken');
    await fail().set('x-chapter-id', 'chapter-off').expect(500);
    expect(captureSentryErrorCorrelated).not.toHaveBeenCalled();
    await fail().set('x-chapter-id', 'chapter-1').expect(500);
    expect(captureSentryErrorCorrelated).toHaveBeenCalledTimes(1);
  });

  it('keeps a caller’s own words out of its ids', async () => {
    const response = await things()
      .post('/v1/things')
      .set('x-user', 'user-team')
      .set('x-request-id', 'my name is Bob')
      .send({ title: 'x' });
    expect(response.headers['x-request-id']).toMatch(/^req_[0-9a-f-]{36}$/);
    expect(rows[0].request_id).toBe(response.headers['x-request-id']);
    expect(JSON.stringify(rows)).not.toContain('Bob');
  });
});
