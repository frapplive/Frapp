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

/**
 * The council invites waiting on a chapter's answer, for Needs you
 * (`activity.md` § Needs you). An unapproved council's is held, as everywhere
 * else. Nothing is read past the links when none waits.
 */
export async function openCouncilInvites(
  affiliations: IAffiliationRepository,
  chapterId: string,
): Promise<CouncilInvite[]> {
  const links = (await affiliations.findLiveLinksForChapter(chapterId)).filter(
    (link) => link.status === 'proposed' && link.proposed_by_side === 'council',
  );
  if (!links.length) return [];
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
  return links.flatMap((link) => {
    const council = listings.get(link.council_id);
    if (!council || heldInvite(link, council)) return [];
    return [
      {
        link_id: link.id,
        council_name: council.name,
        recruits: hasForm && runsRecruitment(council.recruitment_model),
        created_at: link.created_at,
      },
    ];
  });
}
