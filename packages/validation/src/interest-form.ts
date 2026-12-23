/**
 * A chapter's interest form, and a council's (#8802) (#5977, `spec/behavior/ifc-recruitment.md`
 * § Chapter interest forms): the public page at `/f/<form-slug>` a PNM fills
 * in, and its settings on the Recruitment module page. One home for its
 * limits, its refusal codes, its words and the approved consent text, so the
 * API, web and the phone say the same thing.
 *
 * The form's own questions share the chat form card's question types
 * (`FORM_QUESTION_TYPES`, #3926), so one builder serves both.
 */
import { SCHOOL_CODE_LENGTH } from "./school-verification";

/** The chapter's blurb on the public page. */
export const INTEREST_FORM_BLURB_MAX_LENGTH = 500;
/** The chapter's own questions, after the fixed fields. */
export const INTEREST_FORM_QUESTIONS_MAX = 10;
/** QR source labels on one form. */
export const INTEREST_FORM_LABELS_MAX = 20;
/** A label is lowercase letters, digits and dashes: `tabling-quad`. */
export const INTEREST_FORM_LABEL_PATTERN = /^[a-z0-9][a-z0-9-]{0,59}$/;
export const INTEREST_FORM_LABEL_MAX_LENGTH = 60;
/** The free-text "Who referred you?" answer. */
export const INTEREST_FORM_REFERRER_MAX_LENGTH = 200;
/** A name field on the form, as `pnms` stores it. */
export const INTEREST_FORM_NAME_MAX_LENGTH = 100;
/** A phone number, digits and punctuation. */
export const INTEREST_FORM_PHONE_MIN_LENGTH = 7;
export const INTEREST_FORM_PHONE_MAX_LENGTH = 32;

/** Six digits, as the school code (#5929). */
export const INTEREST_FORM_CODE_LENGTH = SCHOOL_CODE_LENGTH;
export const INTEREST_FORM_CODE_TTL_SECONDS = 10 * 60;
export const INTEREST_FORM_CODE_RESEND_SECONDS = 30;
export const INTEREST_FORM_CODE_MAX_ATTEMPTS = 5;
export const INTEREST_FORM_CODE_WINDOW_SECONDS = 60 * 60;
/** Codes one address may ask for in the window, across every form. */
export const INTEREST_FORM_CODES_PER_ADDRESS = 6;
/**
 * Codes one IP may ask for in the window. High on purpose: on tabling day
 * 30 to 50 PNMs fill the form on one campus Wi-Fi address in an hour
 * (`ifc-recruitment.md` § A recruitment week at real scale), and every
 * submission needs its own code, so this is also the per-IP ceiling on
 * submissions.
 */
export const INTEREST_FORM_CODES_PER_IP = 200;
/** How long a matched code's proof lets the person finish the form. */
export const INTEREST_FORM_PROOF_TTL_SECONDS = 30 * 60;

/**
 * How long the emailed "Withdraw or delete my info" link works: a year, past
 * any season's close plus the longest record retention (180 days).
 */
export const INTEREST_FORM_WITHDRAW_TTL_SECONDS = 365 * 24 * 60 * 60;

/** The withdraw link's page. The token rides the fragment, never a server log. */
export const INTEREST_FORM_WITHDRAW_PATH = "/withdraw";

/** The link the receipt email carries. */
export function interestFormWithdrawUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${INTEREST_FORM_WITHDRAW_PATH}#${token}`;
}

/** The required box's value as stored on the submission. */
export const INTEREST_FORM_AGREE_BOX = "agree_18";

/**
 * The version of the consent text a submission stores. Change it with any
 * change to {@link interestFormConsentText}'s words: the stored version
 * must name the words the person saw.
 */
export const INTEREST_FORM_CONSENT_VERSION = "2026-12-23";

/**
 * Every version a person can have read, oldest first. A submission sends back
 * the one its page showed, so a page opened before the words changed is
 * recorded under the words it had (#8788). One that names none is a page from
 * before pages sent it: the first.
 */
