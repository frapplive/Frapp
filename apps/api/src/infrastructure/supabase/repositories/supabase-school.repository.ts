import { chunkIds } from '#domain/utils/chunk-ids';
import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { inTextList } from '../supabase.utils';
import type {
  ConfirmSchoolVerificationInput,
  ISchoolRepository,
  StartSchoolVerificationInput,
} from '#domain/repositories/school.repository.interface';
import type {
  ConfirmSchoolVerificationResult,
  HoldSchoolAddressResult,
  School,
  SchoolChapterListing,
  SchoolEmailVerification,
  SchoolMember,
  SchoolSearchRow,
  StartSchoolVerificationResult,
} from '#domain/entities/school.entity';

/** Every `school_members` column, for the reads here and `SchoolGuard`'s. */
export const SCHOOL_MEMBER_COLUMNS =
  'id, school_id, user_id, status, verified_via, verified_email, verified_at, directory_visibility, left_at, created_at';

/** A `school_chapters` status an officer set against a school. */
const DECIDED_AGAINST = new Set(['declined', 'ended']);

/** A `chapters` row with its embedded `members(count)`. */
interface ChapterWithCount {
  id: string;
  name: string;
  directory_id: string | null;
  members: { count: number }[] | null;
}

/**
 * The school layer's reads and writes (#5929). Every per-person query filters
 * on the person's user id, and a code on user and school together; the two
 * code functions recheck both themselves.
 */
