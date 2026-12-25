/**
 * The Frapp team's check of a new council (#8756;
 * `spec/architecture/school-layer.md` § 5.3 "Who checks a council"): its
 * codes, limits and words, shared by the API, the web and the phone.
 */

/** The Frapp team's inbox: a council's check, a plan change, a reply. */
export const FRAPP_TEAM_EMAIL = "team@frapp.live";

/** Where a council's check stands. */
export const COUNCIL_REVIEW_STATUSES = [
  "waiting",
  "asked",
  "approved",
] as const;
export type CouncilReviewStatus = (typeof COUNCIL_REVIEW_STATUSES)[number];

/** What the Frapp team can answer. */
export const COUNCIL_REVIEW_DECISIONS = ["approve", "ask"] as const;
export type CouncilReviewDecision = (typeof COUNCIL_REVIEW_DECISIONS)[number];

/** No review for that link: a newer email replaced it, or it expired. */
export const COUNCIL_REVIEW_LINK_GONE_CODE = "council_review.link_gone";
/** The caller is in the council, so they can't vouch for it. */
export const COUNCIL_REVIEW_OWN_COUNCIL_CODE = "council_review.own_council";
/** Someone answered first, or the council hasn't answered yet. */
export const COUNCIL_REVIEW_DECIDED_CODE = "council_review.decided";

/** Its school has no address yet, and there is none to add for it. */
export const COUNCIL_REVIEW_NO_EMAIL_CODE = "council_review.no_school_email";

/** The council's website or Instagram, and its page or advisor's email. */
export const COUNCIL_REFERENCE_MAX = 300;

/** The path the Review email opens, its token in the fragment. */
export const COUNCIL_REVIEW_PATH = "/council-review";

/** How long the notice stays green once a council is approved. */
const APPROVED_NOTICE_MS = 24 * 60 * 60 * 1000;

/** A council's check as its members read it (`GET /v1/council`). */
export interface CouncilReviewState {
  status: CouncilReviewStatus;
  /** When the Frapp team last answered; null while it never has. */
  decided_at: string | null;
  /** Where the caller hears back; null for anyone but who started it. */
  notify_email: string | null;
}

export type CouncilNotice = "pending" | "asked" | "approved";

/**
 * The notice a council's pages carry: pending until the team answers, asked
 * while the team waits on the council, approved for a day after, then none.
 */
export function councilNotice(
  review: Pick<CouncilReviewState, "status" | "decided_at"> | null | undefined,
  now: number = Date.now(),
): CouncilNotice | null {
  if (!review) return null;
  if (review.status === "waiting") return "pending";
  if (review.status === "asked") return "asked";
  const decided = Date.parse(review.decided_at ?? "");
  return now - decided < APPROVED_NOTICE_MS ? "approved" : null;
}

/** Whether the council still waits on approval, so its invites wait too. */
export function councilPending(
  review: Pick<CouncilReviewState, "status"> | null | undefined,
): boolean {
  return !!review && review.status !== "approved";
}

export const COUNCIL_NOTICE_WORDS = {
  label: "Council approval",
  pending: "Your council is pending approval.",
  willEmail: (email: string) => `We'll email ${email} when it's approved.`,
  asked: "We couldn't confirm your council.",
  askedLine:
    "Send us your council's page on the school's site, or your advisor's email.",
  approved: "Your council is approved.",
  answerLabel: "Page or advisor's email",
  answer: "Send details",
  send: "Send",
  sent: "Sent to the Frapp team",
  sendFailed: "Couldn't send it.",
  needed: "Page or email needed",
} as const;

export const COUNCIL_REVIEW_WORDS = {
  title: "Council review",
  team: "Frapp team",
  startedBy: "Started by",
  schoolEmail: "School email",
  addsDomain: "Approving adds",
  toCheck: "To check",
  sentSince: "Sent since",
  otherCouncils: "Other councils",
  chapters: "Chapters on Frapp",
  waiting: "Waiting to go out",
  approve: "Approve",
  ask: "Ask for more",
  approved: "Approved",
  asked: "Asked for more",
  by: (name: string) => `by ${name}`,
  none: "None",
  pending: "pending",
  started: (when: string) => `started ${when}`,
  signIn: "Sign in",
  signInLine: "Sign in to review this council.",
  goneTitle: "This link doesn't work any more",
  goneLine: "Open the newest email about this council.",
  ownTitle: "You're in this council",
  ownLine: "Someone outside it has to approve it.",
  failed: "Couldn't save your answer.",
  noEmail: "Not approved. This council has no school email we can use.",
} as const;

/** "Jordan Reyes, President": who started it, as the email and page say it. */
export function councilStarterLine(
  name: string | null,
  title: string | null,
): string | null {
  return [name, title].filter(Boolean).join(", ") || null;
}

/** "1 chapter invite", "21 chapter invites". */
export function chapterInviteCount(count: number): string {
  return `${count} chapter ${count === 1 ? "invite" : "invites"}`;
}

const HANDLE = /^@([A-Za-z0-9._]{1,30})$/;
const EMAIL = /^[^\s@<>":/]+@[^\s@<>":/]+\.[^\s@<>":/]+$/;

/**
 * What a council gave us to check, as a link: a page, an Instagram handle or
 * an email address. Null for anything else, which is shown as text. Only
 * `https:`, `http:` and `mailto:` ever come out, whatever was typed.
 */
export function councilReferenceHref(text: string): string | null {
  const value = text.trim();
  const handle = HANDLE.exec(value);
  if (handle) return `https://www.instagram.com/${handle[1]}`;
  if (EMAIL.test(value)) {
    // Only the "@" between the two halves stays itself: some mail apps don't
    // read "%40" as one.
    return `mailto:${value.split("@").map(encodeURIComponent).join("@")}`;
  }
  if (/\s/.test(value)) return null;
  const typed = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(typed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || !url.hostname.includes(".")) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}
