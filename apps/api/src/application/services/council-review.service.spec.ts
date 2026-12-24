import type { ConfigService } from '@nestjs/config';
import {
  assertContentFreeProperties,
  COUNCIL_REVIEW_DECIDED_CODE,
  COUNCIL_REVIEW_LINK_GONE_CODE,
  COUNCIL_REVIEW_NO_EMAIL_CODE,
  COUNCIL_REVIEW_OWN_COUNCIL_CODE,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { ClaimedCouncilReviewMail } from '#domain/entities/council-review.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { ICouncilReviewRepository } from '#domain/repositories/council-review.repository.interface';
import { sha256Hex } from '#domain/utils/token-hash';
import { CouncilReviewService } from './council-review.service';
import type { AnalyticsService } from './analytics.service';
import type { InterestFormService } from './interest-form.service';

const COUNCIL = 'council-1';
const STAFF = 'user-staff';
const FOUNDER = 'user-founder';
const TOKEN = 'a-token-long-enough-to-pass';

const mail = (
  over: Partial<ClaimedCouncilReviewMail> = {},
): ClaimedCouncilReviewMail => ({
  council_id: COUNCIL,
  council_name: 'Interfraternity Council',
  council_type: 'ifc',
  school_name: 'Northfield University',
  status: 'waiting',
  started_at: '2026-12-22T18:40:00Z',
  started_by_name: 'Jordan Reyes',
  started_by_email: 'jreyes@northfield.edu',
  adds_domain: null,
  started_title: 'President',
  reference: '@northfieldifc',
  proof: null,
  decided_at: null,
  decided_by_name: null,
  chapters_on_frapp: 3,
  invites_waiting: 21,
  other_councils: [],
  attempts: 1,
  ...over,
});

function setup(claimed: ClaimedCouncilReviewMail[] = [mail()]) {
  const { attempts: _attempts, ...facts } = claimed[0] ?? mail();
  const reviews = {
    saveStart: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockResolvedValue({
      status: 'waiting',
      started_by: FOUNDER,
      decided_at: null,
    }),
    findFacts: jest.fn().mockResolvedValue(facts),
    openLink: jest.fn().mockResolvedValue({ ok: true, review: facts }),
    decide: jest.fn().mockResolvedValue({ ok: true, council_id: COUNCIL }),
    answer: jest.fn().mockResolvedValue(true),
    claimMail: jest.fn().mockResolvedValue(claimed),
    settleMail: jest.fn().mockResolvedValue(undefined),
  };
  const affiliations = {
    findLiveLinksForCouncil: jest.fn().mockResolvedValue([
      { chapter_id: 'joined', status: 'accepted' },
      { chapter_id: 'invited', status: 'proposed' },
    ]),
  };
  const email = {
    sendCouncilWaitingEmail: jest.fn().mockResolvedValue(true),
    sendCouncilDecisionEmail: jest.fn().mockResolvedValue(true),
  };
  const interestForms = { pushUpChapter: jest.fn().mockResolvedValue(0) };
  const analytics = {
    trackForChapter: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CouncilReviewService(
    reviews,
    affiliations as unknown as IAffiliationRepository,
    email as unknown as IEmailProvider,
    interestForms as unknown as InterestFormService,
    analytics as unknown as AnalyticsService,
    { get: () => undefined } as unknown as ConfigService,
  );
  return { service, reviews, affiliations, email, interestForms, analytics };
}

/** What follows an answer runs after it. */
const afterAnswer = () => new Promise((resolve) => setImmediate(resolve));

const codeFrom = (refused: Promise<unknown>) =>
  refused.then(
    () => 'nothing refused',
    (error: { getResponse(): { code?: string } }) => error.getResponse().code,
  );

describe('CouncilReviewService', () => {
  it.each([
    ['what its founder said is kept', { started_title: 'President' }, [], true],
    ['it was approved', { status: 'approved' }, [], true],
    ['it asked a chapter to join', {}, [{ chapter_id: 'invited' }], true],
    ['nobody finished making it', {}, [], false],
  ])('a council was started: %s', async (_why, review, links, started) => {
    const { service, reviews, affiliations } = setup();
    reviews.find.mockResolvedValue({
      status: 'waiting',
      started_title: null,
      ...review,
    });
    affiliations.findLiveLinksForCouncil.mockResolvedValue(links as never);
    await expect(service.wasStarted(COUNCIL)).resolves.toBe(started);
  });

  describe('a council starts', () => {
    it('keeps what the founder said, then emails the team a link only its hash is kept of', async () => {
      const { service, reviews, email } = setup();

      await service.started(COUNCIL, {
        title: 'President',
        reference: '@northfieldifc',
      });

      expect(reviews.saveStart).toHaveBeenCalledWith(COUNCIL, {
        started_title: 'President',
        reference: '@northfieldifc',
      });
      expect(reviews.claimMail).toHaveBeenCalledWith(1, COUNCIL);
      const { reviewUrl } = email.sendCouncilWaitingEmail.mock.calls[0][0];
      const [path, token] = reviewUrl.split('#');
      expect(path).toMatch(/\/council-review$/);
      expect(reviews.settleMail).toHaveBeenCalledWith(
        COUNCIL,
        'waiting',
        expect.any(Date),
        { hash: sha256Hex(token), expiresAt: expect.any(Date) },
      );
    });

    it('is due to the team again in three days, until someone answers', async () => {
      const { service, reviews } = setup();
      const before = Date.now();
      await service.started(COUNCIL, { title: 'President', reference: null });
      const [, status, next] = reviews.settleMail.mock.calls[0];
      expect(status).toBe('waiting');
      expect(next.getTime() - before).toBeGreaterThanOrEqual(3 * 86_400_000);
    });

    it('leaves a failed email owed with the last link still good, and never fails the council', async () => {
      const { service, reviews, email } = setup();
      email.sendCouncilWaitingEmail.mockResolvedValue(false);
      await service.started(COUNCIL, { title: 'President', reference: null });
      expect(reviews.settleMail).not.toHaveBeenCalled();

      reviews.saveStart.mockRejectedValue(new Error('down'));
      await expect(
        service.started(COUNCIL, { title: 'President', reference: null }),
      ).resolves.toBeUndefined();
    });
  });

  describe('the council reads where it stands', () => {
    it('tells only the person who started it where they will hear back', async () => {
      const { service } = setup();
      expect((await service.stateFor(COUNCIL, FOUNDER))?.notify_email).toBe(
        'jreyes@northfield.edu',
      );
      expect(
        (await service.stateFor(COUNCIL, 'else'))?.notify_email,
      ).toBeNull();
    });

    it('answers null for a council with no review', async () => {
      const { service, reviews } = setup();
      reviews.find.mockResolvedValue(null);
      expect(await service.stateFor(COUNCIL, FOUNDER)).toBeNull();
    });
  });

  describe('the team answers', () => {
    it('opens a link by its hash, for the person asking, without the council id', async () => {
      const { service, reviews } = setup();
      const page = await service.open(TOKEN, STAFF);
      expect(reviews.openLink).toHaveBeenCalledWith(sha256Hex(TOKEN), STAFF);
      expect(page).not.toHaveProperty('council_id');
      expect(page.council_name).toBe('Interfraternity Council');
    });

    it.each([
      ['not_found', COUNCIL_REVIEW_LINK_GONE_CODE],
      ['own_council', COUNCIL_REVIEW_OWN_COUNCIL_CODE],
    ])("doesn't open a link answered %s", async (reason, code) => {
      const { service, reviews } = setup();
      reviews.openLink.mockResolvedValue({ ok: false, reason });
      expect(await codeFrom(service.open(TOKEN, FOUNDER))).toBe(code);
    });

    it("approving pushes up each joined chapter's candidates, then tells the founder", async () => {
      const { service, reviews, email, interestForms } = setup([
        mail({ status: 'approved' }),
      ]);

      await service.decide(TOKEN, STAFF, 'approve');
      await afterAnswer();

      expect(reviews.decide).toHaveBeenCalledWith(
        sha256Hex(TOKEN),
        STAFF,
        'approve',
      );
      expect(interestForms.pushUpChapter.mock.calls).toEqual([['joined']]);
      expect(email.sendCouncilDecisionEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'jreyes@northfield.edu',
          decision: 'approve',
          invitesSent: 21,
          councilUrl: expect.stringMatching(
            new RegExp(`/\\?space=${COUNCIL}$`),
          ) as string,
        }),
      );
      expect(reviews.settleMail).toHaveBeenCalledWith(
        COUNCIL,
        'approved',
        null,
      );
    });

    it("doesn't make the person approving wait for the candidates' emails", async () => {
      const { service, interestForms } = setup([mail({ status: 'approved' })]);
      interestForms.pushUpChapter.mockReturnValue(new Promise(() => {}));
      await expect(
        service.decide(TOKEN, STAFF, 'approve'),
      ).resolves.toMatchObject({ council_name: 'Interfraternity Council' });
    });

    it('leaves the push-up owed to the sweep when it fails', async () => {
      const { service, reviews, affiliations, email } = setup([
        mail({ status: 'approved' }),
      ]);
      affiliations.findLiveLinksForCouncil.mockRejectedValue(new Error('down'));
      await service.decide(TOKEN, STAFF, 'approve');
      await afterAnswer();
      expect(email.sendCouncilDecisionEmail).not.toHaveBeenCalled();
      expect(reviews.settleMail).not.toHaveBeenCalled();
    });

    it('stays approved when nothing can be claimed', async () => {
      const { service, reviews } = setup();
      reviews.claimMail.mockRejectedValue(new Error('down'));
      await expect(
        service.decide(TOKEN, STAFF, 'approve'),
      ).resolves.toMatchObject({ council_name: 'Interfraternity Council' });
      await afterAnswer();
    });

    it('asking for more pushes nothing up', async () => {
      const { service, email, interestForms } = setup([
        mail({ status: 'asked' }),
      ]);
      await service.decide(TOKEN, STAFF, 'ask');
      await afterAnswer();
      expect(interestForms.pushUpChapter).not.toHaveBeenCalled();
      expect(email.sendCouncilDecisionEmail).toHaveBeenCalledWith(
        expect.objectContaining({ decision: 'ask', invitesSent: 0 }),
      );
    });

    it.each([
      ['not_found', COUNCIL_REVIEW_LINK_GONE_CODE],
      ['own_council', COUNCIL_REVIEW_OWN_COUNCIL_CODE],
      ['already_approved', COUNCIL_REVIEW_DECIDED_CODE],
      ['already_asked', COUNCIL_REVIEW_DECIDED_CODE],
      ['no_school_email', COUNCIL_REVIEW_NO_EMAIL_CODE],
    ])('refuses %s as %s, and sends nothing', async (reason, code) => {
      const { service, reviews } = setup();
      reviews.decide.mockResolvedValue({ ok: false, reason });
      expect(await codeFrom(service.decide(TOKEN, STAFF, 'approve'))).toBe(
        code,
      );
      expect(reviews.claimMail).not.toHaveBeenCalled();
    });

    it('owes nothing to a founder whose account is gone', async () => {
      const { service, reviews, email } = setup([
        mail({ status: 'approved', started_by_email: null }),
      ]);
      await service.decide(TOKEN, STAFF, 'approve');
      await afterAnswer();
      expect(email.sendCouncilDecisionEmail).not.toHaveBeenCalled();
      expect(reviews.settleMail).toHaveBeenCalledWith(
        COUNCIL,
        'approved',
        null,
      );
    });
  });

  it('puts an answered council back with the team', async () => {
    const { service, reviews, email } = setup([
      mail({ proof: 'advisor@northfield.edu' }),
    ]);
    await service.answer(COUNCIL, 'advisor@northfield.edu');
    expect(reviews.answer).toHaveBeenCalledWith(
      COUNCIL,
      'advisor@northfield.edu',
    );
    expect(email.sendCouncilWaitingEmail).toHaveBeenCalled();
  });

  it("refuses an answer nobody's waiting for", async () => {
    const { service, reviews } = setup();
    reviews.answer.mockResolvedValue(false);
    expect(await codeFrom(service.answer(COUNCIL, 'x'))).toBe(
      COUNCIL_REVIEW_DECIDED_CODE,
    );
  });

  it('counts what the sweep sent and what it could not', async () => {
    const { service, email } = setup([mail(), mail({ council_id: 'c2' })]);
    email.sendCouncilWaitingEmail
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    expect(await service.sendDue()).toEqual({ sent: 1, failed: 1 });
  });

  it('one council that fails does not stop the others in a sweep', async () => {
    const { service, email } = setup([mail(), mail({ council_id: 'c2' })]);
    email.sendCouncilWaitingEmail
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(true);
    expect(await service.sendDue()).toEqual({ sent: 1, failed: 1 });
  });

  it('records each step in PostHog, with nothing anyone typed', async () => {
    const { service, email, analytics } = setup();
    await service.started(COUNCIL, {
      title: 'President',
      reference: '@northfieldifc',
    });
    email.sendCouncilWaitingEmail.mockResolvedValue(false);
    await service.answer(COUNCIL, 'advisor@northfield.edu');
    await service.decide(TOKEN, STAFF, 'approve');
    expect(analytics.trackForChapter.mock.calls.slice(0, 5)).toEqual([
      ['council-started', COUNCIL, { has_reference: true }],
      [
        'council-review-emailed',
        COUNCIL,
        { status: 'waiting', sent: true, attempt: 1 },
      ],
      ['council-review-answered', COUNCIL, undefined],
      [
        'council-review-emailed',
        COUNCIL,
        { status: 'waiting', sent: false, attempt: 1 },
      ],
      [
        'council-review-decided',
        COUNCIL,
        { decision: 'approve', invites_released: 21 },
      ],
    ]);
    for (const [name, , properties] of analytics.trackForChapter.mock.calls) {
      expect(() =>
        assertContentFreeProperties({ name, properties }),
      ).not.toThrow();
    }
  });
});