export const INTEREST_FORM_CONSENT_VERSIONS = [
  "2026-11-24",
  "2026-12-22",
  INTEREST_FORM_CONSENT_VERSION,
] as const;

/** The required box, word for word (Paul approved, #5932, 2026-11-24). */
export const INTEREST_FORM_AGREE_LABEL = "I agree, and I'm 18 or older";

/** A run of the consent text; `strong` is a name shown in bold. */
export interface ConsentRun {
  text: string;
  strong?: boolean;
}

/** What the consent text names. */
export interface ConsentNames {
  chapter: string;
  /** The school the chapter is at; null for a chapter with no school. */
  school: string | null;
  /** The chapter's council on Frapp; null when it has none yet. */
  council: string | null;
}

/**
 * The consent and privacy text above the submit button
 * (`ifc-recruitment.md` § Consent and privacy text), approved by Paul on
 * #5932 (2026-11-24), with what the council sees and shares reworded on
 * 2026-12-22 (#8788) and how long the emailed link works on 2026-12-23
 * (#8925). Legal copy: don't reword it here, change the spec
 * first and bump {@link INTEREST_FORM_CONSENT_VERSION}.
 *
 * How the draft's placeholders fill:
 * - `{ at {School}}` and the `{At a school:}` sentence appear only at a
 *   school. A chapter with no school has no council, no master list and no
 *   eligibility check, so the sentences about those are left out too.
 * - `{Council}` is the council's name; with none yet, the draft's own
 *   alternative, "the council it joins", stands in its place.
 * - `{Under option B or C, …}` adds nothing under option A, the MVP
 *   (Paul, 2026-11-11).
 */
export function interestFormConsentText(names: ConsentNames): ConsentRun[] {
  const runs: ConsentRun[] = [
    { text: "By submitting, you share this information with " },
    { text: names.chapter, strong: true },
  ];
  if (names.school) {
    runs.push({ text: ` at ${names.school}` });
  }
  runs.push({ text: " so they can contact you about joining." });
  if (names.school) {
    runs.push({ text: " Your name, email, class year and phone also go to " });
    if (names.council) {
      runs.push(
        { text: names.council, strong: true },
        { text: `, the council ${names.chapter} belongs to on Frapp` },
      );
    } else {
      runs.push({ text: "the council it joins" });
    }
    runs.push({
      text: `, which keeps one recruitment list for ${names.school}. The council sees which chapters you picked, and which one you join. It can share these details with staff at ${names.school}. Other chapters don't see that you signed up here.`,
    });
  }
  runs.push({
    text: " Frapp stores this for them. You can withdraw from this chapter, or delete your recruitment information entirely, from the link we email you. It works once and for a year, and after that you can write to team@frapp.live. We don't ask for your grades here.",
  });
  if (names.school) {
    runs.push({
      text: ` If the council checks eligibility, you'll be asked to sign a separate release in Frapp, unless you've already signed one with ${names.school}. Either way, we'll tell you when your eligibility is checked, and you can revoke at any time.`,
    });
  }
  return runs;
}

/**
 * The consent text on a council's form (`ifc-recruitment.md` § The council's
 * form), drawn on 2026-12-22 for Paul's picks. It shares
 * {@link INTEREST_FORM_CONSENT_VERSION} with the chapter form's: bump it with
 * any change here too.
 */
export function councilFormConsentText(names: {
  council: string;
  school: string;
}): ConsentRun[] {
  return [
    { text: "By signing up, you share this information with " },
    { text: names.council, strong: true },
    {
      text: ` at ${names.school} and the chapters you pick, so they can contact you about joining. Chapters don't see who else you picked. The council sees which chapters you picked, and which one you join. It can share these details with staff at ${names.school}. Frapp stores this for them. You can change your chapters, withdraw, or delete your recruitment information entirely, from the links we email you. The one that withdraws or deletes works once and for a year, and after that you can write to team@frapp.live. We don't ask for your grades here. If the council checks eligibility, you'll be asked to sign a separate release in Frapp, unless you've already signed one with ${names.school}. Either way, we'll tell you when your eligibility is checked, and you can revoke at any time.`,
    },
  ];
}

