"use client";

import { useState } from "react";
import { useDebouncedValue } from "./use-debounced-value";
import {
  SCHOOL_SEARCH_MIN_LENGTH,
  useSchoolSearch,
  type SchoolSummary,
} from "./use-schools";

/** The most a search lists: the next letter finds the rest. */
const MOST_ROWS = 3;

/** A school on Frapp's own list. */
export type FoundSchool = {
  id: string;
  name: string;
  /** What it is called for short, where that is something else. */
  short: string | null;
};

/** What a typed school could be. */
export type FindSchools = {
  rows: readonly FoundSchool[];
  /** `rows` answer what was typed before this. */
  behind: boolean;
};

/**
 * The schools on Frapp's own list that `typed` could be ("" looks for none),
 * and the one it names in full. A council finds a chapter by its school's id,
 * which a name typed by hand doesn't have.
 */
export function useTypedSchool(
  typed: string,
  wait: number,
): FindSchools & { named: FoundSchool | null; error: unknown } {
  const on = typed.length >= SCHOOL_SEARCH_MIN_LENGTH;
  const asked = useDebouncedValue(on ? typed : "", wait);
  const search = useSchoolSearch(asked, { enabled: on });
  const answer = on && asked && !search.isError ? search.data : undefined;
  // The last answer stays up until the next, or the list would come and go
  // with every letter.
  const [last, setLast] = useState<readonly SchoolSummary[]>(NO_SCHOOLS);
  const kept = on && !search.isError ? (answer ?? last) : NO_SCHOOLS;
  if (kept !== last) setLast(kept);

  const answered = answer !== undefined && asked === typed;
  const called = answered
    ? answer.filter(({ name, short_name }) =>
        [name, short_name].some((each) => isSame(each, typed)),
      )
    : [];
  return {
    rows: kept.slice(0, MOST_ROWS).map(schoolOf),
    behind: !answered,
    // Two schools by one short name: only they know which.
    named: called.length === 1 ? schoolOf(called[0]!) : null,
    error: on && search.isError ? search.error : null,
  };
}

const NO_SCHOOLS: readonly SchoolSummary[] = [];

function schoolOf({ id, name, short_name }: SchoolSummary): FoundSchool {
  return { id, name, short: short_name === name ? null : short_name };
}

function isSame(name: string, typed: string): boolean {
  return oneSpaced(name).toLowerCase() === typed.toLowerCase();
}

export function oneSpaced(words: string): string {
  return words.replace(/\s+/g, " ").trim();
}
