/**
 * Fraternal order: the sort a chapter's pledge classes and its members' order
 * numbers make (`spec/behavior/members.md` § Pledge class and order number).
 *
 * Oldest class first, then order number within the class, lowest first, then
 * name. A member with a class and no number follows the numbered members of
 * that class. Members with no class come after every class, ordered by their
 * number, and members with neither come last, by name.
 *
 * One definition, so every surface that sorts this way agrees: the web
 * Directory's sort, the mobile Directory's, the Settings class editor,
 * which lists a class's members in it, and Take attendance's roll call
 * (`take-attendance-page.ts`, #6526).
 */

import { memberLabel } from "./display-names";

/** The fields of a member the sort reads. */
export type FraternalOrderMember = {
  pledge_class_id?: string | null;
  order_number?: number | null;
  display_name?: string | null;
  /** For the name a nameless member's row shows (`memberLabel`). */
  user_id?: string | null;
};

/** A pledge class as the sort reads it: the list's order is the chapter's. */
type OrderedClass = { id: string };

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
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

    const numberA = numberOrNull(a.order_number);
    const numberB = numberOrNull(b.order_number);
    if (numberA !== numberB) {
      if (numberA === null) return 1;
      if (numberB === null) return -1;
      return numberA - numberB;
    }

    // The name the row shows, not the raw column: `display_name` is
    // `NOT NULL DEFAULT ''`, so a member who never set one would otherwise
    // sort as "" and lead their group above "Aaron".
    return memberLabel(a.display_name, a.user_id).localeCompare(
      memberLabel(b.display_name, b.user_id),
      undefined,
      { sensitivity: "base" },
    );
  };
}

/**
 * Whether the chapter uses pledge classes or order numbers at all. A chapter
 * with no classes and no numbers sees no pledge class or order controls
 * outside the places an officer sets them up, so the Directory asks this
 * before it offers the sort.
 */
export function usesFraternalOrder(
  classes: readonly OrderedClass[] | null | undefined,
  members: readonly FraternalOrderMember[] | null | undefined,
): boolean {
  if ((classes?.length ?? 0) > 0) return true;
  return (members ?? []).some(
    (member) =>
      numberOrNull(member.order_number) !== null || !!member.pledge_class_id,
  );
}

/** A person on a list that reads in roll-call order: an attendance roster row. */
export type RollCallPerson = { user_id: string; display_name?: string | null };

/**
 * The roll call's order (#6526): the chapter's fraternal order when it keeps
 * one, from the member list and the classes; otherwise by name. Take
 * attendance's list and the event page's People read it. A person the
 * member list doesn't hold (they left) has no class or number, so they sort
 * with the unnumbered, by name. Either read missing (failed) reads by name.
 */
export function rollCallComparator(
  members:
    | readonly (FraternalOrderMember & { user_id?: string | null })[]
    | null,
  classes: readonly OrderedClass[] | null,
): (a: RollCallPerson, b: RollCallPerson) => number {
  const byName = (a: RollCallPerson, b: RollCallPerson) =>
    memberLabel(a.display_name, a.user_id).localeCompare(
      memberLabel(b.display_name, b.user_id),
      undefined,
      { sensitivity: "base" },
    );
  if (!members || !classes || !usesFraternalOrder(classes, members)) {
    return byName;
  }
  const byId = new Map(
    members
      .filter((member) => !!member.user_id)
      .map((member) => [member.user_id!, member]),
  );
  const compare = fraternalOrderComparator(classes);
  const asMember = (person: RollCallPerson): FraternalOrderMember => {
    const member = byId.get(person.user_id);
    return {
      pledge_class_id: member?.pledge_class_id ?? null,
      order_number: member?.order_number ?? null,
      display_name: person.display_name,
      user_id: person.user_id,
    };
  };
  return (a, b) => compare(asMember(a), asMember(b));
}

/** A member as `fraternalRank` reads them: the sort's fields and the flag. */
export type FraternalRankMember = FraternalOrderMember & {
  /** Alumni hold no place (#2484's flag, as `GET /v1/members` sends it). */
  is_alumni?: unknown;
};

/**
 * Each active's place in the chapter's fraternal order (#6529): 1 for the
 * oldest active, then on through every class, numbered across the whole
 * chapter rather than restarting in each class. By `user_id`.
 *
 * Derived, never stored: it walks the classes oldest first and each class's
 * members in `fraternalOrderComparator`'s order, so the order numbers a
 * chapter already typed still set the order inside a class, and the places
 * close up as members graduate. Only actives are numbered. A member with no
 * class, or whose class the list no longer holds (deleted, or the list
 * failed), has no place: the rank is a walk through the classes, and they
 * stand outside every one. Two members with the same number in a class are
 * placed by name, one after the other, so no place is shared.
 */
export function fraternalRank(
  members: readonly FraternalRankMember[],
  classes: readonly OrderedClass[],
): Map<string, number> {
  const known = new Set(classes.map((entry) => entry.id));
  const placed = members.filter(
    (member) =>
      member.is_alumni !== true &&
      typeof member.user_id === "string" &&
      member.user_id !== "" &&
      !!member.pledge_class_id &&
      known.has(member.pledge_class_id),
  );
  placed.sort(fraternalOrderComparator(classes));
  const ranks = new Map<string, number>();
  for (const member of placed) {
    const userId = member.user_id as string;
    if (!ranks.has(userId)) ranks.set(userId, ranks.size + 1);
  }
  return ranks;
}
