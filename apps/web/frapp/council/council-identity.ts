import { COUNCIL_PROFILES, isCouncilType } from "@repo/validation";

/**
 * What a council is, as its pages name it (#7695): its type's name and its
 * school, from the council's own read, else the space's row while that read
 * is out. The Chapters header and Council profile both say it from here.
 */
export function councilIdentity(
  council:
    { council_type?: unknown; school?: { name?: string } | null } | undefined,
  space: { council_type?: unknown; university?: string | null } | undefined,
): { typeName: string | null; school: string | null } {
  const type = council?.council_type ?? space?.council_type;
  return {
    typeName: isCouncilType(type) ? COUNCIL_PROFILES[type].label : null,
    school: council?.school?.name || space?.university || null,
  };
}
