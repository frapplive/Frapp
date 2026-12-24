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
import { RbacService } from '../rbac.service';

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
        created_at: link.created_at,
      };
      if (link.proposed_by_side === 'council') {
        invites.push({
          ...ask,
          council_name: council.name,
          recruits: seesSignUps(council, chapter),
        });
      } else {
        requests.push({ ...ask, chapter_name: chapter.name });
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

  /**
   * Who asked, by link id. A chapter's officer gives the council their title
   * and the school email they confirmed when they ask; a council's officer
   * gives the chapter a name. A link whose asker deleted their account has
   * no entry.
   */
  async askersOf(
    links: readonly CouncilChapter[],
    listings: ReadonlyMap<string, TenantListing>,
  ): Promise<Map<string, CouncilAsker>> {
    const asked = links.flatMap((link) =>
      link.proposed_by ? [{ link, userId: link.proposed_by }] : [],
    );
    if (!asked.length) return new Map();
    const people = new Map(
      (
        await this.users.findDisplayIdentitiesByIds([
          ...new Set(asked.map((ask) => ask.userId)),
        ])
      ).map((person) => [person.id, person.display_name]),
    );
    const entries = await Promise.all(
      asked.map(async ({ link, userId }): Promise<[string, CouncilAsker][]> => {
        const name = people.get(userId);
        if (!name) return [];
        if (link.proposed_by_side === 'council') {
          return [[link.id, { name, title: null, school_email: null }]];
        }
        const schoolId = listings.get(link.council_id)?.council_school_id;
        const [title, membership] = await Promise.all([
          this.titleOf(link.chapter_id, userId),
          schoolId ? this.schools.findLiveMembership(schoolId, userId) : null,
        ]);
        return [
          [
            link.id,
            { name, title, school_email: membership?.verified_email ?? null },
          ],
        ];
      }),
    );
    return new Map(entries.flat());
  }

  /** What a member is called in their chapter, or null when they hold no office. */
  async titleOf(tenantId: string, userId: string): Promise<string | null> {
    const access = await this.rbac.getChapterMemberAccess(
      tenantId,
      false,
      undefined,
      true,
    );
    return (
      access.find((member) => member.user_id === userId)?.top_role?.title ??
      null
    );
  }
}

/** The side that has to answer a proposal. */
export function answeringSide(
  link: Pick<CouncilChapter, 'proposed_by_side'>,
): AffiliationSide {
  return link.proposed_by_side === 'council' ? 'chapter' : 'council';
}
