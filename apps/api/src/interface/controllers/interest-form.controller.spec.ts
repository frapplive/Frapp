import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { INTEREST_FORM_REFUSAL } from '@repo/validation';
import { configureApp } from '../../bootstrap';
import { PublicInterestFormController } from './interest-form.controller';
import {
  InterestFormService,
  hashInterestFormIp,
} from '../../application/services/interest-form.service';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { Chapter } from '#domain/entities/chapter.entity';
import type { ChapterInterestForm } from '#domain/entities/interest-form.entity';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IInterestFormRepository } from '#domain/repositories/interest-form.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { NotificationService } from '../../application/services/notification.service';
import type { RbacService } from '../../application/services/rbac.service';
import type { RushSignupsCardService } from '../../application/services/rush-signups-card.service';
import { listenForTests } from '#test/helpers/listen-app';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  captureSentryErrorCorrelated: jest.fn(),
}));

const SLUG = 'demo123456';
const CHAPTER_ID = '11111111-1111-4111-8111-111111111111';
const IPV6_ADDR_A = '2001:db8:abcd:1234::1';
const IPV6_ADDR_B = '2001:db8:abcd:1234::2';
const IPV6_OTHER_PREFIX = '2001:db8:abcd:5678::1';

describe('PublicInterestFormController POST /v1/interest-forms/:slug/code', () => {
  let app: INestApplication;
  let ipHashes: Array<string | null>;
  let countsByIpHash: Map<string, number>;

  beforeEach(async () => {
    ipHashes = [];
    countsByIpHash = new Map();

    const forms = {
      findBySlug: jest.fn().mockResolvedValue({
        id: 'form-1',
        chapter_id: CHAPTER_ID,
        slug: SLUG,
        is_open: true,
        blurb: null,
        questions: [],
        ask_referrer: false,
        replaced_at: null,
        created_by: 'user-1',
        created_at: '2026-11-24T00:00:00.000Z',
        updated_at: '2026-11-24T00:00:00.000Z',
      }),
      startCode: jest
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
            id: 'ver-1',
            expires_at: '2026-11-24T00:10:00.000Z',
          });
        }),
      discardCode: jest.fn().mockResolvedValue(undefined),
    } as unknown as IInterestFormRepository;

    const chapters = {
      findById: jest.fn().mockResolvedValue({
        id: CHAPTER_ID,
        name: 'Phi Gamma Delta',
        university: 'RPI',
        kind: 'chapter',
        org_archetype: 'ifc',
        enabled_modules: { rush: true },
        accent_color: '#3366ff',
        branding: {},
      }),
    } as unknown as IChapterRepository;

    const email = {
      sendInterestFormCodeEmail: jest.fn().mockResolvedValue(true),
    } as unknown as IEmailProvider;

    const service = new InterestFormService(
      forms,
      chapters,
      {} as IUserRepository,
      email,
      {} as RbacService,
      {} as NotificationService,
      { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService,
      {} as RushSignupsCardService,
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [PublicInterestFormController],
      providers: [{ provide: InterestFormService, useValue: service }],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app, 'production');
    await listenForTests(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('buckets rotated IPv6 addresses in the same /64 prefix together and returns 429', async () => {
    await request(app.getHttpServer())
      .post(`/v1/interest-forms/${SLUG}/code`)
      .set('X-Forwarded-For', `${IPV6_ADDR_A}, 10.0.0.1`)
      .send({ email: 'student1@rpi.edu' })
      .expect(200);

    const second = await request(app.getHttpServer())
      .post(`/v1/interest-forms/${SLUG}/code`)
      .set('X-Forwarded-For', `${IPV6_ADDR_B}, 10.0.0.1`)
      .send({ email: 'student2@rpi.edu' })
      .expect(429);

    expect(ipHashes).toHaveLength(2);
    expect(ipHashes[0]).toBe(hashInterestFormIp(IPV6_ADDR_A));
    expect(ipHashes[0]).toBe(ipHashes[1]);
    expect(second.body).toMatchObject({
      code: INTEREST_FORM_REFUSAL.rateLimited,
    });

    await request(app.getHttpServer())
      .post(`/v1/interest-forms/${SLUG}/code`)
      .set('X-Forwarded-For', `${IPV6_OTHER_PREFIX}, 10.0.0.1`)
      .send({ email: 'student3@rpi.edu' })
      .expect(200);

    expect(ipHashes[2]).not.toBe(ipHashes[0]);
  });
});
