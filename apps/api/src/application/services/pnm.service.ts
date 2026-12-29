import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  COUNCIL_RECRUITMENT_OFF_CODE,
  COUNCIL_SEASON_EXISTS_CODE,
  COUNCIL_SEASON_NOT_FOUND_CODE,
  PNM_ALREADY_MERGED_CODE,
  PNM_NOT_FOUND_CODE,
  PNM_RETENTION_DEFAULT_DAYS,
  PNM_TWO_ACCOUNTS_CODE,
  runsRecruitment,
} from '@repo/validation';
import { normalizePhone } from '@repo/formatting';
import {
  PNM_REPOSITORY,
  type IPnmRepository,
  type SeasonPatch,
} from '#domain/repositories/pnm.repository.interface';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
} from '#domain/repositories/affiliation.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import type { Chapter } from '#domain/entities/chapter.entity';
import type {
  CouncilRecruitmentSeason,
  MasterList,
  Pnm,
  PnmSource,
  RecruitmentSeasonStatus,
} from '#domain/entities/pnm.entity';
import {
  chapterCardColor,
  chapterCardMarkText,
} from '#domain/utils/chapter-card-mark';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { pushUpAcceptedChapters } from './council-push-up';
import { InterestFormService } from './interest-form.service';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/** The fields a suggested duplicate shows, as logged (`council_pnm_access_log.fields`). */
const LIST_FIELDS = ['name', 'school_email', 'class_year'];

/** A PNM's shared fields (§ 3.3): never a phone number, never a pipeline field. */
export interface PnmSharedView {
  id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  school_email: string;
  class_year: number | null;
  email_verified: boolean;
  source: PnmSource;
}

/** One form a candidate filled out. */
interface CandidateFormView {
  /** The chapter whose form it was, or null for the council's own. */
  chapter_id: string | null;
  /** The QR code's label it came from, or null. */
  label: string | null;
  filled_at: string;
}

interface CouncilCandidateView extends Omit<PnmSharedView, 'source'> {
  registered_at: string;
  /** Whether a phone is on file, so a `recruitment_manage` holder knows to reveal it. */
  has_phone: boolean;
  /** Every form they filled out, first one first. */
  forms: CandidateFormView[];
  /** The member chapters they picked, on any form. */
  chapter_ids: string[];
  /** The member chapters they joined: a bid they accepted. */
  joined_chapter_ids: string[];
}

interface CouncilChapterCountsView {
  chapter_id: string;
  name: string;
  /** Its short name, else the Greek letters it shows, else null. */
  mark_text: string | null;
  /** What its mark is cut from. */
  color: string;
  /** Not on Frapp yet, so it can't have sent a bid (#9071). */
  invited: boolean;
  interested: number;
  /** Every bid it sent this season, whatever came of it. */
  bids: number;
  bids_out: number;
  joined: number;
}

export interface MasterListView {
  /** The season shown, or null for a council that hasn't made one. */
  season: CouncilRecruitmentSeason | null;
  /** Every season the council has, newest first. */
  seasons: CouncilRecruitmentSeason[];
  chapters: CouncilChapterCountsView[];
  /** Newest sign-up first. */
  candidates: CouncilCandidateView[];
}

/** What a season adds up to, with nobody named. */
export interface RecruitmentCountsView extends Pick<
  MasterListView,
  'season' | 'chapters'
> {
  signed_up: number;
}

export interface DuplicatePairView {
  a: PnmSharedView;
  b: PnmSharedView;
  reasons: ('same_name_and_phone' | 'same_name_and_class_year')[];
}

export interface SeasonInput {
  term: string;
  opens_at: string;
  closes_at: string;
  bid_window_opens_at?: string | null;
  bid_window_closes_at?: string | null;
  pnm_retention_days?: number;
}

/**
 * PNM records from the council's side and a chapter's (#5974,
 * `school-layer.md` § 2.5, § 3.3 and § 4.2 rule 4).
 *
 * The council reads only its own registrations, for PNMs at its own school,
 * with picks limited to its accepted chapters, and never `rush_candidates`:
 * a bid reaches it as the count a chapter sent up, and by name only once the
 * person joined. It sees who picked which chapter from the first day (Paul,
 * 2026-12-22, #8788, in place of counts only until the close). A council
 * Frapp hasn't approved gets an empty list (§ 4.2). A
 * phone number needs `council:recruitment_manage` (the controller's) and
 * every reveal is logged before the number is read (Paul, 2026-11-11). Every
 * list read is logged too, one row per PNM shown.
 *
 * A chapter reads a PNM only when that PNM showed interest in it or its own
 * candidate is linked; any other id is 404, never 403 (§ 4.2 rule 4).
 */
