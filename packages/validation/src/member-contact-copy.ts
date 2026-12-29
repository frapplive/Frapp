/**
 * The words for reaching somebody by their email or phone number, and for
 * copying either from their profile, on web and the phone alike (Paul, 2026-12-03: "I'd love if I
 * could copy the email here"). A copy glyph sits after the value; pressed,
 * it turns into a check for two seconds and a screen reader hears "Copied".
 */
export const MEMBER_CONTACT_COPY = {
  copyEmail: "Copy email",
  copyPhone: "Copy phone number",
  copied: "Copied",
  /** The clipboard was refused: web's toast and the phone's alert, under "Copy failed". */
  copyEmailFailed: "Select the email and copy it manually.",
  copyPhoneFailed: "Select the number and copy it manually.",
  callFailed: "Couldn't open your phone app.",
  textFailed: "Couldn't open your messages app.",
  emailFailed: "Couldn't open your email app.",
} as const;
