/**
 * A member's pledge class on mobile (#3939; `spec/behavior/members.md`
 * § Pledge classes).
 *
 * Shared by the member profile (s13) and the viewer's own Profile (s15), so the
 * two draw the same row under the same rules: `usePledgeClassRows` is the
 * whole of it for both. It is read-only: nobody changes a class or the order
 * from a profile (Paul, 2026-12-10, #6529); the Directory's order view is the
 * one place. The typed order number is not shown, since it decides nothing.
 */
import {
  useCurrentChapter,
  usePledgeClasses,
  type PledgeClass,
} from "@repo/hooks";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";

/**
 * The chapter's own words for a pledge class and for its fraternal order, as
 * typed: a chapter's word is free text, so it is never re-cased or pluralized
 * here. The IFC defaults until the chapter read answers.
 */
export function usePledgeClassTerms(): {
  classTerm: string;
  orderTerm: string;
} {
  const config = memberViewVocabulary(useCurrentChapter().data);
  return {
    classTerm: vocab("class", config),
    orderTerm: vocab("order", config),
  };
}

/** Class id to name, from the chapter's list. Empty for a list not read. */
export function classNamesById(
  classes: readonly Pick<PledgeClass, "id" | "name">[] | null | undefined,
): Map<string, string> {
  return new Map((classes ?? []).map((entry) => [entry.id, entry.name]));
}

export interface PledgeClassRow {
  key: "class";
  label: string;
  value: string;
}

/**
 * The detail row a member's class makes, only when set, so a chapter with no
 * classes sees none. A class whose name the list hasn't answered yet reads
 * "Loading", and one the list doesn't hold (deleted since the member read, or
 * a failed read) "Not available", the words web's profile sheet uses.
 */
export function pledgeClassRows({
  pledgeClassId,
  classNames,
  classesPending,
  classTerm,
}: {
  pledgeClassId: string | null;
  classNames: ReadonlyMap<string, string>;
  classesPending: boolean;
  classTerm: string;
}): PledgeClassRow[] {
  if (pledgeClassId === null) return [];
  return [
    {
      key: "class",
      label: classTerm,
      value:
        classNames.get(pledgeClassId) ??
        (classesPending ? "Loading" : "Not available"),
    },
  ];
}

/**
 * The row for one member, for the sheet and for Profile: the chapter's word,
 * and the class list read only for a member who has a class to name.
 *
 * The last list read is kept when a refetch fails, as web's profile sheet
 * keeps it: a weak signal shouldn't turn a name already on screen into "Not
 * available". Only a list that has never answered leaves the name out.
 */
export function usePledgeClassRows(
  member: { pledgeClassId: string | null } | null,
): PledgeClassRow[] {
  const { classTerm } = usePledgeClassTerms();
  const classesQuery = usePledgeClasses({
    enabled: !!member?.pledgeClassId,
  });
  if (!member) return [];
  return pledgeClassRows({
    pledgeClassId: member.pledgeClassId,
    classNames: classNamesById(classesQuery.data),
    classesPending: classesQuery.isPending,
    classTerm,
  });
}
