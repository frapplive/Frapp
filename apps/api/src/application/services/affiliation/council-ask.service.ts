import { Inject, Injectable } from '@nestjs/common';
import { can, runsRecruitment, type CouncilAsker } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type {
  AffiliationSide,
  CouncilChapter,
} from '#domain/entities/council-chapter.entity';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
  type TenantListing,
} from '#domain/repositories/affiliation.repository.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  chapterCardColor,
  chapterCardMarkText,
} from '#domain/utils/chapter-card-mark';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import { displayNamesById } from '../display-names';
import { RbacService } from '../rbac.service';

/** How many asking tenants' rosters are read at once. */
const ROSTER_READS = 5;

/** The key that answers for each side: the answering route's. */
export const ANSWERING_PERMISSION: Record<AffiliationSide, string> = {
  chapter: SystemPermissions.CHAPTER_CONFIG_MANAGE,
  council: SystemPermissions.COUNCIL_CHAPTERS_MANAGE,
};

/** A council's invite waiting on the chapter's officers. */
export interface CouncilInvite {
  link_id: string;
  council_name: string;
  /** Whether the council would see the chapter's sign-ups (`seesSignUps`). */
  recruits: boolean;
  asked_by: CouncilAsker | null;
  created_at: string;
}

/** A chapter's request waiting on the council's officers. */
export interface CouncilRequest {
  link_id: string;
  chapter_name: string;
  /** What its mark shows; null for its initials. */
  mark_text: string | null;
  /** What its mark is cut from. */
  color: string;
  asked_by: CouncilAsker | null;
  created_at: string;
}

/** An invite from a council that isn't approved yet. */
export function heldInvite(
  link: Pick<CouncilChapter, 'status' | 'proposed_by_side'>,
  council: TenantListing,
): boolean {
  return (
    link.status === 'proposed' &&
    link.proposed_by_side === 'council' &&
    council.council_verified_at === null
  );
}

/**
 * Whether this council would see who signs up with this chapter: it
 * recruits, and the chapter has an interest form (an NPHC chapter has none).
 */
export function seesSignUps(
  council: TenantListing,
  chapter: { org_archetype?: string | null } | null | undefined,
): boolean {
  return (
    chapter?.org_archetype !== 'nphc' &&
    runsRecruitment(council.recruitment_model)
  );
}

/**
 * What waits on either side of a council link, and who asked (#8916,
 * `school-layer.md` § 2.4). Needs you, the council's Chapters, the chapter's
 * School and council, and the notices all read an ask here.
 */
@Injectable()
export class CouncilAskService {
  constructor(
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(SCHOOL_REPOSITORY) private readonly schools: ISchoolRepository,
    private readonly rbac: RbacService,
  ) {}

  /**
   * The asks this person can answer, for Needs you (`activity.md` § Needs
   * you). Permissions are read only when one waits: this runs every two
   * minutes for every member, and an ask is rare.
   */
  async waitingOn(
    tenantId: string,
    userId: string,
  ): Promise<{ invites: CouncilInvite[]; requests: CouncilRequest[] }> {
    const none = { invites: [], requests: [] };
    const links = await this.affiliations.findAsksOf(tenantId);
    if (!links.length) return none;
    const permissions = await this.rbac.getEffectivePermissions(
      tenantId,
      userId,
    );
    const mine = links.filter((link) =>
      can(ANSWERING_PERMISSION[answeringSide(link)], permissions),
    );
    if (!mine.length) return none;
    const listings = await this.listingsOf(mine);
    const open = mine.filter((link) => {
      const council = listings.get(link.council_id);
      return (
        !!council && listings.has(link.chapter_id) && !heldInvite(link, council)
      );
    });
    const askers = await this.askersOf(open, listings);
    const invites: CouncilInvite[] = [];
    const requests: CouncilRequest[] = [];
    for (const link of open) {
      const council = listings.get(link.council_id)!;
      const chapter = listings.get(link.chapter_id)!;
      const ask = {
        link_id: link.id,
        asked_by: askers.get(link.id) ?? null,
        created_at: link.sent_at,
      };
      if (link.proposed_by_side === 'council') {
        invites.push({
          ...ask,
          council_name: council.name,
          recruits: seesSignUps(council, chapter),
        });
      } else {
        requests.push({
          ...ask,
          chapter_name: chapter.name,
          mark_text: chapterCardMarkText({
            name: chapter.name,
            branding: chapter.branding ?? undefined,
          }),
          color: chapterCardColor(chapter),
        });
      }
    }
    return { invites, requests };
  }

