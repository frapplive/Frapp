import { createHash, randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { normalizeIp } from '@nestjs/throttler';
import { IPV6_BUCKET_PREFIX } from '#domain/constants/ip-bucketing';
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
  SCHOOL_REFUSAL_COPY,
  SCHOOL_SEARCH_MIN_LENGTH,
  SCHOOL_STEP_COPY,
  isPlainSchoolEmail,
  schoolRateLimitedLine,
  schoolWrongDomainLine,
} from '@repo/validation';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import { EMAIL_PROVIDER } from '#domain/adapters/email.interface';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import type {
  School,
  SchoolChapterListing,
  SchoolMember,
  SchoolMemberStatus,
} from '#domain/entities/school.entity';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
  RateLimitedError,
  ServerError,
  UnavailableError,
} from '#domain/errors/domain-error';
import { linkSchoolAsOfficer } from './school-link';

/** A school as the onboarding step lists it. */
export interface SchoolSummary {
  id: string;
  name: string;
  short_name: string;
  slug: string | null;
  verifiable: boolean;
  email_domains: string[];
}

/** One of the caller's verified schools. */
export interface MySchool {
  school: SchoolSummary;
  status: SchoolMemberStatus;
  verified_email: string | null;
  verified_at: string;
}

/** A code that went out. */
export interface SentSchoolCode {
  email: string;
  expires_at: string;
  resend_after_seconds: number;
}

/** Find your chapter lists at most this many of a school's chapters. */
export const SCHOOL_CHAPTERS_LIMIT = 10;

/** Search answers at most this many schools. */
export const SCHOOL_SEARCH_LIMIT = 20;

