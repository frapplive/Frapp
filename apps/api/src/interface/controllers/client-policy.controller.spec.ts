import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../bootstrap';
import { ClientPolicyModule } from '../../modules/client-policy/client-policy.module';
import {
  PRODUCTION_NATIVE_APP,
  STAGING_NATIVE_APP,
  STAGING_TESTFLIGHT_URL,
  STORE_LISTING_URLS,
} from '@repo/validation';
import { STAGING_APP_BUILD_REPOSITORY } from '#domain/repositories/staging-app-build.repository.interface';
import { servedNativeApp } from './client-policy.controller';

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
  // Frapp Staging's installable builds (#6487): 0.15.0+27 is the newest
  // runtime's, so 0.14.0+23 is stranded.
  const listInstallable = jest.fn().mockResolvedValue([
    {
      platform: 'ios',
      build: 27,
      version: '0.15.0',
      runtime: '0.15.0-0123456789ab',
      sha: 'a'.repeat(40),
      installable_at: '2026-12-02T00:00:00Z',
    },
  ]);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ClientPolicyModule],
    })
      .overrideProvider(STAGING_APP_BUILD_REPOSITORY)
      .useValue({ listInstallable })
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
    process.env.NODE_ENV = 'staging';
    const staging = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.14.0+23')
      .expect(200);
    expect(staging.body).toEqual({
      update_required: true,
      update_url: STAGING_TESTFLIGHT_URL,
    });

    listInstallable.mockClear();
    process.env.NODE_ENV = 'production';
    const production = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .set('X-Client-Version', 'ios/0.14.0+23')
      .expect(200);
    expect(production.body.update_required).toBe(false);
    expect(listInstallable).not.toHaveBeenCalled();
  });

  it('forbids shared caching, since the answer depends on a header', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/client-policy')
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ update_required: false, update_url: null });
  });
});

describe('servedNativeApp', () => {
  it('serves Frapp Staging from staging, and the store app everywhere else', () => {
    expect(servedNativeApp('staging')).toBe(STAGING_NATIVE_APP);
    expect(servedNativeApp('production')).toBe(PRODUCTION_NATIVE_APP);
    expect(servedNativeApp('local')).toBe(PRODUCTION_NATIVE_APP);
  });
});