  /** Both sides' public listings for these links, by tenant id. */
  async listingsOf(
    links: readonly Pick<CouncilChapter, 'council_id' | 'chapter_id'>[],
  ): Promise<Map<string, TenantListing>> {
    const ids = new Set(
      links.flatMap((link) => [link.council_id, link.chapter_id]),
    );
    const rows = await this.affiliations.findListings([...ids]);
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Whether this person holds the key that answers for their side. */
  async canAnswer(
    side: AffiliationSide,
    tenantId: string,
    userId: string,
  ): Promise<boolean> {
    return can(
      ANSWERING_PERMISSION[side],
      await this.rbac.getEffectivePermissions(tenantId, userId),
    );
  }

  /**
   * Who asked, by link id. A chapter's officer gives the council their title
   * and the school email they confirmed when they ask; a council's officer
   * gives the chapter a name. A link whose asker is no longer a member of the
   * side that asked has no entry.
   */
  async askersOf(
    links: readonly CouncilChapter[],
    listings: ReadonlyMap<string, TenantListing>,
  ): Promise<Map<string, CouncilAsker>> {
    const asked = links.flatMap((link) =>
      link.proposed_by
        ? [
            {
              link,
              userId: link.proposed_by,
              tenantId:
                link.proposed_by_side === 'council'
                  ? link.council_id
                  : link.chapter_id,
            },
          ]
        : [],
    );
    if (!asked.length) return new Map();
    const [names, rosters, emails] = await Promise.all([
      displayNamesById(
        this.users,
        asked.map((ask) => ask.userId),
      ),
      this.rostersOf(asked.map((ask) => ask.tenantId)),
      this.schoolEmailsOf(asked, listings),
    ]);
    const askers = new Map<string, CouncilAsker>();
    for (const { link, userId, tenantId } of asked) {
      const name = names.get(userId);
      const member = rosters.get(tenantId)?.get(userId);
      if (!name || !member) continue;
      askers.set(
        link.id,
        link.proposed_by_side === 'council'
          ? { name, title: null, school_email: null }
          : {
              name,
              title: member.title,
              school_email: emails.get(link.id) ?? null,
            },
      );
    }
    return askers;
  }

  /** Each tenant's members and what they are called there, by user id. */
  private async rostersOf(
    tenantIds: string[],
  ): Promise<Map<string, Map<string, { title: string | null }>>> {
    const rosters = await mapWithConcurrency(
      [...new Set(tenantIds)],
      ROSTER_READS,
      async (tenantId) => {
        const access = await this.rbac.getChapterMemberAccess(
          tenantId,
          false,
          undefined,
          true,
        );
        return [
          tenantId,
          new Map(
            access.map((member) => [
              member.user_id,
              { title: member.top_role?.title ?? null },
            ]),
          ),
        ] as const;
      },
    );
    return new Map(rosters);
  }

  /** The address each chapter's asker confirmed at the council's school, by link id. */
  private async schoolEmailsOf(
    asked: readonly { link: CouncilChapter; userId: string }[],
    listings: ReadonlyMap<string, TenantListing>,
  ): Promise<Map<string, string>> {
    const bySchool = new Map<string, { linkId: string; userId: string }[]>();
    for (const { link, userId } of asked) {
      const schoolId = listings.get(link.council_id)?.council_school_id;
      if (link.proposed_by_side !== 'chapter' || !schoolId) continue;
      bySchool.set(schoolId, [
        ...(bySchool.get(schoolId) ?? []),
        { linkId: link.id, userId },
      ]);
    }
    const pages = await Promise.all(
      [...bySchool].map(async ([schoolId, asks]) => {
        const emails = await this.schools.findLiveEmailsAtSchool(schoolId, [
          ...new Set(asks.map((ask) => ask.userId)),
        ]);
        return asks.flatMap(({ linkId, userId }): [string, string][] => {
          const email = emails.get(userId);
          return email ? [[linkId, email]] : [];
        });
      }),
    );
    return new Map(pages.flat());
  }
}

/** The side that has to answer a proposal. */
export function answeringSide(
  link: Pick<CouncilChapter, 'proposed_by_side'>,
): AffiliationSide {
  return link.proposed_by_side === 'council' ? 'chapter' : 'council';
}
