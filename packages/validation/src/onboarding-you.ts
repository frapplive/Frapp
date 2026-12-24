/**
 * What sign-in leaves as a member's name, and the funnel event of the
 * screen that asks for a real one: the name step (#5627, #8209;
 * `real-name.ts`), the same on web and the phone.
 *
 * "No real name" is the API's `Member` stand-in, or the part of the email
 * before the `@`, which is what an email sign-up is stored as
 * (`displayNameForSync` in the API's `auth.service.ts`): an email's local
 * part is not a name, so the name step's boxes start empty instead.
 */

/**
 * The API's stand-in when sign-in carried no name at all (`syncUser` in the
 * API's `auth.service.ts` stores it). Its one home: the API and Ask's
 * greeting read it from here.
 */
export const PLACEHOLDER_DISPLAY_NAME = "Member";

/**
 * A stored name that isn't a real one: none at all, the API's `Member`, or
 * the email's local part the API stored for an email sign-up. For what sign-in
 * left behind only; what the member types is checked by
 * `realNamePartProblem`, since "Evan" typed by evan@example.com is their name.
 */
export function needsName(
  displayName: string | null | undefined,
  email?: string | null,
): boolean {
  const trimmed = (displayName ?? "").trim();
  if (trimmed.length === 0 || trimmed === PLACEHOLDER_DISPLAY_NAME) return true;
  const local = (email ?? "").split("@")[0]?.trim() ?? "";
  return local.length > 0 && trimmed.toLowerCase() === local.toLowerCase();
}

/**
 * The name step's one client event (`spec/behavior/observability.md`
 * § Member Onboarding Funnel), sent once when the member moves on from it.
 * Shape only: whether a photo and a name came out of it, never the name.
 */
export const ONBOARDING_PROFILE_ANSWERED_EVENT = "onboarding-profile-answered";

/**
 * - `photo`: `had` (one before the screen), `added` (chosen on it), `none`.
 * - `name_step`: `added` (there was no real name), `edited` (a real one was
 *   changed), `kept`.
 */
export function onboardingProfileAnsweredProperties(input: {
  hadPhoto: boolean;
  hasPhoto: boolean;
  hadName: boolean;
  nameChanged: boolean;
}): {
  photo: "had" | "added" | "none";
  name_step: "added" | "edited" | "kept";
} {
  return {
    photo: input.hadPhoto ? "had" : input.hasPhoto ? "added" : "none",
    name_step: !input.hadName ? "added" : input.nameChanged ? "edited" : "kept",
  };
}
