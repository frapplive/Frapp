import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NICKNAME_COPY } from '@repo/validation';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import {
  createTableAwareSupabaseMock,
  type SeededTables,
} from './helpers/supabase-mock.factory';

const PATH = '/v1/members/me/nickname';

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const ROLE = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const OTHER_USER = '44444444-4444-4444-8444-444444444444';
const MEMBER = '55555555-5555-4555-8555-555555555555';
const OTHER_MEMBER = '66666666-6666-4666-8666-666666666666';

function seed(nicknamesEnabled: boolean): SeededTables {
  const member = (id: string, userId: string) => ({
    id,
    user_id: userId,
    chapter_id: CHAPTER,
    role_ids: [ROLE],
    nickname: null,
  });
  return {
    users: [
      { id: USER, supabase_auth_id: 'auth-1', display_name: 'Jordan Reyes' },
      { id: OTHER_USER, supabase_auth_id: 'auth-2', display_name: 'Chris Lee' },
    ],
    members: [member(MEMBER, USER), member(OTHER_MEMBER, OTHER_USER)],
    roles: [{ id: ROLE, chapter_id: CHAPTER, permissions: ['members:view'] }],
    chapters: [
      {
        id: CHAPTER,
        name: 'Alpha',
        kind: 'chapter',
        subscription_status: 'active',
        past_due_since: null,
        enabled_modules: null,
        nicknames_enabled: nicknamesEnabled,
      },
    ],
  };
}

/**
 * `/v1/members/me/nickname` with the real guards (#8968). Every chapter read
 * as having nicknames off, because the handlers took the chapter from the
 * guard's membership, which carries none. The unit specs passed: they hand the
 * service a chapter id themselves. Only Supabase is a double here.
 */
describe('/v1/members/me/nickname behind the real guards (#8968)', () => {
  let app: INestApplication;
  let tables: SeededTables;

  async function boot(nicknamesEnabled: boolean) {
    tables = seed(nicknamesEnabled);
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider('SUPABASE_CLIENT')
      .useValue(
        createTableAwareSupabaseMock({
          authUser: { id: 'auth-1', email: 'jordan@example.com' },
          tables,
        }),
      )
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  }

  const asMember = (req: request.Test) =>
    req.set('authorization', 'Bearer token').set('x-chapter-id', CHAPTER);
  const read = () => asMember(request(app.getHttpServer()).get(PATH));
  const save = (nickname: string | null) =>
    asMember(request(app.getHttpServer()).patch(PATH).send({ nickname }));
  const saved = () => tables.members.find((row) => row.id === MEMBER)?.nickname;

  afterEach(async () => {
    await app.close();
  });

  it('offers a nickname, saves it and clears it while the chapter has them on', async () => {
    await boot(true);

    const before = await read().expect(200);
    expect(before.body).toEqual({ nickname: null, enabled: true });

    const set = await save('  Jordo ').expect(200);
    expect(set.body).toEqual({ nickname: 'Jordo', enabled: true });
    expect(saved()).toBe('Jordo');

    const after = await read().expect(200);
    expect(after.body).toEqual({ nickname: 'Jordo', enabled: true });

    await save(null).expect(200);
    expect(saved()).toBeNull();
  });

  it("refuses another member of the chapter's real name", async () => {
    await boot(true);

    const res = await save('Chris Lee').expect(400);
    expect(res.body.message).toBe(NICKNAME_COPY.taken);
    expect(saved()).toBeNull();
  });

  it('reads as off and refuses a save while the chapter has them off', async () => {
    await boot(false);

    const res = await read().expect(200);
    expect(res.body).toEqual({ nickname: null, enabled: false });

    const refused = await save('Jordo').expect(403);
    expect(refused.body.message).toBe(NICKNAME_COPY.off);
    expect(saved()).toBeNull();
  });
});
