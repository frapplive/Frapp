import { DEFAULT_POINT_WORDS, raised, type PointWords } from "./point-words";

/**
 * The words and rules of the one Type menu (web) and Type sheet (phone) that
 * pick, make, rename and delete a chapter's own types: event types and
 * document types alike (Paul 2026-11-22, "yo what is this?" at the old
 * "Edit types" popover; `spec/ui/design-system/components.md` § Type menu).
 * Comparable: Notion's select options and Linear's labels, which find, create
 * and edit an option from the menu that applies it.
 */

/** The row that holds no type, first while the search is empty. */
export const TYPE_NONE = "No type";

/** The edit view's destructive action. */
export const TYPE_DELETE = "Delete type";

/** A typed name tidied as the server stores it: trimmed, inner runs of space collapsed. */
export function tidyTypeName(typed: string): string {
  return typed.trim().replace(/\s+/g, " ");
}

/** The same, as a greyed Save's hover word in the new look (`hover-words.ts`). */
export const TYPE_NAME_NEEDED = "Name needed";

/** What deleting a document type does, said while it is confirmed. */
export const DOCUMENT_TYPE_DELETE_CONSEQUENCE =
  "Its documents keep everything but the type.";

/**
 * What deleting an event type does, said while it is confirmed, in the
 * chapter's word for points (#7551).
 */
export function eventTypeDeleteConsequence(words: PointWords): string {
  return `Its events keep their ${words.points} and lose the type.`;
}

/** {@link eventTypeDeleteConsequence} in the default words, for legacy screens. */
export const EVENT_TYPE_DELETE_CONSEQUENCE =
  eventTypeDeleteConsequence(DEFAULT_POINT_WORDS);

/** The edit view's refusal for points that aren't a whole number. */
export function eventTypePointsInvalid(words: PointWords): string {
  return `${raised(words.points)} must be a whole number of 0 or more.`;
}

/** {@link eventTypePointsInvalid} in the default words, for legacy screens. */
export const EVENT_TYPE_POINTS_INVALID =
  eventTypePointsInvalid(DEFAULT_POINT_WORDS);

/**
 * An event type's points from its edit view's field: blank is 0, otherwise a
 * safe whole number of 0 or more, or `undefined` for anything else.
 */
export function eventTypePoints(draft: string): number | undefined {
  const trimmed = draft.trim();
  if (trimmed === "") return 0;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : undefined;
}
