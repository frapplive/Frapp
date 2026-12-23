import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type { ConfigService } from '@nestjs/config';
import {
  INTEREST_FORM_AGREE_BOX,
  INTEREST_FORM_CONSENT_VERSION,
  interestFormConsentPlain,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { Chapter } from '#domain/entities/chapter.entity';
import type {
  ChapterInterestForm,
  ClaimedPushUpEmail,
  InterestFormSubmission,
} from '#domain/entities/interest-form.entity';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IInterestFormRepository } from '#domain/repositories/interest-form.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  hashInterestFormSecret,
  InterestFormService,
  mintInterestFormSlug,
} from './interest-form.service';
import type { NotificationService } from './notification.service';
import type { RbacService } from './rbac.service';
import type { RushSignupsCardService } from './rush-signups-card.service';

const SIGNED_UP = '2026-12-22T04:59:59.900Z';
const CHAPTER = '11111111-1111-4111-8111-111111111111';
const COUNCIL = '22222222-2222-4222-8222-222222222222';
const ACTOR = 'user-officer';
const SLUG = 'k3mz8qpt2a';
const VERIFICATION = '33333333-3333-4333-8333-333333333333';
const SECRET = 'a'.repeat(43);

function chapter(overrides: Partial<Chapter> = {}): Chapter {
  return {
    id: CHAPTER,
    name: 'Phi Gamma Delta',
    university: 'RPI',
    kind: 'chapter',
    org_archetype: 'ifc',
    enabled_modules: { rush: true },
    accent_color: '#3366ff',
    branding: {},
    ...overrides,
  } as Chapter;
}

function form(
  overrides: Partial<ChapterInterestForm> = {},
): ChapterInterestForm {
  return {
    id: 'form-1',
    chapter_id: CHAPTER,
    slug: SLUG,
    is_open: true,
    blurb: 'Come meet us.',
    questions: [
      { id: 'q1', type: 'short_answer', title: 'Your major?', required: true },
    ],
    ask_referrer: true,
    replaced_at: null,
    created_by: ACTOR,
    created_at: '2026-11-24T00:00:00.000Z',
    updated_at: '2026-11-24T00:00:00.000Z',
    ...overrides,
  };
}

const AT_SCHOOL = {
  schools: [{ id: 'school-1', name: 'RPI', domains: ['rpi.edu'] }],
  council: { id: COUNCIL, name: 'RPI IFC' },
};

const COUNCIL_STATE = {
  approved: true,
  takes_signups: true,
  opens_at: null,
  school: {
    id: 'school-1',
    name: 'Rensselaer Polytechnic Institute',
    domains: ['rpi.edu'],
  },
  chapters: [
    { id: 'ch-a', name: 'Alpha House', branding: {}, accent_color: null },
    { id: 'ch-b', name: 'Beta House', branding: {}, accent_color: '#123456' },
  ],
  left_off: ['Off House'],
};

