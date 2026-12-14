// ── Legal / compliance ───────────────────────────────────────────────────────
// The policy version itself is the API's (`apps/api/src/domain/constants/
// legal.ts`, #3268): clients never compare against it.

/**
 * The youngest a member may be (#2261). Paul chose 17 on 2026-11-19 (#5627),
 * with Frapp Intelligence asking anyone who turns it on to confirm they're 18
 * ({@link AI_MINIMUM_AGE}). It was 18 from 2026-09-23 until then. The Terms'
 * Eligibility section says the same (`apps/landing/app/terms/page.tsx`).
 */
export const MINIMUM_AGE = 17;

/**
 * The youngest anyone may use Frapp Intelligence: Google Cloud's terms bar generative
 * AI in services for people under 18 (ADR-28). Meet Frapp Intelligence's Continue
 * confirms it (`FRAPP_AI_COPY.disclosure`), and nothing the member asks or
 * writes reaches a model without that yes (gate 2 of `spec/behavior/ai.md`
 * § Consent; the chapter's own records stand behind the president's switch,
 * gate 1). The words are the client's: a phone build from before #5627 shows
 * Continue without the age line until it is replaced.
 */
export const AI_MINIMUM_AGE = 18;

/**
 * The checkbox the create-chapter wizard and the Terms prompt show, on web
 * and mobile. The owner approved this wording with the Terms of 2026-09
 * (#2261), so change it only with them, and with the Terms; the age moved to
 * 17 with them on 2026-11-19 (#5627).
 */
export const LEGAL_ACCEPTANCE_LABEL = `I'm ${MINIMUM_AGE} or older and agree to the Terms of Service and Privacy Policy.`;

/**
 * The one line under the join screens' buttons that replaced the checkbox
 * (#5625, Paul 2026-11-19: "one line under the sign-in buttons, no
 * checkbox"), the way Discord's and Slack's invite pages read. In pieces, so
 * each app can make "Terms" and "Privacy Policy" links while the words stay
 * these. Tapping a button under it is the acceptance, so every join from a
 * screen showing it sends `accept_terms_privacy`.
 */
export function termsLine(action: "continuing" | "joining") {
  return {
    lead: `By ${action} you agree to the `,
    terms: "Terms",
    middle: " and ",
    privacy: "Privacy Policy",
    tail: ` and confirm you're ${MINIMUM_AGE} or older.`,
  } as const;
}

/** The line as plain text, for an accessibility label or a test. */
export function termsLineText(action: "continuing" | "joining"): string {
  const line = termsLine(action);
  return `${line.lead}${line.terms}${line.middle}${line.privacy}${line.tail}`;
}

/**
 * The 403 the API answers with when a caller who hasn't accepted the current
 * Terms tries to join or create a chapter without the checkbox (#2302). It
 * throws both; `isTermsRequiredError` in `@repo/hooks` recognises either.
 *
 * The message matters as much as the code. Clients read the code first, but
 * an API older than #1020 sent none, so the message is the fallback, and it
 * is shared from here so the server and both apps can't drift apart on it.
 */
export const LEGAL_ACCEPTANCE_REQUIRED_CODE = "legal.acceptance_required";
export const LEGAL_ACCEPTANCE_REQUIRED_MESSAGE =
  "Agree to the Terms of Service and Privacy Policy to continue.";

/**
 * The join screens' copy when the box isn't ticked, or when the server refused
 * a join for want of it (#2302). Web `/join` and mobile s02 both render it;
 * `spec/ui/design-system/writing.md` § 7, Join chapter, is its spec.
 */
export const JOIN_TERMS_REQUIRED_COPY =
  "Agree to the Terms of Service and Privacy Policy to join.";

/**
 * The Terms prompt's copy (#2302), rendered by mobile `(auth)/terms.tsx` and
 * web's `TermsPrompt`. `spec/ui/design-system/writing.md` § 7, Terms prompt,
 * is its spec.
 */
export const TERMS_PROMPT_COPY = {
  title: "Agree to the Terms to continue",
  body: "We've updated the Terms of Service and Privacy Policy. Read them, then agree to keep using Frapp.",
  cta: "Agree and continue",
  unticked: "Agree to the Terms of Service and Privacy Policy to continue.",
  /** The greyed Agree's hover word while the box is unticked. */
  untickedWord: "Terms not agreed",
  deleted: "This account has been deleted. Sign out to continue.",
  failed: "Couldn't save your agreement. Check your connection and try again.",
  signOut: "Sign out",
  signOutFailed:
    "Couldn't sign out. Retry in a moment, or close this tab to end the session.",
} as const;

/**
 * Deleting your own account: the question, its one line, the confirming
 * press, and what a failure says. Asked from the Terms prompt (an account
 * that won't agree can still leave for good) and from your own settings, in
 * both the current web app and the new Frapp, so the words live here. The
 * line is legal copy: it says what is erased and what is kept, and changes
 * only with the Privacy Policy.
 */
export const DELETE_ACCOUNT_WORDS = {
  action: "Delete account",
  title: "Delete your account?",
  line: 'This cannot be undone. Your profile and contact details are erased; chapter history you took part in stays, anonymized as "Deleted User". See the Privacy Policy for what is kept and for how long.',
  confirm: "Delete account",
  cancel: "Cancel",
  failedTitle: "Deletion didn't finish",
  failedLine:
    "Part of it may already have gone through, and running it again is safe. Try once more in a moment.",
} as const;