@Injectable()
export class PnmService {
  private readonly logger = new Logger(PnmService.name);

  constructor(
    @Inject(PNM_REPOSITORY) private readonly pnms: IPnmRepository,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    private readonly interestForms: InterestFormService,
  ) {}

  // Seasons --------------------------------------------------------------------

  async createSeason(
    councilId: string,
    input: SeasonInput,
  ): Promise<CouncilRecruitmentSeason> {
    await this.recruitingCouncil(councilId);
    const term = input.term.trim().replace(/\s+/g, ' ');
    checkDates(input.opens_at, input.closes_at);
    checkDates(input.bid_window_opens_at, input.bid_window_closes_at);
    const created = await this.pnms.createSeason({
      council_id: councilId,
      term,
      opens_at: input.opens_at,
      closes_at: input.closes_at,
      bid_window_opens_at: input.bid_window_opens_at ?? null,
      bid_window_closes_at: input.bid_window_closes_at ?? null,
      status: seasonStatus(input.opens_at, input.closes_at),
      pnm_retention_days:
        input.pnm_retention_days ?? PNM_RETENTION_DEFAULT_DAYS,
    });
    if (!created) {
      throw new ConflictError({
        code: COUNCIL_SEASON_EXISTS_CODE,
        message: `Your council already has a ${term} season.`,
      });
    }
    // After the answer: the officer doesn't wait on the emails.
    if (created.status === 'open') void this.pushUpChapters(councilId);
    return created;
  }

  async updateSeason(
    councilId: string,
    term: string,
    patch: Omit<SeasonPatch, 'status'>,
  ): Promise<CouncilRecruitmentSeason> {
    await this.recruitingCouncil(councilId);
    const current = await this.season(councilId, term);
    const opensAt = patch.opens_at ?? current.opens_at;
    const closesAt = patch.closes_at ?? current.closes_at;
    checkDates(opensAt, closesAt);
    checkDates(
      patch.bid_window_opens_at === undefined
        ? current.bid_window_opens_at
        : patch.bid_window_opens_at,
      patch.bid_window_closes_at === undefined
        ? current.bid_window_closes_at
        : patch.bid_window_closes_at,
    );
    const updated = await this.pnms.updateSeason(councilId, term, {
      ...patch,
      status: seasonStatus(opensAt, closesAt),
    });
    if (!updated) throw seasonNotFound();
    if (updated.status === 'open' && current.status !== 'open') {
      void this.pushUpChapters(councilId);
    }
    return updated;
  }

  /**
   * Seasons whose day came open, and ones whose end passed close (hourly,
   * the recruitment worker). Every open season's chapters send up what hasn't
   * gone, so a push that failed is tried again. Returns how many are open.
   */
  async advanceSeasons(now: Date): Promise<number> {
    const open = await this.pnms.advanceSeasons(now);
    for (const councilId of open) await this.pushUpChapters(councilId);
    return open.length;
  }

  // The master list --------------------------------------------------------------

  /** The council's Recruitment page: `term`'s season, or the current one. */
  async masterList(
    councilId: string,
    actorUserId: string,
    term: string | null,
  ): Promise<MasterListView> {
    await this.recruitingCouncil(councilId);
    const list = await this.pnms.readMasterList(councilId, term, actorUserId);
    if (!list) throw seasonNotFound();
    return {
      season: list.season,
      seasons: list.seasons,
      chapters: chapterCountsViews(list),
      candidates: list.people.map(candidateView),
    };
  }

  /**
   * How many signed up and each chapter's counts, for the season that matters
   * now: what a council's home and a chapter's page say. It names nobody, so
   * nobody's record is logged as read.
   */
  async recruitmentCounts(
    councilId: string,
    actorUserId: string,
  ): Promise<RecruitmentCountsView> {
    await this.recruitingCouncil(councilId);
    const list = await this.pnms.readRecruitmentCounts(councilId, actorUserId);
    if (!list) throw seasonNotFound();
    return {
      season: list.season,
      signed_up: list.people.length,
      chapters: chapterCountsViews(list),
    };
  }

  /**
   * A PNM's phone number for a `council:recruitment_manage` holder. The read
   * is logged first; when the log can't be written, no number goes out.
   */
  async revealPhone(
    councilId: string,
    actorUserId: string,
    pnmId: string,
  ): Promise<{ phone: string | null }> {
    const council = await this.recruitingCouncil(councilId);
    const pnm = await this.councilPnm(council, pnmId);
    await this.pnms.logCouncilAccess(councilId, actorUserId, [
      { pnmId: pnm.id, fields: ['phone'] },
    ]);
    return { phone: pnm.phone };
  }