function setup() {
  const forms = {
    findLiveForm: jest.fn().mockResolvedValue(form()),
    createForm: jest.fn().mockResolvedValue(form({ is_open: false })),
    updateForm: jest
      .fn()
      .mockImplementation((_id, _chapter, patch) =>
        Promise.resolve(form(patch)),
      ),
    replaceForm: jest.fn().mockResolvedValue(form({ slug: 'newslug234' })),
    findBySlug: jest.fn().mockResolvedValue(form()),
    findLabels: jest.fn().mockResolvedValue([]),
    addLabel: jest.fn().mockResolvedValue({
      id: 'label-1',
      form_id: 'form-1',
      label: 'tabling-quad',
      created_at: '',
    }),
    removeLabel: jest.fn().mockResolvedValue(true),
    findContactsRoleId: jest.fn().mockResolvedValue(null),
    findPlace: jest.fn().mockResolvedValue(AT_SCHOOL),
    startCode: jest.fn().mockResolvedValue({
      ok: true,
      id: VERIFICATION,
      expires_at: '2026-11-24T00:10:00.000Z',
    }),
    discardCode: jest.fn().mockResolvedValue(undefined),
    findLatestCode: jest.fn().mockResolvedValue({
      id: VERIFICATION,
      code_salt: 'salt',
    }),
    confirmCode: jest.fn().mockResolvedValue({ ok: true, email: 'a@rpi.edu' }),
    findPrefill: jest.fn().mockResolvedValue(null),
    submit: jest.fn().mockResolvedValue({
      ok: true,
      submission_id: 'sub-1',
      candidate_id: 'cand-1',
      candidate_created: true,
      pushed_up: true,
      council_id: COUNCIL,
      email: 'a@rpi.edu',
      display_name: 'Alex Smith',
    }),
    findCouncilState: jest.fn().mockResolvedValue(COUNCIL_STATE),
    findCouncilPicks: jest.fn().mockResolvedValue([]),
    submitToCouncil: jest.fn().mockResolvedValue({
      ok: true,
      email: 'a@rpi.edu',
      submitted_at: SIGNED_UP,
      picks: [
        {
          chapter_id: 'ch-b',
          candidate_id: 'cand-b',
          new: true,
          first: true,
          display_name: 'Alex Smith',
        },
        {
          chapter_id: 'ch-a',
          candidate_id: 'cand-a',
          new: false,
          first: false,
          display_name: 'Alex Smith',
        },
      ],
    }),
    previewWithdrawal: jest.fn().mockResolvedValue({
      ok: true,
      kind: 'chapter',
      chapter_name: 'Phi Gamma Delta',
      at_school: true,
    }),
    withdraw: jest.fn().mockResolvedValue({ ok: true, candidates: 1 }),
    pushUpChapter: jest
      .fn()
      .mockResolvedValue({ council_id: null, pushed: [] }),
    findFirstSubmission: jest
      .fn()
      .mockResolvedValue({ id: 'sub-1', created_at: SIGNED_UP }),
    findLatestSubmission: jest.fn().mockResolvedValue(null),
    findNamesakeOffer: jest.fn().mockResolvedValue(null),
    findProspectPair: jest.fn().mockResolvedValue([]),
    linkNamesake: jest.fn(),
    dismissNamesake: jest.fn().mockResolvedValue(undefined),
    confirmReferrer: jest.fn().mockResolvedValue(true),
    dismissReferrer: jest.fn().mockResolvedValue(true),
    claimPushUpEmails: jest.fn().mockResolvedValue([]),
    markPushUpEmailed: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<IInterestFormRepository>;
  const chapters = {
    findById: jest
      .fn()
      .mockImplementation((id: string) =>
        Promise.resolve(
          id === COUNCIL
            ? chapter({ id: COUNCIL, name: 'RPI IFC', kind: 'council' })
            : chapter(),
        ),
      ),
  };
  const users = {
    findById: jest.fn().mockResolvedValue(null),
    findByIds: jest.fn().mockResolvedValue([]),
  };
  const email = {
    sendInterestFormCodeEmail: jest.fn().mockResolvedValue(true),
    sendInterestFormReceiptEmail: jest.fn().mockResolvedValue(true),
    sendCouncilFormReceiptEmail: jest.fn().mockResolvedValue(true),
    sendInterestFormPushedUpEmail: jest.fn().mockResolvedValue(true),
  };
  const member = (
    user_id: string,
    permissions: string[],
    role_ids: string[] = [],
  ) => ({ user_id, permissions: new Set(permissions), role_ids });
  const rbac = {
    getChapterMemberAccess: jest
      .fn()
      .mockResolvedValue([
        member('manager', ['rush:manage', 'rush:view']),
        member('viewer', ['rush:view']),
      ]),
  };
  const notifications = {
    notifyMembers: jest.fn().mockResolvedValue(undefined),
  };
  const config = { get: jest.fn().mockReturnValue('https://app.frapp.live') };
  const signupsCard = { addSignUp: jest.fn().mockResolvedValue(undefined) };
  const service = new InterestFormService(
    forms,
    chapters as unknown as IChapterRepository,
    users as unknown as IUserRepository,
    email as unknown as IEmailProvider,
    rbac as unknown as RbacService,
    notifications as unknown as NotificationService,
    config as unknown as ConfigService,
    signupsCard as unknown as RushSignupsCardService,
  );
  return {
    service,
    signupsCard,
    forms,
    chapters,
    rbac,
    member,
    users,
    email,
    notifications,
  };
}

const SUBMISSION = {
  proof: `${VERIFICATION}.${SECRET}`,
  first_name: 'Alex',
  last_name: 'Smith',
  class_year: 2030,
  answers: { q1: 'Physics' },
  referrer: 'Sam Lee',
  source_label: 'tabling-quad',
  agree: true,
  consent_version: INTEREST_FORM_CONSENT_VERSION,
};

describe('InterestFormService — settings', () => {
  it('mints a slug a QR code and a phone read cleanly', () => {
    for (let i = 0; i < 50; i += 1) {
      const slug = mintInterestFormSlug();
      expect(slug).toMatch(/^[a-hjkmnp-z2-9]{10}$/);
      // A digit keeps analytics from reading it as a screen name.
      expect(slug).toMatch(/\d/);
    }
  });

  it('writes the form closed on the first read, as it exists once Rush is on', async () => {
    const { service, forms } = setup();
    forms.findLiveForm.mockResolvedValueOnce(null);
    const view = await service.getSettings(CHAPTER, ACTOR);
    expect(forms.createForm).toHaveBeenCalledWith(
      CHAPTER,
      expect.stringMatching(/^[a-z0-9]{10}$/),
      ACTOR,
      false,
    );
    expect(view.offered).toBe(true);
    expect(view.form?.is_open).toBe(false);
    expect(view.form?.path).toBe(`/f/${SLUG}`);
  });

  it('offers no form to an NPHC chapter, and refuses to make one', async () => {
    const { service, forms, chapters } = setup();
    chapters.findById.mockResolvedValue(chapter({ org_archetype: 'nphc' }));
    await expect(service.getSettings(CHAPTER, ACTOR)).resolves.toMatchObject({
      offered: false,
      form: null,
    });
    await expect(
      service.updateSettings(CHAPTER, ACTOR, { is_open: true }),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.not_offered' },
    });
    expect(forms.createForm).not.toHaveBeenCalled();
    expect(forms.updateForm).not.toHaveBeenCalled();
  });

  it('refuses a question on a topic Frapp never collects, and says which', async () => {
    const { service, forms } = setup();
    await expect(
      service.updateSettings(CHAPTER, ACTOR, {
        questions: [
          { id: 'q1', type: 'short_answer', title: 'What is your religion?' },
        ],
      }),
    ).rejects.toMatchObject({
      body: {
        code: 'interest_form.question.sensitive',
        message: expect.stringContaining('religion'),
      },
    });
    expect(forms.updateForm).not.toHaveBeenCalled();
  });

  it('refuses more than ten questions', async () => {
    const { service } = setup();
    const questions = Array.from({ length: 11 }, (_, i) => ({
      id: `q${i}`,
      type: 'short_answer',
      title: `Question ${i}`,
    }));
    await expect(
      service.updateSettings(CHAPTER, ACTOR, { questions }),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.questions.invalid' },
    });
  });

  it('saves questions in the chat form card shape, and a trimmed blurb', async () => {
    const { service, forms } = setup();
    await service.updateSettings(CHAPTER, ACTOR, {
      blurb: '  Rush with us.  ',
      questions: [
        {
          id: 'q1',
          type: 'multiple_choice',
          title: 'When can you meet?',
          required: true,
          options: [
            { id: 'a', label: 'Weekdays' },
            { id: 'b', label: 'Weekends' },
          ],
        },
      ],
    });
    expect(forms.updateForm).toHaveBeenCalledWith('form-1', CHAPTER, {
      blurb: 'Rush with us.',
      questions: [
        {
          id: 'q1',
          type: 'multiple_choice',
          title: 'When can you meet?',
          required: true,
          options: [
            { id: 'a', label: 'Weekdays' },
            { id: 'b', label: 'Weekends' },
          ],
        },
      ],
    });
  });

  it('folds a typed label to its stored shape and refuses a duplicate', async () => {
    const { service, forms } = setup();
    await service.addLabel(CHAPTER, ACTOR, ' Tabling Quad ');
    expect(forms.addLabel).toHaveBeenCalledWith('form-1', 'tabling-quad');

    forms.addLabel.mockResolvedValueOnce(null);
    await expect(
      service.addLabel(CHAPTER, ACTOR, 'tabling-quad'),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.label.exists' },
    });
  });
});