/** The consent text as one string, as an email or a test reads it. */
export function interestFormConsentPlain(names: ConsentNames): string {
  return interestFormConsentText(names)
    .map((run) => run.text)
    .join("");
}

/**
 * Topics a form never asks about (`ifc-recruitment.md` § Fields, "Never
 * collected"). A guard against mistakes, not a classifier: the builder
 * refuses a question whose words name one, and says which.
 */
const SENSITIVE_TOPICS: readonly { topic: string; pattern: RegExp }[] = [
  { topic: "race or ethnicity", pattern: /\b(race|racial|ethnic(ity)?)\b/i },
  {
    topic: "religion",
    pattern: /\b(religion|religious|faith|church|mosque|synagogue)\b/i,
  },
  {
    topic: "health",
    pattern:
      /\b(health|medical|disabilit(y|ies)|diagnos(is|ed)|medication|mental illness)\b/i,
  },
  {
    topic: "sexual orientation",
    pattern: /\b(sexual(ity)?|gay|lesbian|bisexual|queer|lgbtq?)\b/i,
  },
  {
    topic: "immigration status",
    pattern:
      /\b(immigration|citizenship|citizen|visa|undocumented|green card)\b/i,
  },
  { topic: "a photo", pattern: /\b(photo|picture|selfie|headshot)\b/i },
];

/** The sensitive topic a question's words name, or null. */
export function interestFormSensitiveTopic(text: string): string | null {
  return (
    SENSITIVE_TOPICS.find(({ pattern }) => pattern.test(text))?.topic ?? null
  );
}

/** Why the builder refuses a question on a sensitive topic. */
export function interestFormSensitiveLine(topic: string): string {
  return `Recruitment forms can't ask about ${topic}. Frapp never collects it, so PNMs aren't asked to share it.`;
}

/** A label typed by an officer, as stored: `Tabling Quad` → `tabling-quad`. */
export function normalizeInterestFormLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, INTEREST_FORM_LABEL_MAX_LENGTH);
}

/** The public page's path for a form, with its label when given. */
export function interestFormPath(slug: string, label?: string | null): string {
  return label ? `/f/${slug}?src=${encodeURIComponent(label)}` : `/f/${slug}`;
}

export const INTEREST_FORM_REFUSAL = {
  notFound: "interest_form.not_found",
  closed: "interest_form.closed",
  wrongDomain: "interest_form.email.wrong_domain",
  invalidEmail: "interest_form.email.invalid",
  unavailable: "interest_form.verification_unavailable",
  cooldown: "interest_form.code.cooldown",
  rateLimited: "interest_form.code.rate_limited",
  sendFailed: "interest_form.code.send_failed",
  noCode: "interest_form.code.missing",
  expired: "interest_form.code.expired",
  wrongCode: "interest_form.code.wrong",
  tooManyAttempts: "interest_form.code.too_many_attempts",
  badProof: "interest_form.proof.invalid",
  chaptersChanged: "interest_form.chapters.changed",
  consentRequired: "interest_form.consent.required",
  invalidAnswers: "interest_form.answers.invalid",
  sensitiveQuestion: "interest_form.question.sensitive",
  invalidQuestions: "interest_form.questions.invalid",
  invalidLabel: "interest_form.label.invalid",
  labelExists: "interest_form.label.exists",
  tooManyLabels: "interest_form.label.too_many",
  notOffered: "interest_form.not_offered",
  withdrawInvalid: "interest_form.withdraw.invalid",
  noNamesake: "interest_form.namesake.gone",
  namesakeHasBid: "interest_form.namesake.has_bid",
  namesakeInVote: "interest_form.namesake.in_vote",
  noReferrer: "interest_form.referrer.gone",
} as const;

