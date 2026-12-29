import { Inject, Injectable } from '@nestjs/common';
import {
  AFFILIATION_EXISTS_CODE,
  AFFILIATION_INVALID_TRANSITION_CODE,
  AFFILIATION_NO_SHARED_SCHOOL_CODE,
  AFFILIATION_NOT_FOUND_CODE,
  AFFILIATION_SCHOOL_UNVERIFIED_CODE,
  councilOffersArchetype,
  type CouncilAsker,
  type CouncilLinkDecision,
  type CouncilType,
  type SchoolLinkDecision,
} from '@repo/validation';
import {
  chapterCardColor,
  chapterCardMarkText,
} from '#domain/utils/chapter-card-mark';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
  type TenantListing,
} from '#domain/repositories/affiliation.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import type {
  AffiliationRefusal,
  AffiliationSide,
  CouncilChapter,
  CouncilChapterStatus,
} from '#domain/entities/council-chapter.entity';
import type { SchoolChapterStatus } from '#domain/entities/school.entity';
import { InterestFormService } from '../interest-form.service';
import { AnalyticsService } from '../analytics.service';
import {
  CouncilAskService,
  answeringSide,
  heldInvite,
  seesSignUps,
} from './council-ask.service';
import { CouncilLinkNoticeService } from './council-link-notice.service';
import { linkSchoolAsOfficer } from './school-link';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';

export interface AffiliationSchoolView {
  link_id: string;
  status: SchoolChapterStatus;
  is_primary: boolean;
  school: { id: string; name: string; short_name: string };
}

export interface CouncilLinkView {
  id: string;
  status: CouncilChapterStatus;
  proposed_by_side: AffiliationSide;
  created_at: string;
  decided_at: string | null;
  /** Who asked, on a proposal this side answers; else null. */
  asked_by: CouncilAsker | null;
}

export interface ChapterCouncilView {
  council: {
    id: string;
    name: string;
    council_type: CouncilType | null;
    verified: boolean;
    school_id: string | null;
    /** Whether it would see the chapter's sign-ups (`seesSignUps`). */
    recruits: boolean;
  };
  /** The live link, or null when the chapter isn't linked. */
  link: CouncilLinkView | null;
  /** Whether the council's type is offered this chapter's archetype (§ Link offers). */
  offered: boolean;
}

/** `GET /v1/chapter/affiliations`. */
export interface ChapterAffiliationsView {
  schools: AffiliationSchoolView[];
  councils: ChapterCouncilView[];
}

export interface CouncilChapterView {
  link: CouncilLinkView;
  chapter: ChapterListingView;
}

export interface ChapterListingView {
  id: string;
  name: string;
  org_archetype: string | null;
  university: string;
  /** Its short name, else the Greek letters it shows, else null. */
  mark_text: string | null;
  /** What its mark is cut from. */
  color: string;
}

export interface InviteCandidateView {
  chapter: ChapterListingView;
  offered: boolean;
}

/**
 * Affiliations (#5974, `school-layer.md` § 2.4): a chapter confirms its
 * school, then asks to join the school's council or accepts its invitation;
 * the council accepts, declines, suspends or removes. Both sides see the
 * link; neither side reads the other's data here. The council sees a chapter's
 * public listing (name, archetype, school), the same a school's listing
 * shows; who it can write to is `council-officer.service.ts`'s (#8921).
 *
 * The caller's key on their own side is the controller's
 * (`chapter-config:manage` or `council:chapters_manage`); the pair and the
 * transition are the database's (`set_council_chapter_status`).
 */
@Injectable()
export class AffiliationService {
  constructor(
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapters: IChapterRepository,
    @Inject(SCHOOL_REPOSITORY)
    private readonly schools: ISchoolRepository,
    private readonly interestForms: InterestFormService,
    private readonly asks: CouncilAskService,
    private readonly notices: CouncilLinkNoticeService,
    private readonly analytics: AnalyticsService,
  ) {}

