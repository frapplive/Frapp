import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  MAX_BACKWORK_NAME_PAGES,
  MAX_BACKWORK_NAME_PAGE_CHARS,
  MAX_BACKWORK_SORT_FILES,
  MAX_BACKWORK_SORT_PATH,
  MAX_BACKWORK_SORT_TEXT,
} from '@repo/validation';
import request from 'supertest';
import { configureApp } from '../../bootstrap';
import { BackworkSortService } from '../../application/services/backwork-sort/backwork-sort.service';
import { AiEnabledGuard } from '../guards/ai-enabled.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { BackworkSortController } from './backwork-sort.controller';
import { listenForTests } from '#test/helpers/listen-app';

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  captureSentryErrorCorrelated: jest.fn(),
}));

/**
 * What one call may hold, through the app's real body parsers and validation:
 * the biggest request the apps can send has to fit the route's body limit, or
 * a full folder fails where a small one works. The guards have their own
 * specs.
 */
describe('BackworkSortController limits', () => {
  let app: INestApplication;
  const sort = jest.fn();
  const findNames = jest.fn();
  const jpeg = (length: number) => '/9j/'.padEnd(length, 'A');
  const page = (over: object = {}) => ({
    ref: 'p1',
    image: jpeg(40),
    width: 1100,
    height: 1500,
    ...over,
  });

  beforeAll(async () => {
    const pass = { canActivate: () => true };
    const moduleRef = await Test.createTestingModule({
      controllers: [BackworkSortController],
      providers: [
        { provide: BackworkSortService, useValue: { sort, findNames } },
      ],
    })
      .overrideGuard(AiEnabledGuard)
      .useValue(pass)
      .overrideGuard(SupabaseAuthGuard)
      .useValue(pass)
      .overrideGuard(ChapterGuard)
      .useValue(pass)
      .overrideGuard(PermissionsGuard)
      .useValue(pass)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await listenForTests(app);
  });
  afterAll(() => app.close());
  beforeEach(() => {
    sort.mockResolvedValue({ status: 'ok', files: [] });
    findNames.mockResolvedValue({ status: 'ok', pages: [] });
  });

  it('takes a full sort: every file with its longest path and words', async () => {
    const files = Array.from({ length: MAX_BACKWORK_SORT_FILES }, (_, i) => ({
      ref: String(i),
      path: 'p'.repeat(MAX_BACKWORK_SORT_PATH),
      text: '\u00e9'.repeat(MAX_BACKWORK_SORT_TEXT),
    }));
    await request(app.getHttpServer())
      .post('/v1/backwork/sort')
      .send({ files })
      .expect(200);
    await request(app.getHttpServer())
      .post('/v1/backwork/sort')
      .send({ files: [...files, files[0]] })
      .expect(400);
  });

  it('takes a full set of page pictures, and hands them on as JPEGs', async () => {
    const pages = Array.from({ length: MAX_BACKWORK_NAME_PAGES }, () =>
      page({ image: jpeg(MAX_BACKWORK_NAME_PAGE_CHARS) }),
    );
    await request(app.getHttpServer())
      .post('/v1/backwork/find-names')
      .send({ pages })
      .expect(200);
    const sent = findNames.mock.calls[0][0] as {
      pages: Array<{ image: { mediaType: string } }>;
    };
    expect(sent.pages[0].image.mediaType).toBe('image/jpeg');
  });

  it('refuses a picture that is not a JPEG', async () => {
    await request(app.getHttpServer())
      .post('/v1/backwork/find-names')
      .send({ pages: [page({ image: 'iVBORw0KGgo=' })] })
      .expect(400);
  });
});