describe('InterestFormService — the public page', () => {
  it('answers 404 for a replaced form, an unknown slug and a malformed one alike', async () => {
    const { service, forms } = setup();
    forms.findBySlug.mockResolvedValueOnce(
      form({ replaced_at: '2026-11-24T01:00:00.000Z' }),
    );
    await expect(service.getPublic(SLUG)).rejects.toMatchObject({
      body: { code: 'interest_form.not_found' },
    });
    forms.findBySlug.mockResolvedValueOnce(null);
    await expect(service.getPublic(SLUG)).rejects.toMatchObject({
      body: { code: 'interest_form.not_found' },
    });
    await expect(service.getPublic('../etc')).rejects.toMatchObject({
      body: { code: 'interest_form.not_found' },
    });
  });

  it('shows only public fields, the approved consent text and the known label', async () => {
    const { service, forms } = setup();
    forms.findLabels.mockResolvedValue([
      { id: 'l', form_id: 'form-1', label: 'tabling-quad', created_at: '' },
    ]);
    const view = await service.getPublic(SLUG, 'Tabling-Quad');
    expect(view.source_label).toBe('tabling-quad');
    expect(view.chapter).toEqual({
      name: 'Phi Gamma Delta',
      university: 'RPI',
      mark_text: null,
      accent_color: '#3366ff',
    });
    expect(view.consent.version).toBe(INTEREST_FORM_CONSENT_VERSION);
    expect(view.consent.agree_label).toBe("I agree, and I'm 18 or older");
    expect(view.consent.runs.map((run) => run.text).join('')).toBe(
      interestFormConsentPlain({
        chapter: 'Phi Gamma Delta',
        school: 'RPI',
        council: 'RPI IFC',
      }),
    );
    expect(Object.keys(view).sort()).toEqual([
      'ask_referrer',
      'blurb',
      'chapter',
      'chapters',
      'consent',
      'is_open',
      'kind',
      'opens_at',
      'questions',
      'slug',
      'source_label',
      'verify',
    ]);

    const unknown = await service.getPublic(SLUG, 'somewhere-else');
    expect(unknown.source_label).toBeNull();
  });

  it('hides the questions while the form is closed', async () => {
    const { service, forms } = setup();
    forms.findBySlug.mockResolvedValue(form({ is_open: false }));
    const view = await service.getPublic(SLUG);
    expect(view.is_open).toBe(false);
    expect(view.questions).toEqual([]);
    await expect(
      service.startCode(SLUG, 'a@rpi.edu', '1.2.3.4'),
    ).rejects.toMatchObject({ body: { code: 'interest_form.closed' } });
  });

  it("sends a code under the form's ceilings, hashed, and never the code itself", async () => {
    const { service, forms, email } = setup();
    const sent = await service.startCode(SLUG, ' A@RPI.edu ', '1.2.3.4');
    expect(sent.email).toBe('a@rpi.edu');
    const call = forms.startCode.mock.calls[0][0];
    const mail = email.sendInterestFormCodeEmail.mock.calls[0][0];
    expect(call.codeHash).toBe(
      hashInterestFormSecret(call.codeSalt, mail.code),
    );
    expect(call.codeHash).not.toContain(mail.code);
    expect(call.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(call.maxPerIp).toBeGreaterThanOrEqual(50);
  });

  it("names the school's domains when an address is off them", async () => {
    const { service, forms, email } = setup();
    forms.startCode.mockResolvedValue({ ok: false, reason: 'wrong_domain' });
    await expect(
      service.startCode(SLUG, 'a@gmail.com', '1.2.3.4'),
    ).rejects.toMatchObject({
      body: {
        code: 'interest_form.email.wrong_domain',
        message: 'Use your RPI email, ending in @rpi.edu.',
      },
    });
    expect(email.sendInterestFormCodeEmail).not.toHaveBeenCalled();
  });

  it('answers 429 for a ceiling without saying whose', async () => {
    const { service, forms } = setup();
    forms.startCode.mockResolvedValue({
      ok: false,
      reason: 'ip_limit',
      retry_after_seconds: 600,
    });
    await expect(
      service.startCode(SLUG, 'a@rpi.edu', '1.2.3.4'),
    ).rejects.toMatchObject({
      status: 429,
      body: { code: 'interest_form.code.rate_limited' },
    });
  });

  it('undoes the code when its email does not go out', async () => {
    const { service, forms, email } = setup();
    email.sendInterestFormCodeEmail.mockResolvedValue(false);
    await expect(
      service.startCode(SLUG, 'a@rpi.edu', '1.2.3.4'),
    ).rejects.toMatchObject({ status: 503 });
    expect(forms.discardCode).toHaveBeenCalledWith('form-1', VERIFICATION);
  });

  it('fills in the details only after the code matched', async () => {
    const { service, forms } = setup();
    forms.confirmCode.mockResolvedValueOnce({
      ok: false,
      reason: 'wrong_code',
      attempts_left: 4,
    });
    await expect(
      service.confirmCode(SLUG, 'a@rpi.edu', '000000'),
    ).rejects.toMatchObject({ body: { code: 'interest_form.code.wrong' } });
    expect(forms.findPrefill).not.toHaveBeenCalled();

    forms.findPrefill.mockResolvedValue({
      first_name: 'Alex',
      last_name: 'Smith',
      preferred_name: null,
      class_year: 2030,
      phone: null,
    });
    const verified = await service.confirmCode(SLUG, 'a@rpi.edu', '123456');
    expect(verified.prefill?.first_name).toBe('Alex');
    expect(forms.findPrefill).toHaveBeenCalledWith(
      CHAPTER,
      ['school-1'],
      'a@rpi.edu',
    );
    const [id, secret] = verified.proof.split('.');
    expect(id).toBe(VERIFICATION);
    expect(forms.confirmCode.mock.calls[1][0].proofHash).toBe(
      hashInterestFormSecret(VERIFICATION, secret),
    );
  });
});

describe('InterestFormService — a submission', () => {
  it('refuses without the 18+ box, before writing anything', async () => {
    const { service, forms } = setup();
    await expect(
      service.submit(SLUG, { ...SUBMISSION, agree: false }),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.consent.required' },
    });
    expect(forms.submit).not.toHaveBeenCalled();
  });

  it('refuses a malformed proof and a missing required answer', async () => {
    const { service, forms } = setup();
    await expect(
      service.submit(SLUG, { ...SUBMISSION, proof: 'nope' }),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.proof.invalid' },
    });
    await expect(
      service.submit(SLUG, { ...SUBMISSION, answers: {} }),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.answers.invalid' },
    });
    expect(forms.submit).not.toHaveBeenCalled();
  });

  it('writes the whole submission in one call, with the consent record', async () => {
    const { service, forms } = setup();
    await service.submit(SLUG, SUBMISSION);
    expect(forms.submit).toHaveBeenCalledTimes(1);
    expect(forms.submit).toHaveBeenCalledWith({
      formId: 'form-1',
      verificationId: VERIFICATION,
      proofHash: hashInterestFormSecret(VERIFICATION, SECRET),
      firstName: 'Alex',
      lastName: 'Smith',
      preferredName: null,
      classYear: 2030,
      phone: null,
      answers: { q1: 'Physics' },
      referrerText: 'Sam Lee',
      sourceLabel: 'tabling-quad',
      consentVersion: INTEREST_FORM_CONSENT_VERSION,
      consentBoxes: [INTEREST_FORM_AGREE_BOX],
      withdrawTokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      withdrawTtlSeconds: 365 * 24 * 60 * 60,
    });
  });

  it('records the older words for a page that names no version', async () => {
    const { service, forms } = setup();
    await service.submit(SLUG, { ...SUBMISSION, consent_version: undefined });
    expect(forms.submit.mock.calls[0][0].consentVersion).toBe('2026-11-24');
  });

  it('drops the referrer when the form does not ask for one', async () => {
    const { service, forms } = setup();
    forms.findBySlug.mockResolvedValue(form({ ask_referrer: false }));
    await service.submit(SLUG, SUBMISSION);
    expect(forms.submit.mock.calls[0][0].referrerText).toBeNull();
  });

  it("tells rush:manage and the Recruitment settings' contacts who can see recruitment, then emails a receipt", async () => {
    const { service, forms, rbac, member, notifications, email } = setup();
    // The contacts role lives in the Recruitment settings (#6293; a Group
    // until then, #5973). Its holders who can see recruitment are told; a
    // holder who can't, and a viewer outside the role, are not.
    forms.findContactsRoleId.mockResolvedValue('role-contacts');
    rbac.getChapterMemberAccess.mockResolvedValue([
      member('manager', ['rush:manage', 'rush:view']),
      member('viewer', ['rush:view'], ['role-contacts']),
      member('pledge', ['members:view'], ['role-contacts']),
      member('other', ['rush:view'], ['role-else']),
      member('president', ['*']),
    ]);
    const done = await service.submit(SLUG, SUBMISSION);

    expect(forms.findContactsRoleId).toHaveBeenCalledWith(CHAPTER);

    expect(done).toEqual({ chapter_name: 'Phi Gamma Delta', chapters: [] });
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      CHAPTER,
      ['manager', 'viewer', 'president'],
      expect.objectContaining({
        title: 'New interest form',
        body: 'Alex Smith filled in your interest form.',
        data: { target: { screen: 'rush', candidateId: 'cand-1' } },
      }),
    );
    // Name only: no contact details and no answers in the push.
    const payload = notifications.notifyMembers.mock.calls[0][2];
    expect(JSON.stringify(payload)).not.toContain('a@rpi.edu');
    expect(JSON.stringify(payload)).not.toContain('Physics');
    expect(email.sendInterestFormReceiptEmail).toHaveBeenCalledWith({
      to: 'a@rpi.edu',
      chapterName: 'Phi Gamma Delta',
      formUrl: `https://app.frapp.live/f/${SLUG}`,
      councilName: 'RPI IFC',
      withdrawUrl: expect.stringMatching(
        /^https:\/\/app\.frapp\.live\/withdraw#[A-Za-z0-9_-]{43}$/,
      ),
    });
    // The link's token is never stored: only its hash, which it matches.
    const { withdrawUrl } = email.sendInterestFormReceiptEmail.mock.calls[0][0];
    const token = withdrawUrl.split('#')[1];
    expect(forms.submit.mock.calls[0][0].withdrawTokenHash).toBe(
      hashInterestFormSecret('interest-form-withdraw', token),
    );
  });

  it('puts a sign-up on the card for the day it was stored (#5985)', async () => {
    const { service, forms, signupsCard } = setup();
    await service.submit(SLUG, SUBMISSION);
    expect(forms.findFirstSubmission).toHaveBeenCalledWith(CHAPTER, 'cand-1');
    expect(signupsCard.addSignUp).toHaveBeenCalledWith(
      CHAPTER,
      new Date(SIGNED_UP),
    );
  });

  it('puts one who withdrew and signs up again on it, whose prospect is kept', async () => {
    const { service, forms, signupsCard } = setup();
    forms.submit.mockResolvedValue({
      ok: true,
      submission_id: 'sub-1',
      candidate_id: 'cand-1',
      candidate_created: false,
      email: 'a@rpi.edu',
    });
    await service.submit(SLUG, SUBMISSION);
    expect(signupsCard.addSignUp).toHaveBeenCalledTimes(1);
  });

  it("keeps the submission when its card can't be worked out", async () => {
    const { service, forms, email, signupsCard } = setup();
    forms.findFirstSubmission.mockRejectedValue(new Error('read failed'));
    await expect(service.submit(SLUG, SUBMISSION)).resolves.toEqual({
      chapter_name: 'Phi Gamma Delta',
      chapters: [],
    });
    expect(signupsCard.addSignUp).not.toHaveBeenCalled();
    expect(email.sendInterestFormReceiptEmail).toHaveBeenCalled();
  });

  it('says "updated" for a repeat submission, which the database matched', async () => {
    const { service, forms, notifications, signupsCard } = setup();
    forms.submit.mockResolvedValue({
      ok: true,
      submission_id: 'sub-2',
      candidate_id: 'cand-1',
      candidate_created: false,
      pushed_up: false,
      council_id: null,
      email: 'a@rpi.edu',
      display_name: 'Alex Smith',
    });
    await service.submit(SLUG, SUBMISSION);
    expect(notifications.notifyMembers.mock.calls[0][2].title).toBe(
      'Interest form updated',
    );
    expect(signupsCard.addSignUp).not.toHaveBeenCalled();
  });

  it('keeps the submission when telling the chapter fails', async () => {
    const { service, notifications } = setup();
    notifications.notifyMembers.mockRejectedValue(new Error('push down'));
    await expect(service.submit(SLUG, SUBMISSION)).resolves.toEqual({
      chapter_name: 'Phi Gamma Delta',
      chapters: [],
    });
  });

  it('answers a spent or expired proof with "verify again"', async () => {
    const { service, forms } = setup();
    forms.submit.mockResolvedValue({ ok: false, reason: 'bad_proof' });
    await expect(service.submit(SLUG, SUBMISSION)).rejects.toMatchObject({
      body: { code: 'interest_form.proof.invalid' },
    });
  });
});

