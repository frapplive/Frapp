import {
  CanActivate,
  Controller,
  Get,
  INestApplication,
  Injectable,
  Param,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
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
  async canActivate(): Promise<boolean> {
    await countedTrip('auth', () => wait(15));
    return true;
  }
}

@Controller('things')
class ThingsController {
  @Get(':thingId')
  @UseGuards(ReadingGuard)
  async one(@Param('thingId') thingId: string): Promise<{ id: string }> {
    await Promise.all([
      countedTrip('db', () => wait(20)),
      countedTrip('db', () => wait(20)),
    ]);
    return { id: thingId };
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
    // 20 ms reads are about 20 ms of database time, and the parts add up.
    const r = route as RouteMinute;
    expect(r.checksMs).toBeGreaterThanOrEqual(12);
    expect(r.dbMs).toBeGreaterThanOrEqual(15);
    expect(r.dbMs).toBeLessThan(40);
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

  it('records nothing while it is off', async () => {
    routeSpeed.stop();
    routes();
    await request(app.getHttpServer()).get('/v1/things/1');
    expect(routes().size).toBe(0);
    routeSpeed.start();
  });
});
