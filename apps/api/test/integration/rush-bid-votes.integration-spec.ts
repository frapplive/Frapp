// The chapter's vote on bids (#7674), against a real Postgres.
//
// The unit specs run the service on a fake repository, and the pglite tier
// runs the functions alone. This sends the real requests at a real stack: one
// vote in the room and one over a day, start to end, and what each person may
// read of it on the way. A ballot is secret, so every answer an open name
// could leak through is looked for in the whole body, not in a field.
//
// Run: `npm run test:integration -w apps/api -- rush-bid-votes` (needs a local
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
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import type {
  RushBidVoteAnswersDto,
  RushBidVoteDto,
  RushBidVoteNameDto,
} from '../../src/interface/dtos/rush-bid-vote.dto';
import type { RushPipelineDto } from '../../src/interface/dtos/rush-pipeline.dto';
import {
  closeApp,
  createServiceRoleClient,
  describeIntegration,
  type Person,
  seedRows,
  signUp,
} from './stack';

const DAY = 24 * 60 * 60 * 1000;

describeIntegration('A vote on bids against live Postgres', () => {
  let app: INestApplication;
  let supabase: FrappSupabaseClient;
  /** Runs the votes and is in none of the roles that vote. */
  let runner: Person;
  /** Two members who vote and can't open Recruitment. */
  let ana: Person;
  let ben: Person;
  /** Votes too, and is the prospect `mine` is about. */
  let cal: Person;
  /** Opens Recruitment and has no vote. */
  let reader: Person;
  /** Neither. */
  let outsider: Person;

  const chapterId = randomUUID();
  const [president, voting, recruiting, plain] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  const [first, mine, notReady] = Array.from({ length: 3 }, () => randomUUID());

  const people = () => [runner, ana, ben, cal, reader, outsider];

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    [runner, ana, ben, cal, reader, outsider] = await Promise.all(
      ['Runner', 'Ana', 'Ben', 'Cal', 'Reader', 'Outsider'].map((name) =>
        signUp(supabase, name),
      ),
    );
    const seed = (table: string, rows: object[]) =>
      seedRows(supabase, table, rows);
    await seed('chapters', [
      {
        id: chapterId,
        name: `votes-${chapterId.slice(0, 8)}`,
        university: 'Integration Test University',
        subscription_status: 'active',
        enabled_modules: { chat: true, members: true, rush: true },
      },
    ]);
    const role = (id: string, name: string, permissions: string[]) => ({
      id,
      chapter_id: chapterId,
      name,
      permissions,
    });
    await seed('roles', [
      role(president, 'President', ['*']),
      role(voting, 'Voting', ['members:view']),
      role(recruiting, 'Recruiting', ['members:view', 'rush:view']),
      role(plain, 'Plain', ['members:view']),
    ]);
    const member = (person: Person, roleId: string) => ({
      user_id: person.id,
      chapter_id: chapterId,
      role_ids: [roleId],
    });
    await seed('members', [
      member(runner, president),
      member(ana, voting),
      member(ben, voting),
      member(cal, voting),
      member(reader, recruiting),
      member(outsider, plain),
    ]);

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication({ rawBody: true, logger: false });
    configureApp(app);
    await app.init();

    // The first read writes the chapter's default stages.
    await call(runner, 'get', 'rush/stages').expect(200);
    const candidate = (id: string, name: string, over: object = {}) => ({
      id,
      chapter_id: chapterId,
      display_name: name,
      created_by: runner.id,
      stage: 'bid_ready',
      ...over,
    });
    await seed('rush_candidates', [
      candidate(first, 'First Prospect', {
        owner_id: runner.id,
        created_at: '2026-09-02T00:00:00Z',
      }),
      candidate(mine, 'Second Prospect', {
        user_id: cal.id,
        created_at: '2026-09-01T00:00:00Z',
      }),
      candidate(notReady, 'Not Ready', { stage: 'met' }),
    ]);
  }, 60_000);

  afterAll(async () => {
    await closeApp(app);
    if (!supabase) return;
    await supabase.from('chapters').delete().eq('id', chapterId);
    for (const person of people()) {
      if (!person) continue;
      await supabase.from('users').delete().eq('id', person.id);
      await supabase.auth.admin.deleteUser(person.authId);
    }
  });

  const call = (
    person: Person,
    method: 'get' | 'post' | 'put',
    path: string,
    body?: object,
  ) => {
    const sent = request(app.getHttpServer())
      [method](`/v1/${path}`)
      .set('Authorization', `Bearer ${person.token}`)
      .set('x-chapter-id', chapterId);
    return body ? sent.send(body) : sent;
  };

  const read = async (person: Person, voteId: string) =>
    (await call(person, 'get', `rush/bid-votes/${voteId}`).expect(200))
      .body as RushBidVoteDto;
  const running = async (person: Person) =>
    (
      (await call(person, 'get', 'rush/bid-votes/running').expect(200))
        .body as { vote: RushBidVoteDto | null }
    ).vote;
  const run = async (path: string, body: object = {}) =>
    (await call(runner, 'post', `rush/bid-votes/${path}`, body).expect(200))
      .body as RushBidVoteDto;
  const cast = (person: Person, nameId: string, answer: string) =>
    call(person, 'put', `rush/bid-votes/names/${nameId}/ballot`, { answer });
  const voters = (person: Person, nameId: string) =>
    call(person, 'get', `rush/bid-votes/names/${nameId}/voters`);
  const settings = (body: object) =>
    call(runner, 'put', 'rush/settings', body).expect(200);
  const onProspect = (vote: RushBidVoteDto | null, candidateId: string) => {
    const name = vote?.names.find((row) => row.candidate_id === candidateId);
    if (!name) throw new Error('not in this vote');
    return name;
  };
  const refusal = (status: number, message: string) => ({
    status,
    body: expect.objectContaining({ message }) as object,
  });
  const ids = (list: { user_id: string }[]) => list.map((row) => row.user_id);

  /** Every body that names the vote, for people who have not answered in it. */
  const bodiesAbout = async (vote: RushBidVoteDto) => {
    const seen = [
      await call(runner, 'get', `rush/bid-votes/${vote.id}`),
      await call(runner, 'get', 'rush/bid-votes/running'),
      await call(runner, 'get', 'rush/pipeline'),
      await call(reader, 'get', 'rush/pipeline'),
      await call(runner, 'get', 'activity/needs-you'),
      await call(cal, 'get', `rush/bid-votes/${vote.id}`),
      await call(cal, 'get', 'activity/needs-you'),
      await voters(runner, vote.names[0].id),
    ];
    // A result settled in an earlier vote carries its count, as it should.
    const names = new Set<string>(vote.names.map((row) => row.id));
    return seen.map((response) =>
      JSON.stringify(response.body, (key, value: unknown) =>
        key === 'bid_votes'
          ? (value as { name_id: string }[]).filter((row) =>
              names.has(row.name_id),
            )
          : value,
      ),
    );
  };

  const expectNoAnswers = async (vote: RushBidVoteDto) => {
    for (const body of await bodiesAbout(vote)) {
      expect(body).not.toMatch(/"(yes|no|abstain)"/);
      expect(body).not.toMatch(/(yes|no|abstain)_count/);
      // Who has voted is as private as what they said.
      expect(body).not.toContain(ana.id);
      expect(body).not.toContain(ben.id);
    }
  };

  it('holds the vote’s rules to their ranges, and counts who votes', async () => {
    for (const bad of [
      { vote_role_ids: [] },
      { vote_role_ids: null },
      { vote_quorum_percent: 0 },
      { vote_pass_percent: 49 },
      { vote_can_abstain: null },
      { vote_names_seen_by: 'officers' },
    ]) {
      await call(runner, 'put', 'rush/settings', bad).expect(400);
    }
    await expect(
      call(runner, 'put', 'rush/settings', { vote_role_ids: [randomUUID()] }),
    ).resolves.toMatchObject(refusal(404, 'Role not found'));

    // Nobody is picked and this chapter has no Actives role.
    await expect(
      call(runner, 'post', 'rush/bid-votes', { mode: 'room' }),
    ).resolves.toMatchObject(
      refusal(
        409,
        'There’s nobody who can vote. Who votes is set in Recruitment settings.',
      ),
    );
    const saved = await settings({
      vote_role_ids: [voting],
      vote_can_abstain: false,
      vote_names_seen_by: 'everyone',
    });
    expect(saved.body).toMatchObject({
      vote_role_ids: [voting],
      vote_quorum_percent: 50,
      vote_pass_percent: 67,
      vote_can_abstain: false,
      vote_names_seen_by: 'everyone',
      vote_member_count: 3,
    });
  });

  describe('in the room', () => {
    let vote: RushBidVoteDto;
    let name: RushBidVoteNameDto;

    it('opens on the first name, for its voters and whoever runs votes', async () => {
      for (const person of [ana, reader]) {
        await call(person, 'post', 'rush/bid-votes', { mode: 'room' }).expect(
          403,
        );
      }
      expect(await running(ana)).toBeNull();
      vote = (
        await call(runner, 'post', 'rush/bid-votes', { mode: 'room' }).expect(
          201,
        )
      ).body as RushBidVoteDto;
      expect(vote).toMatchObject({
        mode: 'room',
        status: 'open',
        closes_at: null,
        viewer_runs: true,
      });
      // The pipeline's own order, and only who is Bid ready.
      const board = (await call(runner, 'get', 'rush/pipeline').expect(200))
        .body as RushPipelineDto;
      expect(vote.names.map((row) => row.candidate_id)).toEqual(
        board.candidates
          .filter((row) => row.stage === 'bid_ready')
          .map((row) => row.id),
      );
      expect(vote.names.map((row) => row.status)).toEqual(['open', 'waiting']);
      await expect(
        call(runner, 'post', 'rush/bid-votes', { mode: 'room' }),
      ).resolves.toMatchObject(refusal(409, 'A vote is already running.'));

      const seen = onProspect(await running(ana), first);
      expect(seen).toMatchObject({
        status: 'open',
        display_name: 'First Prospect',
        owner_name: 'Runner',
        eligible: 3,
        quorum_needed: 2,
        pass_percent: 67,
        can_abstain: false,
        names_seen_by: 'everyone',
        voted: 0,
        viewer_can_answer: true,
        viewer_answer: null,
      });
      // Ratings are for whoever sees results, and this voter doesn't.
      expect(seen).not.toHaveProperty('rating_count');
      name = onProspect(vote, first);
      expect(name).toMatchObject({ rating_count: 0, viewer_can_answer: false });
    });

    it('is not there for anyone else', async () => {
      for (const person of [reader, outsider]) {
        expect(await running(person)).toBeNull();
        for (const response of [
          await call(person, 'get', `rush/bid-votes/${vote.id}`),
          await cast(person, name.id, 'yes'),
        ]) {
          expect(response).toMatchObject(refusal(404, 'Vote not found'));
        }
      }
      await expect(voters(outsider, name.id)).resolves.toMatchObject(
        refusal(404, 'Vote not found'),
      );
    });

    it('never shows a prospect who is also a member their own name', async () => {
      const seen = await read(cal, vote.id);
      expect(seen.names.map((row) => row.candidate_id)).toEqual([first]);
    });

    it('takes an answer, and tells nobody else what it was', async () => {
      const answered = await cast(ana, name.id, 'no');
      expect(answered).toMatchObject({
        status: 200,
        body: { voted: 1, mode: 'room' },
      });
      // Changed, not counted twice.
      expect((await cast(ana, name.id, 'yes')).body).toMatchObject({
        voted: 1,
      });
      expect(onProspect(await running(ana), first).viewer_answer).toBe('yes');

      await expectNoAnswers(vote);
      expect(onProspect(await read(runner, vote.id), first).voted).toBe(1);

      const refused = await cast(ben, name.id, 'abstain');
      expect(refused).toMatchObject(
        refusal(409, 'This vote doesn’t take that answer.'),
      );
      expect(JSON.stringify(refused.body)).not.toContain('abstain');
      await cast(ben, name.id, 'maybe').expect(400);
      await expect(voters(runner, name.id)).resolves.toMatchObject(
        refusal(403, 'Who voted on this name is private.'),
      );
    });

    it('waits for quorum, then shows everyone who voted when the rule says so', async () => {
      await expect(
        call(runner, 'post', `rush/bid-votes/names/${name.id}/close`),
      ).resolves.toMatchObject(
        refusal(409, 'Too few members have voted to close this name.'),
      );
      await cast(ben, name.id, 'yes').expect(200);
      await expectNoAnswers(vote);
      await cast(cal, name.id, 'no').expect(200);

      const closed = onProspect(await run(`names/${name.id}/close`), first);
      const settled = {
        status: 'closed',
        // Two of three is an exact two thirds.
        result: 'passed',
        voted: 3,
        yes_count: 2,
        no_count: 1,
        abstain_count: 0,
        viewer_sees_names: true,
      };
      expect(closed).toMatchObject(settled);
      expect(onProspect(await read(ana, vote.id), first)).toMatchObject(
        settled,
      );
      for (const person of [runner, ana, reader]) {
        const said = (await voters(person, name.id).expect(200))
          .body as RushBidVoteAnswersDto;
        expect(said.yes).toEqual([
          { user_id: ana.id, display_name: 'Ana' },
          { user_id: ben.id, display_name: 'Ben' },
        ]);
        expect(ids(said.no)).toEqual([cal.id]);
        expect(said.abstain).toEqual([]);
      }
      await voters(outsider, name.id).expect(404);
      await expect(cast(ana, name.id, 'no')).resolves.toMatchObject(
        refusal(409, 'Voting on this name has closed.'),
      );
    });

    it('votes again with today’s rules, and shows the runner alone who voted', async () => {
      await settings({ vote_names_seen_by: 'runner', vote_can_abstain: true });
      const again = onProspect(await run(`names/${name.id}/open`), first);
      expect(again).toMatchObject({
        id: name.id,
        round: 2,
        status: 'open',
        result: null,
        voted: 0,
        can_abstain: true,
        names_seen_by: 'runner',
      });
      expect(again).not.toHaveProperty('yes_count');
      expect(onProspect(await read(ana, vote.id), first).viewer_answer).toBe(
        null,
      );

      await cast(ana, name.id, 'no').expect(200);
      await cast(ben, name.id, 'abstain').expect(200);
      expect(
        onProspect(await run(`names/${name.id}/close`), first),
      ).toMatchObject({
        result: 'not_passed',
        yes_count: 0,
        no_count: 1,
        abstain_count: 1,
        viewer_sees_names: true,
      });
      const said = (await voters(runner, name.id).expect(200))
        .body as RushBidVoteAnswersDto;
      expect([ids(said.no), ids(said.abstain)]).toEqual([[ana.id], [ben.id]]);

      const seen = onProspect(await read(ana, vote.id), first);
      expect(seen).toMatchObject({
        result: 'not_passed',
        viewer_sees_names: false,
      });
      expect(seen).not.toHaveProperty('no_count');
      for (const person of [ana, reader]) {
        await voters(person, name.id).expect(403);
      }
    });

    it('keeps no ballot once a private vote is settled', async () => {
      await settings({ vote_names_seen_by: 'nobody' });
      await run(`names/${name.id}/open`);
      for (const person of [ana, ben, cal]) {
        await cast(person, name.id, 'yes').expect(200);
      }
      expect(
        onProspect(await run(`names/${name.id}/close`), first),
      ).toMatchObject({
        round: 3,
        result: 'passed',
        voted: 3,
        yes_count: 3,
        viewer_sees_names: false,
      });
      await voters(runner, name.id).expect(403);
      const kept = await supabase
        .from('rush_bid_vote_ballots')
        .select('user_id')
        .eq('name_id', name.id);
      expect(kept).toMatchObject({ error: null, data: [] });
      const seen = onProspect(await read(ana, vote.id), first);
      expect(seen).toMatchObject({ result: 'passed', viewer_answer: null });
      expect(seen).not.toHaveProperty('yes_count');
    });

    it('ends with the names left over unsettled, and puts the result on the prospect', async () => {
      const next = onProspect(vote, mine);
      expect(
        onProspect(await run(`names/${next.id}/open`), mine),
      ).toMatchObject(
        // The prospect isn't on their own list.
        { status: 'open', eligible: 2, quorum_needed: 1 },
      );
      expect(onProspect(await run(`names/${next.id}/skip`), mine).status).toBe(
        'skipped',
      );
      const ended = await run(`${vote.id}/end`);
      expect(ended.status).toBe('ended');
      expect(ended.names.map((row) => row.status).sort()).toEqual([
        'closed',
        'ended',
      ]);
      expect(await running(runner)).toBeNull();
      await expect(
        call(runner, 'post', `rush/bid-votes/names/${next.id}/open`),
      ).resolves.toMatchObject(refusal(409, 'This vote has ended.'));

      const votesOn = async (person: Person) =>
        (
          (await call(person, 'get', 'rush/pipeline').expect(200))
            .body as RushPipelineDto
        ).candidates.find((row) => row.id === first)?.bid_votes;
      const result = {
        name_id: name.id,
        result: 'passed',
        closed_at: expect.any(String) as string,
        viewer_sees_names: false,
      };
      expect(await votesOn(reader)).toEqual([result]);
      expect(await votesOn(runner)).toEqual([
        { ...result, yes_count: 3, no_count: 0, abstain_count: 0 },
      ]);
    });
  });

  describe('over a day', () => {
    let vote: RushBidVoteDto;

    const inbox = async (person: Person) => {
      const { data, error } = await supabase
        .from('notifications')
        .select('title, body, data')
        .eq('chapter_id', chapterId)
        .eq('user_id', person.id)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data;
    };
    const waiting = async (person: Person) =>
      (
        (await call(person, 'get', 'activity/needs-you').expect(200)).body as {
          bid_vote: { left: number } | null;
        }
      ).bid_vote;
    /** Its closing time comes and goes. */
    const passClosingTime = async () => {
      const { error } = await supabase
        .from('rush_bid_votes')
        .update({ closes_at: new Date(Date.now() - 60_000).toISOString() })
        .eq('id', vote.id);
      if (error) throw new Error(error.message);
    };

    it('opens every name until its closing time, and tells the voters', async () => {
      const start = (closes_at?: string) =>
        call(runner, 'post', 'rush/bid-votes', { mode: 'until', closes_at });
      await start().expect(400);
      for (const bad of [
        '2026-02-30T01:00:00Z',
        new Date(Date.now() + 60_000).toISOString(),
        new Date(Date.now() + 15 * DAY).toISOString(),
      ]) {
        await expect(start(bad)).resolves.toMatchObject(
          refusal(
            400,
            'Pick a closing time from 5 minutes to 14 days from now.',
          ),
        );
      }
      const closesAt = new Date(Date.now() + DAY).toISOString();
      vote = (await start(closesAt).expect(201)).body as RushBidVoteDto;
      expect(new Date(vote.closes_at ?? '').toISOString()).toBe(closesAt);
      expect(vote.names.map((row) => row.status)).toEqual(['open', 'open']);

      for (const person of [ana, ben, cal]) {
        const [notice] = await inbox(person);
        expect(notice).toMatchObject({
          title: 'Bid vote',
          data: { target: { screen: 'bid_vote', voteId: vote.id } },
        });
        expect(notice.body).toMatch(
          /^2 names · Closes tomorrow at \d{1,2}:\d{2} [AP]M/,
        );
      }
      expect(await inbox(runner)).toEqual([]);

      expect(await waiting(ana)).toEqual({
        vote_id: vote.id,
        mode: 'until',
        closes_at: vote.closes_at,
        left: 2,
      });
      expect(await waiting(cal)).toMatchObject({ left: 1 });
      expect(await waiting(runner)).toBeNull();
      await expect(
        call(runner, 'post', `rush/bid-votes/${vote.id}/end`),
      ).resolves.toMatchObject(refusal(409, 'Voting is still open.'));
    });

    it('closes when a read finds its time has passed, and tells the starter once', async () => {
      await settings({ vote_quorum_percent: 60 });
      const [one, two] = [onProspect(vote, first), onProspect(vote, mine)];
      for (const person of [ana, ben]) {
        await cast(person, one.id, 'yes').expect(200);
      }
      expect(await waiting(ben)).toMatchObject({ left: 1 });
      await expectNoAnswers(vote);

      await passClosingTime();
      await expect(cast(ana, two.id, 'yes')).resolves.toMatchObject(
        refusal(409, 'Voting on this name has closed.'),
      );
      const seen = await running(ana);
      // One closed with quorum; nobody voted on the other.
      expect(onProspect(seen, first)).toMatchObject({
        status: 'closed',
        result: 'passed',
      });
      expect(onProspect(seen, mine)).toMatchObject({
        status: 'too_few',
        result: null,
        voted: 0,
      });
      expect(await waiting(ana)).toBeNull();
      await running(runner);
      expect(await inbox(runner)).toEqual([
        expect.objectContaining({
          title: 'Bid vote',
          body: 'Voting closed on 2 names · 1 without quorum',
        }),
      ]);
    });

    it('keeps the short name open another day with its rules, then closes early', async () => {
      const before = Date.now();
      const extended = await run(`${vote.id}/extend`);
      const short = onProspect(extended, mine);
      // The rules it opened with, not the ones saved since.
      expect(short).toMatchObject({ status: 'open', eligible: 2, round: 1 });
      expect(short.quorum_needed).toBe(1);
      const closes = new Date(extended.closes_at ?? '').getTime();
      expect(closes).toBeGreaterThanOrEqual(before + DAY - 1000);
      expect(closes).toBeLessThan(Date.now() + DAY + 1000);
      expect(onProspect(extended, first).status).toBe('closed');

      await cast(ana, short.id, 'no').expect(200);
      const closed = await run(`${vote.id}/close`);
      expect(closed.status).toBe('ended');
      expect(onProspect(closed, mine)).toMatchObject({
        status: 'closed',
        result: 'not_passed',
        yes_count: 0,
        no_count: 1,
      });
      expect(await running(ana)).toBeNull();
      // Closed by the runner's own press, which needs no notice.
      expect(await inbox(runner)).toHaveLength(1);
      // The prospect reads every other result, and not the one on them.
      const seen = await read(cal, vote.id);
      expect(seen.names.map((row) => row.candidate_id)).toEqual([first]);
      await expect(voters(cal, short.id)).resolves.toMatchObject(
        refusal(404, 'Vote not found'),
      );
    });

    it('keeps a ballot through another day', async () => {
      await settings({ vote_quorum_percent: 100 });
      vote = (
        await call(runner, 'post', 'rush/bid-votes', {
          mode: 'until',
          closes_at: new Date(Date.now() + DAY).toISOString(),
        }).expect(201)
      ).body as RushBidVoteDto;
      const name = onProspect(vote, first);
      await cast(ana, name.id, 'yes').expect(200);
      await passClosingTime();
      // Short of quorum: the turnout for everyone, and no split.
      for (const person of [runner, ana]) {
        const short = onProspect(await read(person, vote.id), first);
        expect(short).toMatchObject({ status: 'too_few', voted: 1 });
        expect(short).not.toHaveProperty('yes_count');
      }
      await voters(runner, name.id).expect(403);
      await run(`${vote.id}/extend`);
      expect(onProspect(await read(ana, vote.id), first)).toMatchObject({
        status: 'open',
        voted: 1,
        viewer_answer: 'yes',
      });
      await passClosingTime();
      const ended = await run(`${vote.id}/end`);
      expect(ended.names.map((row) => row.status)).toEqual(['ended', 'ended']);
    });
  });

  it('enters the results of a vote held elsewhere, with no counts', async () => {
    const enter = (results: object[]) =>
      call(runner, 'post', 'rush/bid-votes/results', { results });
    await enter([]).expect(400);
    await enter([
      { candidate_id: first, passed: true },
      { candidate_id: first, passed: false },
    ]).expect(400);
    await expect(
      enter([{ candidate_id: notReady, passed: true }]),
    ).resolves.toMatchObject(
      refusal(409, 'One of these prospects isn’t Bid ready anymore.'),
    );
    const entered = (
      await enter([{ candidate_id: first, passed: false }]).expect(201)
    ).body as RushBidVoteDto;
    expect(entered).toMatchObject({ mode: 'outside', status: 'ended' });
    expect(entered.names).toHaveLength(1);
    expect(entered.names[0]).toMatchObject({
      status: 'closed',
      result: 'not_passed',
      eligible: null,
      viewer_sees_names: false,
    });
    expect(entered.names[0]).not.toHaveProperty('no_count');
    expect(await running(runner)).toBeNull();
  });
});
