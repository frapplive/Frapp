import { CHAPTERS } from "./chapters";

/*
 * What a council can share with its school, and what the school then sees. The
 * people and the council are made up, like everybody on the site.
 */

type Part =
  | "signups"
  | "names"
  | "emails"
  | "phones"
  | "joined"
  | "picks"
  | "chapters"
  | "counts"
  | "officers";
/** The lists the school can switch between. */
export type List = "names" | "chapters" | "officers";

type Tick = {
  part: Part;
  label: string;
  /** The list it adds something to, which can't be shared without it. */
  under?: List;
};

export const TICKS: readonly { title: string; ticks: readonly Tick[] }[] = [
  {
    title: "Recruitment",
    ticks: [
      { part: "signups", label: "Sign-up numbers" },
      { part: "names", label: "Candidates' names and class" },
      { part: "emails", label: "School emails", under: "names" },
      { part: "phones", label: "Phone numbers", under: "names" },
      {
        part: "joined",
        label: "Which chapter each one joined",
        under: "names",
      },
      { part: "picks", label: "Forms and chapters picked", under: "names" },
    ],
  },
  {
    title: "Council",
    ticks: [
      { part: "chapters", label: "Chapters" },
      { part: "counts", label: "Numbers by chapter", under: "chapters" },
      { part: "officers", label: "Council officers" },
    ],
  },
];
const ALL = TICKS.flatMap(({ ticks }) => ticks);

export const LISTS: readonly { list: List; title: string }[] = [
  { list: "names", title: "Candidates" },
  { list: "chapters", title: "Chapters" },
  { list: "officers", title: "Officers" },
];

export type Shared = {
  parts: ReadonlySet<Part>;
  /** The list on screen, or none when no list is shared. */
  list: List | null;
};

const open = (parts: ReadonlySet<Part>, list: List | null): Shared => ({
  parts,
  list:
    list && parts.has(list)
      ? list
      : (LISTS.find((l) => parts.has(l.list))?.list ?? null),
});

export const TO_START = open(new Set(["signups", "chapters", "counts"]), null);

/** Ticks or clears one part, along with the list it is in or what is in that list. */
export function tick(shared: Shared, part: Part, on: boolean): Shared {
  const { under } = ALL.find((t) => t.part === part)!;
  const parts = new Set(shared.parts);
  if (!on) {
    parts.delete(part);
    for (const t of ALL) if (t.under === part) parts.delete(t.part);
    return open(parts, shared.list);
  }
  parts.add(part);
  if (under) parts.add(under);
  const list = under ?? LISTS.find((l) => l.list === part)?.list;
  return open(parts, list ?? shared.list);
}

export const show = (shared: Shared, list: List) => open(shared.parts, list);

type Candidate = {
  name: string;
  initials: string;
  year: number;
  phone?: string;
  /** The mark of the chapter they joined. */
  joined?: string;
  form: string;
  /** How many more forms they filled out. */
  moreForms?: number;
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
    form: "Kappa Omega Rho",
    moreForms: 1,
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
