import { useState } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  OFFICE_PREVIEW_COUNT,
} from "./directory-page";
import type { DirectoryOfficeSection } from "./use-directory";

/** How many faces a role held by several shows before its count. */
const OFFICE_FACES_SHOWN = 3;

/**
 * "Sorted by office" (R8Office, R8Phones' third screen) as web's and the
 * phone's `frapp/directory/office-list.tsx` both draw it: who holds what, by
 * tier. The top tier shows in full; the rest are cut, with "Show all N" in
 * their heading (`showAll`, there only while a section is cut). Opening a
 * row held by one person opens them; held by several, it shows them: the phone
 * narrows its list to them, and web lists them under the office (`unfolded`).
 * Held by nobody, it doesn't open.
 */
export function useOfficeList(
  sections: readonly DirectoryOfficeSection[],
  {
    onOpen,
    onShowRole,
    unfolded = null,
  }: {
    onOpen: (userId: string) => void;
    onShowRole: (roleId: string) => void;
    /** The role whose holders are listed under it, so it is never cut away. */
    unfolded?: string | null;
  },
) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  return sections.map((section) => {
    const whole =
      !section.cut ||
      opened.has(section.key) ||
      section.rows
        .slice(OFFICE_PREVIEW_COUNT)
        .some(({ role }) => role.id === unfolded);
    const shown = whole
      ? section.rows
      : section.rows.slice(0, OFFICE_PREVIEW_COUNT);
    const cuts = section.cut && section.rows.length > OFFICE_PREVIEW_COUNT;
    return {
      section,
      showAll:
        cuts && !whole
          ? () => setOpened((current) => new Set([...current, section.key]))
          : undefined,
      rows: shown.map(({ role, holders }) => {
        const one = holders.length === 1 ? holders[0]! : null;
        const many = holders.length > 1;
        return {
          role,
          /** The one member holding it, else `null`. */
          one,
          /** Up to three faces, for a role held by several. */
          faces: many ? holders.slice(0, OFFICE_FACES_SHOWN) : [],
          /** Everyone holding it, while they are listed under it. */
          holders: many && role.id === unfolded ? holders : [],
          /** Who holds it: one name, "9 people" or "Nobody yet". */
          who: one
            ? one.name
            : many
              ? WORDS.people(holders.length)
              : WORDS.nobodyYet,
          open: one
            ? () => onOpen(one.member.user_id)
            : many
              ? () => onShowRole(role.id)
              : undefined,
        };
      }),
    };
  });
}
