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
 * Directory's order view and its sort, Take attendance's roll call
 * (`take-attendance-page.ts`), the event's People list and Edit attendance
 * (`rollCallComparator`), and minutes marking. The database lands a member
 * who joins a class by the same last-name key
 * (`20261210191314_fraternal_order.sql`).
 */

import { nameParts } from "@repo/validation";
import { memberLabel } from "./display-names";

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

/**
 * Whether the chapter keeps a fraternal order: it has pledge classes. A
 * chapter with none reads A to Z everywhere and sees no order controls
 * outside the places an officer sets classes up (decision 10).
 */
export function usesFraternalOrder(
  classes: readonly OrderedClass[] | null | undefined,
): boolean {
  return (classes?.length ?? 0) > 0;
}

/** A person on a list that reads in roll-call order: an attendance roster row. */
export type RollCallPerson = { user_id: string; display_name?: string | null };

/**
 * The roll call's order (#6526, #6529): the chapter's fraternal order when it
 * keeps classes, from the member list and the classes; otherwise by name. Take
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
  if (!members || !classes || !usesFraternalOrder(classes)) {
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
      fraternal_position: member?.fraternal_position ?? null,
      display_name: person.display_name,
      first_name: member?.first_name ?? null,
      last_name: member?.last_name ?? null,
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
 * members in `fraternalOrderComparator`'s order, so the places close up as
 * members graduate. Only actives are numbered. A member with no
 * class, or whose class the list no longer holds (deleted, or the list
 * failed), has no place: the rank is a walk through the classes, and they
 * stand outside every one. Two members with the same stored place are placed
 * by last name, one after the other, so no number is shared.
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

/** A member as a drop reads them: the sort's fields, the membership id and the flag. */
export type FraternalDropMember = FraternalRankMember & {
  /** The membership id (`members.id`), what the write lists. */
  id: string;
  /** The legacy typed number, kept as it is when Undo takes a member back out of a class. */
  order_number?: number | null;
};

/** One class's members, first place first, as `PUT /v1/pledge-classes/members-order` takes them. */
export type ClassOrder = { id: string; member_ids: string[] };

/**
 * What one drop in the order view writes (#6529, decision 4): the classes it
 * touched with their members after the drop, the same classes as they were
 * (what Undo sends back), and each moved member's new class and place, for
 * the optimistic redraw. A member who had no class can't be listed back into
 * "none" by an order write, so for them `unclass` names who Undo takes back
 * out of the class (through `PUT /v1/pledge-classes/assignments`) instead of
 * `before`.
 *
 * `toIndex` is the place among the target class's **actives** as the view
 * draws them, counted after the dragged member left it. Alumni aren't drawn,
 * but the write must list every member of a class, so they follow the actives
 * in their current order. Dropping into another class moves the member into
 * it (decision 4), and that class is written too. `null` when the member or a
 * class isn't known, or the drop changes nothing.
 */
export function fraternalDrop(input: {
  members: readonly FraternalDropMember[];
  classes: readonly OrderedClass[];
  /** The dragged member, by `users.id`. */
  userId: string;
  toClassId: string;
  toIndex: number;
}): {
  next: ClassOrder[];
  before: ClassOrder[];
  places: Map<string, { pledge_class_id: string; fraternal_position: number }>;
  unclass: { member_id: string; order_number: number | null } | null;
} | null {
  const { members, classes, userId, toClassId } = input;
  const known = new Set(classes.map((entry) => entry.id));
  const moved = members.find((member) => member.user_id === userId);
  const fromClassId = moved?.pledge_class_id ?? null;
  if (!moved || !known.has(toClassId)) return null;
  if (fromClassId !== null && !known.has(fromClassId)) return null;

  const compare = fraternalOrderComparator(classes);
  const inClass = (classId: string) =>
    members
      .filter((member) => member.pledge_class_id === classId)
      .sort(compare);
  const listOf = (classId: string): ClassOrder => ({
    id: classId,
    member_ids: inClass(classId).map((member) => member.id),
  });
  const touched = [
    ...new Set([fromClassId, toClassId].filter((id): id is string => !!id)),
  ];
  const before = touched.map(listOf);

  const next = touched.map((classId) => {
    const all = inClass(classId).filter((member) => member.id !== moved.id);
    if (classId !== toClassId) {
      return { id: classId, member_ids: all.map((member) => member.id) };
    }
    const actives = all.filter((member) => member.is_alumni !== true);
    const alumni = all.filter((member) => member.is_alumni === true);
    const at = Math.max(0, Math.min(input.toIndex, actives.length));
    actives.splice(at, 0, moved);
    return {
      id: classId,
      member_ids: [...actives, ...alumni].map((member) => member.id),
    };
  });

  // Nothing the view draws moved: the actives read as they did. (Alumni may
  // only have been gathered after them, which no one sees.)
  const alumni = new Set(
    members.filter((member) => member.is_alumni === true).map((m) => m.id),
  );
  const activeIds = (list: ClassOrder) =>
    list.member_ids.filter((id) => !alumni.has(id)).join(",");
  if (fromClassId === toClassId && activeIds(next[0]!) === activeIds(before[0]!)) {
    return null;
  }

  const places = new Map<
    string,
    { pledge_class_id: string; fraternal_position: number }
  >();
  for (const list of next) {
    list.member_ids.forEach((memberId, index) =>
      places.set(memberId, {
        pledge_class_id: list.id,
        fraternal_position: index + 1,
      }),
    );
  }
  const unclass =
    fromClassId === null
      ? { member_id: moved.id, order_number: moved.order_number ?? null }
      : null;
  return { next, before, places, unclass };
}

/** One line of the order view as a drag reads it: a class heading, or a member row under the heading above it. */
export type OrderViewLine =
  | { heading: true; /** `null` for "No pledge class". */ classId: string | null }
  | { heading: false };

/**
 * What a drag in the order view means (#6529), on web and the phone, from
 * the flat list of headings and rows both draw: the line at `from` dropped
 * at `to` (its index once moved).
 *
 * A heading moved is a class taking the place among the classes that the
 * class headings above it now count. A member row lands in the class whose
 * heading is nearest above it, at the place counted from that heading, or
 * first in the first class when no heading is above it. "No pledge class"
 * takes no drop and doesn't move, so either gives `null`.
 */
export function orderViewDrop(
  lines: readonly OrderViewLine[],
  from: number,
  to: number,
):
  | { kind: "class"; place: number }
  | { kind: "member"; classId: string; index: number }
  | null {
  const moved = lines[from];
  if (!moved) return null;
  const above = lines.filter((_, index) => index !== from).slice(0, to);
  if (moved.heading) {
    if (!moved.classId) return null;
    return {
      kind: "class",
      place: above.filter((line) => line.heading && line.classId).length,
    };
  }
  for (let at = above.length - 1; at >= 0; at -= 1) {
    const line = above[at]!;
    if (!line.heading) continue;
    return line.classId
      ? { kind: "member", classId: line.classId, index: above.length - at - 1 }
      : null;
  }
  const first = lines.find(
    (line): line is { heading: true; classId: string } =>
      line.heading && !!line.classId,
  );
  return first ? { kind: "member", classId: first.classId, index: 0 } : null;
}
