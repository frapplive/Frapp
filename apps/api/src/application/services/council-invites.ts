import { runsRecruitment } from '@repo/validation';
import type { CouncilChapter } from '#domain/entities/council-chapter.entity';
import type {
  IAffiliationRepository,
  TenantListing,
} from '#domain/repositories/affiliation.repository.interface';

/** A council's invite waiting on the chapter's officers. */
export interface CouncilInvite {
  link_id: string;
  council_name: string;
  /** Whether the council would see the chapter's sign-ups: it recruits, and the chapter has a form. */
  recruits: boolean;
  created_at: string;
}

/** An invite from a council that isn't approved yet. */
export function heldInvite(
  link: CouncilChapter,
  council: TenantListing,
): boolean {
  return (
    link.status === 'proposed' &&
    link.proposed_by_side === 'council' &&
    council.council_verified_at === null
  );
}

/** A council the chapter is in, approved, so it reads what a council reads. */
export interface JoinedCouncil {
  id: string;
  name: string;
}

/**
 * A chapter's councils as its Needs you (`activity.md` § Needs you) and its
 * officers list (`council-officers.md`) ask: the invites waiting on its
 * answer, and the approved councils it is in. An unapproved council's invite
 * is held, as everywhere else. Nothing is read past the links when there is
 * neither.
 */
export async function councilsOfChapter(
  affiliations: IAffiliationRepository,
  chapterId: string,
): Promise<{ invites: CouncilInvite[]; joined: JoinedCouncil[] }> {
  const links = (await affiliations.findLiveLinksForChapter(chapterId)).filter(
    (link) =>
      link.status === 'accepted' ||
      (link.status === 'proposed' && link.proposed_by_side === 'council'),
  );
  if (!links.length) return { invites: [], joined: [] };
  const listings = new Map(
    (
      await affiliations.findListings([
        chapterId,
        ...links.map((link) => link.council_id),
      ])
    ).map((listing) => [listing.id, listing]),
  );
  // An NPHC chapter has no interest form, so no council sees a sign-up of its.
  const hasForm = listings.get(chapterId)?.org_archetype !== 'nphc';
  const invites: CouncilInvite[] = [];
  const joined: JoinedCouncil[] = [];
  for (const link of links) {
    const council = listings.get(link.council_id);
    if (!council?.council_verified_at) continue;
    if (link.status === 'accepted') {
      joined.push({ id: council.id, name: council.name });
    } else {
      invites.push({
        link_id: link.id,
        council_name: council.name,
        recruits: hasForm && runsRecruitment(council.recruitment_model),
        created_at: link.created_at,
      });
    }
  }
  return {
    invites,
    joined: joined.sort((a, b) => a.name.localeCompare(b.name)),
  };
}
