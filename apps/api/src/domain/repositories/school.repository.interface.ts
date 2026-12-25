import type {
  ConfirmSchoolVerificationResult,
  HoldSchoolAddressResult,
  School,
  SchoolChapterListing,
  SchoolEmailVerification,
  SchoolMember,
  SchoolSearchRow,
  StartSchoolVerificationResult,
} from '../entities/school.entity';

export const SCHOOL_REPOSITORY = 'SCHOOL_REPOSITORY';

export interface StartSchoolVerificationInput {
  userId: string;
  schoolId: string;
  email: string;
  codeSalt: string;
  codeHash: string;
  ipHash: string | null;
  ttlSeconds: number;
  windowSeconds: number;
  maxPerAddress: number;
  maxPerIp: number;
  maxPerAccount: number;
  cooldownSeconds: number;
}

export interface ConfirmSchoolVerificationInput {
  userId: string;
  schoolId: string;
  verificationId: string;
  codeHash: string;
  maxAttempts: number;
}

/**
 * The school layer (school-layer.md § 2.1, § 2.2, #5929). Schools are global
 * reference data; everything about a person is scoped by their user id, and
 * a person's verification by user and school together.
 */
export interface ISchoolRepository {
  /** Schools by name, short name or alias, best match first. */
  search(query: string, limit: number): Promise<SchoolSearchRow[]>;
  findById(schoolId: string): Promise<School | null>;
  findByIds(schoolIds: string[]): Promise<School[]>;
  /** The current slug of each of these schools that has one, by school id. */
  findCurrentSlugs(schoolIds: string[]): Promise<Map<string, string>>;
  /** The verified domains of each of these schools, by school id. */
  findVerifiedDomains(schoolIds: string[]): Promise<Map<string, string[]>>;
  /** The user's live memberships (no `left_at`), newest first. */
  findLiveMembershipsByUser(userId: string): Promise<SchoolMember[]>;
  /**
   * The school addresses these people verified and still hold (no `left_at`),
   * by user id (#5775: the join screens' "Already a member?" match). People
   * with none are absent.
   */
  findLiveVerifiedEmailsByUsers(
    userIds: string[],
  ): Promise<Map<string, string[]>>;
  /** The address each of these people verified at one school and still holds, by user id. */
  findLiveEmailsAtSchool(
    schoolId: string,
    userIds: string[],
  ): Promise<Map<string, string>>;
  /** The user's live membership at one school, or null. */
  findLiveMembership(
    schoolId: string,
    userId: string,
  ): Promise<SchoolMember | null>;
  /**
   * The user's newest code at the school, open or closed, or null. Only the
   * newest is ever checked, and a closed one answers why it no longer works.
   */
  findLatestVerification(
    schoolId: string,
    userId: string,
  ): Promise<Pick<
    SchoolEmailVerification,
    'id' | 'email' | 'code_salt' | 'expires_at'
  > | null>;
  startVerification(
    input: StartSchoolVerificationInput,
  ): Promise<StartSchoolVerificationResult>;
  confirmVerification(
    input: ConfirmSchoolVerificationInput,
  ): Promise<ConfirmSchoolVerificationResult>;
  /**
   * Makes the user a member of the school by the address Supabase Auth
   * verified for their sign-in, under the rules a typed code has
   * (`hold_school_address`).
   */
  holdSignInAddress(
    userId: string,
    schoolId: string,
    email: string,
  ): Promise<HoldSchoolAddressResult>;
  /** Deletes the user's open code whose email didn't go out. */
  discardVerification(userId: string, verificationId: string): Promise<void>;
  /**
   * The schools whose verified domain covers this address's domain: the
   * domain itself, or one it sits under when that domain includes
   * subdomains (`school_ids_for_email`). Suspended schools included.
   */
  findSchoolIdsForEmail(email: string): Promise<string[]>;
  /** {@link findSchoolIdsForEmail} for a bare domain. */
  findSchoolIdsForDomain(domain: string): Promise<string[]>;
  /**
   * The live, non-synthetic chapters at these schools (#7767): those with an
   * active `school_chapters` link, and those whose directory row's
   * `university` is a school's `directory_university`, unless an officer
   * declined or ended that school's link (with none live since) or the
   * chapter is active at another school. Most members first, at most
   * `limit`. No member's name is read.
   */
  findChaptersAtSchools(
    schools: Pick<School, 'id' | 'directory_university'>[],
    limit: number,
  ): Promise<SchoolChapterListing[]>;
  /** The school seeded from a directory row's university, or null. */
  findSchoolIdForDirectoryRow(directoryId: string): Promise<string | null>;
}
