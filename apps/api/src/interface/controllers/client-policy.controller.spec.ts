import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../bootstrap';
import { ClientPolicyModule } from '../../modules/client-policy/client-policy.module';
import {
  PRODUCTION_NATIVE_APP,
  STAGING_NATIVE_APP,
  STORE_LISTING_URLS,
} from '@repo/validation';
import { STAGING_APP_BUILD_REPOSITORY } from '#domain/repositories/staging-app-build.repository.interface';
import {
  appliesStagingFloor,
  servedNativeApp,
} from './client-policy.controller';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  enqueueSanitizedLog: jest.fn(),
  captureSentryErrorCorrelated: jest.fn(),
}));

/**
 * Through the real module and `configureApp`, so the assertions cover what a
 * binary will actually depend on: the `/v1` path, no auth guard, the header
 * name, and the response keys.
 */
describe('GET /v1/client-policy', () => {
  let app: INestApplication;
  const saved = process.env.MOBILE_MIN_VERSION_IOS;
  const savedNodeEnv = process.env.NODE_ENV;
  const savedUpdateUrl = process.env.MOBILE_UPDATE_URL_IOS;
  // Staging's own TestFlight link, a staging setting rather than code.
  const STAGING_TESTFLIGHT_URL = 'https://testflight.apple.com/join/example';
  // Frapp Staging's installable builds (#6487): staging publishes for
  // 0.15.0+27's runtime, so 0.14.0+23 is stranded.
  const row = (build: number, version: string, runtime: string) => ({
    platform: 'ios',
    build,
    version,
    runtime,
    sha: 'a'.repeat(40),
    installable_at: '2026-12-02T00:00:00Z',
  });
  const listInstallable = jest
    .fn()
    .mockResolvedValue([
      row(27, '0.15.0', '0.15.0-0123456789ab'),
      row(23, '0.14.0', '0.14.0-113ba017a145'),
    ]);
  const currentRuntime = jest.fn().mockResolvedValue('0.15.0-0123456789ab');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ClientPolicyModule],
    })
      .overrideProvider(STAGING_APP_BUILD_REPOSITORY)
      .useValue({ listInstallable, currentRuntime })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.MOBILE_MIN_VERSION_IOS;
    else process.env.MOBILE_MIN_VERSION_IOS = saved;
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
    if (savedUpdateUrl === undefined) delete process.env.MOBILE_UPDATE_URL_IOS;
    else process.env.MOBILE_UPDATE_URL_IOS = savedUpdateUrl;
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers without a bearer token', async () => {
    delete process.env.MOBILE_MIN_VERSION_IOS;
    const res = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.9.0+12')
      .expect(200);
    expect(res.body).toEqual({
      update_required: false,
      update_url: STORE_LISTING_URLS.ios,
      moved: false,
    });
  });

  it('tells a build below the minimum to update, read at request time', async () => {
    process.env.MOBILE_MIN_VERSION_IOS = '0.9.1';
    const res = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.9.0+12')
      .expect(200);
    expect(res.body.update_required).toBe(true);
  });

  it('tells a stranded Frapp Staging build to update, on staging only', async () => {
    delete process.env.MOBILE_MIN_VERSION_IOS;
    process.env.MOBILE_UPDATE_URL_IOS = STAGING_TESTFLIGHT_URL;
    process.env.NODE_ENV = 'staging';
    const staging = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.14.0+23')
      .expect(200);
    expect(staging.body).toEqual({
      update_required: true,
      update_url: STAGING_TESTFLIGHT_URL,
      moved: false,
    });
    const named = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.14.0+23')
      .set('X-Client-App', STAGING_NATIVE_APP.id)
      .expect(200);
    expect(named.body.update_required).toBe(true);
  });

  // An `e2e` or `preview` build is the store app pointed at staging, on its
  // own build numbers.
  it('leaves another app talking to staging alone', async () => {
    delete process.env.MOBILE_MIN_VERSION_IOS;
    process.env.MOBILE_UPDATE_URL_IOS = STAGING_TESTFLIGHT_URL;
    process.env.NODE_ENV = 'staging';
    const res = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.14.0+23')
      .set('X-Client-App', PRODUCTION_NATIVE_APP.id)
      .expect(200);
    expect(res.body.update_required).toBe(false);
  });

  it('forbids shared caching, since the answer depends on a header', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      update_required: false,
      update_url: null,
      moved: false,
    });
  });

  describe('on a staging whose chapter moved to production', () => {
    const savedMoved = process.env.MOVED_TO_PRODUCTION;
    const savedSupabaseUrl = process.env.SUPABASE_URL;
    beforeEach(() => {
      delete process.env.MOBILE_MIN_VERSION_IOS;
      process.env.MOBILE_UPDATE_URL_IOS = STAGING_TESTFLIGHT_URL;
      process.env.NODE_ENV = 'staging';
      process.env.SUPABASE_URL = 'https://hnoyzpidbmizhbqaiity.supabase.co';
      process.env.MOVED_TO_PRODUCTION = 'true';
    });
    afterEach(() => {
      if (savedMoved === undefined) delete process.env.MOVED_TO_PRODUCTION;
      else process.env.MOVED_TO_PRODUCTION = savedMoved;
      if (savedSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = savedSupabaseUrl;
    });

    it('sends every Frapp Staging build to the store app, the newest included', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/client-policy')
        .set('X-Client-Version', 'ios/0.20.0+99')
        .set('X-Client-App', STAGING_NATIVE_APP.id)
        .expect(200);
      expect(res.body).toEqual({
        update_required: true,
        update_url: STORE_LISTING_URLS.ios,
        moved: true,
      });
      const android = await request(app.getHttpServer())
        .get('/v1/client-policy')
        .set('X-Client-Version', 'android/0.20.0+30')
        .expect(200);
      expect(android.body).toEqual({
        update_required: true,
        update_url: STORE_LISTING_URLS.android,
        moved: true,
      });
    });

    it('tells the web and desktop, which send no version, that it moved', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/client-policy')
        .expect(200);
      expect(res.body).toEqual({
        update_required: false,
        update_url: null,
        moved: true,
      });
    });

    it('leaves a store-identity test build talking to staging alone', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/client-policy')
        .set('X-Client-Version', 'ios/0.20.0+99')
        .set('X-Client-App', PRODUCTION_NATIVE_APP.id)
        .expect(200);
      expect(res.body.update_required).toBe(false);
      expect(res.body.moved).toBe(true);
    });
  });
});

