import { formatTimeOfDay, localIsoDate } from "@repo/formatting";
import {
  INTEREST_FORM_SETTINGS_COPY,
  interestFormLabelName,
  RUSH_SIGNUPS_CARD_LABEL,
} from "@repo/validation";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import type { InterestFormSettings } from "./use-interest-form";
import { RUSH_FIELD_WORDS, rushMayBeDuplicate } from "./rush-work";

/**
 * Recruitment's Sign-ups (R14Signups, #6457 steps 3G6 and 3G10): the
 * interest form, its codes and today's sign-ups, for web's Sign-ups view
 * and the phone's code at the table, so both say and count the same.
 */

/** One link to the form: a code's, or the one with no code. */
export interface RushSignupCode {
  /** The label's id, or `null` for the link with no code. */
  id: string | null;
  /** What the list calls it: "Quad table", or "Main link". */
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
      name: interestFormLabelName(label.label),
      path: label.path,
    })),
    {
      id: null,
      name: RUSH_SIGNUPS_WORDS.noCode,
      path: form.path,
    },
  ];
}

/** When they signed up on the form, or `null` when they never did. */
export function rushSignedUpAt(
  candidate: Pick<RushPipelineCandidate, "sign_up">,
): string | null {
  // `?.`: a list kept on this device from before the field carries none.
  return candidate.sign_up?.at ?? null;
}

/** The prospects whose sign-up `keeps`, newest first. */
export function rushSignupsNewestFirst<
  C extends Pick<RushPipelineCandidate, "sign_up">,
>(candidates: readonly C[], keeps: (at: string) => boolean): C[] {
  return candidates
    .flatMap((candidate) => {
      const at = rushSignedUpAt(candidate);
      return at !== null && keeps(at) ? [{ candidate, at }] : [];
    })
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((row) => row.candidate);
}

/**
 * The prospects who signed up on the form today on this device's clock,
 * newest first: one a member had already added counts too, once the two are
 * merged. The pipeline read has no code per prospect, so the list can't say
 * which code each came from (a B0 follow-up adds it).
 */
export function rushSignupsToday<
  C extends Pick<RushPipelineCandidate, "sign_up">,
>(candidates: readonly C[], today: string): C[] {
  return rushSignupsNewestFirst(
    candidates,
    (at) => localIsoDate(new Date(at)) === today,
  );
}

/** How many of today's sign-ups show before "Show all". */
const TODAY_SHOWN = 3;

/** Today's sign-ups on show: the newest few, or all where one more is all. */
export const rushSignupsShown = <C>(signups: readonly C[], all: boolean) =>
  all || signups.length <= TODAY_SHOWN + 1
    ? signups
    : signups.slice(0, TODAY_SHOWN);

/** When they signed up: "4:16 AM", and whether the list may hold them twice. */
export function rushSignupLine(
  candidate: Pick<RushPipelineCandidate, "sign_up"> &
    Parameters<typeof rushMayBeDuplicate>[0],
): string {
  const when = formatTimeOfDay(rushSignedUpAt(candidate));
  return rushMayBeDuplicate(candidate) ? `${when}, may already be here` : when;
}

/** Sign-ups' words, on both apps. */
export const RUSH_SIGNUPS_WORDS = {
  form: "Sign-up form",
  open: "Open",
  closed: "Closed",
  /** Over a code the form behind it would turn people away from. */
  shut: "The form is closed",
  openForm: "Open",
  openSwitch: "Take sign-ups",
  questions: "Questions",
  codes: "Codes",
  code: "Code",
  codeGone: "This code was removed.",
  newCode: "New code",
  newCodeField: "Where it's for",
  newCodeHint:
    "One code per place you share the form, such as Quad table. Each sign-up records the code it came from.",
  addCode: "Add code",
  noCode: "Main link",
  today: "Signed up today",
  giveToRecruiters: "Give to recruiters",
  showAll: (count: number) => `Show all ${count}`,
  showFewer: "Show fewer",
  cantLoad: "Couldn't load the sign-up form",
  /** The channel's card for one day, by its heading (`formatPastDayHeading`). */
  cardTitle: (heading: string | null) => {
    if (heading === null) return RUSH_SIGNUPS_CARD_LABEL;
    const day = /^(Today|Yesterday)$/.test(heading)
      ? heading.toLowerCase()
      : heading;
    return `${RUSH_SIGNUPS_CARD_LABEL} ${day}`;
  },
  referredBy: (name: string) => `Referred by ${name}`,
  claim: RUSH_FIELD_WORDS.claim,
  claimFor: (name: string) => `${RUSH_FIELD_WORDS.claim} ${name}`,
  cardFailed: "Couldn't load sign-ups",
  tryAgain: "Try again",
  notOffered: INTEREST_FORM_SETTINGS_COPY.nphc,
  failed: {
    open: "Couldn't open the form",
    close: "Couldn't close the form",
    addCode: "Couldn't add the code",
  },
} as const;