describe('InterestFormService — the push-up', () => {
  it('emails each PNM that joined the master list', async () => {
    const { service, forms, email } = setup();
    forms.pushUpChapter.mockResolvedValue({
      council_id: COUNCIL,
      pushed: [{ pnm_id: 'p1', email: 'a@rpi.edu', first_name: 'Alex' }],
    });
    await expect(service.pushUpChapter(CHAPTER)).resolves.toBe(1);
    expect(email.sendInterestFormPushedUpEmail).toHaveBeenCalledWith({
      to: 'a@rpi.edu',
      chapterName: 'Phi Gamma Delta',
      councilName: 'RPI IFC',
    });
  });

  it('never throws: the link was already accepted', async () => {
    const { service, forms } = setup();
    forms.pushUpChapter.mockRejectedValue(new Error('db down'));
    await expect(service.pushUpChapter(CHAPTER)).resolves.toBe(0);
  });

  it('clears only the emails that went; the rest stay owed for the sweep', async () => {
    const { service, forms, email } = setup();
    forms.pushUpChapter.mockResolvedValue({
      council_id: COUNCIL,
      pushed: [
        { pnm_id: 'p1', email: 'a@rpi.edu', first_name: 'Alex' },
        { pnm_id: 'p2', email: 'b@rpi.edu', first_name: 'Bo' },
      ],
    });
    email.sendInterestFormPushedUpEmail
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await expect(service.pushUpChapter(CHAPTER)).resolves.toBe(2);
    expect(forms.markPushUpEmailed).toHaveBeenCalledWith(CHAPTER, ['p1']);
  });

  it('still counts the push when clearing the sent emails fails', async () => {
    const { service, forms } = setup();
    forms.pushUpChapter.mockResolvedValue({
      council_id: COUNCIL,
      pushed: [{ pnm_id: 'p1', email: 'a@rpi.edu', first_name: 'Alex' }],
    });
    forms.markPushUpEmailed.mockRejectedValueOnce(new Error('db blip'));
    await expect(service.pushUpChapter(CHAPTER)).resolves.toBe(1);
  });
});

