/**
 * `/profile`'s and `/welcome`'s save rule. It lives in `@repo/hooks`
 * (`profile-draft.ts`), beside the typed-draft rule the phone and the new
 * Frapp run, so a change to what a profile save sends is made once (#7437).
 */
export {
  type ProfileFields,
  type ProfileSaveBody,
  type ProfileSaveProblem,
  profileSaveBody,
  profileSaveProblem,
} from "@repo/hooks/profile-draft";
