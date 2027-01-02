/**
 * The Google account a role keeps when its officer changes, such as the
 * president's (#6598; `spec/behavior/rbac.md` § A role's email). One per role,
 * proved by an emailed code.
 */
export interface RoleEmail {
  role_id: string;
  chapter_id: string;
  /** Lower case, trimmed. */
  email: string;
  set_by: string;
  verified_at: string;
}