/** A salted SHA-256 of a code, hex. Exported for the specs. */
export function hashSchoolCode(salt: string, code: string): string {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

/**
 * The IP the ceilings count by, hashed so the raw address isn't in the table.
 * Unkeyed, so it isn't anonymous: every IPv4 address can be hashed and
 * matched. The rows go a day after they're made. Null when Express has none
 * (a test request), which skips the IP ceiling only.
 */
export function hashSchoolCodeIp(ip: string | undefined): string | null {
  return hashCodeIp(ip, 'school-code-ip');
}

/**
 * {@link hashSchoolCodeIp} for another code's ceilings, under its own
 * prefix so the two sets of counts never share a key (the interest form,
 * #5977). The same caveat: unkeyed, so not anonymous.
 */
export function hashCodeIp(
  ip: string | undefined,
  scope: string,
): string | null {
  const value = ip?.trim();
  if (!value) return null;
  const normalized = normalizeIp(value, IPV6_BUCKET_PREFIX);
  return createHash('sha256').update(`${scope}:${normalized}`).digest('hex');
}

function summaryOf(
  school: School,
  slugs: Map<string, string>,
  domains: Map<string, string[]>,
): SchoolSummary {
  return {
    id: school.id,
    name: school.name,
    short_name: school.short_name,
    slug: slugs.get(school.id) ?? null,
    verifiable: true,
    email_domains: domains.get(school.id) ?? [],
  };
}

function notFound(): NotFoundError {
  return new NotFoundError({
    code: SCHOOL_REFUSAL.notFound,
    message: SCHOOL_REFUSAL_COPY.notFound,
  });
}

function emailTaken(): ConflictError {
  return new ConflictError({
    code: SCHOOL_REFUSAL.emailTaken,
    message: SCHOOL_REFUSAL_COPY.emailTaken,
  });
}

/**
 * The school layer for a signed-in person (school-layer.md § 2.1, § 2.2,
 * #5929): finding their school, proving a school address by a one-time code,
 * and the school pages `SchoolGuard` serves.
 *
 * The code is sign-in's pattern (six digits typed on the screen that asked
 * for it), with its own ceilings: per address, per IP and per account over a
 * rolling hour, counted by the database under locks so they hold across API
 * replicas (`start_school_email_verification`). Only an address on one of
 * the school's verified domains is sent a code or, while it has none, a
 * `.edu` address that is no other school's (#8915). The database decides
 * (`school_takes_email_domain`), and again when the code is typed.
 */
@Injectable()
export class SchoolService {
  private readonly logger = new Logger(SchoolService.name);

  constructor(
    @Inject(SCHOOL_REPOSITORY) private readonly schools: ISchoolRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
  ) {}

  async search(query: string): Promise<SchoolSummary[]> {
    const text = query.trim();
    if (text.length < SCHOOL_SEARCH_MIN_LENGTH) return [];
    const rows = await this.schools.search(text, SCHOOL_SEARCH_LIMIT);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      short_name: row.short_name,
      slug: row.slug,
      verifiable: true,
      email_domains: row.email_domains,
    }));
  }

  /**
   * The schools an email domain is, for Start a council, which asks for the
   * address and not the school (#8757): one, several campuses that share it,
   * or none. The domain alone is asked about, so nobody's address is in a
   * request's own address.
   */
  async listForDomain(domain: string): Promise<SchoolSummary[]> {
    const ids = await this.schools.findSchoolIdsForDomain(
      domain.trim().toLowerCase(),
    );
    if (!ids.length) return [];
    const [schools, slugs, domains] = await Promise.all([
      this.schools.findByIds(ids),
      this.schools.findCurrentSlugs(ids),
      this.schools.findVerifiedDomains(ids),
    ]);
    return schools
      .filter((school) => school.status !== 'suspended')
      .map((school) => summaryOf(school, slugs, domains))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async listMine(userId: string): Promise<MySchool[]> {
    const memberships = await this.schools.findLiveMembershipsByUser(userId);
    if (!memberships.length) return [];
    const ids = memberships.map((m) => m.school_id);
    const [schools, slugs, domains] = await Promise.all([
      this.schools.findByIds(ids),
      this.schools.findCurrentSlugs(ids),
      this.schools.findVerifiedDomains(ids),
    ]);
    // A suspended school answers 404 everywhere else, so it isn't listed.
    const byId = new Map(
      schools
        .filter((s): s is School => !!s && s.status !== 'suspended')
        .map((s) => [s.id, s]),
    );
    return memberships.flatMap((membership) => {
      const school = byId.get(membership.school_id);
      if (!school) return [];
      return [this.toMySchool(membership, school, slugs, domains)];
    });
  }

  /**
   * The live chapters at the caller's school, for Find your chapter
   * (#7767), so nobody starts a second chapter where one is already on
   * Frapp. The school is where the caller verified a school address; with
   * none, the school whose verified domain covers the caller's Auth-verified
   * email. Names, letters and member counts only, never a member's name.
   */
  async listMyChapters(
    userId: string,
    verifiedEmail: string | null,
  ): Promise<SchoolChapterListing[]> {
    const memberships = await this.schools.findLiveMembershipsByUser(userId);
    let schoolIds = [...new Set(memberships.map((m) => m.school_id))];
    if (!schoolIds.length && verifiedEmail) {
      schoolIds = await this.schools.findSchoolIdsForEmail(verifiedEmail);
    }
    if (!schoolIds.length) return [];
    // A suspended school answers 404 everywhere else, so it lists nothing.
    const schools = (await this.schools.findByIds(schoolIds)).filter(
      (school) => school.status !== 'suspended',
    );
    if (!schools.length) return [];
    return this.schools.findChaptersAtSchools(schools, SCHOOL_CHAPTERS_LIMIT);
  }

  /**
   * Sends a code to a school address. Refused, before anything is sent, for
   * an unknown school (404), an address that doesn't prove it (400) and any
   * ceiling (429).
   */
  async startVerification(
    userId: string,
    schoolId: string,
    rawEmail: string,
    ip: string | undefined,
  ): Promise<SentSchoolCode> {
    const school = await this.requireSchool(schoolId);
    const email = rawEmail.trim().toLowerCase();
    // Only a plain `local@domain` address: a quoted local part could carry
    // a second `@` and name a domain other than the one mail goes to.
    if (!isPlainSchoolEmail(email)) {
      throw new InvalidInputError({
        code: SCHOOL_REFUSAL.invalidEmail,
        message: SCHOOL_STEP_COPY.notAnEmail,
      });
    }

    const code = randomInt(0, 10 ** SCHOOL_CODE_LENGTH)
      .toString()
      .padStart(SCHOOL_CODE_LENGTH, '0');
    const salt = randomBytes(16).toString('hex');

    const result = await this.schools.startVerification({
      userId,
      schoolId: school.id,
      email,
      codeSalt: salt,
      codeHash: hashSchoolCode(salt, code),
      ipHash: hashSchoolCodeIp(ip),
      ttlSeconds: SCHOOL_CODE_TTL_SECONDS,
      windowSeconds: SCHOOL_CODE_WINDOW_SECONDS,
      maxPerAddress: SCHOOL_CODES_PER_ADDRESS,
      maxPerIp: SCHOOL_CODES_PER_IP,
      maxPerAccount: SCHOOL_CODES_PER_ACCOUNT,
      cooldownSeconds: SCHOOL_CODE_RESEND_SECONDS,
    });

    if (!result.ok || !result.expires_at) {
      switch (result.reason) {
        case 'wrong_domain':
          throw await this.refusedAddress(school, email);
        case 'school_not_verifiable':
          throw notFound();
        case 'cooldown':
          throw new RateLimitedError({
            code: SCHOOL_REFUSAL.cooldown,
            message: schoolRateLimitedLine(result.retry_after_seconds ?? 60),
          });
        default:
          // address_limit, ip_limit, account_limit: one sentence for all
          // three, so the refusal doesn't say whose ceiling it is.
          throw new RateLimitedError({
            code: SCHOOL_REFUSAL.rateLimited,
            message: schoolRateLimitedLine(
              result.retry_after_seconds ?? SCHOOL_CODE_WINDOW_SECONDS,
            ),
          });
      }
    }

    const sent = await this.email.sendSchoolCodeEmail({
      to: email,
      code,
      schoolName: school.name,
      validMinutes: Math.round(SCHOOL_CODE_TTL_SECONDS / 60),
    });
    if (!sent) {
      // Undo the row, so a provider outage neither spends the ceilings nor
      // hides the code already in the member's inbox, which stays the one
      // checked. A failed delete only leaves the row counting.
      if (result.id) {
        await this.schools
          .discardVerification(userId, result.id)
          .catch(() => undefined);
      }
      this.logger.warn(
        `School code email did not go out (school ${school.id})`,
      );
      throw new UnavailableError({
        code: SCHOOL_REFUSAL.sendFailed,
        message: SCHOOL_REFUSAL_COPY.sendFailed,
      });
    }

    return {
      email,
      expires_at: result.expires_at,
      resend_after_seconds: SCHOOL_CODE_RESEND_SECONDS,
    };
  }

  /**
   * Checks a typed code and, on a match, makes the caller a member of the
   * school. Each refusal says what to do next in plain words.
   */
  async confirmVerification(
    userId: string,
    schoolId: string,
    code: string,
  ): Promise<MySchool> {
    const school = await this.requireSchool(schoolId);
    // The newest code, open or closed: only it is checked, and a closed one
    // (exhausted, used) answers why it no longer works.
    const open = await this.schools.findLatestVerification(school.id, userId);
    if (!open) {
      throw new InvalidInputError({
        code: SCHOOL_REFUSAL.noCode,
        message: SCHOOL_REFUSAL_COPY.noCode,
      });
    }

    const typed = code.trim();
    // Hashed with the row's salt here, so the typed code never reaches the
    // database; the function compares it and owns the try count.
    const codeHash = hashSchoolCode(open.code_salt, typed);
    const result = await this.schools.confirmVerification({
      userId,
      schoolId: school.id,
      verificationId: open.id,
      codeHash,
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
    });

    if (!result.ok) {
      switch (result.reason) {
        case 'expired':
          throw new InvalidInputError({
            code: SCHOOL_REFUSAL.expired,
            message: SCHOOL_REFUSAL_COPY.expired,
          });
        case 'too_many_attempts':
          throw new RateLimitedError({
            code: SCHOOL_REFUSAL.tooManyAttempts,
            message: SCHOOL_REFUSAL_COPY.tooManyAttempts,
          });
        case 'wrong_code':
          throw new InvalidInputError({
            code: SCHOOL_REFUSAL.wrongCode,
            message: SCHOOL_REFUSAL_COPY.wrongCode,
          });
        case 'address_taken':
          throw emailTaken();
        case 'school_not_verifiable':
          throw notFound();
        default:
          throw new InvalidInputError({
            code: SCHOOL_REFUSAL.noCode,
            message: SCHOOL_REFUSAL_COPY.noCode,
          });
      }
    }

    return this.heldAt(school, {
      userId,
      memberId: result.member_id,
      via: 'email_code',
      email: open.email,
    });
  }

  /**
   * Makes the caller a member of the school by the address they sign in
   * with, which Supabase Auth verified already, so there is no code to type
   * (#8757). Refused for an address the school doesn't take.
   */
  async confirmSignInAddress(
    userId: string,
    schoolId: string,
    verifiedEmail: string | null,
  ): Promise<MySchool> {
    const school = await this.requireSchool(schoolId);
    if (!verifiedEmail) throw await this.refusedAddress(school, '');
    const result = await this.schools.holdSignInAddress(
      userId,
      school.id,
      verifiedEmail,
    );
    if (!result.ok) {
      if (result.reason === 'address_taken') throw emailTaken();
      throw await this.refusedAddress(school, verifiedEmail);
    }
    return this.heldAt(school, {
      userId,
      memberId: result.member_id,
      via: 'sso',
      email: verifiedEmail,
    });
  }

  /** The caller's place at the school, just written. */
  private async heldAt(
    school: School,
    held: {
      userId: string;
      memberId: string | undefined;
      via: SchoolMember['verified_via'];
      email: string;
    },
  ): Promise<MySchool> {
    // A read that misses (a concurrent account deletion) still answers what
    // was written rather than an error, since a code is spent and a retry
    // would only say "Send a code first."
    const membership =
      (await this.schools.findLiveMembership(school.id, held.userId)) ??
      ({
        id: held.memberId ?? '',
        school_id: school.id,
        user_id: held.userId,
        status: 'member',
        verified_via: held.via,
        verified_email: held.email,
        verified_at: new Date().toISOString(),
        directory_visibility: 'hidden',
        left_at: null,
        created_at: new Date().toISOString(),
      } satisfies SchoolMember);
    const [slugs, domains] = await Promise.all([
      this.schools.findCurrentSlugs([school.id]),
      this.schools.findVerifiedDomains([school.id]),
    ]);
    return this.toMySchool(membership, school, slugs, domains);
  }

  /**
   * The school a campus page names, for one of its members. `SchoolGuard`
   * already checked the live membership it hands in.
   */
  async getForMember(membership: SchoolMember): Promise<MySchool> {
    const school = await this.requireSchool(membership.school_id);
    const [slugs, domains] = await Promise.all([
      this.schools.findCurrentSlugs([school.id]),
      this.schools.findVerifiedDomains([school.id]),
    ]);
    return this.toMySchool(membership, school, slugs, domains);
  }

  /**
   * The school a founder picked in chapter set-up, confirmed as that founder
   * (school-layer.md § 2.4): the matched directory row's school, or the one
   * they picked for a chapter added by hand. Returns the school id, or null
   * when there is no school to link: the row's university has none, or the
   * picked one is unknown or suspended.
   */
  async linkFoundersSchool(
    chapterId: string,
    pick: { directoryId?: string; schoolId?: string },
    founderId: string,
  ): Promise<string | null> {
    const schoolId = pick.directoryId
      ? await this.schools.findSchoolIdForDirectoryRow(pick.directoryId)
      : (pick.schoolId ?? null);
    if (!schoolId) return null;
    const school = await this.schools.findById(schoolId);
    if (!school || school.status === 'suspended') return null;
    const linked = await linkSchoolAsOfficer(
      this.affiliations,
      chapterId,
      schoolId,
      founderId,
    );
    if (!linked.ok) {
      throw new ServerError(`The school link was refused: ${linked.reason}`);
    }
    return schoolId;
  }

  private async requireSchool(schoolId: string): Promise<School> {
    const school = await this.schools.findById(schoolId);
    if (!school || school.status === 'suspended') {
      throw notFound();
    }
    return school;
  }

  /** The refusal for an address that doesn't prove the school. */
  private async refusedAddress(
    school: School,
    email: string,
  ): Promise<InvalidInputError> {
    const domains = await this.schools.findVerifiedDomains([school.id]);
    return new InvalidInputError({
      code: SCHOOL_REFUSAL.wrongDomain,
      message: schoolWrongDomainLine(
        school.name,
        domains.get(school.id) ?? [],
        email,
      ),
    });
  }

  private toMySchool(
    membership: SchoolMember,
    school: School,
    slugs: Map<string, string>,
    domains: Map<string, string[]>,
  ): MySchool {
    return {
      school: summaryOf(school, slugs, domains),
      status: membership.status,
      verified_email: membership.verified_email,
      verified_at: membership.verified_at,
    };
  }
}
