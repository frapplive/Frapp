import {
  CallHandler,
  ExecutionContext,
  INestApplication,
  NestInterceptor,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Observable } from 'rxjs';
import request from 'supertest';
import { SCHOOL_REFUSAL } from '@repo/validation';
import { configureApp } from '../../bootstrap';
import { SchoolController } from './school.controller';
import {
  SchoolService,
  hashSchoolCodeIp,
} from '../../application/services/affiliation/school.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import type { RequestContext } from '../types/request-context.types';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { School } from '#domain/entities/school.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import { listenForTests } from '#test/helpers/listen-app';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  captureSentryErrorCorrelated: jest.fn(),
}));

const SCHOOL_ID = '9dbf89e9-f9eb-4705-8f12-4b24b5577b80';
const USER_ID = 'user-1';
const IPV6_ADDR_A = '2001:db8:abcd:1234::1';
const IPV6_ADDR_B = '2001:db8:abcd:1234::2';
const IPV6_OTHER_PREFIX = '2001:db8:abcd:5678::1';

class PassthroughInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle();
  }
}

describe('SchoolController POST /v1/schools/:schoolId/verification', () => {
  let app: INestApplication;
  let ipHashes: Array<string | null>;
  let countsByIpHash: Map<string, number>;

  beforeEach(async () => {
    ipHashes = [];
    countsByIpHash = new Map();

    const repo = {
      findById: jest.fn().mockResolvedValue({
        id: SCHOOL_ID,
        name: 'Rensselaer Polytechnic Institute',
        short_name: 'RPI',
        aliases: ['Rensselaer'],
        status: 'verified',
        directory_university: 'Rensselaer Polytechnic Institute',
        created_by: null,
        created_at: '2026-11-23T00:00:00Z',
        updated_at: '2026-11-23T00:00:00Z',
      }),
      findVerifiedDomains: jest
        .fn()
        .mockResolvedValue(new Map([[SCHOOL_ID, ['rpi.edu']]])),
      startVerification: jest
        .fn()
        .mockImplementation((input: { ipHash: string | null }) => {
          ipHashes.push(input.ipHash);
          const key = input.ipHash ?? 'none';
          const seen = countsByIpHash.get(key) ?? 0;
          if (seen >= 1) {
            return Promise.resolve({
              ok: false,
              reason: 'rate_limited',
              retry_after_seconds: 60,
            });
          }
          countsByIpHash.set(key, seen + 1);
          return Promise.resolve({
            ok: true,
            id: 'v-1',
            expires_at: '2026-11-23T00:10:00Z',
          });
        }),
      discardVerification: jest.fn().mockResolvedValue(undefined),
    } as unknown as ISchoolRepository;

    const email = {
      sendSchoolCodeEmail: jest.fn().mockResolvedValue(true),
      sendContactEmailCode: jest.fn().mockResolvedValue(true),
    } as unknown as IEmailProvider;

    // Starting a school email check links no chapter.
    const service = new SchoolService(
      repo,
      email,
      {} as IAffiliationRepository,
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [SchoolController],
      providers: [{ provide: SchoolService, useValue: service }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest<RequestContext>();
          req.appUser = { id: USER_ID };
          return true;
        },
      })
      .overrideInterceptor(AuthSyncInterceptor)
      .useClass(PassthroughInterceptor)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, 'production');
    await listenForTests(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('buckets rotated IPv6 addresses in the same /64 prefix together and returns 429', async () => {
    await request(app.getHttpServer())
      .post(`/v1/schools/${SCHOOL_ID}/verification`)
      .set('X-Forwarded-For', `${IPV6_ADDR_A}, 10.0.0.1`)
      .send({ email: 'student1@rpi.edu' })
      .expect(200);

    const second = await request(app.getHttpServer())
      .post(`/v1/schools/${SCHOOL_ID}/verification`)
      .set('X-Forwarded-For', `${IPV6_ADDR_B}, 10.0.0.1`)
      .send({ email: 'student2@rpi.edu' })
      .expect(429);

    expect(ipHashes).toHaveLength(2);
    expect(ipHashes[0]).toBe(hashSchoolCodeIp(IPV6_ADDR_A));
    expect(ipHashes[0]).toBe(ipHashes[1]);
    expect(second.body).toMatchObject({
      code: SCHOOL_REFUSAL.rateLimited,
    });

    await request(app.getHttpServer())
      .post(`/v1/schools/${SCHOOL_ID}/verification`)
      .set('X-Forwarded-For', `${IPV6_OTHER_PREFIX}, 10.0.0.1`)
      .send({ email: 'student3@rpi.edu' })
      .expect(200);

    expect(ipHashes[2]).not.toBe(ipHashes[0]);
  });
});
