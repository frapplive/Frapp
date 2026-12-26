import type { ChapterMembershipSummary } from "@repo/hooks";
import { COUNCIL_PROFILES, isCouncilType } from "@repo/validation";

/**
 * What the active tenant is, a chapter or a council, from the shared hooks: a
 * council runs in the chapter's shell, so the phone keeps its tabs and asks
 * this wherever a screen would otherwise show or read something only a
 * chapter has (`spec/architecture/school-layer.md` § 2.3, #5933).
 */
export {
  resolveTenantKind,
  useIsCouncil,
  useServesChapterFeatures,
} from "@repo/hooks";

/**
 * The notification switches a council member is offered: the chapter
 * catalog's other categories (events, points, tasks, service hours, billing,
 * the weekly recap) are features a council doesn't have (#5933). A council
 * does have chat, so it keeps reactions to your messages (#7559).
 */
export const COUNCIL_NOTIFICATION_CATEGORIES: ReadonlySet<string> = new Set([
  "members",
  "reactions",
]);

/** A row of `GET /v1/chapters`, which carries the tenant's kind and type. */
export type TenantMembership = ChapterMembershipSummary;

/**
 * A row's second line: a chapter's school, or a council's type before its
 * school ("Interfraternity Council · Rensselaer Polytechnic Institute"), so
 * a council reads as one beside the member's chapters (#5933).
 */
export function tenantRowBody(membership: TenantMembership): string {
  const { chapter } = membership;
  const type = chapter.council_type;
  if (membership.kind !== "council" || !isCouncilType(type)) {
    return chapter.university;
  }
  return [COUNCIL_PROFILES[type].label, chapter.university]
    .filter(Boolean)
    .join(" · ");
}