  // The chapter's side ---------------------------------------------------------

  async getForChapter(chapterId: string): Promise<ChapterAffiliationsView> {
    const [links, councilLinks, chapter] = await Promise.all([
      this.affiliations.findLiveSchoolLinks(chapterId),
      this.affiliations.findLiveLinksForChapter(chapterId),
      this.chapters.findById(chapterId),
    ]);
    const schoolRows = await this.schools.findByIds([
      ...new Set(links.map((link) => link.school_id)),
    ]);
    const schoolById = new Map(schoolRows.map((s) => [s.id, s]));
    const activeSchoolIds = links
      .filter((link) => link.status === 'active')
      .map((link) => link.school_id);

    const atSchools =
      await this.affiliations.findCouncilsAtSchools(activeSchoolIds);
    // A live link to a council no longer at an active school still shows.
    const missing = councilLinks
      .map((link) => link.council_id)
      .filter((id) => !atSchools.some((council) => council.id === id));
    const councils = [
      ...atSchools,
      ...(await this.affiliations.findListings(missing)),
    ].filter((listing) => listing.kind === 'council');
    // A council the Frapp team hasn't approved invites nobody yet (#8756):
    // the chapter sees the council as it would with no invite.
    const listings = new Map(councils.map((council) => [council.id, council]));
    const shownLinks = councilLinks.filter((link) => {
      const council = listings.get(link.council_id);
      return council && !heldInvite(link, council);
    });
    const linkByCouncil = new Map(
      shownLinks.map((link) => [link.council_id, link]),
    );
    const askers = await this.asks.askersOf(
      shownLinks.filter((link) => waitsOn('chapter', link)),
      listings,
    );

    return {
      schools: links.flatMap((link) => {
        const school = schoolById.get(link.school_id);
        if (!school) return [];
        return [
          {
            link_id: link.id,
            status: link.status,
            is_primary: link.is_primary,
            school: {
              id: school.id,
              name: school.name,
              short_name: school.short_name,
            },
          },
        ];
      }),
      councils: councils.map((council) => {
        const link = linkByCouncil.get(council.id);
        return {
          council: {
            id: council.id,
            name: council.name,
            council_type: council.council_type,
            verified: council.council_verified_at !== null,
            school_id: council.council_school_id,
            recruits: seesSignUps(council, chapter),
          },
          link: link ? linkView(link, askers.get(link.id)) : null,
          offered: council.council_type
            ? councilOffersArchetype(
                council.council_type,
                chapter?.org_archetype,
              )
            : false,
        };
      }),
    };
  }

  /** The chapter's officer names their school (`linkSchoolAsOfficer`). */
  async linkSchool(
    chapterId: string,
    actor: string,
    schoolId: string,
  ): Promise<AffiliationSchoolView> {
    const school = await this.schools.findById(schoolId);
    if (!school || school.status === 'suspended') throw notFound();
    const confirmed = await linkSchoolAsOfficer(
      this.affiliations,
      chapterId,
      schoolId,
      actor,
    );
    if (!confirmed.ok) throw refusal(confirmed.reason);
    if (confirmed.already) throw exists();
    return {
      link_id: confirmed.link.id,
      status: confirmed.link.status,
      is_primary: confirmed.link.is_primary,
      school: {
        id: school.id,
        name: school.name,
        short_name: school.short_name,
      },
    };
  }

  async decideSchoolLink(
    chapterId: string,
    actor: string,
    linkId: string,
    status: SchoolLinkDecision,
  ): Promise<{ link_id: string; status: SchoolChapterStatus }> {
    const result = await this.affiliations.setSchoolLinkStatus(
      chapterId,
      linkId,
      status,
      actor,
    );
    if (!result.ok) throw refusal(result.reason);
    return { link_id: result.link.id, status: result.link.status };
  }

