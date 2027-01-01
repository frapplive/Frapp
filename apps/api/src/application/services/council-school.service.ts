import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COUNCIL_SCHOOL_REFUSAL,
  isPlainSchoolEmail,
  SCHOOL_PAGE_PATH,
  SCHOOL_PIECES,
  SCHOOL_SHARES_MAX,
  schoolPageFor,
  schoolPieces,
  schoolWrongAddressLine,
  type AnalyticsProperties,
  type SchoolPage,
  type SchoolPageChapter,
  type SchoolPiece,
  runsRecruitment,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import type {
  ClaimedCouncilSchoolMail,
  CouncilSchoolShare,
} from '#domain/entities/council-school-share.entity';
import type { Chapter } from '#domain/entities/chapter.entity';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '#domain/errors/domain-error';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
} from '#domain/repositories/affiliation.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  COUNCIL_SCHOOL_SHARE_REPOSITORY,
  type ICouncilSchoolShareRepository,
  type SchoolMasterList,
} from '#domain/repositories/council-school-share.repository.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import { chapterCardMarkText } from '#domain/utils/chapter-card-mark';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import { EMAIL_SEND_CONCURRENCY } from './email-send-pool';
import { MemberService, type MemberRosterEntry } from './member.service';

const SWEEP_BATCH = 20;
/** The claim's last try (`claim_council_school_mail`): nobody hears of it after. */
const LAST_TRY = 6;

/**
 * What the access log names for each piece that shows a person
 * (`council_pnm_access_log.fields`).
 */
const LOGGED_FIELDS: Partial<Record<SchoolPiece, readonly string[]>> = {
  names: ['name', 'class_year', 'signed_up'],
  emails: ['school_email'],
  phones: ['phone'],
  joined: ['joined'],
  picks: ['chapters'],
};

/** Everything an officer may tick, with no phone number read. */
const PREVIEW_FIELDS = SCHOOL_PIECES.filter((piece) => piece !== 'phones');

export interface CouncilSchoolSettings {
  /** The domains an address must be on. */
  domains: string[];
  /** Whether the council's type recruits, so there are candidates to share. */
  recruits: boolean;
  shares: Omit<CouncilSchoolShare, 'council_id' | 'shared_by'>[];
}

/**
 * What a council shares with its school (#8827, `ifc-recruitment.md` § The
 * school's page; Paul, 2026-12-22: "Council should be able to add a school
 * address where they can share specific selected bits and pieces of info").
 *
 * An officer adds an address at the council's school and ticks its pieces.
 * Whoever signs in with that address, verified by Auth, reads those pieces
 * until the council stops. They join nothing: no council, no chapter, no
 * school membership. The page is cut down to the pieces here
 * (`schoolPageFor`), and each person shown is logged with what was shown.
 */
@Injectable()
export class CouncilSchoolService {
  private readonly logger = new Logger(CouncilSchoolService.name);
  private readonly pageUrl: string;

  constructor(
    @Inject(COUNCIL_SCHOOL_SHARE_REPOSITORY)
    private readonly shares: ICouncilSchoolShareRepository,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(SCHOOL_REPOSITORY) private readonly schools: ISchoolRepository,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly members: MemberService,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.pageUrl = `${resolveAppOrigin(config)}${SCHOOL_PAGE_PATH}`;
  }

  // The council's side ---------------------------------------------------------

  async settings(councilId: string): Promise<CouncilSchoolSettings> {
    const council = await this.council(councilId);
    const [domains, shares] = await Promise.all([
      this.domains(council),
      this.shares.findByCouncil(councilId),
    ]);
    return {
      domains,
      recruits: runsRecruitment(council.recruitment_model),
      shares: shares.map((share) => ({
        id: share.id,
        email: share.email,
        pieces: share.pieces,
        opened_by_name: share.opened_by_name,
        opened_at: share.opened_at,
        mail_due_at: share.mail_due_at,
        created_at: share.created_at,
      })),
    };
  }

  async add(
    councilId: string,
    userId: string,
    input: { email: string; pieces: SchoolPiece[] },
  ): Promise<CouncilSchoolSettings> {
    const council = await this.council(councilId);
    const email = input.email.trim().toLowerCase();
    const domains = await this.domains(council);
    // The database's rule, so an address at another campus is refused too.
    if (
      !isPlainSchoolEmail(email) ||
      !(await this.schools.findSchoolIdsForEmail(email)).includes(
        council.council_school_id!,
      )
    ) {
      throw new InvalidInputError({
        code: COUNCIL_SCHOOL_REFUSAL.wrongAddress,
        message: schoolWrongAddressLine(domains),
      });
    }
    const pieces = this.pieces(council, input.pieces);
    if (
      (await this.shares.findByCouncil(councilId)).length >= SCHOOL_SHARES_MAX
    ) {
      throw new ConflictError({
        code: COUNCIL_SCHOOL_REFUSAL.full,
        message: `A council can share with ${SCHOOL_SHARES_MAX} addresses. Stop sharing with one first.`,
      });
    }
    const id = await this.shares.create({
      council_id: councilId,
      email,
      pieces,
      created_by: userId,
    });
    if (!id) {
      throw new ConflictError({
        code: COUNCIL_SCHOOL_REFUSAL.exists,
        message: 'You already share with that address.',
      });
    }
    this.record('council-school-shared', councilId, sharedProperties(pieces));
    // Before the answer, which says whether it went. The sweep sends one this
    // doesn't.
    await this.sendNew(id);
    return this.settings(councilId);
  }

