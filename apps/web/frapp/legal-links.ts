/**
 * Where the Terms, the Privacy Policy and the student-records notice are
 * read: pages of the landing site. One definition for both apps on web; the
 * current app's `lib/legal-links.ts` reads these.
 */
const LEGAL_BASE_URL =
  process.env.NEXT_PUBLIC_LANDING_URL ?? "https://frapp.live";

export const TERMS_URL = `${LEGAL_BASE_URL}/terms`;
export const PRIVACY_URL = `${LEGAL_BASE_URL}/privacy`;
export const FERPA_URL = `${LEGAL_BASE_URL}/ferpa`;