  /**
   * Asks a council to take the chapter in. The officer asking has confirmed
   * their own email at its school, which the council sees with the request
   * (Paul, 2026-12-23). When that council has already
   * invited it and the invite is held (`heldInvite`), both have asked, so
   * the chapter joins.
   */
  async requestCouncil(
    chapterId: string,
    actor: string,
    councilId: string,
  ): Promise<CouncilLinkView> {
    const [council] = await this.affiliations.findListings([councilId]);
    if (council?.kind !== 'council' || !council.council_school_id) {
      throw notFound();
    }
    if (
      !(await this.schools.findLiveMembership(council.council_school_id, actor))
    ) {
      throw new ConflictError({
        code: AFFILIATION_SCHOOL_UNVERIFIED_CODE,
        message: 'Confirm your school email first.',
      });
    }
    const links = await this.affiliations.findLiveLinksForChapter(chapterId);
    const link = links.find((row) => row.council_id === councilId);
    if (link && heldInvite(link, council)) {
      return this.write(
        councilId,
        chapterId,
        'chapter',
        'accepted',
        actor,
        link.id,
      );
    }
    return this.write(councilId, chapterId, 'chapter', 'proposed', actor, null);
  }

  async decideForChapter(
    chapterId: string,
    actor: string,
    linkId: string,
    status: CouncilLinkDecision,
  ): Promise<CouncilLinkView> {
    const link = await this.affiliations.findChapterLink(chapterId, linkId);
    if (!link || (await this.isHeld(link))) throw notFound();
    return this.write(
      link.council_id,
      chapterId,
      'chapter',
      status,
      actor,
      link.id,
    );
  }

  private async isHeld(link: CouncilChapter): Promise<boolean> {
    if (link.status !== 'proposed' || link.proposed_by_side !== 'council') {
      return false;
    }
    const [council] = await this.affiliations.findListings([link.council_id]);
    return !!council && heldInvite(link, council);
  }

  // The council's side ---------------------------------------------------------

  /** Who asked, their school email included, is for an officer who answers. */
  async listForCouncil(
    councilId: string,
    userId: string,
  ): Promise<CouncilChapterView[]> {
    const links = await this.affiliations.findLiveLinksForCouncil(councilId);
    const listings = await this.affiliations.findListings(
      links.map((link) => link.chapter_id),
    );
    const byId = new Map(listings.map((row) => [row.id, row]));
    const waiting = links.filter((link) => waitsOn('council', link));
    const asking =
      waiting.length &&
      (await this.asks.canAnswer('council', councilId, userId))
        ? waiting
        : [];
    const askers = await this.asks.askersOf(
      asking,
      asking.length
        ? new Map(
            (await this.affiliations.findListings([councilId])).map((row) => [
              row.id,
              row,
            ]),
          )
        : new Map(),
    );
    return links.flatMap((link) => {
      const chapter = byId.get(link.chapter_id);
      if (!chapter) return [];
      return [
        {
          link: linkView(link, askers.get(link.id)),
          chapter: chapterListing(chapter),
        },
      ];
    });
  }

  /**
   * The chapters a council may invite: those with an `active` link to its
   * school and no live link to it yet, offered archetypes first. A school's
   * listing shows these anyway, so it reads nothing private (§ 2.4).
   */
  async inviteCandidates(councilId: string): Promise<InviteCandidateView[]> {
    const council = await this.chapters.findById(councilId);
    if (!council?.council_school_id || !council.council_type) return [];
    const type = council.council_type;
    const [atSchool, linked] = await Promise.all([
      this.affiliations.findActiveChapterIdsAtSchool(council.council_school_id),
      this.affiliations.findLiveLinksForCouncil(councilId),
    ]);
    const taken = new Set(linked.map((link) => link.chapter_id));
    const listings = await this.affiliations.findListings(
      atSchool.filter((id) => !taken.has(id) && id !== councilId),
    );
    const chapters = listings.filter((row) => row.kind === 'chapter');
    return chapters
      .map((row) => ({
        chapter: chapterListing(row),
        offered: councilOffersArchetype(type, row.org_archetype),
      }))
      .sort(
        (a, b) =>
          Number(b.offered) - Number(a.offered) ||
          a.chapter.name.localeCompare(b.chapter.name),
      );
  }

