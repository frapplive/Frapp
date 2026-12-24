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
import { isFrappStaging, servedNativeApp } from './client-policy.controller';
import { listenForTests } from '#test/helpers/listen-app';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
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

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ClientPolicyModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await listenForTests(app);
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

describe('isFrappStaging', () => {
  it('is Frapp Staging asking staging, and a binary that names no app', () => {
    expect(isFrappStaging(STAGING_NATIVE_APP, undefined)).toBe(true);
    expect(isFrappStaging(STAGING_NATIVE_APP, STAGING_NATIVE_APP.id)).toBe(
      true,
    );
    expect(isFrappStaging(STAGING_NATIVE_APP, PRODUCTION_NATIVE_APP.id)).toBe(
      false,
    );
    expect(isFrappStaging(STAGING_NATIVE_APP, ['a', 'b'])).toBe(false);
  });

  it('is never a caller of production', () => {
    expect(isFrappStaging(PRODUCTION_NATIVE_APP, undefined)).toBe(false);
    expect(isFrappStaging(PRODUCTION_NATIVE_APP, STAGING_NATIVE_APP.id)).toBe(
      false,
    );
  });
});

describe('servedNativeApp', () => {
  it('serves Frapp Staging from staging, and the store app everywhere else', () => {
    expect(servedNativeApp('staging')).toBe(STAGING_NATIVE_APP);
    expect(servedNativeApp('production')).toBe(PRODUCTION_NATIVE_APP);
    expect(servedNativeApp('local')).toBe(PRODUCTION_NATIVE_APP);
  });
});