@Injectable()
export class SupabaseSchoolRepository implements ISchoolRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async search(query: string, limit: number): Promise<SchoolSearchRow[]> {
    const { data, error } = await this.supabase.rpc('search_schools', {
      p_query: query,
      p_limit: limit,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findById(schoolId: string): Promise<School | null> {
    const { data, error } = await this.supabase
      .from('schools')
      .select(
        'id, name, short_name, aliases, status, directory_university, created_by, created_at, updated_at',
      )
      .eq('id', schoolId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByIds(schoolIds: string[]): Promise<School[]> {
    if (!schoolIds.length) return [];
    const { data, error } = await this.supabase
      .from('schools')
      .select(
        'id, name, short_name, aliases, status, directory_university, created_by, created_at, updated_at',
      )
      .in('id', schoolIds);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findCurrentSlugs(schoolIds: string[]): Promise<Map<string, string>> {
    const slugs = new Map<string, string>();
    if (!schoolIds.length) return slugs;
    const { data, error } = await this.supabase
      .from('school_slugs')
      .select('slug, school_id')
      .in('school_id', schoolIds)
      .is('retired_at', null);
    if (error) throw new SupabaseQueryError(error);
    for (const row of data ?? []) {
      if (row.school_id) slugs.set(row.school_id, row.slug);
    }
    return slugs;
  }

  async findVerifiedDomains(
    schoolIds: string[],
  ): Promise<Map<string, string[]>> {
    const domains = new Map<string, string[]>();
    if (!schoolIds.length) return domains;
    const { data, error } = await this.supabase
      .from('school_email_domains')
      .select('school_id, domain')
      .in('school_id', schoolIds)
      .eq('status', 'verified')
      .order('domain');
    if (error) throw new SupabaseQueryError(error);
    for (const row of data ?? []) {
      domains.set(row.school_id, [
        ...(domains.get(row.school_id) ?? []),
        row.domain,
      ]);
    }
    return domains;
  }

  async findLiveMembershipsByUser(userId: string): Promise<SchoolMember[]> {
    const { data, error } = await this.supabase
      .from('school_members')
      .select(SCHOOL_MEMBER_COLUMNS)
      .eq('user_id', userId)
      .is('left_at', null)
      .order('verified_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLiveVerifiedEmailsByUsers(
    userIds: string[],
  ): Promise<Map<string, string[]>> {
    const byUser = new Map<string, string[]>();
    if (userIds.length === 0) return byUser;
    // Chunked: a whole roster in one `in (...)` overflows the URL (`chunkIds`).
    const pages = await Promise.all(
      chunkIds(userIds).map((chunk) =>
        this.supabase
          .from('school_members')
          .select('user_id, verified_email')
          .in('user_id', chunk)
          .is('left_at', null)
          .not('verified_email', 'is', null),
      ),
    );
    for (const { data, error } of pages) {
      if (error) throw new SupabaseQueryError(error);
      for (const row of data ?? []) {
        if (!row.verified_email) continue;
        byUser.set(row.user_id, [
          ...(byUser.get(row.user_id) ?? []),
          row.verified_email,
        ]);
      }
    }
    return byUser;
  }

  async findLiveEmailsAtSchool(
    schoolId: string,
    userIds: string[],
  ): Promise<Map<string, string>> {
    const pages = await Promise.all(
      chunkIds(userIds).map((chunk) =>
        this.supabase
          .from('school_members')
          .select('user_id, verified_email')
          .eq('school_id', schoolId)
          .in('user_id', chunk)
          .is('left_at', null),
      ),
    );
    const byUser = new Map<string, string>();
    for (const { data, error } of pages) {
      if (error) throw new SupabaseQueryError(error);
      for (const row of data ?? []) {
        if (row.verified_email) byUser.set(row.user_id, row.verified_email);
      }
    }
    return byUser;
  }

  async findLiveMembership(
    schoolId: string,
    userId: string,
  ): Promise<SchoolMember | null> {
    const { data, error } = await this.supabase
      .from('school_members')
      .select(SCHOOL_MEMBER_COLUMNS)
      .eq('school_id', schoolId)
      .eq('user_id', userId)
      .is('left_at', null)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findLatestVerification(
    schoolId: string,
    userId: string,
  ): Promise<Pick<
    SchoolEmailVerification,
    'id' | 'email' | 'code_salt' | 'expires_at'
  > | null> {
    const { data, error } = await this.supabase
      .from('school_email_verifications')
      .select('id, email, code_salt, expires_at')
      .eq('school_id', schoolId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async startVerification(
    input: StartSchoolVerificationInput,
  ): Promise<StartSchoolVerificationResult> {
    const { data, error } = await this.supabase.rpc(
      'start_school_email_verification',
      {
        p_user_id: input.userId,
        p_school_id: input.schoolId,
        p_email: input.email,
        p_code_salt: input.codeSalt,
        p_code_hash: input.codeHash,
        p_ip_hash: input.ipHash,
        p_ttl_seconds: input.ttlSeconds,
        p_window_seconds: input.windowSeconds,
        p_max_per_address: input.maxPerAddress,
        p_max_per_ip: input.maxPerIp,
        p_max_per_account: input.maxPerAccount,
        p_cooldown_seconds: input.cooldownSeconds,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as StartSchoolVerificationResult;
  }

  async confirmVerification(
    input: ConfirmSchoolVerificationInput,
  ): Promise<ConfirmSchoolVerificationResult> {
    const { data, error } = await this.supabase.rpc(
      'confirm_school_email_verification',
      {
        p_user_id: input.userId,
        p_school_id: input.schoolId,
        p_verification_id: input.verificationId,
        p_code_hash: input.codeHash,
        p_max_attempts: input.maxAttempts,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as ConfirmSchoolVerificationResult;
  }

  async discardVerification(
    userId: string,
    verificationId: string,
  ): Promise<void> {
    const { error } = await this.supabase.rpc(
      'discard_school_email_verification',
      { p_user_id: userId, p_verification_id: verificationId },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async findSchoolIdsForEmail(email: string): Promise<string[]> {
    // `school_accepts_email_domain`'s rule, in SQL only (20261216054843).
    const { data, error } = await this.supabase.rpc('school_ids_for_email', {
      p_email: email,
    });
    if (error) throw new SupabaseQueryError(error);
    return [...new Set(data ?? [])];
  }

  async findSchoolIdsForDomain(domain: string): Promise<string[]> {
    const { data, error } = await this.supabase.rpc(
      'schools_for_email_domain',
      { p_domain: domain },
    );
    if (error) throw new SupabaseQueryError(error);
    return [...new Set(data ?? [])];
  }

  async holdSignInAddress(
    userId: string,
    schoolId: string,
    email: string,
  ): Promise<HoldSchoolAddressResult> {
    const { data, error } = await this.supabase.rpc('hold_school_address', {
      p_user_id: userId,
      p_school_id: schoolId,
      p_email: email,
      p_via: 'sso',
    });
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as HoldSchoolAddressResult;
  }

  async findChaptersAtSchools(
    schools: Pick<School, 'id' | 'directory_university'>[],
    limit: number,
  ): Promise<SchoolChapterListing[]> {
    if (!schools.length || limit <= 0) return [];
    const schoolIds = schools.map((school) => school.id);
    const schoolByUniversity = new Map<string, string>();
    for (const school of schools) {
      if (school.directory_university) {
        schoolByUniversity.set(school.directory_university, school.id);
      }
    }
    const universities = [...schoolByUniversity.keys()];

    const [links, directoryRows] = await Promise.all([
      this.supabase
        .from('school_chapters')
        .select('chapter_id')
        .in('school_id', schoolIds)
        .eq('status', 'active'),
      universities.length
        ? this.supabase
            .from('chapter_directory')
            .select('id, university')
            .filter('university', 'in', inTextList(universities))
        : Promise.resolve({
            data: [] as { id: string; university: string }[],
            error: null,
          }),
    ]);
    if (links.error) throw new SupabaseQueryError(links.error);
    if (directoryRows.error) throw new SupabaseQueryError(directoryRows.error);

    const linkedIds = [...new Set((links.data ?? []).map((l) => l.chapter_id))];
    // The school each directory row's university is, for the officer's
    // decisions below.
    const schoolByDirectoryId = new Map<string, string>();
    for (const row of directoryRows.data ?? []) {
      const schoolId = schoolByUniversity.get(row.university);
      if (schoolId) schoolByDirectoryId.set(row.id, schoolId);
    }

    // Only real chapters: never a council, never the deploy walk's made-up
    // chapter (#7640). The member count rides the same read, as
    // `countByChapter` counts it (every `members` row of the chapter); no
    // member row, and no name, is read.
    const columns = 'id, name, directory_id, members(count)';
    const reads = [
      ...chunkIds(linkedIds).map((chunk) =>
        this.supabase
          .from('chapters')
          .select(columns)
          .in('id', chunk)
          .eq('kind', 'chapter')
          .eq('synthetic', false),
      ),
      ...chunkIds([...schoolByDirectoryId.keys()]).map((chunk) =>
        this.supabase
          .from('chapters')
          .select(columns)
          .in('directory_id', chunk)
          .eq('kind', 'chapter')
          .eq('synthetic', false),
      ),
    ];
    const pages = await Promise.all(reads);
    const chapters = new Map<
      string,
      {
        id: string;
        name: string;
        directory_id: string | null;
        member_count: number;
      }
    >();
    for (const { data, error } of pages) {
      if (error) throw new SupabaseQueryError(error);
      // The hand-kept `Database` types carry no relationships, so the
      // embed's shape is named here.
      for (const row of (data ?? []) as unknown as ChapterWithCount[]) {
        chapters.set(row.id, {
          id: row.id,
          name: row.name,
          directory_id: row.directory_id ?? null,
          member_count: row.members?.[0]?.count ?? 0,
        });
      }
    }
    if (!chapters.size) return [];

    // A chapter found only by its directory row's university yields to an
    // officer's decision (school-layer.md § 2.4): it is left out when its
    // link to that school was declined or ended and none is live, or when it
    // is active at another school.
    const linked = new Set(linkedIds);
    const matchedOnly = [...chapters.values()].filter(
      (chapter) => !linked.has(chapter.id),
    );
    const decided = await Promise.all(
      chunkIds(matchedOnly.map((chapter) => chapter.id)).map((chunk) =>
        this.supabase
          .from('school_chapters')
          .select('chapter_id, school_id, status')
          .in('chapter_id', chunk),
      ),
    );
    const linksByChapter = new Map<
      string,
      { school_id: string; status: string }[]
    >();
    for (const { data, error } of decided) {
      if (error) throw new SupabaseQueryError(error);
      for (const row of data ?? []) {
        linksByChapter.set(row.chapter_id, [
          ...(linksByChapter.get(row.chapter_id) ?? []),
          row,
        ]);
      }
    }
    for (const chapter of matchedOnly) {
      const schoolId = chapter.directory_id
        ? schoolByDirectoryId.get(chapter.directory_id)
        : undefined;
      const rows = linksByChapter.get(chapter.id) ?? [];
      const here = rows.filter((row) => row.school_id === schoolId);
      const turnedDown =
        here.some((row) => DECIDED_AGAINST.has(row.status)) &&
        !here.some((row) => row.status === 'proposed');
      // An active link here would have listed it above, so any is elsewhere.
      const elsewhere = rows.some((row) => row.status === 'active');
      if (turnedDown || elsewhere) chapters.delete(chapter.id);
    }
    if (!chapters.size) return [];

    const letterIds = [
      ...new Set(
        [...chapters.values()]
          .map((chapter) => chapter.directory_id)
          .filter((id): id is string => !!id),
      ),
    ];
    const letterPages = await Promise.all(
      chunkIds(letterIds).map((chunk) =>
        this.supabase
          .from('chapter_directory')
          .select('id, org_letters')
          .in('id', chunk),
      ),
    );
    const letters = new Map<string, string>();
    for (const { data, error } of letterPages) {
      if (error) throw new SupabaseQueryError(error);
      for (const row of data ?? []) letters.set(row.id, row.org_letters);
    }

    return [...chapters.values()]
      .map((chapter) => ({
        id: chapter.id,
        name: chapter.name,
        org_letters: chapter.directory_id
          ? (letters.get(chapter.directory_id) ?? null)
          : null,
        member_count: chapter.member_count,
      }))
      .sort(
        (a, b) =>
          b.member_count - a.member_count || a.name.localeCompare(b.name),
      )
      .slice(0, limit);
  }

  async findSchoolIdForDirectoryRow(
    directoryId: string,
  ): Promise<string | null> {
    const { data: row, error } = await this.supabase
      .from('chapter_directory')
      .select('university, source')
      .eq('id', directoryId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    if (!row || row.source === 'retired') return null;
    const { data: school, error: schoolError } = await this.supabase
      .from('schools')
      .select('id')
      .eq('directory_university', row.university)
      .maybeSingle();
    if (schoolError) throw new SupabaseQueryError(schoolError);
    return school?.id ?? null;
  }
}
