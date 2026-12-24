import { formatChangedDay, formatPhone } from "@repo/formatting";
import type { components } from "@repo/api-sdk";
import {
  schoolPieceList,
  type SchoolPage,
  type SchoolPageCandidate,
  type SchoolPageForm,
  type SchoolPiece,
} from "@repo/validation";
import {
  COUNCIL_RECRUITMENT_WORDS as RECRUITMENT,
  candidateExportRow,
} from "./council-recruitment";

/**
 * What a council shares with its school (#8827,
 * `spec/behavior/ifc-recruitment.md` § The school's page): the words and
 * lines of the council's side (People's "The school", its ticks and the
 * preview, on web and the phone) and of the school's own page (`/school`).
 */
export type CouncilSchool = components["schemas"]["CouncilSchoolSharesDto"];
export type SchoolShare = components["schemas"]["SchoolShareDto"];

export const COUNCIL_SCHOOL_WORDS = {
  section: "The school",
  loading: "Loading the school's addresses",
  cantLoad: "The school's addresses didn't load",
  add: "Add address",
  none: "Nobody at the school has a page yet",
  // Adding one, and changing it
  addTitle: "Add a school address",
  address: "School address",
  needAddress: "Enter their address",
  needSchoolAddress: "Use a school address",
  needPiece: "Tick something to share",
  recruitment: "Recruitment",
  council: "Council",
  save: "Save",
  addFailed: "Couldn't add the address",
  saveFailed: "Couldn't save that",
  // Their page
  preview: "What they see",
  seePage: "See their page",
  previewFailed: "Their page didn't load",
  // A row's menu
  actions: (name: string) => `${name}, more`,
  change: "Change what they see",
  stop: "Stop sharing",
  stopTitle: (name: string) => `Stop sharing with ${name}?`,
  stopLine: "Their page closes right away.",
  stopFailed: "Couldn't stop sharing",
  notEmailed: "Not emailed yet",
  notOpened: "Not opened yet",
} as const;

export const SCHOOL_PAGE_WORDS = {
  title: "Council page",
  signInLine: "Sign in with the school address the council added.",
  loading: "Loading the page",
  noneTitle: "Nothing is shared with you",
  signedInAs: (email: string) => `You're signed in as ${email}`,
  otherAccount: "Use another account",
  signOut: "Sign out",
  signOutFailed: "Couldn't sign you out",
  councils: "Council",
  sharedBy: (name: string) => `shared by ${name}`,
  views: "Lists",
  officers: "Officers",
  name: "Name",
  office: "Title",
  signUps: "signed up",
  joinedLower: "joined",
  download: "Download",
  nothing: "Nothing to show yet",
  onFile: "On file",
  more: (count: number) => `${count.toLocaleString()} more`,
} as const;

type PieceTick = {
  piece: SchoolPiece;
  label: string;
  /** Indented under the list it is a column of. */
  column: boolean;
};

const tick = (piece: SchoolPiece, label: string): PieceTick => ({
  piece,
  label,
  column: schoolPieceList(piece) !== null,
});

const RECRUITMENT_TICKS: readonly PieceTick[] = [
  tick("numbers", "Sign-up numbers"),
  tick("names", "Candidates' names and class"),
  tick("emails", "School emails"),
  tick("phones", "Phone numbers"),
  tick("joined", "Which chapter each one joined"),
  tick("picks", "Forms and chapters picked"),
];

/** The ticks in the order they are drawn, for a council that recruits or not. */
export function schoolPieceGroups(
  recruits: boolean,
): { title: string; pieces: readonly PieceTick[] }[] {
  const council = {
    title: COUNCIL_SCHOOL_WORDS.council,
    pieces: [
      tick("chapters", "Chapters"),
      ...(recruits ? [tick("chapter_numbers", "Numbers by chapter")] : []),
      tick("officers", "Council officers"),
    ],
  };
  return recruits
    ? [
        { title: COUNCIL_SCHOOL_WORDS.recruitment, pieces: RECRUITMENT_TICKS },
        council,
      ]
    : [council];
}

/** In the empty address field: it is someone else's, so not "you@". */
export function schoolSharePlaceholder(domains: readonly string[]): string {
  return `name@${domains.length === 1 ? domains[0] : "school.edu"}`;
}

/**
 * Who an address is: the person who opened it, else the address. An account
 * made by code is named after its address until someone names it, and half an
 * address names nobody.
 */
export function schoolShareName(
  share: Pick<SchoolShare, "email" | "opened_by_name">,
): string {
  const name = share.opened_by_name;
  return name && name !== share.email.split("@")[0] ? name : share.email;
}

/** "Opened today", "Not opened yet", "Not emailed yet". */
export function schoolShareStanding(
  share: Pick<SchoolShare, "opened_at" | "mail_due_at">,
  now: Date = new Date(),
): string {
  if (share.opened_at) {
    const day = formatChangedDay(share.opened_at, now) ?? "";
    return `Opened ${
      day === "Today" || day === "Yesterday" ? day.toLowerCase() : day
    }`;
  }
  return share.mail_due_at
    ? COUNCIL_SCHOOL_WORDS.notEmailed
    : COUNCIL_SCHOOL_WORDS.notOpened;
}

// The school's page -----------------------------------------------------------

export type SchoolPageView = "candidates" | "chapters" | "officers";