describe('InterestFormService — retrying push-up emails (#5985)', () => {
  const owed = (
    over: Partial<ClaimedPushUpEmail> = {},
  ): ClaimedPushUpEmail => ({
    interest_id: 'i1',
    pnm_id: 'p1',
    chapter_id: CHAPTER,
    email: 'a@rpi.edu',
    first_name: 'Alex',
    chapter_name: 'Phi Gamma Delta',
    council_name: 'RPI IFC',
    attempts: 2,
    last_try: false,
    ...over,
  });

  it('sends each claimed email and clears the ones that went, by chapter', async () => {
    const { service, forms, email } = setup();
    forms.claimPushUpEmails.mockResolvedValue([
      owed(),
      owed({ interest_id: 'i2', pnm_id: 'p2', email: 'b@rpi.edu' }),
      owed({ interest_id: 'i3', pnm_id: 'p3', chapter_id: 'other' }),
    ]);
    email.sendInterestFormPushedUpEmail
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    await expect(service.retryPushUpEmails()).resolves.toEqual({
      sent: 2,
      failed: 1,
    });
    expect(email.sendInterestFormPushedUpEmail).toHaveBeenCalledWith({
      to: 'a@rpi.edu',
      chapterName: 'Phi Gamma Delta',
      councilName: 'RPI IFC',
    });
    expect(forms.markPushUpEmailed).toHaveBeenCalledWith(CHAPTER, ['p1']);
    expect(forms.markPushUpEmailed).toHaveBeenCalledWith('other', ['p3']);
    expect(forms.markPushUpEmailed).toHaveBeenCalledTimes(2);
  });

  it('owes nothing once the registration is gone: no council to name', async () => {
    const { service, forms, email } = setup();
    forms.claimPushUpEmails.mockResolvedValue([owed({ council_name: null })]);
    await expect(service.retryPushUpEmails()).resolves.toEqual({
      sent: 1,
      failed: 0,
    });
    expect(email.sendInterestFormPushedUpEmail).not.toHaveBeenCalled();
    expect(forms.markPushUpEmailed).toHaveBeenCalledWith(CHAPTER, ['p1']);
  });

  it('reports a failed try as tried again, and the last one as recorded not sent', async () => {
    const report = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    const { service, forms, email } = setup();
    email.sendInterestFormPushedUpEmail.mockResolvedValue(false);
    forms.claimPushUpEmails.mockResolvedValueOnce([owed()]);
    await service.retryPushUpEmails();
    expect(report).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        site: 'interest-form-push-up-email-retry',
        message: expect.stringContaining('each is tried again later'),
      }),
    );
    forms.claimPushUpEmails.mockResolvedValueOnce([
      owed({ attempts: 6, last_try: true }),
    ]);
    await service.retryPushUpEmails();
    expect(report).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.stringContaining(
          '1 reached the last try and stay recorded as not sent',
        ),
      }),
    );
    expect(forms.markPushUpEmailed).not.toHaveBeenCalled();
    report.mockRestore();
  });

  it("a clear that fails doesn't stop the other chapters' clears", async () => {
    const { service, forms } = setup();
    forms.claimPushUpEmails.mockResolvedValue([
      owed(),
      owed({ interest_id: 'i3', pnm_id: 'p3', chapter_id: 'other' }),
    ]);
    forms.markPushUpEmailed.mockRejectedValueOnce(new Error('db blip'));
    await expect(service.retryPushUpEmails()).resolves.toEqual({
      sent: 2,
      failed: 0,
    });
    expect(forms.markPushUpEmailed).toHaveBeenCalledWith('other', ['p3']);
  });

  it('does nothing when nothing is due', async () => {
    const { service, forms, email } = setup();
    await expect(service.retryPushUpEmails()).resolves.toEqual({
      sent: 0,
      failed: 0,
    });
    expect(forms.claimPushUpEmails).toHaveBeenCalledWith(50);
    expect(email.sendInterestFormPushedUpEmail).not.toHaveBeenCalled();
  });
});