  async invite(
    councilId: string,
    actor: string,
    chapterId: string,
  ): Promise<CouncilLinkView> {
    return this.write(councilId, chapterId, 'council', 'proposed', actor, null);
  }

  async decideForCouncil(
    councilId: string,
    actor: string,
    linkId: string,
    status: CouncilLinkDecision,
  ): Promise<CouncilLinkView> {
    const link = await this.affiliations.findCouncilLink(councilId, linkId);
    if (!link) throw notFound();
    return this.write(
      councilId,
      link.chapter_id,
      'council',
      status,
      actor,
      link.id,
    );
  }

  private async write(
    councilId: string,
    chapterId: string,
    side: AffiliationSide,
    status: CouncilChapterStatus,
    actor: string,
    linkId: string | null,
  ): Promise<CouncilLinkView> {
    const result = await this.affiliations.setCouncilLinkStatus(
      councilId,
      chapterId,
      side,
      status,
      actor,
      linkId,
    );
    if (!result.ok) throw refusal(result.reason);
    // Accepted: the chapter's interest-form PNMs join the council's master
    // list, as the consent text they agreed to said (#5977). Never throws.
    // It runs after the answer: the officer doesn't wait on the emails.
    if (result.link.status === 'accepted') {
      void this.interestForms.pushUpChapter(chapterId);
    }
    void this.analytics.trackForChapter(
      'council_link_changed',
      side === 'council' ? councilId : chapterId,
      { side, status, asked_by: result.link.proposed_by_side },
    );
    void this.notices.tell(result.link.id);
    return linkView(result.link);
  }
}

/** Whether this side has to answer the link. */
function waitsOn(side: AffiliationSide, link: CouncilChapter): boolean {
  return link.status === 'proposed' && answeringSide(link) === side;
}

function linkView(
  link: CouncilChapter,
  askedBy: CouncilAsker | null = null,
): CouncilLinkView {
  return {
    id: link.id,
    status: link.status,
    proposed_by_side: link.proposed_by_side,
    created_at: link.sent_at,
    decided_at: link.decided_at,
    asked_by: askedBy,
  };
}

/**
 * A chapter's public listing: its name, kind and school, its text mark
 * (#6071: its short name, else the Greek letters it shows, the same a
 * pre-sign-in invite card shows) and its color (#9148), never the rest of its
 * branding, its logo or any chapter data.
 */
function chapterListing(row: TenantListing): ChapterListingView {
  return {
    id: row.id,
    name: row.name,
    org_archetype: row.org_archetype,
    university: row.university,
    mark_text: chapterCardMarkText({
      name: row.name,
      branding: row.branding ?? undefined,
    }),
    color: chapterCardColor(row),
  };
}

function notFound(): NotFoundError {
  return new NotFoundError({
    code: AFFILIATION_NOT_FOUND_CODE,
    message: "That link isn't there any more.",
  });
}

function exists(): ConflictError {
  return new ConflictError({
    code: AFFILIATION_EXISTS_CODE,
    message: 'That link already exists.',
  });
}

/**
 * The database's refusal as an error. A wrong kind reads as not found, so
 * naming a council where a chapter goes (or another tenant's id) says
 * nothing about what that id is.
 */
function refusal(reason: AffiliationRefusal): Error {
  switch (reason) {
    case 'exists':
      return exists();
    case 'no_shared_school':
      return new ConflictError({
        code: AFFILIATION_NO_SHARED_SCHOOL_CODE,
        message:
          "The chapter hasn't confirmed this council's school yet, so it can't join.",
      });
    case 'invalid_transition':
      return new ConflictError({
        code: AFFILIATION_INVALID_TRANSITION_CODE,
        message: 'That link changed. Refresh to see where it stands.',
      });
    default:
      return notFound();
  }
}
