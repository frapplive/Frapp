import { LOCKED_WORDS } from "@repo/validation";

/**
 * The words every settings types list says alike (#7922): Event types
 * (`event-types-settings.ts`) and Document types
 * (`document-types-settings.ts`), each drawn by one shared view per app
 * (`apps/web/frapp/settings/types-list.tsx`,
 * `apps/mobile/frapp/settings/types-list.tsx`). What a kind says of its own
 * (its title, its empty line, its limit, its delete consequence) stays in
 * that kind's words.
 */
export const TYPES_LIST_WORDS = {
  count: (count: number) =>
    count === 1 ? "1 type" : `${count.toLocaleString("en-US")} types`,
  newType: "New type",
  editType: "Edit type",
  name: "Name",
  save: "Save",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteConfirm: "Delete",
  nameTaken: "Name already used",
  unchanged: "No changes",
  saveFailed: "Couldn't save the type.",
  deleteFailed: "Couldn't delete the type.",
  /** The lock's word for a viewer who can't change them. */
  cantChange: LOCKED_WORDS.why,
} as const;
