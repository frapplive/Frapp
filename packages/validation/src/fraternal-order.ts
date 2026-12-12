/**
 * Fraternal order: the order a chapter's pledge classes and the order inside
 * each class make (`spec/behavior/members.md` § Pledge class and order
 * number; #6529, Paul's decisions of 2026-12-07).
 *
 * Oldest class first. Inside a class, the stored place (`fraternal_position`,
 * set by an officer's drag in the Directory) lowest first; members nobody
 * placed follow, A to Z by last name, so a class nobody ordered reads A to Z
 * by last name. Members with no class come after every class, A to Z by last
 * name. The order number an officer once typed (`order_number`, #3939) no
 * longer decides anything.
 *
 * One definition, so every surface that sorts this way agrees: the
 * Directory's order view and its sort, the house (`useHouse`), Take
 * attendance's roll call, the event's People list and Edit attendance
 * (`rollCallComparator` in `@repo/hooks`), minutes marking, and the invite
 * card's house, which the API sorts because it sends no last names
 * (`InviteCardService`, #6560). The database lands a member who joins a
 * class by the same last-name key (`20261210234930_fraternal_order.sql`).
 */

import { memberLabel } from "./member-label";
import { nameParts } from "./name-parts";

/** The fields of a member the sort reads. */
export type FraternalOrderMember = {
  pledge_class_id?: string | null;
  /** The place inside the class (#6529), or null: unplaced. */
  fraternal_position?: number | null;
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  /** For the name a nameless member's row shows (`memberLabel`). */
  user_id?: string | null;
};

/** A pledge class as the sort reads it: the list's order is the chapter's. */
type OrderedClass = { id: string };

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const byText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

/**
 * A to Z by last name (the one name a single-word member has), then by the
 * name the row shows. The row's name, not the raw column: `display_name` is
 * `NOT NULL DEFAULT ''`, so a member who never set one would otherwise sort
 * as "" and lead their group above "Aaron".
 */
export function compareByLastName(
  a: FraternalOrderMember,
  b: FraternalOrderMember,
): number {
  const labelA = memberLabel(a.display_name, a.user_id);
  const labelB = memberLabel(b.display_name, b.user_id);
  const keyOf = (member: FraternalOrderMember, label: string) => {
    const parts = nameParts(member);
    return parts.last || parts.first || label;
  };
  return byText(keyOf(a, labelA), keyOf(b, labelB)) || byText(labelA, labelB);
}

/**
 * A comparator for `Array.prototype.sort`, built from the chapter's classes in
 * the order `GET /v1/pledge-classes` returns them (oldest first).
 *
 * A member pointing at a class the list doesn't hold (deleted since the member
 * read, or a list that failed to load) sorts as having no class rather than
 * ahead of everyone.
 */
export function fraternalOrderComparator(
  classes: readonly OrderedClass[],
): (a: FraternalOrderMember, b: FraternalOrderMember) => number {
  const position = new Map(classes.map((entry, index) => [entry.id, index]));
  const classRank = (member: FraternalOrderMember) =>
    (member.pledge_class_id
      ? position.get(member.pledge_class_id)
      : undefined) ?? Number.POSITIVE_INFINITY;

  return (a, b) => {
    const rankA = classRank(a);
    const rankB = classRank(b);
    if (rankA !== rankB) return rankA < rankB ? -1 : 1;

    // A place counts only inside a class: members with no class read A to Z.
    if (rankA !== Number.POSITIVE_INFINITY) {
      const placeA = numberOrNull(a.fraternal_position);
      const placeB = numberOrNull(b.fraternal_position);
      if (placeA !== placeB) {
        if (placeA === null) return 1;
        if (placeB === null) return -1;
        return placeA - placeB;
      }
    }
    return compareByLastName(a, b);
  };
}
