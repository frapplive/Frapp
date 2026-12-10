/**
 * s15's Edit sheet (#3387) and s03's About you. The draft and the
 * `PATCH /v1/users/me` body it becomes live in `@repo/hooks`
 * (`profile-draft.ts`), shared with web and the new Frapp (#7437); the field
 * widths and screen-reader labels below are the phone's own.
 */
export {
  aboutYouPatch,
  applyEdit,
  draftFromProfile,
  GRADUATION_YEAR_MESSAGE,
  hasChanges,
  NAME_REQUIRED_MESSAGE,
  type ProfileDraft,
  type ProfileDraftField,
  type ProfileEdits,
  type ProfilePatch,
  type ProfilePatchResult,
  profilePatch,
  rebaseEdits,
  sameDraft,
  tidiedPhone,
  typedPhone,
} from "@repo/hooks/profile-draft";

/**
 * The graduation year's width beside Major: four digits at the body size plus
 * the field's padding, rounded up to the grid (foundations §9). The Edit sheet
 * and s03's About you both lay the row out with it.
 */
export const YEAR_FIELD_WIDTH = 96;

/** What a screen reader announces for each birthday field, on both forms. */
export const BIRTHDAY_FIELD_ACCESSIBLE_LABELS = {
  birthdayMonth: "Birthday month, 1 to 12",
  birthdayDay: "Birthday day",
  birthdayYear: "Birth year, optional",
} as const;