  async change(
    councilId: string,
    id: string,
    ticked: SchoolPiece[],
  ): Promise<CouncilSchoolSettings> {
    const pieces = this.pieces(await this.council(councilId), ticked);
    if (!(await this.shares.setPieces(councilId, id, pieces))) throw gone();
    this.record(
      'council-school-share-changed',
      councilId,
      sharedProperties(pieces),
    );
    return this.settings(councilId);
  }

  async stop(councilId: string, id: string): Promise<CouncilSchoolSettings> {
    if (!(await this.shares.delete(councilId, id))) throw gone();
    this.record('council-school-share-stopped', councilId);
    return this.settings(councilId);
  }

  /**
   * Everything an officer may tick, for the preview beside the ticks and See
   * their page. It holds no phone number: only that there is one.
   */
  async preview(councilId: string, userId: string): Promise<SchoolPage> {
    return this.page(await this.council(councilId), {
      userId,
      sharedBy: null,
      read: PREVIEW_FIELDS,
      pieces: SCHOOL_PIECES,
      preview: true,
    });
  }

  // The school's side ----------------------------------------------------------

  /** Every council's page shared with the address the caller signed in with. */
  async pagesFor(userId: string, email: string | null): Promise<SchoolPage[]> {
    if (!email) return [];
    const shares = await this.shares.findByEmail(email.trim().toLowerCase());
    if (shares.length === 0) return [];
    const pages = await Promise.all(
      shares.map(async (share) =>
        this.page(await this.council(share.council_id), {
          userId,
          sharedBy: share.shared_by,
          read: share.pieces,
          pieces: share.pieces,
        }),
      ),
    );
    await this.shares.markOpened(
      shares.map((share) => share.id),
      userId,
    );
    for (const share of shares) {
      this.record('council-school-page-opened', share.council_id, {
        first: share.opened_at === null,
      });
    }
    return pages;
  }

  // Email ------------------------------------------------------------------------

  /** The sweep: every email that is due, for councils Frapp approved. */
  async sendDue(): Promise<{ sent: number; failed: number }> {
    const went = await this.sendClaimed(
      await this.shares.claimMail(SWEEP_BATCH),
    );
    const sent = went.filter(Boolean).length;
    return { sent, failed: went.length - sent };
  }

