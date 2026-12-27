import { EMPTY_PLACES, type EmptyPlaceName } from "@repo/validation";
import type { ReactNode } from "react";

export type EmptyPlaceProps = {
  place: EmptyPlaceName;
  /** In place of the place's own line: a search's, which names what was typed. */
  line?: string;
  /** Adds the first one. Given only for someone who can. */
  onAdd?: () => void;
  /** Why it can't be added right now, as `Button` takes it. */
  unmet?: string | null;
  /** What stands beside the button: a second way in, or the way back. */
  also?: ReactNode;
};

export type NothingFoundProps = {
  query: string;
  /** In place of naming the query, for a list a filter may have emptied. */
  line?: string;
  /** The way back's words, where it clears more than the search. */
  label?: string;
  /** The way back. Left out where the page's own controls are it. */
  onClear?: () => void;
  also?: ReactNode;
};

export const PICTURE_TRACK = "Empty place picture";
export const CLEAR_TRACK = "Nothing found: way back";

/** What a place shows (`EMPTY_PLACES`), to someone who can add and one who can't. */
export function emptyPlace({ place, line, onAdd, unmet }: EmptyPlaceProps) {
  const shown = EMPTY_PLACES[place];
  const add = "add" in shown && onAdd ? shown.add : null;
  const row = "row" in shown;
  return {
    art: shown.art,
    line: line ?? shown.line,
    /** One section's among others, on one line. */
    kind: row ? ("row" as const) : undefined,
    /** The button's words, for someone who can add. */
    add,
    /** The picture is a second way to press the button. */
    pressed: add !== null && !unmet,
    /** The page's own main button steps aside for this one. */
    takesMain: add !== null && !row,
  };
}
