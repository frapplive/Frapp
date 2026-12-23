import type { SchoolChapter } from '#domain/entities/school.entity';
import type { AffiliationRefusal } from '#domain/entities/council-chapter.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';

/**
 * An officer names their chapter's school: the link is proposed, then
 * confirmed as that officer (`school-layer.md` § 2.4). One path for Settings
 * and for the founder's pick in set-up, so a council at that school can find
 * the chapter either way. `already` when the link was confirmed before.
 */
export async function linkSchoolAsOfficer(
  affiliations: IAffiliationRepository,
  chapterId: string,
  schoolId: string,
  officerId: string,
): Promise<
  | { ok: true; link: SchoolChapter; already: boolean }
  | { ok: false; reason: AffiliationRefusal }
> {
  await affiliations.proposeSchoolLink(chapterId, schoolId, officerId);
  const live = await affiliations.findLiveSchoolLinks(chapterId);
  const link = live.find((row) => row.school_id === schoolId);
  if (!link) return { ok: false, reason: 'not_found' };
  if (link.status === 'active') return { ok: true, link, already: true };
  const confirmed = await affiliations.setSchoolLinkStatus(
    chapterId,
    link.id,
    'active',
    officerId,
  );
  return confirmed.ok ? { ...confirmed, already: false } : confirmed;
}
