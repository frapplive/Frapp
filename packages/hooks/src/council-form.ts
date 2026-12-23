import { formatWeekdayDay } from "@repo/formatting";
import type { components } from "@repo/api-sdk";
import { joinNames } from "@repo/validation";
import {
  COUNCIL_RECRUITMENT_WORDS,
  councilCodeName,
  type CouncilCandidate,
} from "./council-recruitment";

/**
 * A council's own sign-up form as its officers see it (#8802,
 * `spec/behavior/ifc-recruitment.md` § The council's form): one link, a code
 * for each place it is shared, and how many people each brought in, for web's
 * page (`apps/web/frapp/council/form-page.tsx`) and the phone's
 * (`apps/mobile/frapp/council/form-screen.tsx`).
 */
export type CouncilFormSettings =
  components["schemas"]["CouncilFormSettingsDto"];

export const COUNCIL_FORM_WORDS = {
  title: "Sign-up form",
  shareForm: "Share form",
  loading: "Loading the sign-up form",
  cantLoad: "The sign-up form didn't load",
  // The link and its code
  share: "Share",
  fullScreen: "Show full screen",
  download: "Download QR code",
  copyLink: "Copy link",
  copied: "Link copied",
  copyFailed: "Couldn't copy the link",
  shareFailed: "Couldn't share the link",
  qrFor: (place: string) => `QR code for ${place}`,
  qrFailed: "Couldn't make the QR code",
  // Where they signed up
  places: "Where they signed up",
  noCode: "Main link",
  chapterForms: "Chapters' own forms",
  newCode: "New code",
  newCodeField: "Where it's for",
  newCodePlaceholder: "Involvement fair",
  addCode: "Add code",
  codeTaken: (place: string) => `${place} already has a code`,
  removed: (place: string) => `${place} · Removed`,
  notCounted: "The count didn't load",
  removeCode: "Remove code",
  removeCodeTitle: (place: string) => `Remove ${place}?`,
  removeCodeLine: "Its printed QR codes still open the form.",
  // Stopping it
  stop: "Stop sign-ups",
  start: "Take sign-ups",
  replace: "Replace link",
  replaceTitle: "Replace the link?",
  replaceLine: "Every printed QR code and shared link stops working.",
  // Where it stands
  stopped: "Sign-ups are stopped",
  waiting: "Opens once Frapp approves the council",
  noSeason: "No season is open",
  noChapters: "No chapters on it yet",
  failed: {
    start: "Couldn't take sign-ups",
    stop: "Couldn't stop sign-ups",
    addCode: "Couldn't add the code",
    removeCode: "Couldn't remove the code",
    replace: "Couldn't replace the link",
  },
} as const;

/** One row of "Where they signed up". */
export interface CouncilFormPlace {
  /** What the row is told apart by; the form's own link is `""`. */
  key: string;
  name: string;
  /** People whose first form this was. */
  count: number;
  /** The link to share, or `null` where there is none of the council's. */
  path: string | null;
  /** The code's id, for a row that can be removed. */
  codeId: string | null;
}

/**
 * Each code in the order it was made, the form's own link, a removed code
 * somebody still came in on, the chapters' own forms, then anyone on the list
 * with no form. A person counts once, on the first form they filled out, so
 * the rows add up to the list.
 */
export function councilFormPlaces(
  settings: Pick<CouncilFormSettings, "form" | "labels">,
  candidates: readonly Pick<CouncilCandidate, "forms">[],
): CouncilFormPlace[] {
  const words = COUNCIL_FORM_WORDS;
  const byCode = new Map<string, number>();
  let plain = 0;
  let chapters = 0;
  let none = 0;
  for (const { forms } of candidates) {
    const first = forms[0];
    if (!first) none += 1;
    else if (first.chapter_id !== null) chapters += 1;
    else if (first.label === null) plain += 1;
    else byCode.set(first.label, (byCode.get(first.label) ?? 0) + 1);
  }
  const codes = settings.labels.map((code) => ({
    key: code.id,
    name: councilCodeName(code.label) ?? code.label,
    count: byCode.get(code.label) ?? 0,
    path: code.path,
    codeId: code.id,
  }));
  const live = new Set(settings.labels.map((code) => code.label));
  const removed = [...byCode]
    .filter(([label]) => !live.has(label))
    .map(([label, count]) => ({
      key: `removed:${label}`,
      name: words.removed(councilCodeName(label) ?? label),
      count,
      path: null,
      codeId: null,
    }));
  return [
    ...codes,
    {
      key: "",
      name: words.noCode,
      count: plain,
      path: settings.form.path,
      codeId: null,
    },
    ...removed,
    {
      key: "chapters",
      name: words.chapterForms,
      count: chapters,
      path: null,
      codeId: null,
    },
    ...(none > 0
      ? [
          {
            key: "none",
            name: COUNCIL_RECRUITMENT_WORDS.noForm,
            count: none,
            path: null,
            codeId: null,
          },
        ]
      : []),
  ];
}

/** Why the page isn't taking sign-ups, or `null` while it is. */
export function councilFormStanding(
  settings: CouncilFormSettings,
  now: Date = new Date(),
): string | null {
  const words = COUNCIL_FORM_WORDS;
  if (!settings.form.is_open) return words.stopped;
  if (!settings.approved) return words.waiting;
  if (!settings.takes_signups) {
    return settings.opens_at
      ? `Sign-ups open ${formatWeekdayDay(settings.opens_at, now)}`
      : words.noSeason;
  }
  return settings.chapters === 0 ? words.noChapters : null;
}

/** "Not on it: Alpha Tau and Beta Chi, where Recruitment is off", or `null`. */
export function councilFormLeftOff(
  settings: Pick<CouncilFormSettings, "left_off">,
): string | null {
  const names = settings.left_off;
  return names.length === 0
    ? null
    : `Not on it: ${joinNames(names)}, where Recruitment is off`;
}
