// Marking prospects by hand, and by joining (#8823), against a real Postgres.
//
// The unit specs run the marks on a fake repository. This sends the real
// requests at a real stack and reads the rows back: each mark and its undo,
// the compare-and-set two people meet, the stages a mark moves, and the invite
// that carries its prospect from the send to the join.
//
// Run: `npm run test:integration -w apps/api -- rush-marks` (needs a local
// Supabase stack; skips cleanly without one).

// The app validates these at import. Nothing here reaches Stripe.
process.env.STRIPE_SECRET_KEY ||= 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET ||= 'whsec_test_dummy';
process.env.STRIPE_PRICE_ID ||= 'price_test_dummy';

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import { EMAIL_PROVIDER } from '../../src/domain/adapters/email.interface';
import type { SendInviteEmailParams } from '../../src/domain/adapters/email.interface';
import { RUSH_MARK_REPOSITORY } from '../../src/domain/repositories/rush-mark.repository.interface';
import type { IRushMarkRepository } from '../../src/domain/repositories/rush-mark.repository.interface';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import {
  closeApp,
  createServiceRoleClient,
  describeIntegration,
  type Person,
  seedRows,
  signUp,
} from './stack';

describeIntegration('Marking prospects against live Postgres', () => {
  let app: INestApplication;
  let supabase: FrappSupabaseClient;
  let chair: Person;
  let recruiter: Person;
  let member: Person;
  let inviter: Person;
  const joiners: Person[] = [];

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const schoolId = randomUUID();
  const everyone = randomUUID();
  const recruiting = randomUUID();
  const inviting = randomUUID();
  const president = randomUUID();

  const emails: SendInviteEmailParams[] = [];

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    [chair, recruiter, member, inviter] = await Promise.all([
      signUp(supabase, 'Chair'),
      signUp(supabase, 'Recruiter'),
      signUp(supabase, 'Member'),
      signUp(supabase, 'Inviter'),
    ]);
    const seed = (table: string, rows: object[]) =>
      seedRows(supabase, table, rows);
    await seed(
      'chapters',
      [chapterId, otherChapterId].map((id) => ({
        id,
        name: `marks-${id.slice(0, 8)}`,
        university: 'Integration Test University',
        subscription_status: 'active',
        enabled_modules: { chat: true, members: true, rush: true },
      })),
    );
    await seed('roles', [
      {
        id: everyone,
        chapter_id: chapterId,
        name: 'Everyone',
        system_key: 'EVERYONE',
        is_system: true,
        permissions: ['members:view'],
      },
      {
        id: recruiting,
        chapter_id: chapterId,
        name: 'Recruiting',
        permissions: ['members:view', 'members:invite', 'rush:bid'],
      },
      {
        id: inviting,
        chapter_id: chapterId,
        name: 'Inviting',
        permissions: ['members:view', 'members:invite'],
      },
      {
        id: president,
        chapter_id: chapterId,
        name: 'President',
        permissions: ['*'],
      },
    ]);
    await seed('members', [
      { user_id: chair.id, chapter_id: chapterId, role_ids: [president] },
      { user_id: recruiter.id, chapter_id: chapterId, role_ids: [recruiting] },
      { user_id: member.id, chapter_id: chapterId, role_ids: [everyone] },
      { user_id: inviter.id, chapter_id: chapterId, role_ids: [inviting] },
    ]);
    await seed('schools', [
      { id: schoolId, name: 'Marks State', short_name: 'Marks' },
    ]);

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({
        sendInviteEmail: (params: SendInviteEmailParams) => {
          emails.push(params);
          return Promise.resolve(true);
        },
      })
      .compile();
    app = module.createNestApplication({ rawBody: true, logger: false });
    configureApp(app);
    await app.init();
  }, 60_000);

  afterAll(async () => {
    await closeApp(app);
    if (!supabase) return;
    await supabase
      .from('chapters')
      .delete()
      .in('id', [chapterId, otherChapterId]);
    await supabase
      .from('schools' as never)
      .delete()
      .eq('id', schoolId);
    for (const person of [chair, recruiter, member, inviter, ...joiners]) {
      if (!person) continue;
      await supabase.from('users').delete().eq('id', person.id);
      await supabase.auth.admin.deleteUser(person.authId);
    }
  });

  const send = async (
    person: Person,
    method: 'post' | 'delete',
    path: string,
    body: object = {},
  ) => {
    const response = await request(app.getHttpServer())
      [method](`/v1/${path}`)
      .set('Authorization', `Bearer ${person.token}`)
      .set('x-chapter-id', chapterId)
      .send(body);
    return {
      status: response.status,
      body: response.body as Record<string, unknown>,
    };
  };
  const mark = (
    person: Person,
    method: 'post' | 'delete',
    id: string,
    path: string,
  ) => send(person, method, `rush/candidates/${id}/${path}`);

  /** A prospect with no bid, unless `extra` says otherwise. */
  const prospect = async (extra: object = {}): Promise<string> => {
    const id = randomUUID();
    await seedRows(supabase, 'rush_candidates', [
      {
        id,
        chapter_id: chapterId,
        display_name: `Prospect ${id.slice(0, 8)}`,
        created_by: chair.id,
        stage: 'met',
        ...extra,
      },
    ]);
    return id;
  };
  const row = async (id: string): Promise<Record<string, unknown>> => {
    const { data, error } = await supabase
      .from('rush_candidates')
      .select('*')
      .eq('id', id)
      .single();
    if (error) throw new Error(error.message);
    return data;
  };
  /** Invites `id` from their prospect and answers the token the email held. */
  const invite = async (id: string): Promise<string> => {
    const to = `invited-${id}@example.test`;
    const sent = await send(chair, 'post', 'invites/email', {
      emails: [to],
      rush_candidate_id: id,
    });
    expect(sent.status).toBe(201);
    const email = emails.find((one) => one.to === to);
    return new URL(email!.joinUrl).searchParams.get('token')!;
  };
  const join = async (token: string) => {
    const joiner = await signUp(supabase, 'Joiner');
    joiners.push(joiner);
    const joined = await send(joiner, 'post', 'invites/redeem', {
      token,
      accept_terms_privacy: true,
    });
    return { joiner, ...joined };
  };

  it('marks a bid given, and undoes it', async () => {
    const id = await prospect();
    const given = await mark(recruiter, 'post', id, 'bid');
    expect(given.status).toBe(201);
    expect(await row(id)).toMatchObject({
      bid_state: 'extended',
      bid_status: 'extended',
      bid_extended_at: expect.any(String) as string,
      bid_extended_by: recruiter.id,
      bid_expires_at: null,
      stage: 'met',
    });

    const again = await mark(chair, 'post', id, 'bid');
    expect(again.status).toBe(201);
    expect((await row(id)).bid_extended_by).toBe(recruiter.id);

    const undone = await mark(recruiter, 'delete', id, 'bid');
    expect(undone.status).toBe(200);
    expect(undone.body).toMatchObject({ bid_state: 'none' });
    expect(await row(id)).toMatchObject({
      bid_state: 'none',
      bid_status: 'none',
      bid_extended_at: null,
      bid_extended_by: null,
    });
    expect((await mark(recruiter, 'delete', id, 'bid')).status).toBe(200);
  });

  it('closes a prospect who said no, and a bid given brings them back', async () => {
    const id = await prospect({
      follow_up_on: '2026-12-30',
      follow_up_note: 'Dinner',
      follow_up_user_id: chair.id,
    });
    expect((await mark(recruiter, 'post', id, 'bid/decline')).body).toEqual(
      expect.objectContaining({ message: "They haven't been given a bid." }),
    );
    await mark(recruiter, 'post', id, 'bid');
    const saidNo = await mark(recruiter, 'post', id, 'bid/decline');
    expect(saidNo.status).toBe(200);
    expect(saidNo.body).toMatchObject({
      bid_state: 'declined',
      bid_answered_via: 'member',
      bid_answered_by_name: 'Recruiter',
    });
    expect(await row(id)).toMatchObject({
      bid_state: 'declined',
      stage: 'closed',
      closed_reason: 'not_interested',
      follow_up_on: null,
      follow_up_note: null,
      follow_up_user_id: null,
      bid_extended_at: expect.any(String) as string,
    });
    expect((await mark(recruiter, 'delete', id, 'bid')).status).toBe(409);

    // Undone, they have the bid they had, given by who gave it.
    const { bid_extended_at: day } = await row(id);
    const undone = await mark(recruiter, 'delete', id, 'bid/decline');
    expect(undone.status).toBe(200);
    expect(await row(id)).toMatchObject({
      bid_state: 'extended',
      bid_extended_at: day,
      bid_extended_by: recruiter.id,
      closed_reason: null,
      bid_answered_at: null,
    });

    await mark(recruiter, 'post', id, 'bid/decline');
    expect((await mark(chair, 'post', id, 'bid')).status).toBe(201);
    const back = await row(id);
    expect(back).toMatchObject({
      bid_state: 'extended',
      bid_extended_by: chair.id,
      closed_reason: null,
      bid_answered_at: null,
      bid_answered_by: null,
      bid_answered_via: null,
    });
    const { data: stage } = await supabase
      .from('rush_stages' as never)
      .select('category')
      .eq('chapter_id', chapterId)
      .eq('key', back.stage as string)
      .single();
    expect(stage).toEqual({ category: 'bid_ready' });
  });

  it('marks someone joined with no bid, and undoes it to no bid', async () => {
    const id = await prospect();
    const joined = await mark(recruiter, 'post', id, 'joined');
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({
      bid_state: 'accepted',
      bid_extended_at: null,
      bid_answered_via: 'member',
    });
    expect((await mark(recruiter, 'post', id, 'bid')).status).toBe(409);

    const undone = await mark(recruiter, 'delete', id, 'joined');
    expect(undone.status).toBe(200);
    expect(await row(id)).toMatchObject({
      bid_state: 'none',
      bid_status: 'none',
      bid_extended_at: null,
      bid_answered_at: null,
      bid_answered_by: null,
      bid_answered_via: null,
    });
  });

  it('undoes a join after a bid back to the bid, with its day', async () => {
    const id = await prospect();
    await mark(recruiter, 'post', id, 'bid');
    const given = await row(id);
    await mark(chair, 'post', id, 'joined');
    expect(await row(id)).toMatchObject({
      bid_state: 'accepted',
      bid_extended_at: given.bid_extended_at,
    });
    await mark(chair, 'delete', id, 'joined');
    expect(await row(id)).toMatchObject({
      bid_state: 'extended',
      bid_status: 'extended',
      bid_extended_at: given.bid_extended_at,
      bid_extended_by: recruiter.id,
      bid_answered_at: null,
    });
  });

  it('gives two people marking the same thing at once one mark', async () => {
    const id = await prospect();
    const both = await Promise.all([
      mark(chair, 'post', id, 'joined'),
      mark(recruiter, 'post', id, 'joined'),
    ]);
    expect(both.map((one) => one.status)).toEqual([200, 200]);
    expect(both[0].body).toEqual(both[1].body);
    const { bid_answered_by: by } = await row(id);
    expect([chair.id, recruiter.id]).toContain(by);
  });

  it('writes one of two different marks decided from the same state', async () => {
    const id = await prospect({
      bid_state: 'extended',
      bid_status: 'extended',
      bid_extended_at: '2026-12-20T00:00:00Z',
      bid_extended_by: chair.id,
    });
    const repo = app.get<IRushMarkRepository>(RUSH_MARK_REPOSITORY, {
      strict: false,
    });
    const written = await Promise.all([
      repo.mark(id, chapterId, 'extended', { bid_state: 'none' }),
      repo.mark(id, chapterId, 'extended', { bid_state: 'accepted' }),
    ]);
    const won = written.filter((one) => one !== null);
    expect(won).toHaveLength(1);
    expect((await row(id)).bid_state).toBe(won[0].bid_state);

    // Another chapter's id writes nothing.
    expect(
      await repo.mark(id, otherChapterId, won[0].bid_state, {
        bid_state: 'extended',
      }),
    ).toBeNull();
  });

  it('marks the prospect joined when the invite sent from them is used', async () => {
    const id = await prospect();
    const { joiner, status, body } = await join(await invite(id));
    expect(status).toBe(201);
    expect(body).toMatchObject({ chapterId, prospectJoined: true });
    expect(await row(id)).toMatchObject({
      bid_state: 'accepted',
      bid_status: 'extended',
      bid_answered_via: 'pnm',
      bid_answered_by: null,
      user_id: joiner.id,
    });
    // Their own record is not theirs to mark, whatever their role.
    await supabase
      .from('members')
      .update({ role_ids: [recruiting] })
      .eq('user_id', joiner.id);
    expect(await mark(joiner, 'delete', id, 'joined')).toMatchObject({
      status: 403,
      body: { message: "You can't mark your own bid." },
    });
  });

  it('marks the prospect joined when a link made from them is used, once', async () => {
    const id = await prospect();
    const made = await send(chair, 'post', 'invites', {
      role: 'Everyone',
      rush_candidate_id: id,
    });
    expect(made.status).toBe(201);
    const token = made.body.token as string;
    const { joiner, status, body } = await join(token);
    expect(status).toBe(201);
    expect(body).toMatchObject({ prospectJoined: true });
    expect(await row(id)).toMatchObject({
      bid_state: 'accepted',
      bid_answered_via: 'pnm',
      user_id: joiner.id,
    });
    expect((await join(token)).status).not.toBe(201);
  });

  it('keeps who marked them when they join after a mark by hand', async () => {
    const id = await prospect();
    const token = await invite(id);
    await mark(recruiter, 'post', id, 'joined');
    const marked = await row(id);
    const { joiner, body } = await join(token);
    expect(body).toMatchObject({ prospectJoined: false });
    expect(await row(id)).toEqual({ ...marked, user_id: joiner.id });
  });

  it('lets someone join whose prospect was deleted', async () => {
    const id = await prospect();
    const token = await invite(id);
    const gone = await supabase.from('rush_candidates').delete().eq('id', id);
    expect(gone.error).toBeNull();
    const { joiner, status, body } = await join(token);
    expect(status).toBe(201);
    expect(body).toMatchObject({ chapterId, prospectJoined: false });
    const { data } = await supabase
      .from('members')
      .select('id')
      .eq('user_id', joiner.id)
      .eq('chapter_id', chapterId);
    expect(data).toHaveLength(1);
  });

  describe('an invite sent from a prospect', () => {
    // One person's invites are throttled by the minute, so two people send.
    const inviteFrom = (
      id: string,
      to: string[] = ['one@example.test'],
      person = recruiter,
    ) =>
      send(person, 'post', 'invites/email', {
        emails: to,
        rush_candidate_id: id,
      });
    const invitesFor = async (id: string) => {
      const { data, error } = await supabase
        .from('invites')
        .select('id')
        .eq('rush_candidate_id', id);
      if (error) throw new Error(error.message);
      return data.length;
    };

    const close = (id: string, reason: 'withdrew' | null) =>
      supabase
        .from('rush_candidates')
        .update({ stage: reason ? 'closed' : 'met', closed_reason: reason })
        .eq('id', id);

    it('is refused for someone who withdrew, reopened by a member or not', async () => {
      const id = await prospect();
      for (const reason of ['withdrew', null] as const) {
        expect((await close(id, reason)).error).toBeNull();
        expect(await inviteFrom(id)).toMatchObject({
          status: 409,
          body: { message: 'They asked not to be contacted.' },
        });
        expect(
          await send(recruiter, 'post', 'invites', {
            role: 'Everyone',
            rush_candidate_id: id,
          }),
        ).toMatchObject({ status: 409 });
      }
      expect(await invitesFor(id)).toBe(0);
    });

    it('is refused once they withdraw from the form, until they sign up again', async () => {
      const pnmId = randomUUID();
      await seedRows(supabase, 'pnms', [
        {
          id: pnmId,
          school_id: schoolId,
          school_email: `${pnmId}@example.test`,
          first_name: 'Sam',
          last_name: 'Lee',
          created_via: 'interest_form',
        },
      ]);
      await seedRows(supabase, 'pnm_interests', [
        {
          pnm_id: pnmId,
          chapter_id: chapterId,
          source: 'interest_form',
        },
      ]);
      const id = await prospect({ pnm_id: pnmId, origin: 'pnm' });
      const withdraw = (at: string | null) =>
        supabase
          .from('pnm_interests' as never)
          .update({ withdrawn_at: at } as never)
          .eq('pnm_id', pnmId);
      expect((await withdraw('2026-12-01T00:00:00Z')).error).toBeNull();
      expect((await inviteFrom(id)).status).toBe(409);
      expect(await invitesFor(id)).toBe(0);
      expect((await withdraw(null)).error).toBeNull();
      expect((await inviteFrom(id)).status).toBe(201);
      expect(await invitesFor(id)).toBe(1);
    });

    it('takes the key that marks bids, since the join marks one', async () => {
      const id = await prospect();
      expect((await inviteFrom(id, undefined, inviter)).status).toBe(403);
      expect(await invitesFor(id)).toBe(0);
    });

    it('goes to one address, and only from this chapter’s prospect', async () => {
      const id = await prospect();
      expect(
        await inviteFrom(id, ['one@example.test', 'two@example.test'], chair),
      ).toMatchObject({
        status: 400,
        body: {
          message: 'An invite sent from a prospect goes to one email address.',
        },
      });
      const elsewhere = await prospect({ chapter_id: otherChapterId });
      expect((await inviteFrom(elsewhere, undefined, chair)).status).toBe(404);
      expect(await invitesFor(id)).toBe(0);
      expect(await invitesFor(elsewhere)).toBe(0);
    });
  });

  it('refuses a member without rush:bid, and answers 410 for the old steps', async () => {
    const id = await prospect();
    expect((await mark(member, 'post', id, 'joined')).status).toBe(403);
    expect((await mark(member, 'delete', id, 'bid')).status).toBe(403);
    for (const step of ['accept', 'confirm', 'rescind']) {
      expect(await mark(chair, 'post', id, `bid/${step}`)).toMatchObject({
        status: 410,
        body: {
          message:
            'This is no longer available. Update the app to mark who joined or said no.',
        },
      });
    }
    expect((await row(id)).bid_state).toBe('none');
  });
});
