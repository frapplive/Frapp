/**
 * The email a chapter sees for a member: the one they gave for after
 * graduation once they are an alumnus (#8922), else the one they sign in with.
 */
export function memberEmail(
  user: { email: string; alumni_email?: string | null },
  isAlumni: boolean,
): string {
  return (isAlumni ? user.alumni_email : null) ?? user.email;
}
