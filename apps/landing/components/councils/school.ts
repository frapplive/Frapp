import {
  SCHOOL_PIECES_START,
  schoolPieceGroups,
  schoolPieceList,
  toggleSchoolPiece,
  type SchoolPiece,
} from "@repo/validation";
import { CHAPTERS } from "./chapters";

/*
 * What a council can share with its school, by the app's own rules, and what
 * the school then sees. The people and the council are made up, like
 * everybody on the site.
 */

/** The lists the school can switch between. */
export type List = "names" | "chapters" | "officers";

export const TICKS = schoolPieceGroups(true);

export const LISTS: readonly { list: List; title: string }[] = [
  { list: "names", title: "Candidates" },
  { list: "chapters", title: "Chapters" },
  { list: "officers", title: "Officers" },
];

export type Shared = {
  pieces: readonly SchoolPiece[];
  /** The list on screen, or none when no list is shared. */
  list: List | null;
};

/** The first of `wanted` that is shared, or else the first list that is. */
const open = (
  pieces: readonly SchoolPiece[],
  ...wanted: (SchoolPiece | null)[]
): Shared => {
  const lists = LISTS.map((l) => l.list).filter((l) => pieces.includes(l));
  const list = wanted.map((w) => lists.find((l) => l === w)).find(Boolean);
  return { pieces, list: list ?? lists[0] ?? null };
};

export const TO_START = open(SCHOOL_PIECES_START);

/** Ticks or clears one piece, and turns to the list it is in. */
export const tick = (shared: Shared, piece: SchoolPiece, on: boolean) =>
  open(
    toggleSchoolPiece(shared.pieces, piece, on),
    schoolPieceList(piece) ?? piece,
    shared.list,
  );

export const show = (shared: Shared, list: List) => open(shared.pieces, list);

type Candidate = {
  name: string;
  initials: string;
  year: number;
  phone?: string;
  /** The mark of the chapter they joined. */
  joined?: string;
  form: string;
  /** Marks of the chapters they picked. */
  picked: readonly string[];
  on: string;
};

export const CANDIDATES: readonly Candidate[] = [
  {
    name: "Owen Nguyen",
    initials: "ON",
    year: 2030,
    phone: "(507) 555-0142",
    form: "Council",
    picked: ["DR", "GS", "LM"],
    on: "Today",
  },
  {
    name: "Aaron Benton",
    initials: "AB",
    year: 2030,
    phone: "(507) 555-0173",
    form: "Council",
    picked: ["DR", "KO"],
    on: "Today",
  },
  {
    name: "Nolan Schaefer",
    initials: "NS",
    year: 2030,
    phone: "(507) 555-0167",
    form: "Council",
    picked: ["DR", "MD", "ZL"],
    on: "Today",
  },
  {
    name: "Trevor Haskins",
    initials: "TH",
    year: 2030,
    phone: "(507) 555-0184",
    form: "Council",
    picked: ["DR", "IB", "PR", "RS"],
    on: "Today",
  },
  {
    name: "Miles Castellanos",
    initials: "MC",
    year: 2029,
    phone: "(507) 555-0118",
    joined: "BT",
    form: "Council",
    picked: ["BT"],
    on: "January 25",
  },
  {
    name: "Ruben Medrano",
    initials: "RM",
    year: 2029,
    joined: "GS",
    form: "Council",
    picked: ["AT", "GS", "RS"],
    on: "January 24",
  },
  {
    name: "Kyle Dupree",
    initials: "KD",
    year: 2030,
    phone: "(507) 555-0131",
    joined: "LM",
    form: "Lambda Mu",
    picked: ["LM"],
    on: "January 23",
  },
];
export const emailOf = ({ name }: Candidate) =>
  `${name.toLowerCase().replace(" ", ".")}@northfield.edu`;

export const OFFICERS = [
  { name: "Jordan Reyes", initials: "JR", office: "President" },
  { name: "Nate Castellan", initials: "NC", office: "VP Recruitment" },
  { name: "Omar Haddix", initials: "OH", office: "Treasurer" },
  { name: "Lucas Farrow", initials: "LF", office: "Secretary" },
] as const;

/** A school reads its chapters by name. */
export const BY_NAME = [...CHAPTERS].sort((a, b) =>
  a.name.localeCompare(b.name, "en"),
);
const NAMES = new Map(CHAPTERS.map(({ mark, name }) => [mark, name]));
export const chapterOf = (mark: string) => NAMES.get(mark)!;
