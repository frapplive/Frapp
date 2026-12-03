/**
 * The words for copying a member's email or phone number from their
 * profile, on web and the phone alike (Paul, 2026-12-03: "I'd love if I
 * could copy the email here"). A copy glyph sits after the value; pressed,
 * it turns into a check for two seconds and a screen reader hears "Copied".
 */
export const MEMBER_CONTACT_COPY = {
  copyEmail: "Copy email",
  copyPhone: "Copy phone number",
  copied: "Copied",
  /** Web only: the browser refused the clipboard. */
  copyEmailFailed: "Select the email and copy it manually.",
  copyPhoneFailed: "Select the number and copy it manually.",
} as const;
