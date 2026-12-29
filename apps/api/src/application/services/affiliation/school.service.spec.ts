import { createHash } from 'node:crypto';
import {
  SCHOOL_CODE_LENGTH,
  SCHOOL_CODE_MAX_ATTEMPTS,
  SCHOOL_CODE_RESEND_SECONDS,
  SCHOOL_CODE_TTL_SECONDS,
  SCHOOL_CODE_WINDOW_SECONDS,
  SCHOOL_CODES_PER_ACCOUNT,
  SCHOOL_CODES_PER_ADDRESS,
  SCHOOL_CODES_PER_IP,
  SCHOOL_REFUSAL,
  SCHOOL_STEP_COPY,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { School, SchoolMember } from '#domain/entities/school.entity';
import {
  SCHOOL_CHAPTERS_LIMIT,
  SchoolService,
  hashCodeIp,
  hashSchoolCode,
  hashSchoolCodeIp,
} from './school.service';
import { DomainError } from '#domain/errors/domain-error';

const SCHOOL_ID = '9dbf89e9-f9eb-4705-8f12-4b24b5577b80';
const USER_ID = 'user-1';

function school(overrides: Partial<School> = {}): School {
  return {
    id: SCHOOL_ID,
    name: 'Rensselaer Polytechnic Institute',
    short_name: 'RPI',
    aliases: ['Rensselaer'],
    status: 'verified',
    directory_university: 'Rensselaer Polytechnic Institute',
    created_by: null,
    created_at: '2026-11-23T00:00:00Z',
    updated_at: '2026-11-23T00:00:00Z',
    ...overrides,
  };
}

function membership(overrides: Partial<SchoolMember> = {}): SchoolMember {
  return {
    id: 'm-1',
    school_id: SCHOOL_ID,
    user_id: USER_ID,
    status: 'member',
    verified_via: 'email_code',
    verified_email: 'student@rpi.edu',
    verified_at: '2026-11-23T00:00:00Z',
    directory_visibility: 'hidden',
    left_at: null,
    created_at: '2026-11-23T00:00:00Z',
    ...overrides,
  };
}

/** The refusal's body, from whatever the promise rejected with. */
async function refusal(promise: Promise<unknown>) {
  const error = await promise.then(
    () => {
      throw new Error('expected a refusal');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  const http = error as DomainError;
  return {
    status: http.getStatus(),
    body: http.getResponse() as {
      code: string;
      message: string;
      [key: string]: unknown;
    },
  };
}

describe('SchoolService', () => {
  let repo: jest.Mocked<ISchoolRepository>;
  let email: jest.Mocked<IEmailProvider>;
  let affiliations: {
    proposeSchoolLink: jest.Mock;
    findLiveSchoolLinks: jest.Mock;
    setSchoolLinkStatus: jest.Mock;
  };
  let service: SchoolService;

  beforeEach(() => {
    repo = {
      search: jest.fn().mockResolvedValue([]),
      findById: jest.fn().mockResolvedValue(school()),
      findByIds: jest.fn().mockResolvedValue([school()]),
      findCurrentSlugs: jest
        .fn()
        .mockResolvedValue(new Map([[SCHOOL_ID, 'rpi']])),
      findVerifiedDomains: jest
        .fn()
        .mockResolvedValue(new Map([[SCHOOL_ID, ['rpi.edu']]])),
      findLiveMembershipsByUser: jest.fn().mockResolvedValue([]),
      findLiveVerifiedEmailsByUsers: jest.fn().mockResolvedValue(new Map()),
      findLiveEmailsAtSchool: jest.fn().mockResolvedValue(new Map()),
      findLiveMembership: jest.fn().mockResolvedValue(membership()),
      findLatestVerification: jest.fn().mockResolvedValue({
        id: 'v-1',
        email: 'student@rpi.edu',
        code_salt: 'salt',
        expires_at: '2026-11-23T00:10:00Z',
      }),
      startVerification: jest.fn().mockResolvedValue({
        ok: true,
        id: 'v-1',
        expires_at: '2026-11-23T00:10:00Z',
      }),
      confirmVerification: jest
        .fn()
        .mockResolvedValue({ ok: true, member_id: 'm-1' }),
      holdSignInAddress: jest
        .fn()
        .mockResolvedValue({ ok: true, member_id: 'm-1' }),
      discardVerification: jest.fn().mockResolvedValue(undefined),
      findSchoolIdForDirectoryRow: jest.fn().mockResolvedValue(SCHOOL_ID),
      findSchoolIdsForEmail: jest.fn().mockResolvedValue([]),
      findSchoolIdsForDomain: jest.fn().mockResolvedValue([]),
      findChaptersAtSchools: jest.fn().mockResolvedValue([]),
    };
    email = {
      sendInviteEmail: jest.fn().mockResolvedValue(true),
      sendSchoolCodeEmail: jest.fn().mockResolvedValue(true),
      sendContactEmailCode: jest.fn().mockResolvedValue(true),
      sendWaitlistJoinedEmail: jest.fn().mockResolvedValue(true),
      sendCouncilWaitingEmail: jest.fn().mockResolvedValue(true),
      sendCouncilDecisionEmail: jest.fn().mockResolvedValue(true),
      sendCouncilSchoolShareEmail: jest.fn().mockResolvedValue(true),
      sendInterestFormCodeEmail: jest.fn().mockResolvedValue(true),
      sendInterestFormReceiptEmail: jest.fn().mockResolvedValue(true),
      sendCouncilFormReceiptEmail: jest.fn().mockResolvedValue(true),
      sendInterestFormPushedUpEmail: jest.fn().mockResolvedValue(true),
      sendCouncilAskEmail: jest.fn().mockResolvedValue(true),
      sendCouncilChapterInviteEmail: jest.fn().mockResolvedValue(true),
      sendJoinRequestEmail: jest.fn().mockResolvedValue(true),
      sendSuggestionEmail: jest.fn().mockResolvedValue(true),
      sendSharedReportEmail: jest.fn().mockResolvedValue(true),
      sendBillingReminderEmail: jest.fn(),
      sendPlanCanceledEmail: jest.fn(),
    };
    affiliations = {
      proposeSchoolLink: jest.fn().mockResolvedValue(true),
      findLiveSchoolLinks: jest
        .fn()
        .mockResolvedValue([
          { id: 'sl-1', school_id: SCHOOL_ID, status: 'proposed' },
        ]),
      setSchoolLinkStatus: jest
        .fn()
        .mockResolvedValue({ ok: true, link: { id: 'sl-1' } }),
    };
    service = new SchoolService(
      repo,
      email,
      affiliations as unknown as IAffiliationRepository,
    );
  });

  describe('search', () => {
    it('asks nothing for under two characters', async () => {
      await expect(service.search(' r ')).resolves.toEqual([]);
      expect(repo.search).not.toHaveBeenCalled();
    });

    it('passes the trimmed query and the cap', async () => {
      await service.search('  rens ');
      expect(repo.search).toHaveBeenCalledWith('rens', 20);
    });
  });

  describe('startVerification', () => {
    it('emails a six-digit code and stores only its salted hash', async () => {
      const sent = await service.startVerification(
        USER_ID,
        SCHOOL_ID,
        '  Student@RPI.edu ',
        '203.0.113.9',
      );

      const call = repo.startVerification.mock.calls[0][0];
      const mail = email.sendSchoolCodeEmail.mock.calls[0][0];
      expect(mail.code).toMatch(new RegExp(`^\\d{${SCHOOL_CODE_LENGTH}}$`));
      expect(mail).toMatchObject({
        to: 'student@rpi.edu',
        schoolName: 'Rensselaer Polytechnic Institute',
        validMinutes: SCHOOL_CODE_TTL_SECONDS / 60,
      });
      expect(call.codeHash).toBe(hashSchoolCode(call.codeSalt, mail.code));
      expect(JSON.stringify(call)).not.toContain(mail.code);
      expect(call).toMatchObject({
        userId: USER_ID,
        schoolId: SCHOOL_ID,
        email: 'student@rpi.edu',
        ipHash: hashSchoolCodeIp('203.0.113.9'),
        ttlSeconds: SCHOOL_CODE_TTL_SECONDS,
        windowSeconds: SCHOOL_CODE_WINDOW_SECONDS,
        maxPerAddress: SCHOOL_CODES_PER_ADDRESS,
        maxPerIp: SCHOOL_CODES_PER_IP,
        maxPerAccount: SCHOOL_CODES_PER_ACCOUNT,
        cooldownSeconds: SCHOOL_CODE_RESEND_SECONDS,
      });
      expect(call.ipHash).not.toContain('203.0.113.9');
      expect(sent).toEqual({
        email: 'student@rpi.edu',
        expires_at: '2026-11-23T00:10:00Z',
        resend_after_seconds: SCHOOL_CODE_RESEND_SECONDS,
      });
    });

    it('sends a school with no domain on record its code: the database checks the address', async () => {
      repo.findById.mockResolvedValue(school({ status: 'unverified' }));
      repo.findVerifiedDomains.mockResolvedValue(new Map());

      await service.startVerification(
        USER_ID,
        SCHOOL_ID,
        'student@example.edu',
        undefined,
      );

      expect(repo.startVerification).toHaveBeenCalled();
      expect(email.sendSchoolCodeEmail).toHaveBeenCalled();
    });

    it('says .edu when a school with no domain on record is given another address', async () => {
      repo.findVerifiedDomains.mockResolvedValue(new Map());
      repo.startVerification.mockResolvedValue({
        ok: false,
        reason: 'wrong_domain',
      });

      const { status, body } = await refusal(
        service.startVerification(USER_ID, SCHOOL_ID, 'a@gmail.com', undefined),
      );

      expect(status).toBe(400);
      expect(body.message).toMatch(/, ending in \.edu\.$/);
    });

    it('answers 404 for a school that is unknown or suspended', async () => {
      repo.findById.mockResolvedValueOnce(null);
      expect(
        (
          await refusal(
            service.startVerification(
              USER_ID,
              SCHOOL_ID,
              'a@rpi.edu',
              undefined,
            ),
          )
        ).body.code,
      ).toBe(SCHOOL_REFUSAL.notFound);

      repo.findById.mockResolvedValueOnce(school({ status: 'suspended' }));
      expect(
        (
          await refusal(
            service.startVerification(
              USER_ID,
              SCHOOL_ID,
              'a@rpi.edu',
              undefined,
            ),
          )
        ).status,
      ).toBe(404);
    });

    it('refuses an address on another domain with the domains to use', async () => {
      repo.startVerification.mockResolvedValue({
        ok: false,
        reason: 'wrong_domain',
      });

      const { status, body } = await refusal(
        service.startVerification(USER_ID, SCHOOL_ID, 'a@gmail.com', undefined),
      );

      expect(status).toBe(400);
      expect(body).toEqual({
        code: SCHOOL_REFUSAL.wrongDomain,
        message:
          'Use your Rensselaer Polytechnic Institute email, ending in @rpi.edu.',
      });
      expect(email.sendSchoolCodeEmail).not.toHaveBeenCalled();
    });

    it('says how long to wait inside the resend minute', async () => {
      repo.startVerification.mockResolvedValue({
        ok: false,
        reason: 'cooldown',
        retry_after_seconds: 42,
      });

      const { status, body } = await refusal(
        service.startVerification(USER_ID, SCHOOL_ID, 'a@rpi.edu', undefined),
      );

      expect(status).toBe(429);
      expect(body).toMatchObject({
        code: SCHOOL_REFUSAL.cooldown,
        message: 'Too many codes asked for. Try again in 42 seconds.',
      });
    });

    it.each(['address_limit', 'ip_limit', 'account_limit'] as const)(
      'answers %s with one 429 that names no ceiling',
      async (reason) => {
        repo.startVerification.mockResolvedValue({
          ok: false,
          reason,
          retry_after_seconds: 1500,
        });

        const { status, body } = await refusal(
          service.startVerification(USER_ID, SCHOOL_ID, 'a@rpi.edu', undefined),
        );

        expect(status).toBe(429);
        expect(body.code).toBe(SCHOOL_REFUSAL.rateLimited);
        expect(body.message).toBe(
          'Too many codes asked for. Try again in 25 minutes.',
        );
        expect(email.sendSchoolCodeEmail).not.toHaveBeenCalled();
      },
    );

    it('answers 503 when the email did not go out, and discards the unsent code', async () => {
      email.sendSchoolCodeEmail.mockResolvedValue(false);

      const { status, body } = await refusal(
        service.startVerification(USER_ID, SCHOOL_ID, 'a@rpi.edu', undefined),
      );

      expect(status).toBe(503);
      expect(body.code).toBe(SCHOOL_REFUSAL.sendFailed);
      // Neither spends the ceilings nor hides the code already sent.
      expect(repo.discardVerification).toHaveBeenCalledWith(USER_ID, 'v-1');
    });

    it.each(['"a@rpi.edu@x"@evil.com', 'a b@rpi.edu', 'a@rpi'])(
      'refuses %s, which is not a plain address, before anything is written',
      async (address) => {
        const { status, body } = await refusal(
          service.startVerification(USER_ID, SCHOOL_ID, address, undefined),
        );

        expect(status).toBe(400);
        expect(body).toEqual({
          code: SCHOOL_REFUSAL.invalidEmail,
          message: SCHOOL_STEP_COPY.notAnEmail,
        });
        expect(repo.startVerification).not.toHaveBeenCalled();
        expect(email.sendSchoolCodeEmail).not.toHaveBeenCalled();
      },
    );

    it('skips only the IP ceiling when there is no IP', async () => {
      await service.startVerification(USER_ID, SCHOOL_ID, 'a@rpi.edu', '');
      expect(repo.startVerification.mock.calls[0][0].ipHash).toBeNull();
    });
  });

  describe('confirmVerification', () => {
    it("hashes the typed code with the open code's salt and returns the school", async () => {
      const mine = await service.confirmVerification(
        USER_ID,
        SCHOOL_ID,
        ' 123456 ',
      );

      expect(repo.confirmVerification).toHaveBeenCalledWith({
        userId: USER_ID,
        schoolId: SCHOOL_ID,
        verificationId: 'v-1',
        codeHash: hashSchoolCode('salt', '123456'),
        maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
      });
      expect(mine).toEqual({
        school: {
          id: SCHOOL_ID,
          name: 'Rensselaer Polytechnic Institute',
          short_name: 'RPI',
          slug: 'rpi',
          verifiable: true,
          email_domains: ['rpi.edu'],
        },
        status: 'member',
        verified_email: 'student@rpi.edu',
        verified_at: '2026-11-23T00:00:00Z',
      });
    });

    it('asks for a code first when none is open', async () => {
      repo.findLatestVerification.mockResolvedValue(null);

      const { status, body } = await refusal(
        service.confirmVerification(USER_ID, SCHOOL_ID, '123456'),
      );

      expect(status).toBe(400);
      expect(body.code).toBe(SCHOOL_REFUSAL.noCode);
      expect(repo.confirmVerification).not.toHaveBeenCalled();
    });

    it.each([
      ['wrong_code', 400, SCHOOL_REFUSAL.wrongCode],
      ['expired', 400, SCHOOL_REFUSAL.expired],
      ['too_many_attempts', 429, SCHOOL_REFUSAL.tooManyAttempts],
      ['address_taken', 409, SCHOOL_REFUSAL.emailTaken],
      ['school_not_verifiable', 404, SCHOOL_REFUSAL.notFound],
      ['no_code', 400, SCHOOL_REFUSAL.noCode],
    ] as const)('answers %s with %d %s', async (reason, status, code) => {
      repo.confirmVerification.mockResolvedValue({
        ok: false,
        reason,
        attempts_left: 3,
      });

      const answer = await refusal(
        service.confirmVerification(USER_ID, SCHOOL_ID, '000000'),
      );

      expect(answer.status).toBe(status);
      expect(answer.body.code).toBe(code);
      expect(answer.body.message).toMatch(/^[A-Z]/);
    });
  });

  it('answers the written membership when the read-back misses, rather than an error', async () => {
    repo.findLiveMembership.mockResolvedValue(null);

    const mine = await service.confirmVerification(
      USER_ID,
      SCHOOL_ID,
      '123456',
    );

    expect(mine).toMatchObject({
      school: { id: SCHOOL_ID },
      status: 'member',
      verified_email: 'student@rpi.edu',
    });
  });

  describe('confirmSignInAddress (#8757)', () => {
    it('makes them a member by the address their sign-in verified, with no code', async () => {
      repo.findLiveMembership.mockResolvedValue(
        membership({ verified_via: 'sso' }),
      );

      const mine = await service.confirmSignInAddress(
        USER_ID,
        SCHOOL_ID,
        'student@rpi.edu',
      );

      expect(repo.holdSignInAddress).toHaveBeenCalledWith(
        USER_ID,
        SCHOOL_ID,
        'student@rpi.edu',
      );
      expect(mine).toMatchObject({
        school: { id: SCHOOL_ID },
        verified_email: 'student@rpi.edu',
      });
      expect(email.sendSchoolCodeEmail).not.toHaveBeenCalled();
    });

    it('refuses a sign-in with no verified address, writing nothing', async () => {
      const { status, body } = await refusal(
        service.confirmSignInAddress(USER_ID, SCHOOL_ID, null),
      );

      expect(status).toBe(400);
      expect(body.code).toBe(SCHOOL_REFUSAL.wrongDomain);
      expect(repo.holdSignInAddress).not.toHaveBeenCalled();
    });

    it.each([
      ['school_not_verifiable', 400, SCHOOL_REFUSAL.wrongDomain],
      ['address_taken', 409, SCHOOL_REFUSAL.emailTaken],
    ] as const)('answers %s with %d %s', async (reason, status, code) => {
      repo.holdSignInAddress.mockResolvedValue({ ok: false, reason });

      const answer = await refusal(
        service.confirmSignInAddress(USER_ID, SCHOOL_ID, 'me@example.com'),
      );

      expect(answer.status).toBe(status);
      expect(answer.body.code).toBe(code);
    });

    it('answers 404 for a suspended school', async () => {
      repo.findById.mockResolvedValue(school({ status: 'suspended' }));

      const { status } = await refusal(
        service.confirmSignInAddress(USER_ID, SCHOOL_ID, 'student@rpi.edu'),
      );

      expect(status).toBe(404);
      expect(repo.holdSignInAddress).not.toHaveBeenCalled();
    });
  });

  describe('listForDomain (#8757)', () => {
    it('answers every school that shares the domain, by name, but a suspended one', async () => {
      repo.findSchoolIdsForDomain.mockResolvedValue(['s-b', 's-a', 's-x']);
      repo.findByIds.mockResolvedValue([
        school({ id: 's-b', name: 'Westbrook North' }),
        school({ id: 's-a', name: 'Westbrook East' }),
        school({ id: 's-x', name: 'Westbrook Closed', status: 'suspended' }),
      ]);

      const found = await service.listForDomain(' Westbrook.EDU ');

      expect(repo.findSchoolIdsForDomain).toHaveBeenCalledWith('westbrook.edu');
      expect(found.map(({ name }) => name)).toEqual([
        'Westbrook East',
        'Westbrook North',
      ]);
    });

    it("answers nothing for nobody's domain, and reads no school", async () => {
      await expect(service.listForDomain('example.com')).resolves.toEqual([]);
      expect(repo.findByIds).not.toHaveBeenCalled();
    });
  });

  describe('listMine', () => {
    it('asks nothing more when the person has no school', async () => {
      await expect(service.listMine(USER_ID)).resolves.toEqual([]);
      expect(repo.findByIds).not.toHaveBeenCalled();
    });

    it('returns each live membership with its school', async () => {
      repo.findLiveMembershipsByUser.mockResolvedValue([membership()]);

      const [mine] = await service.listMine(USER_ID);

      expect(repo.findLiveMembershipsByUser).toHaveBeenCalledWith(USER_ID);
      expect(mine.school).toMatchObject({ slug: 'rpi', verifiable: true });
    });
  });

  describe('listMyChapters (#7767)', () => {
    const WESTBROOK = {
      id: 'ch-west',
      name: 'Westbrook',
      org_letters: null,
      member_count: 38,
    };

    it("lists the chapters at the school where the caller verified, before the email's domain", async () => {
      repo.findLiveMembershipsByUser.mockResolvedValue([membership()]);
      repo.findChaptersAtSchools.mockResolvedValue([WESTBROOK]);

      await expect(
        service.listMyChapters(USER_ID, 'someone@other.edu'),
      ).resolves.toEqual([WESTBROOK]);
      expect(repo.findSchoolIdsForEmail).not.toHaveBeenCalled();
      expect(repo.findByIds).toHaveBeenCalledWith([SCHOOL_ID]);
      expect(repo.findChaptersAtSchools).toHaveBeenCalledWith(
        [school()],
        SCHOOL_CHAPTERS_LIMIT,
      );
    });

    it("falls back to the school whose verified domain covers the caller's email", async () => {
      repo.findSchoolIdsForEmail.mockResolvedValue([SCHOOL_ID]);
      repo.findChaptersAtSchools.mockResolvedValue([WESTBROOK]);

      await expect(
        service.listMyChapters(USER_ID, 'student@cs.rpi.edu'),
      ).resolves.toEqual([WESTBROOK]);
      expect(repo.findSchoolIdsForEmail).toHaveBeenCalledWith(
        'student@cs.rpi.edu',
      );
    });

    it('answers nothing, and reads no chapter, with no school and no verified email', async () => {
      await expect(service.listMyChapters(USER_ID, null)).resolves.toEqual([]);
      expect(repo.findSchoolIdsForEmail).not.toHaveBeenCalled();
      expect(repo.findChaptersAtSchools).not.toHaveBeenCalled();
    });

    it('lists nothing at a suspended school', async () => {
      repo.findLiveMembershipsByUser.mockResolvedValue([membership()]);
      repo.findByIds.mockResolvedValue([school({ status: 'suspended' })]);

      await expect(service.listMyChapters(USER_ID, null)).resolves.toEqual([]);
      expect(repo.findChaptersAtSchools).not.toHaveBeenCalled();
    });
  });

  describe('linkFoundersSchool (#8875)', () => {
    const confirmed = () =>
      expect(affiliations.setSchoolLinkStatus).toHaveBeenCalledWith(
        'ch-1',
        'sl-1',
        'active',
        USER_ID,
      );

    it("confirms the directory row's school, as the founder", async () => {
      await expect(
        service.linkFoundersSchool('ch-1', { directoryId: 'dir-1' }, USER_ID),
      ).resolves.toBe(SCHOOL_ID);
      expect(affiliations.proposeSchoolLink).toHaveBeenCalledWith(
        'ch-1',
        SCHOOL_ID,
        USER_ID,
      );
      confirmed();
    });

    it('confirms the school picked for a chapter added by hand', async () => {
      await expect(
        service.linkFoundersSchool('ch-1', { schoolId: SCHOOL_ID }, USER_ID),
      ).resolves.toBe(SCHOOL_ID);
      expect(repo.findSchoolIdForDirectoryRow).not.toHaveBeenCalled();
      confirmed();
    });

    it('links nothing when the row has no school', async () => {
      repo.findSchoolIdForDirectoryRow.mockResolvedValue(null);

      await expect(
        service.linkFoundersSchool('ch-1', { directoryId: 'dir-1' }, USER_ID),
      ).resolves.toBeNull();
      expect(affiliations.proposeSchoolLink).not.toHaveBeenCalled();
    });

    it.each([
      ['unknown', null],
      ['suspended', school({ status: 'suspended' })],
    ])('links nothing to an %s school', async (_which, found) => {
      repo.findById.mockResolvedValue(found);

      await expect(
        service.linkFoundersSchool('ch-1', { schoolId: SCHOOL_ID }, USER_ID),
      ).resolves.toBeNull();
      expect(affiliations.proposeSchoolLink).not.toHaveBeenCalled();
    });

    it('fails loudly when the database refuses the confirm', async () => {
      affiliations.setSchoolLinkStatus.mockResolvedValue({
        ok: false,
        reason: 'invalid_transition',
      });

      await expect(
        service.linkFoundersSchool('ch-1', { schoolId: SCHOOL_ID }, USER_ID),
      ).rejects.toThrow('invalid_transition');
    });
  });

  describe('hashCodeIp', () => {
    it('hashes distinct IPv6 addresses in the same /64 prefix identically', () => {
      const a = hashSchoolCodeIp('2001:db8:abcd:1234::1');
      const b = hashSchoolCodeIp('2001:db8:abcd:1234::2');
      const normalized = hashSchoolCodeIp('2001:db8:abcd:1234::/64');
      const otherPrefix = hashSchoolCodeIp('2001:db8:abcd:5678::1');

      expect(a).not.toBeNull();
      expect(a).toBe(b);
      expect(a).toBe(normalized);
      expect(a).not.toBe(otherPrefix);
    });

    it('normalizes IPv4-mapped IPv6 addresses to match their IPv4 address', () => {
      expect(hashSchoolCodeIp('::ffff:203.0.113.9')).toBe(
        hashSchoolCodeIp('203.0.113.9'),
      );
    });

    it('preserves the pre-existing SHA-256 hash for IPv4 addresses', () => {
      const expectedSchool = createHash('sha256')
        .update('school-code-ip:203.0.113.9')
        .digest('hex');
      const expectedForm = createHash('sha256')
        .update('interest-form-ip:203.0.113.9')
        .digest('hex');

      expect(hashSchoolCodeIp('203.0.113.9')).toBe(expectedSchool);
      expect(hashCodeIp('203.0.113.9', 'interest-form-ip')).toBe(expectedForm);
    });

    it('keeps hash scopes separate for the same IP', () => {
      expect(hashCodeIp('2001:db8:abcd:1234::1', 'school-code-ip')).not.toBe(
        hashCodeIp('2001:db8:abcd:1234::1', 'interest-form-ip'),
      );
    });

    it('returns null when the IP is undefined or empty', () => {
      expect(hashSchoolCodeIp(undefined)).toBeNull();
      expect(hashSchoolCodeIp('')).toBeNull();
      expect(hashSchoolCodeIp('   ')).toBeNull();
    });
  });
});
