import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { listenForTests } from '#test/helpers/listen-app';
import { JoinRequestService } from '../../application/services/join-request.service';
import { configureApp } from '../../bootstrap';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { SchoolCouncilsController } from './council.controller';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  captureSentryErrorCorrelated: jest.fn(),
}));

const SCHOOL = '11111111-1111-4111-8111-111111111111';
const COUNCIL = '22222222-2222-4222-8222-222222222222';

/**
 * Over HTTP, as only a real request shows what no body at all becomes: what
 * an ask to join says of the Terms is kept as the person's own agreement.
 */
describe('POST /v1/schools/:schoolId/councils/:councilId/join-requests', () => {
  let app: INestApplication;
  const ask = jest.fn().mockResolvedValue(undefined);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SchoolCouncilsController],
      providers: [{ provide: JoinRequestService, useValue: { ask } }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const http = context.switchToHttp();
          http.getRequest<{ appUser?: unknown }>().appUser = { id: 'user-1' };
          return true;
        },
      })
      .overrideInterceptor(AuthSyncInterceptor)
      .useValue({
        intercept: (_: unknown, next: { handle(): unknown }) => next.handle(),
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await listenForTests(app);
  });
  beforeEach(() => ask.mockClear());
  afterAll(() => app.close());

  const post = () =>
    request(app.getHttpServer()).post(
      `/v1/schools/${SCHOOL}/councils/${COUNCIL}/join-requests`,
    );

  it('takes the page’s word that they agreed to the Terms', async () => {
    await post().send({ accept_terms_privacy: true }).expect(204);
    expect(ask).toHaveBeenCalledWith(SCHOOL, COUNCIL, 'user-1', true);
  });

  it.each([
    ['no body, as older apps send', undefined],
    ['a body that says nothing of them', {}],
  ])('claims no agreement from %s', async (_what, body) => {
    await post().send(body).expect(204);
    expect(ask).toHaveBeenCalledWith(SCHOOL, COUNCIL, 'user-1', false);
  });

  it.each([false, 'true', 'false'])(
    'refuses %p as an agreement',
    async (said) => {
      await post().send({ accept_terms_privacy: said }).expect(400);
      expect(ask).not.toHaveBeenCalled();
    },
  );
});