  // The merge queue ------------------------------------------------------------

  /**
   * Suspected duplicates among the council's registrants (§ Identity and
   * duplicates): the same name and phone, or the same name and class year.
   * Never merged automatically; a pair an officer dismissed stays dismissed.
   * The pair says a phone matches without showing it.
   */
  async duplicates(
    councilId: string,
    actorUserId: string,
  ): Promise<DuplicatePairView[]> {
    const council = await this.recruitingCouncil(councilId);
    if (!council.council_verified_at) return [];
    const ids = await this.pnms.findAllRegistrantIds(councilId);
    const records = await this.pnms.findLivePnmsAtSchool(
      council.council_school_id!,
      ids,
    );
    const dismissed = new Set(
      (await this.pnms.findDismissals(councilId)).map(
        (d) => `${d.pnm_a}:${d.pnm_b}`,
      ),
    );
    const byName = new Map<string, Pnm[]>();
    for (const pnm of records) {
      const key = `${norm(pnm.first_name)} ${norm(pnm.last_name)}`;
      byName.set(key, [...(byName.get(key) ?? []), pnm]);
    }
    const pairs: DuplicatePairView[] = [];
    for (const group of byName.values()) {
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const [a, b] = [group[i], group[j]].sort((x, y) =>
            x.id < y.id ? -1 : 1,
          );
          if (dismissed.has(`${a.id}:${b.id}`)) continue;
          const reasons: DuplicatePairView['reasons'] = [];
          if (
            a.phone &&
            b.phone &&
            normalizePhone(a.phone) === normalizePhone(b.phone)
          ) {
            reasons.push('same_name_and_phone');
          }
          if (a.class_year !== null && a.class_year === b.class_year) {
            reasons.push('same_name_and_class_year');
          }
          if (reasons.length) {
            pairs.push({ a: sharedView(a), b: sharedView(b), reasons });
          }
        }
      }
    }
    const shown = [...new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))];
    await this.pnms.logCouncilAccess(
      councilId,
      actorUserId,
      shown.map((pnmId) => ({ pnmId, fields: LIST_FIELDS })),
    );
    return pairs;
  }

  async dismissDuplicate(
    councilId: string,
    actorUserId: string,
    first: string,
    second: string,
  ): Promise<void> {
    const council = await this.recruitingCouncil(councilId);
    // Lower case, as Postgres prints a uuid, so the pair sorts in the
    // order the `pnm_a < pnm_b` check compares.
    const one = first.toLowerCase();
    const two = second.toLowerCase();
    if (one === two || !council.council_verified_at) throw pnmNotFound();
    const registrants = await this.pnms.findRegistrantIds(councilId, [
      one,
      two,
    ]);
    if (registrants.length !== 2) throw pnmNotFound();
    const [a, b] = [one, two].sort();
    await this.pnms.dismissDuplicate(councilId, a, b, actorUserId);
  }

  async merge(
    councilId: string,
    actorUserId: string,
    survivorId: string,
    loserId: string,
  ): Promise<{ survivor_id: string; candidate_conflicts: number }> {
    const council = await this.recruitingCouncil(councilId);
    if (!council.council_verified_at) throw pnmNotFound();
    if (survivorId === loserId) {
      throw new InvalidInputError('Pick two different records to merge.');
    }
    const result = await this.pnms.merge(
      councilId,
      survivorId,
      loserId,
      actorUserId,
    );
    if (result.ok) {
      return {
        survivor_id: result.survivor_id,
        candidate_conflicts: result.candidate_conflicts,
      };
    }
    switch (result.reason) {
      case 'already_merged':
        throw new ConflictError({
          code: PNM_ALREADY_MERGED_CODE,
          message: 'One of these records was already merged.',
        });
      case 'two_accounts':
        throw new ConflictError({
          code: PNM_TWO_ACCOUNTS_CODE,
          message:
            'These records belong to two different Frapp accounts, so they are two people.',
        });
      case 'same_record':
        throw new InvalidInputError('Pick two different records to merge.');
      default:
        throw pnmNotFound();
    }
  }

  // A chapter's read -------------------------------------------------------------

  /**
   * A PNM's shared fields for a chapter they showed interest in (or whose
   * own candidate is linked). The phone only when the PNM chose to share it.
   */
  async getForChapter(
    chapterId: string,
    pnmId: string,
  ): Promise<PnmSharedView & { phone: string | null }> {
    const [pnm, linked] = await Promise.all([
      this.pnms.findLivePnm(pnmId),
      this.pnms.isLinkedToChapter(chapterId, pnmId),
    ]);
    if (!pnm || !linked) throw pnmNotFound();
    return { ...sharedView(pnm), phone: pnm.phone_shared ? pnm.phone : null };
  }

  // ---------------------------------------------------------------------------

  /** The council, refusing one whose recruitment model is `none`. */
  private async recruitingCouncil(councilId: string): Promise<Chapter> {
    const council = await this.chapters.findById(councilId);
    if (!council || council.kind !== 'council' || !council.council_school_id) {
      throw pnmNotFound();
    }
    if (!runsRecruitment(council.recruitment_model)) {
      throw new NotAllowedError({
        code: COUNCIL_RECRUITMENT_OFF_CODE,
        message: "Your council doesn't run recruitment on Frapp.",
      });
    }
    return council;
  }

  private async season(
    councilId: string,
    term: string,
  ): Promise<CouncilRecruitmentSeason> {
    const season = await this.pnms.findSeason(councilId, term);
    if (!season) throw seasonNotFound();
    return season;
  }

  /**
   * A season opened: each accepted chapter's interest-form PNMs join the
   * master list (#5977, `ifc-recruitment.md` § Before the chapter's council
   * link is accepted). Never throws.
   */
  private async pushUpChapters(councilId: string): Promise<void> {
    try {
      await pushUpAcceptedChapters(
        this.affiliations,
        this.interestForms,
        councilId,
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'pnm-season-push-up',
        message: `Council ${councilId}'s season opened, but its chapters' candidates were not pushed up`,
        error,
      });
    }
  }

  /** A registrant of this council at its school, or 404. */
  private async councilPnm(council: Chapter, pnmId: string): Promise<Pnm> {
    if (!council.council_verified_at) throw pnmNotFound();
    const [registered] = await this.pnms.findRegistrantIds(council.id, [pnmId]);
    if (!registered) throw pnmNotFound();
    const [pnm] = await this.pnms.findLivePnmsAtSchool(
      council.council_school_id!,
      [pnmId],
    );
    if (!pnm) throw pnmNotFound();
    return pnm;
  }
}