  private async sendNew(id: string): Promise<void> {
    try {
      await this.sendClaimed(await this.shares.claimMail(1, id));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-school-send',
        message: `Could not send school share ${id}'s email; the sweep will`,
        error,
      });
    }
  }

  private sendClaimed(claimed: ClaimedCouncilSchoolMail[]): Promise<boolean[]> {
    return mapWithConcurrency(claimed, EMAIL_SEND_CONCURRENCY, async (mail) => {
      let failure: unknown;
      const sent = await this.email
        .sendCouncilSchoolShareEmail({
          to: mail.email,
          councilName: mail.council_name,
          sharedBy: mail.shared_by,
          pieces: mail.pieces,
          pageUrl: this.pageUrl,
        })
        .then(async (went) => {
          if (went) await this.shares.markMailed(mail.id);
          return went;
        })
        .catch((error: unknown) => {
          failure = error;
          return false;
        });
      this.record('council-school-share-emailed', mail.council_id, {
        sent,
        attempt: mail.attempts,
      });
      if (failure || (!sent && mail.attempts >= LAST_TRY)) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'council-school-email',
          message: `School share ${mail.id}'s email failed ${mail.attempts} times`,
          error: failure,
        });
      }
      return sent;
    });
  }

  // Helpers ----------------------------------------------------------------------

  private async page(
    council: Chapter,
    options: {
      userId: string;
      sharedBy: string | null;
      /** The pieces read, and logged. */
      read: readonly SchoolPiece[];
      /** The pieces shown. */
      pieces: readonly SchoolPiece[];
      preview?: boolean;
    },
  ): Promise<SchoolPage> {
    const reads = (...pieces: SchoolPiece[]) =>
      pieces.some((piece) => options.read.includes(piece));
    const fields = options.read.includes('names')
      ? options.read.flatMap((piece) => LOGGED_FIELDS[piece] ?? [])
      : [];
    const [list, members, officers] = await Promise.all([
      runsRecruitment(council.recruitment_model) &&
      reads('numbers', 'chapter_numbers', 'names')
        ? this.shares.readList(council.id, options.userId, fields)
        : null,
      reads('chapters', 'joined', 'picks')
        ? this.memberChapters(council.id)
        : [],
      reads('officers')
        ? this.members.findRosterByChapter(council.id)
        : ([] as MemberRosterEntry[]),
    ]);
    const counts = new Map(
      list?.chapters.map((chapter) => [chapter.id, chapter]),
    );
    const people = list?.people ?? [];
    return schoolPageFor(
      {
        council_id: council.id,
        council_name: council.name,
        council_mark_text: markOf(council).mark_text,
        term: list?.season?.term ?? null,
        shared_by: options.sharedBy,
        pieces: [...options.pieces],
        numbers: runsRecruitment(council.recruitment_model)
          ? {
              signed_up: people.length,
              joined: people.filter((person) =>
                person.picks.some((pick) => pick.joined),
              ).length,
            }
          : null,
        chapters: members.map(({ id, ...chapter }) => ({
          id,
          ...chapter,
          interested: list ? (counts.get(id)?.interested ?? 0) : null,
          joined: list ? (counts.get(id)?.joined ?? 0) : null,
        })),
        candidates: runsRecruitment(council.recruitment_model)
          ? people.map((person) =>
              candidateOf(
                person,
                new Map(members.map(({ id, ...chapter }) => [id, chapter])),
                options.preview === true,
              ),
            )
          : null,
        officers: officers
          .filter((officer) => officer.title !== null)
          .map(({ display_name, title }) => ({ name: display_name, title })),
      },
      options.pieces,
    );
  }

  /** The council's accepted chapters, by name. */
  private async memberChapters(
    councilId: string,
  ): Promise<(SchoolPageChapter & { id: string })[]> {
    const links = await this.affiliations.findLiveLinksForCouncil(councilId);
    const listings = await this.affiliations.findListings(
      links
        .filter((link) => link.status === 'accepted')
        .map((link) => link.chapter_id),
    );
    return listings
      .map((listing) => ({ id: listing.id, ...markOf(listing) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async council(councilId: string): Promise<Chapter> {
    const council = await this.chapters.findById(councilId);
    if (!council || council.kind !== 'council' || !council.council_school_id) {
      throw gone();
    }
    return council;
  }

  private async domains(council: Chapter): Promise<string[]> {
    const schoolId = council.council_school_id!;
    return (
      (await this.schools.findVerifiedDomains([schoolId])).get(schoolId) ?? []
    );
  }

  /** The ticked pieces as stored: none a council without candidates can't fill. */
  private pieces(council: Chapter, ticked: SchoolPiece[]): SchoolPiece[] {
    const pieces = schoolPieces(ticked).filter(
      (piece) =>
        runsRecruitment(council.recruitment_model) ||
        piece === 'chapters' ||
        piece === 'officers',
    );
    if (pieces.length === 0) {
      throw new InvalidInputError({
        code: COUNCIL_SCHOOL_REFUSAL.nothing,
        message: 'Pick something to share.',
      });
    }
    return pieces;
  }

  /** Each step in PostHog. `trackForChapter` never fails the step itself. */
  private record(
    name: string,
    councilId: string,
    properties?: AnalyticsProperties,
  ): void {
    void this.analytics.trackForChapter(name, councilId, properties);
  }
}

function markOf(tenant: {
  name: string;
  branding?: Record<string, unknown> | null;
}): SchoolPageChapter {
  return {
    name: tenant.name,
    mark_text: chapterCardMarkText({
      name: tenant.name,
      branding: tenant.branding ?? undefined,
    }),
  };
}

function candidateOf(
  person: SchoolMasterList['people'][number],
  chapters: ReadonlyMap<string, SchoolPageChapter>,
  preview: boolean,
): NonNullable<SchoolPage['candidates']>[number] {
  // Every pick is an accepted chapter's; one that left between the two reads
  // is left out.
  const picks = person.picks.flatMap((pick) => {
    const chapter = chapters.get(pick.chapter_id);
    return chapter ? [{ ...pick, chapter }] : [];
  });
  return {
    id: person.id,
    first_name: person.first_name,
    last_name: person.last_name,
    preferred_name: person.preferred_name,
    class_year: person.class_year,
    registered_at: person.registered_at,
    school_email: person.school_email,
    phone: person.phone ?? null,
    has_phone: preview ? person.has_phone : null,
    joined: picks.filter((pick) => pick.joined).map((pick) => pick.chapter),
    forms: [
      ...picks.flatMap((pick) =>
        pick.form_at
          ? [{ chapter: pick.chapter, filled_at: pick.form_at }]
          : [],
      ),
      ...(person.form_at ? [{ chapter: null, filled_at: person.form_at }] : []),
    ].sort((a, b) => a.filled_at.localeCompare(b.filled_at)),
    picked: picks.map((pick) => pick.chapter),
  };
}

/** Which kinds of thing were shared, never the address. */
function sharedProperties(pieces: SchoolPiece[]): AnalyticsProperties {
  return {
    pieces: pieces.length,
    names: pieces.includes('names'),
    contact: pieces.includes('emails') || pieces.includes('phones'),
  };
}

function gone(): NotFoundError {
  return new NotFoundError({
    code: COUNCIL_SCHOOL_REFUSAL.notFound,
    message: 'Your council no longer shares with that address.',
  });
}
