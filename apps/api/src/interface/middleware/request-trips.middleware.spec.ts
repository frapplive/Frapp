import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  INestApplication,
  Injectable,
  Param,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { configureApp } from '../../bootstrap';
import { countedTrip } from '../../infrastructure/observability/request-trips';
import { routeSpeed } from '../../infrastructure/observability/route-speed/route-speed';
import type { RouteMinute } from '../../infrastructure/observability/route-speed/route-speed-recorder';
import { STAGING_APP_ORIGIN } from '../http/cors.options';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  enqueueSanitizedLog: jest.fn(),
  captureSentryErrorCorrelated: jest.fn(),
}));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stands in for a sign-in or permission guard that reads the database. */
@Injectable()
class ReadingGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await countedTrip('auth', () => wait(15));
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string> }>();
    return req.headers['x-refuse'] !== '1';
  }
}

/** How long each of the handler's own reads took, in the last request. */
const reads: number[] = [];
async function read(): Promise<void> {
  const started = performance.now();
  await wait(20);
  reads.push(performance.now() - started);
}

/** The held request: `begun` once its handler runs, which ends on `release`. */
const held = { begun: () => {}, release: () => {} };

@Controller('things')
class ThingsController {
  @Get(':thingId')
  @UseGuards(ReadingGuard)
  async one(@Param('thingId') thingId: string): Promise<{ id: string }> {
    reads.length = 0;
    await Promise.all([countedTrip('db', read), countedTrip('db', read)]);
    return { id: thingId };
  }

  @Get('slow/:thingId')
  async slow(): Promise<{ ok: true }> {
    await new Promise<void>((resolve) => {
      held.release = resolve;
      held.begun();
    });
    return { ok: true };
  }
}

describe('requestTripsMiddleware feeding the speed recorder (#7512)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController],
      providers: [ReadingGuard],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, 'staging');
    await app.init();
    routeSpeed.start();
  });

  afterAll(async () => {
    routeSpeed.stop();
    await app.close();
  });

  function routes(): Map<string, RouteMinute> {
    const minutes = routeSpeed.recorder.take(Date.now(), true);
    const out = new Map<string, RouteMinute>();
    for (const minute of minutes) {
      for (const route of minute.routes) out.set(route.route, route);
    }
    return out;
  }

  it('records a matched route by its template, with its time split', async () => {
    routes();
    await request(app.getHttpServer())
      .get('/v1/things/123e4567')
      .set('Origin', STAGING_APP_ORIGIN)
      .set('x-client-build', 'a0c8435')
      .set('x-client-hidden', '1')
      .expect(200);
    const recorded = routes();
    const route = recorded.get('GET /v1/things/:thingId');
    expect(route).toBeDefined();
    expect([...recorded.keys()].join()).not.toContain('123e4567');
    expect(route).toMatchObject({
      calls: [1, 0, 0, 0],
      dbCalls: 2,
      authCalls: 1,
    });
    // The guard's 15 ms read is in the checks, the handler's two parallel
    // reads count once between them, and the parts add up. A busy runner's
    // timers fire late, so the two are held to what they really took, never to
    // a number of milliseconds (#7944).
    const r = route as RouteMinute;
    expect(r.checksMs).toBeGreaterThanOrEqual(12);
    expect(r.dbMs).toBeGreaterThanOrEqual(15);
    expect(reads).toHaveLength(2);
    expect(r.dbMs).toBeLessThan(reads[0] + reads[1]);
    expect(Math.abs(r.checksMs + r.dbMs + r.codeMs - r.totalMs)).toBeLessThan(
      0.5,
    );
  });

  it('names the calling app, its build and a hidden tab', async () => {
    routeSpeed.recorder.take(Date.now(), true);
    await request(app.getHttpServer())
      .get('/v1/things/1')
      .set('Origin', STAGING_APP_ORIGIN)
      .set('x-client-build', 'a0c8435')
      .set('x-client-hidden', '1');
    await request(app.getHttpServer())
      .get('/v1/things/2')
      .set('x-client-version', 'ios/0.17.0+40');
    await request(app.getHttpServer())
      .get('/v1/things/3')
      .set('x-client-build', 'not a build');
    const callers = routeSpeed.recorder
      .take(Date.now(), true)
      .flatMap((minute) => minute.callers);
    expect(callers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          app: 'web',
          version: 'a0c8435',
          calls: 1,
          hidden: 1,
        }),
        expect.objectContaining({
          app: 'mobile',
          version: '0.17.0',
          calls: 1,
          hidden: 0,
        }),
        expect.objectContaining({ app: 'other', version: '', calls: 1 }),
      ]),
    );
  });

  it('counts CORS preflights and unmatched paths too, as Cloud Run does', async () => {
    routes();
    await request(app.getHttpServer())
      .options('/v1/things/1')
      .set('Origin', STAGING_APP_ORIGIN)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'x-client-build,x-client-hidden');
    await request(app.getHttpServer()).get('/v1/no-such-thing/42').expect(404);
    const recorded = routes();
    expect(recorded.get('OPTIONS (unmatched)')?.calls).toEqual([1, 0, 0, 0]);
    expect(recorded.get('GET (unmatched)')?.calls).toEqual([0, 0, 1, 0]);
  });

  it('keeps no version or hidden mark from a request a guard refused', async () => {
    routeSpeed.recorder.take(Date.now(), true);
    await request(app.getHttpServer())
      .get('/v1/things/1')
      .set('x-refuse', '1')
      .set('x-client-version', 'ios/9.9.9+1')
      .expect(403);
    const callers = routeSpeed.recorder
      .take(Date.now(), true)
      .flatMap((minute) => minute.callers);
    expect(callers).toEqual([
      expect.objectContaining({ app: 'mobile', version: '', hidden: 0 }),
    ]);
  });

  it('counts a request whose caller went away before the answer, as 499', async () => {
    routes();
    const server = app.getHttpServer() as http.Server;
    if (!server.listening) await new Promise<void>((r) => server.listen(0, r));
    const { port } = server.address() as AddressInfo;
    // Hang up only once the handler is running, and look until the server has
    // noticed: on a busy machine either can take longer than any fixed wait.
    const begun = new Promise<void>((resolve) => (held.begun = resolve));
    const req = http.get({ port, path: '/v1/things/slow/1' });
    req.on('error', () => undefined);
    await begun;
    req.destroy();
    let route: RouteMinute | undefined;
    for (let tries = 0; !route && tries < 200; tries += 1) {
      await wait(20);
      route = routes().get('GET /v1/things/slow/:thingId');
    }
    held.release();
    expect(route?.calls).toEqual([0, 0, 1, 0]);
  });

  it('records nothing while it is off', async () => {
    routeSpeed.stop();
    routes();
    await request(app.getHttpServer()).get('/v1/things/1');
    expect(routes().size).toBe(0);
    routeSpeed.start();
  });
});
