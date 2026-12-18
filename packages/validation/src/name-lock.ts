/**
 * Whether a member may change their own name (#5801, #8209; Paul
 * 2026-11-21: a member kept renaming themselves to the president's name).
 * Once a member confirms their real first and last name on setup's Your
 * room, only an officer holding `roles:manage` changes it
 * (`PATCH /v1/members/{id}/profile`); an officer may still change their own
 * (Paul's pick 2026-12-17, "Officers only, every chapter").
 * `spec/behavior/members.md` § Profiles.
 *
 * One copy of the words, so the API's refusal and both apps' Profile and
 * Your room say the same thing.
 */
export const NAME_LOCK_COPY = {
  /** Under the member's own name on Profile and Your room while it is locked. */
  lockedLine: "Your chapter's officers set names.",
  /** The API's 403 for a rename it refuses. */
  refusal: "Your chapter's officers set names, so ask one to change yours.",
} as const;

/**
 * Whether the caller's own row (`GET /v1/users/me`, the PATCH's answer) says
 * their name is locked. Narrowed at runtime because the route has no response
 * schema; anything but `true` reads as unlocked, and the API refuses a locked
 * rename either way.
 */
export function isDisplayNameLocked(me: unknown): boolean {
  return (
    !!me &&
    typeof me === "object" &&
    (me as { display_name_locked?: unknown }).display_name_locked === true
  );
}
