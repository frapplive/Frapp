import { localIsoDate } from "@repo/formatting";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import type { InterestFormSettings } from "./use-interest-form";

/**
 * Recruitment's Sign-ups (R14Signups, #6457 steps 3G6 and 3G10): the
 * interest form, its codes and today's sign-ups, for web's Sign-ups view
 * and the phone's code at the table, so both say and count the same.
 */

/** One link to the form: a code's, or the one with no code. */
export interface RushSignupCode {
  /** The label's id, or `null` for the link with no code. */
  id: string | null;
  /** What the list calls it: the label, or "Link with no code". */
  name: string;
  /** The form's path with the code (`interestFormPath`). */
  path: string;
}

/**
 * The form's links, each code in the API's order, then the link with no
 * code, as R14Signups lists them, on the paths the API builds (the same as
 * `interestFormPath`). Empty while the chapter has no form.
 */
export function rushSignupCodes(
  settings: Pick<InterestFormSettings, "form" | "labels">,
): RushSignupCode[] {
  const form = settings.form;
  if (!form) return [];
  return [
    ...settings.labels.map((label) => ({
      id: label.id,
      name: label.label,
      path: label.path,
    })),
    {
      id: null,
      name: RUSH_SIGNUPS_WORDS.noCode,
      path: form.path,
    },
  ];
}

/**
 * The prospects who signed up on the form today on this device's clock,
 * newest first. The pipeline read has no code per prospect, so the list
 * can't say which code each came from (a B0 follow-up adds it).
 */
export function rushSignupsToday<
  C extends Pick<RushPipelineCandidate, "origin" | "created_at">,
>(candidates: readonly C[], today: string): C[] {
  return candidates
    .filter(
      (c) =>
        c.origin === "pnm" && localIsoDate(new Date(c.created_at)) === today,
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** The full address a code's QR code and Copy link carry. */
export function rushSignupUrl(origin: string, path: string): string {
  return `${origin}${path}`;
}

/** Sign-ups' words, on both apps. */
export const RUSH_SIGNUPS_WORDS = {
  form: "Sign-up form",
  open: "Open",
  closed: "Closed",
  openSwitch: "Take sign-ups",
  questions: "Questions",
  codes: "Codes",
  newCode: "New code",
  newCodeField: "Where it's for",
  newCodeHint:
    "One code per place you share the form, such as quad-table. Each sign-up records the code it came from.",
  addCode: "Add code",
  noCode: "Link with no code",
  today: "Today",
  giveToRecruiters: "Give to recruiters",
  showAll: (count: number) => `Show all ${count}`,
  noneToday: "Nobody has signed up today.",
  copyLink: "Copy link",
  copied: "Link copied",
  copyFailed: "Couldn't copy the link",
  /** The phone's Share: the system's share sheet, with the link. */
  share: "Share",
  shareFailed: "Couldn't share the link",
  download: "Download",
  fullScreen: "Show full screen",
  qrFor: (name: string) => `QR code for ${name}`,
  qrFailed: "Couldn't make the QR code",
  /** The same, as a greyed button's hover word. */
  qrFailedWord: "QR code failed",
  cantLoad: "Couldn't load the sign-up form",
  notOffered:
    "Interest forms aren't offered for NPHC chapters, whose intake works differently.",
  failed: {
    open: "Couldn't open the form",
    close: "Couldn't close the form",
    addCode: "Couldn't add the code",
  },
} as const;
