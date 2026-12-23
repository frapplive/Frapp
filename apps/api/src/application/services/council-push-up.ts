import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { InterestFormService } from './interest-form.service';

/**
 * Every accepted chapter's interest-form candidates join the council's list:
 * when a season opens (#5977) and when the Frapp team approves the council
 * (#8756). Safe to run again; a chapter already pushed up adds nothing.
 * Throws only when the council's links can't be read.
 */
export async function pushUpAcceptedChapters(
  affiliations: Pick<IAffiliationRepository, 'findLiveLinksForCouncil'>,
  interestForms: Pick<InterestFormService, 'pushUpChapter'>,
  councilId: string,
): Promise<void> {
  const links = await affiliations.findLiveLinksForCouncil(councilId);
  for (const link of links) {
    if (link.status !== 'accepted') continue;
    await interestForms.pushUpChapter(link.chapter_id);
  }
}