/** A season's standing by its dates; the hourly sweep moves it from there. */
function seasonStatus(
  opensAt: string,
  closesAt: string,
): RecruitmentSeasonStatus {
  const now = Date.now();
  if (new Date(closesAt).getTime() <= now) return 'closed';
  return new Date(opensAt).getTime() <= now ? 'open' : 'planned';
}

/** Each chapter's counts, by name. */
function chapterCountsViews(list: MasterList): CouncilChapterCountsView[] {
  return list.chapters
    .map((chapter) => ({
      chapter_id: chapter.id,
      name: chapter.name,
      mark_text: chapterCardMarkText({
        name: chapter.name,
        branding: chapter.branding ?? undefined,
      }),
      color: chapterCardColor(chapter),
      invited: chapter.invited,
      interested: chapter.interested,
      bids: chapter.bids,
      bids_out: chapter.bids_out,
      joined: chapter.joined,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function candidateView(
  person: MasterList['people'][number],
): CouncilCandidateView {
  const { picks, form_at, form_label, ...shared } = person;
  const forms: CandidateFormView[] = picks.flatMap((pick) =>
    pick.form_at
      ? [
          {
            chapter_id: pick.chapter_id,
            label: pick.label,
            filled_at: pick.form_at,
          },
        ]
      : [],
  );
  if (form_at) {
    forms.push({ chapter_id: null, label: form_label, filled_at: form_at });
  }
  return {
    ...shared,
    forms: forms.sort((a, b) => a.filled_at.localeCompare(b.filled_at)),
    chapter_ids: picks.map((pick) => pick.chapter_id),
    joined_chapter_ids: picks
      .filter((pick) => pick.joined)
      .map((pick) => pick.chapter_id),
  };
}

function sharedView(pnm: Pnm): PnmSharedView {
  return {
    id: pnm.id,
    first_name: pnm.first_name,
    last_name: pnm.last_name,
    preferred_name: pnm.preferred_name,
    school_email: pnm.school_email,
    class_year: pnm.class_year,
    email_verified: pnm.email_verified_at !== null,
    source: pnm.created_via,
  };
}

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function checkDates(
  start: string | null | undefined,
  end: string | null | undefined,
): void {
  if (start && end && new Date(end).getTime() <= new Date(start).getTime()) {
    throw new InvalidInputError('A season or bid window ends after it opens.');
  }
}

function pnmNotFound(): NotFoundError {
  return new NotFoundError({
    code: PNM_NOT_FOUND_CODE,
    message: "That record isn't there.",
  });
}

function seasonNotFound(): NotFoundError {
  return new NotFoundError({
    code: COUNCIL_SEASON_NOT_FOUND_CODE,
    message: "That season isn't there.",
  });
}