/** The public page's words. PNM-facing copy says "recruitment" (§ Words). */
export const INTEREST_FORM_COPY = {
  closedTitle: "Recruitment isn't open",
  closedBody:
    "This chapter isn't taking interest right now. Check back later, or ask a member.",
  notFoundTitle: "This form isn't here",
  notFoundBody:
    "The link may be old, or the chapter replaced its form. Ask a member for the new one.",
  loadFailedTitle: "Couldn't open the form",
  checkTimedOut:
    "Your check timed out. Send a new code to finish. Your answers are kept.",
  emailLabel: "Email",
  schoolEmailLabel: "School email",
  emailHint:
    "We'll send a code to check it's yours. Nothing else shows until you enter it.",
  sendCode: "Send code",
  codeLabel: "Code",
  verify: "Verify",
  resend: "Send a new code",
  useAnotherEmail: "Use another email",
  firstName: "First name",
  lastName: "Last name",
  preferredName: "Preferred name",
  optional: "Optional",
  classYear: "Class year",
  phone: "Phone",
  referrer: "Who referred you?",
  referrerHint: "A member's name",
  submit: "Send",
  submitting: "Sending…",
  notAnEmail: "Enter your email address.",
  codeIncomplete: `Enter the ${SCHOOL_CODE_LENGTH}-digit code from the email.`,
  sendFailed: "Couldn't send the code.",
  verifyFailed: "Couldn't check the code.",
  submitFailed: "Couldn't send the form.",
  nameRequired: "Enter your first and last name.",
  classYearInvalid: "Enter a four-digit class year.",
  phoneInvalid: `Enter a phone number with at least ${INTEREST_FORM_PHONE_MIN_LENGTH} digits.`,
  agreeRequired: "Tick the box to agree before you send.",
  answerRequired: "Answer this question.",
  doneTitle: "You're on the list",
} as const;

export const INTEREST_FORM_REFUSAL_COPY = {
  noCode: "Send a code first.",
  expired: "That code has expired. Send a new one.",
  wrongCode: "That code isn't right. Check the email and try again.",
  tooManyAttempts: "Too many wrong tries. Send a new code.",
  sendFailed: "Couldn't send the code right now.",
  badProof: "Your check timed out. Enter your email again to get a new code.",
  unavailable:
    "This chapter's school isn't set up to check email addresses yet.",
  consentRequired: "Tick the box to agree before you send.",
  chaptersChanged:
    "The chapters on this form changed. Check your picks and send it again.",
} as const;

/** The public page's words on a council's form, where a chapter's differ. */
export const COUNCIL_FORM_COPY = {
  closedTitle: "Sign-ups aren't open",
  closedBody: "This council isn't taking sign-ups right now. Check back later.",
  opens: (day: string) => `They open ${day}.`,
  chapters: "Chapters you want to meet",
  picked: (count: number) => `${count} picked`,
  submit: "Sign up",
  submitting: "Signing up…",
  doneTitle: "You're signed up",
  /** Above the list of chapters they picked. */
  doneChapters: (count: number) =>
    count === 1
      ? "This chapter has your details:"
      : `These ${count} chapters have your details:`,
  doneNone: (council: string) => `${council} has your details.`,
  doneEmailed: "We've emailed you a link to change or delete this.",
} as const;

/** After submitting. */
export function interestFormDoneLine(chapterName: string): string {
  return `${chapterName} has your details and will be in touch. We've emailed you a copy.`;
}