describe("InterestFormService — a prospect's page: namesake and referrer (#5985)", () => {
  const CANDIDATE = 'cand-form';
  const latest = (over: Partial<InterestFormSubmission> = {}) =>
    ({
      id: 'sub-2',
      chapter_id: CHAPTER,
      candidate_id: CANDIDATE,
      created_at: '2026-12-01T00:00:00Z',
      email: 'a@rpi.edu',
      first_name: 'Alex',
      last_name: 'Smith',
      preferred_name: null,
      class_year: 2030,
      phone: null,
      source_label: null,
      referrer_text: 'Sam Lee',
      referrer_user_id: 'sam',
      referrer_confirmed_at: null,
      referrer_confirmed_by: null,
      link_candidate_id: null,
      answers: {},
      questions: [],
      ...over,
    }) as InterestFormSubmission;

  it('offers the hand-added namesake and says whether the referrer is confirmed', async () => {
    const { service, forms, users } = setup();
    forms.findLatestSubmission.mockResolvedValue(
      latest({ referrer_confirmed_at: '2026-12-02T00:00:00Z' }),
    );
    forms.findNamesakeOffer.mockResolvedValue({
      id: 'cand-manual',
      display_name: 'Alex Smith',
    });
    users.findById.mockResolvedValue({ id: 'sam', display_name: 'Sam Lee' });
    const view = await service.candidateForm(CHAPTER, CANDIDATE);
    expect(view).toMatchObject({
      referrer_suggestion: { user_id: 'sam', display_name: 'Sam Lee' },
      referrer_confirmed: true,
      namesake: { candidate_id: 'cand-manual', display_name: 'Alex Smith' },
    });
    expect(forms.findNamesakeOffer).toHaveBeenCalledWith(CHAPTER, CANDIDATE);
  });

  it('links the namesake and answers the prospect that remains', async () => {
    const { service, forms } = setup();
    forms.linkNamesake.mockResolvedValue({
      ok: true,
      candidate_id: 'cand-manual',
    });
    await expect(
      service.linkNamesake(CHAPTER, CANDIDATE, 'me'),
    ).resolves.toEqual({
      candidate_id: 'cand-manual',
    });
  });

  it('refuses a link no longer offered, and an unknown prospect', async () => {
    const { service, forms } = setup();
    forms.linkNamesake.mockResolvedValueOnce({
      ok: false,
      reason: 'no_namesake',
    });
    await expect(
      service.linkNamesake(CHAPTER, CANDIDATE, 'me'),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.namesake.gone' },
    });
    forms.linkNamesake.mockResolvedValueOnce({ ok: false, reason: 'has_bid' });
    await expect(
      service.linkNamesake(CHAPTER, CANDIDATE, 'me'),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.namesake.has_bid' },
    });
    forms.linkNamesake.mockResolvedValueOnce({
      ok: false,
      reason: 'vote_running',
    });
    await expect(
      service.linkNamesake(CHAPTER, CANDIDATE, 'me'),
    ).rejects.toMatchObject({
      body: {
        code: 'interest_form.namesake.in_vote',
        message:
          'The chapter is voting on one of them. Link them once the vote ends.',
      },
    });
    forms.linkNamesake.mockResolvedValueOnce({
      ok: false,
      reason: 'not_found',
    });
    await expect(
      service.linkNamesake(CHAPTER, CANDIDATE, 'me'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('dismisses an offered namesake, and refuses when none is offered', async () => {
    const { service, forms } = setup();
    await expect(
      service.dismissNamesake(CHAPTER, CANDIDATE, 'me'),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.namesake.gone' },
    });
    expect(forms.dismissNamesake).not.toHaveBeenCalled();
    forms.findNamesakeOffer.mockResolvedValue({
      id: 'cand-manual',
      display_name: 'Alex Smith',
    });
    await service.dismissNamesake(CHAPTER, CANDIDATE, 'me');
    expect(forms.dismissNamesake).toHaveBeenCalledWith(CHAPTER, CANDIDATE);
  });

  it.each([
    ['their own prospect', 'me', null],
    ['the hand-added one', null, 'me'],
  ])(
    'refuses a member linked to %s an answer about themself',
    async (_which, signedUpAs, addedAs) => {
      const { service, forms } = setup();
      forms.findProspectPair.mockResolvedValue([
        { id: CANDIDATE, user_id: signedUpAs },
        { id: 'cand-manual', user_id: addedAs },
      ]);
      forms.findLatestSubmission.mockResolvedValue(latest());
      forms.findNamesakeOffer.mockResolvedValue({
        id: 'cand-manual',
        display_name: 'Alex Smith',
      });
      await expect(
        service.linkNamesake(CHAPTER, CANDIDATE, 'me'),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        service.dismissNamesake(CHAPTER, CANDIDATE, 'me'),
      ).rejects.toMatchObject({ status: 403 });
      expect(forms.linkNamesake).not.toHaveBeenCalled();
      expect(forms.dismissNamesake).not.toHaveBeenCalled();
    },
  );

  it('refuses a referrer answer on their own prospect only', async () => {
    const { service, forms } = setup();
    forms.findLatestSubmission.mockResolvedValue(latest());
    forms.findProspectPair.mockResolvedValue([
      { id: CANDIDATE, user_id: 'me' },
    ]);
    for (const decision of ['confirm', 'dismiss'] as const) {
      await expect(
        service.decideReferrer(CHAPTER, CANDIDATE, 'me', decision),
      ).rejects.toMatchObject({ status: 403 });
    }
    expect(forms.confirmReferrer).not.toHaveBeenCalled();
    expect(forms.dismissReferrer).not.toHaveBeenCalled();
    // Whether the sign-up is them is still unanswered.
    forms.findProspectPair.mockResolvedValue([
      { id: CANDIDATE, user_id: null },
      { id: 'cand-manual', user_id: 'me' },
    ]);
    await service.decideReferrer(CHAPTER, CANDIDATE, 'me', 'confirm');
    expect(forms.confirmReferrer).toHaveBeenCalled();
  });

  it('confirms or dismisses the referrer on the newest submission', async () => {
    const { service, forms } = setup();
    forms.findLatestSubmission.mockResolvedValue(latest());
    await service.decideReferrer(CHAPTER, CANDIDATE, 'me', 'confirm');
    expect(forms.confirmReferrer).toHaveBeenCalledWith(CHAPTER, 'sub-2', 'me');
    await service.decideReferrer(CHAPTER, CANDIDATE, 'me', 'dismiss');
    expect(forms.dismissReferrer).toHaveBeenCalledWith(CHAPTER, 'sub-2');
  });

  it('refuses a referrer decision when no member is named, or no submission', async () => {
    const { service, forms } = setup();
    await expect(
      service.decideReferrer(CHAPTER, CANDIDATE, 'me', 'confirm'),
    ).rejects.toMatchObject({ status: 404 });
    forms.findLatestSubmission.mockResolvedValue(latest());
    forms.confirmReferrer.mockResolvedValueOnce(false);
    await expect(
      service.decideReferrer(CHAPTER, CANDIDATE, 'me', 'confirm'),
    ).rejects.toMatchObject({
      body: { code: 'interest_form.referrer.gone' },
    });
  });
});

describe('InterestFormService — the withdraw link', () => {
  const TOKEN = 'b'.repeat(43);

  it('shows the chapter for a live token, looked up by its hash', async () => {
    const { service, forms } = setup();
    await expect(service.previewWithdrawal(TOKEN)).resolves.toEqual({
      kind: 'chapter',
      chapter_name: 'Phi Gamma Delta',
      at_school: true,
    });
    expect(forms.previewWithdrawal).toHaveBeenCalledWith(
      hashInterestFormSecret('interest-form-withdraw', TOKEN),
    );
  });

  it('answers one refusal for a malformed, unknown or spent token', async () => {
    const { service, forms } = setup();
    await expect(service.previewWithdrawal('short')).rejects.toMatchObject({
      body: { code: 'interest_form.withdraw.invalid' },
    });
    expect(forms.previewWithdrawal).not.toHaveBeenCalled();
    forms.withdraw.mockResolvedValueOnce({ ok: false, reason: 'bad_token' });
    await expect(service.withdraw(TOKEN, 'chapter')).rejects.toMatchObject({
      body: { code: 'interest_form.withdraw.invalid' },
    });
  });

  it('withdraws or deletes in the scope the person picked', async () => {
    const { service, forms } = setup();
    await service.withdraw(TOKEN, 'everywhere');
    expect(forms.withdraw).toHaveBeenCalledWith(
      hashInterestFormSecret('interest-form-withdraw', TOKEN),
      'everywhere',
    );
  });
});

describe("InterestFormService — a council's form", () => {
  const councilSetup = (council: Partial<Chapter> = {}) => {
    const made = setup();
    made.chapters.findById.mockResolvedValue(
      chapter({
        id: COUNCIL,
        name: 'RPI IFC',
        kind: 'council',
        recruitment_model: 'open_bidding',
        ...council,
      }),
    );
    return made;
  };
  const TICKED = {
    ...SUBMISSION,
    answers: undefined,
    chapter_ids: ['ch-a', 'ch-b', 'ch-a'],
    left_chapter_ids: ['ch-c', 'ch-c'],
  };

  it('is written open on the first read, with who it lists and leaves off', async () => {
    const { service, forms } = councilSetup();
    forms.findLiveForm.mockResolvedValueOnce(null);
    forms.createForm.mockResolvedValueOnce(form({ is_open: true }));
    await expect(
      service.getCouncilSettings(COUNCIL, ACTOR),
    ).resolves.toMatchObject({
      form: { slug: SLUG, path: `/f/${SLUG}`, is_open: true },
      approved: true,
      takes_signups: true,
      chapters: 2,
      left_off: ['Off House'],
    });
    expect(forms.createForm).toHaveBeenCalledWith(
      COUNCIL,
      expect.any(String),
      ACTOR,
      true,
    );
  });

  it("refuses a council that doesn't recruit, and its page answers 404", async () => {
    const { service, forms } = councilSetup({ recruitment_model: 'none' });
    await expect(
      service.getCouncilSettings(COUNCIL, ACTOR),
    ).rejects.toMatchObject({ body: { code: 'council.recruitment_off' } });
    await expect(service.getPublic(SLUG)).rejects.toMatchObject({
      body: { code: 'interest_form.not_found' },
    });
    expect(forms.createForm).not.toHaveBeenCalled();
  });

  it('shows the chapters to pick from, and words that name the council and the school', async () => {
    const { service } = councilSetup();
    const page = await service.getPublic(SLUG);
    expect(page).toMatchObject({
      kind: 'council',
      is_open: true,
      opens_at: null,
      questions: [],
      ask_referrer: false,
      verify: { domains: ['rpi.edu'] },
    });
    expect(page.chapters.map((c) => c.name)).toEqual([
      'Alpha House',
      'Beta House',
    ]);
    const words = page.consent.runs.map((run) => run.text).join('');
    expect(words).toContain(
      'The council sees which chapters you picked, and which one you join. It can share these details with staff at Rensselaer Polytechnic Institute.',
    );
  });

  it.each([
    ['before the season', {}, true, '2027-01-11T14:00:00.000Z'],
    ['before approval', { approved: false }, true, null],
    ['once stopped', {}, false, null],
  ])(
    'takes nobody %s, and says when only if it knows',
    async (_when, state, isOpen, opensAt) => {
      const { service, forms } = councilSetup();
      forms.findBySlug.mockResolvedValue(form({ is_open: isOpen }));
      forms.findCouncilState.mockResolvedValue({
        ...COUNCIL_STATE,
        takes_signups: false,
        opens_at: '2027-01-11T14:00:00.000Z',
        ...state,
      });
      await expect(service.getPublic(SLUG)).resolves.toMatchObject({
        is_open: false,
        opens_at: opensAt,
        chapters: [],
      });
    },
  );

  it('ticks what the address already picked, once the code matched', async () => {
    const { service, forms } = councilSetup();
    forms.findCouncilPicks.mockResolvedValueOnce(['ch-b']);
    await expect(
      service.confirmCode(SLUG, 'A@rpi.edu', '123456'),
    ).resolves.toMatchObject({ chapter_ids: ['ch-b'] });
    expect(forms.findCouncilPicks).toHaveBeenCalledWith(COUNCIL, 'a@rpi.edu');
    expect(forms.findPrefill).toHaveBeenCalledWith(
      COUNCIL,
      ['school-1'],
      'a@rpi.edu',
    );
  });

  it('sends each pick once, tells only a chapter they are new to, and emails the names', async () => {
    const { service, forms, notifications, signupsCard, email } =
      councilSetup();
    await expect(service.submit(SLUG, TICKED)).resolves.toEqual({
      chapter_name: 'RPI IFC',
      chapters: ['Alpha House', 'Beta House'],
    });
    expect(forms.submit).not.toHaveBeenCalled();
    expect(forms.submitToCouncil.mock.calls[0][0]).toMatchObject({
      chapterIds: ['ch-a', 'ch-b'],
      leftChapterIds: ['ch-c'],
      sourceLabel: 'tabling-quad',
      consentVersion: INTEREST_FORM_CONSENT_VERSION,
    });
    expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      'ch-b',
      ['manager'],
      expect.objectContaining({
        title: 'New sign-up',
        body: 'Alex Smith picked your chapter on the RPI IFC form.',
        data: { target: { screen: 'rush', candidateId: 'cand-b' } },
      }),
    );
    expect(signupsCard.addSignUp).toHaveBeenCalledTimes(1);
    expect(signupsCard.addSignUp).toHaveBeenCalledWith(
      'ch-b',
      new Date(SIGNED_UP),
    );
    expect(email.sendInterestFormReceiptEmail).not.toHaveBeenCalled();
    expect(email.sendCouncilFormReceiptEmail).toHaveBeenCalledWith({
      to: 'a@rpi.edu',
      councilName: 'RPI IFC',
      chapterNames: ['Alpha House', 'Beta House'],
      formUrl: `https://app.frapp.live/f/${SLUG}`,
      withdrawUrl: expect.stringMatching(
        /^https:\/\/app\.frapp\.live\/withdraw#[A-Za-z0-9_-]{43}$/,
      ),
    });
  });

  it('stands when a chapter could not be told', async () => {
    const { service, notifications } = councilSetup();
    notifications.notifyMembers.mockRejectedValueOnce(new Error('push down'));
    await expect(service.submit(SLUG, TICKED)).resolves.toMatchObject({
      chapter_name: 'RPI IFC',
    });
  });

  it.each([
    ['chapters_changed', 'interest_form.chapters.changed'],
    ['form_closed', 'interest_form.closed'],
    ['consent_outdated', 'interest_form.consent.required'],
    ['bad_proof', 'interest_form.proof.invalid'],
    ['wrong_domain', 'interest_form.verification_unavailable'],
  ])('answers %s with %s, and emails nobody', async (reason, code) => {
    const { service, forms, email } = councilSetup();
    forms.submitToCouncil.mockResolvedValueOnce({ ok: false, reason });
    await expect(service.submit(SLUG, TICKED)).rejects.toMatchObject({
      body: { code },
    });
    expect(email.sendCouncilFormReceiptEmail).not.toHaveBeenCalled();
  });
});
