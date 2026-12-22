/**
 * The sign-up hosts Activity gathers, and what each is called (#4215,
 * `spec/behavior/activity.md` § Links).
 *
 * Two copies of the list exist. `activity_action_links` in the database
 * (`20261111030000_activity_links.sql`, last redefined in
 * `20261207111310_activity_links_dot_segments.sql`: widen from the newest
 * definition) decides what is gathered, and this
 * matcher is the TypeScript one, called by the API's title read allowlist
 * (`fetchableUrl` in `apps/api`). SQL can't share code, so
 * `sign-up-link-fixtures.json` holds the URLs both must agree on: this
 * package's spec runs them through the matcher, and the PGlite
 * `activity-links` tier runs them through the database function. That holds
 * the copies together only on the URLs listed, so a widening changes both
 * copies and adds a fixture. A caller passes `URL.pathname`, which the URL
 * parser has rewritten (dot segments resolved, `\` read as `/`), so the
 * database refuses a `docs.google.com` path holding either (#4928): such a URL
 * may be named here and never gathered, which only leaves it off Activity.
 */

export type SignUpLinkKind =
  | "Google Form"
  | "Google Sheet"
  | "Google Doc"
  | "Microsoft Form"
  | "Typeform"
  | "SignUpGenius"
  | "Calendly";

const GOOGLE_DOCS_PATH =
  /^(?:\/a\/[^/]+)?\/(forms|spreadsheets|document|presentation)\//i;

/** Google's file types on `docs.google.com`, as its paths name them. */
export type GoogleDocsType =
  "forms" | "spreadsheets" | "document" | "presentation";

/**
 * Which of Google's file types a `docs.google.com` path opens, after an
 * optional Workspace `/a/<domain>` prefix.
 */
export function googleDocsType(path: string): GoogleDocsType | null {
  const type = GOOGLE_DOCS_PATH.exec(path)?.[1]?.toLowerCase();
  return (type as GoogleDocsType | undefined) ?? null;
}

/** The ones gathered: a deck is no sign-up. */
const GOOGLE_DOCS_KIND: Partial<Record<GoogleDocsType, SignUpLinkKind>> = {
  forms: "Google Form",
  spreadsheets: "Google Sheet",
  document: "Google Doc",
};

/**
 * What a sign-up link is, from its host and path, or `null` when it is not
 * one. The host is compared lowercased with a leading `www.` dropped, as the
 * database does; the path is matched case-insensitively.
 */
export function signUpLinkKind(
  host: string,
  path: string,
): SignUpLinkKind | null {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (h === "docs.google.com") {
    const type = googleDocsType(path);
    return type ? (GOOGLE_DOCS_KIND[type] ?? null) : null;
  }
  if (h === "forms.gle") return "Google Form";
  if (
    h === "forms.office.com" ||
    h === "forms.microsoft.com" ||
    h === "forms.cloud.microsoft"
  ) {
    return "Microsoft Form";
  }
  if (h === "typeform.com" || h.endsWith(".typeform.com")) return "Typeform";
  if (h === "signupgenius.com" || h.endsWith(".signupgenius.com")) {
    return "SignUpGenius";
  }
  // `calendly.com` only: the database never gathers a subdomain.
  if (h === "calendly.com") return "Calendly";
  return null;
}