/** The lists a page holds, most read first. */
export function schoolPageViews(
  page: Pick<SchoolPage, "candidates" | "chapters" | "officers">,
): { value: SchoolPageView; label: string }[] {
  return [
    ...(page.candidates
      ? [{ value: "candidates" as const, label: RECRUITMENT.candidates }]
      : []),
    ...(page.chapters
      ? [{ value: "chapters" as const, label: RECRUITMENT.chapters }]
      : []),
    ...(page.officers
      ? [{ value: "officers" as const, label: SCHOOL_PAGE_WORDS.officers }]
      : []),
  ];
}

/** "Spring 2027 · shared by Jordan Reyes", or what of it is known. */
export function schoolPageLine(
  page: Pick<SchoolPage, "term" | "shared_by">,
): string | null {
  const line = [
    page.term,
    page.shared_by ? SCHOOL_PAGE_WORDS.sharedBy(page.shared_by) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return line === "" ? null : line.charAt(0).toUpperCase() + line.slice(1);
}

/** The page's numbers, for the row of figures over the list. */
export function schoolPageStats(
  page: Pick<SchoolPage, "numbers">,
): { key: string; value: number; label: string }[] {
  if (!page.numbers) return [];
  return [
    {
      key: "signed_up",
      value: page.numbers.signed_up,
      label: SCHOOL_PAGE_WORDS.signUps,
    },
    {
      key: "joined",
      value: page.numbers.joined,
      label: SCHOOL_PAGE_WORDS.joinedLower,
    },
  ];
}

const namesOf = (chapters: readonly { name: string }[]) =>
  chapters.map((chapter) => chapter.name).join(", ");

/** "Council" or the chapter's name. */
export function schoolFormName(form: SchoolPageForm): string {
  return form.chapter?.name ?? RECRUITMENT.council;
}

/** "Council's form" or "Lambda Mu's form", where no heading says Form. */
function schoolFormLong(form: SchoolPageForm): string {
  return form.chapter
    ? RECRUITMENT.chapterForm(form.chapter.name)
    : RECRUITMENT.councilForm;
}

/** Their number, or on the council's preview that there is one. */
export function schoolPhone(
  person: Pick<SchoolPageCandidate, "phone" | "has_phone">,
): string | null {
  if (person.phone) return formatPhone(person.phone) ?? person.phone;
  return person.has_phone ? SCHOOL_PAGE_WORDS.onFile : null;
}

/** The same where no column heading says what is on file. */
const PHONE_ON_FILE = "Phone on file";

/** What is shared of a candidate where there is no room for columns. */
export function schoolCandidateLines(person: SchoolPageCandidate): {
  /** "2030 · joined Delta Rho" */
  meta: string;
  /** "owen@northfield.edu · (518) 555-0100" */
  contact: string;
  /** "Council's form, Beta Theta's form · picked Delta Rho, Beta Theta" */
  picks: string;
} {
  const join = (facts: (string | null | undefined | false)[]) =>
    facts.filter(Boolean).join(" · ");
  const picked = person.picked ?? [];
  return {
    meta: join([
      person.class_year?.toString(),
      person.joined &&
        person.joined.length > 0 &&
        `${SCHOOL_PAGE_WORDS.joinedLower} ${namesOf(person.joined)}`,
    ]),
    contact: join([
      person.school_email,
      person.phone ? schoolPhone(person) : person.has_phone && PHONE_ON_FILE,
    ]),
    picks: join([
      (person.forms ?? []).map(schoolFormLong).join(", "),
      picked.length > 0 && `picked ${namesOf(picked)}`,
    ]),
  };
}

/** "61 interested · 4 joined", or nothing when the numbers aren't shared. */
export function schoolChapterLine(chapter: {
  interested: number | null;
  joined: number | null;
}): string | undefined {
  return (
    [
      chapter.interested === null ? null : `${chapter.interested} interested`,
      chapter.joined === null ? null : `${chapter.joined} joined`,
    ]
      .filter(Boolean)
      .join(" · ") || undefined
  );
}

/** The rows a spreadsheet gets: the list on show, with its shared columns. */
export function schoolExportRows(
  page: SchoolPage,
  view: SchoolPageView,
  now: Date = new Date(),
): Record<string, string>[] {
  const has = (piece: SchoolPiece) => page.pieces.includes(piece);
  if (view === "officers") {
    return (page.officers ?? []).map((officer) => ({
      [SCHOOL_PAGE_WORDS.name]: officer.name,
      [SCHOOL_PAGE_WORDS.office]: officer.title ?? "",
    }));
  }
  if (view === "chapters") {
    return (page.chapters ?? []).map((chapter) => ({
      [RECRUITMENT.chapter]: chapter.name,
      ...(has("chapter_numbers")
        ? {
            [RECRUITMENT.interested]: `${chapter.interested ?? 0}`,
            [RECRUITMENT.joined]: `${chapter.joined ?? 0}`,
          }
        : {}),
    }));
  }
  const names = (chapters: readonly { name: string }[] | null) =>
    (chapters ?? []).map((chapter) => chapter.name);
  return (page.candidates ?? []).map((person) =>
    candidateExportRow(
      {
        first_name: person.first_name,
        last_name: person.last_name,
        preferred_name: person.preferred_name,
        class_year: person.class_year,
        registered_at: person.registered_at,
        email: has("emails") ? (person.school_email ?? "") : undefined,
        phone: has("phones") ? (schoolPhone(person) ?? "") : undefined,
        joined: has("joined") ? names(person.joined) : undefined,
        forms: has("picks")
          ? (person.forms ?? []).map(schoolFormLong)
          : undefined,
        picked: has("picks") ? names(person.picked) : undefined,
      },
      now,
    ),
  );
}