/** The withdraw link's page (`/withdraw`). */
export const INTEREST_FORM_WITHDRAW_COPY = {
  title: "Your recruitment information",
  intro: (chapter: string) =>
    `You filled in ${chapter}'s interest form. Choose what to do with what you shared.`,
  chapter: (chapter: string) => `Withdraw from ${chapter}`,
  chapterLine: (chapter: string) =>
    `${chapter} stops recruiting you and loses the details you gave them.`,
  councilLine: (council: string) =>
    `Takes you off ${council}'s list and out of every chapter on it, except one you've joined.`,
  everywhere: "Delete my information everywhere",
  everywhereLine:
    "Deletes your recruitment record, your interest in every chapter and every form answer. Chapters keep their own record of you, such as your name and their notes.",
  everywhereLineNoSchool: (chapter: string) =>
    `Deletes every form answer you gave on Frapp, starting with ${chapter}'s.`,
  continue: "Continue",
  confirmChapter: (chapter: string) =>
    `Withdraw from ${chapter}? This can't be undone. You can fill in the form again later.`,
  confirmEverywhere:
    "Delete your recruitment information everywhere? This can't be undone.",
  confirm: "Confirm",
  back: "Back",
  working: "Working…",
  doneChapter: (chapter: string) => `You've withdrawn from ${chapter}.`,
  doneEverywhere: "Your recruitment information is deleted.",
  invalidTitle: "This link doesn't work",
  invalidBody:
    "It may have expired or been used already. Write to team@frapp.live and we'll remove your information.",
  loadFailedTitle: "Couldn't open this link",
  failed: "Couldn't do that.",
} as const;

/** The Recruitment module page's words for the form's settings. */
export const INTEREST_FORM_SETTINGS_COPY = {
  title: "Interest form",
  intro:
    "A public page PNMs fill in from a link or a QR code. Each submission lands in your pipeline's first stage.",
  open: "Taking interest",
  closed: "Closed",
  openAction: "Open the form",
  closeAction: "Close the form",
  link: "Link",
  copyLink: "Copy link",
  copied: "Copied",
  blurb: "Blurb",
  blurbHint: "A few lines PNMs read at the top of the form.",
  questions: "Your questions",
  questionsHint: `Up to ${INTEREST_FORM_QUESTIONS_MAX}, after name, email, class year and phone. Answers stay with your chapter.`,
  addQuestion: "Add a question",
  askReferrer: "Ask “Who referred you?”",
  labels: "QR codes",
  labelsHint:
    "One code per place you share it, such as tabling-quad. Each submission records which code it came from.",
  addLabel: "Add a code",
  labelPlaceholder: "tabling-quad",
  downloadQr: "Download QR",
  defaultQr: "Main link",
  replace: "Replace form",
  replaceConfirm:
    "Replace the form? Its link and every QR code stop working, and a new link takes their place. Your questions and codes carry over.",
  save: "Save",
  saved: "Saved",
  readOnly: "Only members who manage recruitment can change the form.",
  /** The lock's hover word on the form, in the new look. */
  readOnlyWord: "Recruitment managers only",
  nphc: "Interest forms aren't offered for NPHC chapters, whose intake works differently.",
  loadFailed: "Couldn't load the interest form.",
  saveFailed: "Couldn't save.",
} as const;

/**
 * What is wrong with the interest form's fixed fields, by field, before it
 * is sent: both web trees' forms read this one rule, and the API refuses
 * the same things. Empty when nothing is.
 */
export function interestFormFieldProblems(fields: {
  firstName: string;
  lastName: string;
  classYear: string;
  phone: string;
}): { name?: string; classYear?: string; phone?: string } {
  const found: { name?: string; classYear?: string; phone?: string } = {};
  if (!fields.firstName.trim() || !fields.lastName.trim()) {
    found.name = INTEREST_FORM_COPY.nameRequired;
  }
  const year = fields.classYear.trim();
  if (year && (!/^\d{4}$/.test(year) || +year < 1900 || +year > 2200)) {
    found.classYear = INTEREST_FORM_COPY.classYearInvalid;
  }
  const phone = fields.phone.trim();
  if (
    phone &&
    phone.replace(/\D/g, "").length < INTEREST_FORM_PHONE_MIN_LENGTH
  ) {
    found.phone = INTEREST_FORM_COPY.phoneInvalid;
  }
  return found;
}
