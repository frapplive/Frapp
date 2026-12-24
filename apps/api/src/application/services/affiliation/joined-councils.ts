import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';

/** A council the chapter is in, approved, so it reads what a council reads. */
export interface JoinedCouncil {
  id: string;
  name: string;
}

/** The approved councils a chapter is in, by name. */
export async function councilsOfChapter(
  affiliations: IAffiliationRepository,
  chapterId: string,
): Promise<JoinedCouncil[]> {
  const links = (await affiliations.findLiveLinksForChapter(chapterId)).filter(
    (link) => link.status === 'accepted',
  );
  if (!links.length) return [];
  return (await affiliations.findListings(links.map((link) => link.council_id)))
    .filter((council) => council.council_verified_at)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
