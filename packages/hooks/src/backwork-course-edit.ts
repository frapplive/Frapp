"use client";

import { useMemo, useState } from "react";
import {
  MAX_COURSE_NICKNAMES,
  collapseCourseText,
  normalizeCourseNicknames,
} from "@repo/validation";
import type { BackworkCourse } from "./backwork-library";

/**
 * Naming a Backwork course (#3848; `spec/behavior/backwork.md` § Course
 * Names): its name and the nicknames members call it, as an edit over the
 * stored row. Today's `/backwork` dialog and Resources' Backwork view in the
 * new look (3C12, #7304) both draw it, so both send the same edit.
 *
 * Who may change what is the API's rule (`courseEditRefusal`); this mirrors
 * it only to hide what would be refused. Anyone who may upload names a
 * course that has no name and adds nicknames; only a `backwork:admin`
 * changes a set name or removes a nickname someone saved. A chip added in
 * this edit can be taken back before saving by anyone.
 *
 * The edit, not a copy of the course: what was typed into the name (null
 * until touched) and the nicknames added and removed, exactly as written,
 * shown over the stored row as it is now. A refetch while the dialog is open
 * shows the fresh row, and the save still sends only this edit.
 */

export type CourseTarget = {
  departmentId: string;
  courseNumber: string;
  /** "MATH 1010", for the title and the toast. */
  label: string;
};

export type CourseChip = { text: string; key: string; local: boolean };

/** The body `PUT /v1/backwork/courses` takes for this edit. */
export type CourseEditBody = {
  department_id: string;
  course_number: string;
  name?: string | null;
  add_nicknames?: string[];
  remove_nicknames?: string[];
};

/** How the edit compares nicknames: collapsed and lowercased. */
function nicknameKey(text: string): string {
  return collapseCourseText(text).toLowerCase();
}

export function useBackworkCourseEdit(
  courses: readonly BackworkCourse[],
  isAdmin: boolean,
) {
  const [target, setTarget] = useState<CourseTarget | null>(null);
  // Kept after close so the title doesn't read "Name undefined" as it fades.
  const [shown, setShown] = useState<CourseTarget | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  // Set when someone else named the course while this person was typing one.
  const [namedMeanwhile, setNamedMeanwhile] = useState(false);

  const stored = useMemo(() => {
    if (!shown) return null;
    const key = shown.courseNumber.trim().toLowerCase();
    return (
      courses.find(
        (c) => c.department_id === shown.departmentId && c.course_key === key,
      ) ?? null
    );
  }, [courses, shown]);
  const nameLocked = !isAdmin && !!stored?.name;
  // A refetch can name the course under a member's draft. The field turns
  // read-only, so the draft goes (a read-only field never shows text that
  // won't save) and a line says why. Adjusted during render, React's
  // pattern for state that follows a prop, so the draft never paints locked.
  if (nameLocked && nameDraft !== null && target && !saving) {
    setNameDraft(null);
    setNamedMeanwhile(true);
  }
  const name = nameLocked
    ? (stored?.name ?? "")
    : (nameDraft ?? stored?.name ?? "");

  // The stored nicknames as they are now, minus this edit's removals, plus
  // its additions, de-duplicated case-insensitively. A stored spelling wins
  // over a local add of the same nickname, which also keeps each chip's key
  // (its lowercased text) unique.
  const removedKeys = new Set(removed.map(nicknameKey));
  const storedKeys = new Set((stored?.nicknames ?? []).map(nicknameKey));
  const chips: CourseChip[] = [];
  for (const [list, local] of [
    [stored?.nicknames ?? [], false],
    [added, true],
  ] as const) {
    for (const text of list) {
      const key = nicknameKey(text);
      if (
        (!local && removedKeys.has(key)) ||
        chips.some((c) => c.key === key)
      ) {
        continue;
      }
      chips.push({ text, key, local });
    }
  }
  const full = chips.length >= MAX_COURSE_NICKNAMES;

  const open = (next: CourseTarget) => {
    setTarget(next);
    setShown(next);
    setNameDraft(null);
    setAdded([]);
    setRemoved([]);
    setDraft("");
    setNamedMeanwhile(false);
  };

  /** Adds the typed nickname to the edit; returns the edit's lists. */
  const addDraft = (): { add: string[]; remove: string[] } => {
    const text = normalizeCourseNicknames([draft])[0];
    setDraft("");
    if (!text || full) return { add: added, remove: removed };
    if (removed.includes(text)) {
      // Typed back exactly what was removed: undo the removal.
      const remove = removed.filter((n) => n !== text);
      setRemoved(remove);
      return { add: added, remove };
    }
    if (chips.some((c) => c.key === nicknameKey(text))) {
      return { add: added, remove: removed };
    }
    const add = [...added, text];
    setAdded(add);
    return { add, remove: removed };
  };

  const removable = (chip: CourseChip) => isAdmin || chip.local;

  const removeNickname = (chip: CourseChip) => {
    if (chip.local) {
      setAdded((prev) => prev.filter((n) => nicknameKey(n) !== chip.key));
    } else {
      // A local add hidden behind this stored spelling would otherwise
      // surface as the chip is removed, and be sent as an add.
      setRemoved((prev) => [...prev, chip.text]);
      setAdded((prev) => prev.filter((n) => nicknameKey(n) !== chip.key));
    }
  };

  /**
   * What to send, or null when nothing changed. A nickname typed but not
   * yet entered still counts. Exactly what this person changed, by exact
   * text: the API removes first (case-insensitively), then adds, against
   * the row as it is when it writes, so replacing "orgo" with "Orgo" is
   * remove "orgo", add "Orgo", and a nickname someone else saved meanwhile
   * stays.
   */
  const body = (): CourseEditBody | null => {
    if (!target) return null;
    const edit = draft.trim() ? addDraft() : { add: added, remove: removed };
    // An add the stored row now has anyway (a refetch brought it) is no edit.
    const add = edit.add.filter(
      (n) => !storedKeys.has(nicknameKey(n)) || removedKeys.has(nicknameKey(n)),
    );
    const remove = edit.remove;
    const trimmedName = name.trim();
    const nameChanged =
      !nameLocked && nameDraft !== null && trimmedName !== (stored?.name ?? "");
    if (!nameChanged && add.length === 0 && remove.length === 0) return null;
    return {
      department_id: target.departmentId,
      course_number: target.courseNumber.trim(),
      ...(nameChanged ? { name: trimmedName || null } : {}),
      ...(add.length ? { add_nicknames: add } : {}),
      ...(remove.length ? { remove_nicknames: remove } : {}),
    };
  };

  return {
    target,
    shown,
    close: () => setTarget(null),
    open,
    name,
    setName: setNameDraft,
    nameLocked,
    namedMeanwhile,
    chips,
    full,
    draft,
    setDraft,
    addDraft,
    removable,
    removeNickname,
    body,
    saving,
    setSaving,
  };
}
