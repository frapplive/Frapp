/**
 * What a council shares with its school (#8827;
 * `spec/behavior/ifc-recruitment.md` § The school's page): the pieces an
 * officer ticks for one school address, and the page those pieces make. The
 * API cuts the page down with {@link schoolPageFor} before it leaves, and
 * the council's own preview is cut by the same function, so what an officer
 * sees while ticking is what the school gets.
 */

import { isOnSchoolDomain, schoolDomainList } from "./school-verification";

export const SCHOOL_PIECES = [
  "numbers",
  "chapter_numbers",
  "names",
  "emails",
  "phones",
  "joined",
  "picks",
  "chapters",
  "officers",
] as const;
export type SchoolPiece = (typeof SCHOOL_PIECES)[number];

/** Columns of the candidate list, so nothing without the names. */
export const SCHOOL_NAME_PIECES = [
  "emails",
  "phones",
  "joined",
  "picks",
] as const satisfies readonly SchoolPiece[];

/** What a new address starts with: counts, and nobody's name. */
export const SCHOOL_PIECES_START: readonly SchoolPiece[] = [
  "numbers",
  "chapter_numbers",
  "chapters",
];

/** The list a piece is a column of, and can't be shown without. */
export function schoolPieceList(piece: SchoolPiece): SchoolPiece | null {
  if ((SCHOOL_NAME_PIECES as readonly string[]).includes(piece)) return "names";
  return piece === "chapter_numbers" ? "chapters" : null;
}

/** How many addresses one council shares with. */
export const SCHOOL_SHARES_MAX = 20;

/** Where the school reads it. */
export const SCHOOL_PAGE_PATH = "/school";

export const COUNCIL_SCHOOL_REFUSAL = {
  /** Not an address at the council's school. */
  wrongAddress: "council_school.wrong_address",
  exists: "council_school.exists",
  full: "council_school.full",
  notFound: "council_school.not_found",
  /** Every piece cleared. Stop sharing is its own step. */
  nothing: "council_school.nothing",
} as const;

/** Whether an address is on one of the school's verified domains. */
export function isCouncilSchoolAddress(
  email: string,
  domains: readonly string[],
): boolean {
  return isOnSchoolDomain(email, domains);
}

/**
 * The refusal for an address that isn't at the school. A school with no
 * domain gets one when its council is approved.
 */
export function schoolWrongAddressLine(domains: readonly string[]): string {
  return domains.length
    ? `Use an address ending in ${schoolDomainList(domains)}.`
    : "You can add your school once your council is approved.";
}

/** The pieces in their own order, once each, with none missing its list. */
export function schoolPieces(ticked: readonly SchoolPiece[]): SchoolPiece[] {
  return SCHOOL_PIECES.filter((piece) => {
    const list = schoolPieceList(piece);
    return ticked.includes(piece) && (!list || ticked.includes(list));
  });
}

/** The pieces after one is ticked or cleared. Ticking a column ticks its list. */
export function toggleSchoolPiece(
  ticked: readonly SchoolPiece[],
  piece: SchoolPiece,
  on: boolean,
): SchoolPiece[] {
  if (!on) return schoolPieces(ticked.filter((held) => held !== piece));
  const list = schoolPieceList(piece);
  return schoolPieces([...ticked, piece, ...(list ? [list] : [])]);
}

export type PieceTick = {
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
    title: "Council",
    pieces: [
      tick("chapters", "Chapters"),
      ...(recruits ? [tick("chapter_numbers", "Numbers by chapter")] : []),
      tick("officers", "Council officers"),
    ],
  };
  return recruits
    ? [{ title: "Recruitment", pieces: RECRUITMENT_TICKS }, council]
    : [council];
}

const PIECE_WORDS: Readonly<Record<SchoolPiece, string>> = {
  numbers: "numbers",
  chapter_numbers: "numbers",
  names: "names",
  emails: "emails",
  phones: "phone numbers",
  joined: "who joined",
  picks: "forms and picks",
  chapters: "chapters",
  officers: "officers",
};

function pieceWords(pieces: readonly SchoolPiece[]): string[] {
  return [...new Set(schoolPieces(pieces).map((piece) => PIECE_WORDS[piece]))];
}

/** "Numbers, names, who joined": an address's second line. */
export function schoolPiecesLine(pieces: readonly SchoolPiece[]): string {
  const line = pieceWords(pieces).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** "You can see numbers, names and who joined.", in the email. */
export function schoolPiecesSentence(pieces: readonly SchoolPiece[]): string {
  const words = pieceWords(pieces);
  const last = words.pop() ?? "";
  return `You can see ${words.length > 0 ? `${words.join(", ")} and ` : ""}${last}.`;
}

/** A chapter as the page names it. */
export interface SchoolPageChapter {
  name: string;
  /** Its short name or letters for the mark, or null for its initials. */
  mark_text: string | null;
}

export interface SchoolPageForm {
  /** Whose form it was, or null for the council's own. */
  chapter: SchoolPageChapter | null;
  filled_at: string;
}

export interface SchoolPageCandidate {
  id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  class_year: number | null;
  registered_at: string;
  /** Null wherever its piece isn't shared. */
  school_email: string | null;
  phone: string | null;
  /** On the council's own preview, which shows no number, whether one is held. */
  has_phone: boolean | null;
  joined: SchoolPageChapter[] | null;
  forms: SchoolPageForm[] | null;
  picked: SchoolPageChapter[] | null;
}

export interface SchoolPageChapterRow extends SchoolPageChapter {
  id: string;
  interested: number | null;
  joined: number | null;
}

/** One council's page for its school. A list is null when it isn't shared. */
export interface SchoolPage {
  council_id: string;
  council_name: string;
  council_mark_text: string | null;
  /** The season shown, or null before the council has one. */
  term: string | null;
  /** Who added the address, or null once their account is gone. */
  shared_by: string | null;
  pieces: SchoolPiece[];
  numbers: { signed_up: number; joined: number } | null;
  chapters: SchoolPageChapterRow[] | null;
  candidates: SchoolPageCandidate[] | null;
  officers: { name: string; title: string | null }[] | null;
}

/** The page with only these pieces on it. */
export function schoolPageFor(
  page: SchoolPage,
  ticked: readonly SchoolPiece[],
): SchoolPage {
  const pieces = schoolPieces(ticked);
  const has = (piece: SchoolPiece) => pieces.includes(piece);
  const counted = has("chapter_numbers");
  return {
    ...page,
    pieces,
    numbers: has("numbers") ? page.numbers : null,
    chapters:
      has("chapters") && page.chapters
        ? page.chapters.map((chapter) => ({
            ...chapter,
            interested: counted ? chapter.interested : null,
            joined: counted ? chapter.joined : null,
          }))
        : null,
    candidates:
      has("names") && page.candidates
        ? page.candidates.map((person) => ({
            id: person.id,
            first_name: person.first_name,
            last_name: person.last_name,
            preferred_name: person.preferred_name,
            class_year: person.class_year,
            registered_at: person.registered_at,
            school_email: has("emails") ? person.school_email : null,
            phone: has("phones") ? person.phone : null,
            has_phone: has("phones") ? person.has_phone : null,
            joined: has("joined") ? person.joined : null,
            forms: has("picks") ? person.forms : null,
            picked: has("picks") ? person.picked : null,
          }))
        : null,
    officers: has("officers") ? page.officers : null,
  };
}