describe('appliesStagingFloor (#6487)', () => {
  it('applies to Frapp Staging on staging, and to a binary that names no app', () => {
    expect(appliesStagingFloor(STAGING_NATIVE_APP, undefined)).toBe(true);
    expect(appliesStagingFloor(STAGING_NATIVE_APP, STAGING_NATIVE_APP.id)).toBe(
      true,
    );
    expect(
      appliesStagingFloor(STAGING_NATIVE_APP, PRODUCTION_NATIVE_APP.id),
    ).toBe(false);
    expect(appliesStagingFloor(STAGING_NATIVE_APP, ['a', 'b'])).toBe(false);
  });

  // Production keeps its hand-set minimum alone and reads no table.
  it('never applies to the store app', () => {
    expect(appliesStagingFloor(PRODUCTION_NATIVE_APP, undefined)).toBe(false);
    expect(
      appliesStagingFloor(PRODUCTION_NATIVE_APP, STAGING_NATIVE_APP.id),
    ).toBe(false);
  });
});

describe('servedNativeApp', () => {
  it('serves Frapp Staging from staging, and the store app everywhere else', () => {
    expect(servedNativeApp('staging')).toBe(STAGING_NATIVE_APP);
    expect(servedNativeApp('production')).toBe(PRODUCTION_NATIVE_APP);
    expect(servedNativeApp('local')).toBe(PRODUCTION_NATIVE_APP);
  });
});
