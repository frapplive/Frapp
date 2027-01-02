import { countBoxes } from "@repo/redact/geometry";
import {
  ASSIGNMENT_TYPES,
  BACKWORK_KINDS_IN_ORDER,
  DOCUMENT_VARIANTS,
  MAX_BACKWORK_UPLOAD_LABEL,
  SEMESTERS,
  YEAR_MAX,
  backworkAsksCopy,
  backworkCourseCode,
  backworkTerm,
  type BackworkKind,
  type BackworkUnsureKey,
} from "@repo/validation";
import {
  UNSURE_FIELDS,
  type BackworkBatchState,
  type BackworkFile,
  type BackworkItem,
} from "./backwork-batch";
import { KIND_HEADINGS } from "./backwork-classes";
import { BACKWORK_COPY_LABELS, BACKWORK_YEAR_MIN } from "./backwork-fields";
import type { BackworkDraftFields } from "./use-backwork";

/**
 * How Backwork's Upload page reads, on web and the phone
 * (`spec/behavior/backwork.md` § Sorting an upload): what every file shares in
 * one place, the files that need a person first, and the rest by kind.
 */

const count = (n: number) => n.toLocaleString("en-US");
const files = (n: number) => `${count(n)} ${n === 1 ? "file" : "files"}`;

export const BACKWORK_UPLOAD_WORDS = {
  title: "Add to Backwork",
  back: "Backwork",
  files,
  addFiles: "Add files",
  addFolder: "Add a folder",
  addPhotos: "Add photos",
  dropHere: "Drop files or folders here",
  chooseFiles: "Choose files",
  forAll: "For all",
  forClass: (code: string) => `For ${code}`,
  forSelected: (n: number) => `For ${count(n)} selected`,
  clearSelected: "Clear selection",
  checkThese: "Check these",
  sorting: "Sorting",
  sort: "Sort with Frapp Intelligence",
  progress: (done: number, total: number) =>
    `${count(done)} of ${count(total)}`,
  select: (title: string) => `Select ${title}`,
  selectAll: (heading: string) => `Select all ${heading}`,
  showMore: (n: number) => `Show ${count(n)} more`,
  showFewer: "Show fewer",
  notAdded: (n: number) => `${files(n)} not added`,
  tryAgain: "Try again",
  remove: "Remove",
  check: (page: number | null) => (page ? `Check page ${page}` : "Check pages"),
  looksRight: "Looks right",
  covered: (names: number) =>
    names === 0
      ? "Names covered"
      : `${count(names)} ${names === 1 ? "name" : "names"} covered`,
  covering: "Covering names",
  cover: "Cover a name",
  uncover: "Uncover",
  uncovered: "Name uncovered",
  previousFile: "Previous file",
  nextFile: "Next file",
  next: "Next",
  place: (at: number, total: number) => `${count(at)} of ${count(total)}`,
  titleField: "Title",
  cantShow: "No preview of this file",
  setForAll: (says: string, n: number) => `${says} for all ${count(n)}`,
  setFor: (says: string, n: number) => `${says} for ${files(n)}`,
  changeLost: "Couldn't save that change",
  publish: (n: number) => (n === 0 ? "Publish" : `Publish ${count(n)}`),
  published: (n: number) => `${count(n)} published`,
  seeThem: "See them",
  cantPublish: "Couldn't publish",
  stillReading: "Still reading the files",
  nothingYet: "No files added",
  checkFirst: "Check these first",
  cantLoadDrafts: "Your files didn't load",
  turnedAway: {
    type: "This kind of file can't be added",
    size: `Over ${MAX_BACKWORK_UPLOAD_LABEL}`,
    unreadable: "It couldn't be read",
  },
  offPage: "A backwork file didn't upload",
  /** Asked before a chapter switch or sign-out drops what isn't uploaded. */
  dropTitle: "Drop files that aren't uploaded?",
  dropSwitch: "Switch chapters",
  dropSignOut: "Sign out",
  cantCheckRole: "Couldn't check whether you can upload backwork",
  noChapter: "Pick a chapter to upload backwork to it.",
  noRole: "Your role can't upload backwork. Ask an officer who manages roles.",
} as const;

/** What a file's pills set, a class and a term being one pick each. */
export type BackworkDetail = "class" | "professor" | "term" | "kind" | "copy";

/** What a run of files usually shares, set for all of them at once. */
export const BACKWORK_SHARED_DETAILS = ["class", "professor", "term"] as const;
export type BackworkSharedDetail = (typeof BACKWORK_SHARED_DETAILS)[number];

const UNSURE_KEY: Record<BackworkDetail, BackworkUnsureKey> = {
  class: "department_code",
  professor: "professor_name",
  term: "semester",
  kind: "assignment_type",
  copy: "document_variant",
};

export const BACKWORK_DETAIL_WORDS: Record<
  BackworkDetail,
  { label: string; add: string; search?: string }
> = {
  class: {
    label: "Class",
    add: "Add a class",
    search: "Find or add a class",
  },
  professor: {
    label: "Professor",
    add: "Add a professor",
    search: "Find or add a professor",
  },
  term: { label: "Term", add: "Add a term", search: "Find or add a term" },
  kind: { label: "Kind", add: "Add a kind" },
  copy: { label: "Copy", add: "Which copy?" },
};

/** What a file says of a detail, as its pill shows it. */
export function backworkDetail(
  fields: BackworkDraftFields,
  detail: BackworkDetail,
): string | null {
  switch (detail) {
    case "class":
      return backworkCourseCode(fields.department_code, fields.course_number);
    case "professor":
      return fields.professor_name ?? null;
    case "term":
      return backworkTerm({
        semester: fields.semester ?? null,
        year: fields.year ?? null,
      });
    case "kind":
      return fields.assignment_type ?? null;
    case "copy":
      return fields.document_variant ?? null;
  }
}

const same = (a: string | null, b: string | null) =>
  a?.toLowerCase() === b?.toLowerCase();

const TERM = new RegExp(`^(?:(${SEMESTERS.join("|")})\\b)?\\s*(\\d{4})?$`, "i");

/** A term as it is typed, or null for anything that isn't one. */
function termFields(typed: string): BackworkDraftFields | null {
  const [, semester, digits] = TERM.exec(typed.trim()) ?? [];
  const year = digits ? Number(digits) : null;
  if (!semester && !year) return null;
  if (year && (year < BACKWORK_YEAR_MIN || year > YEAR_MAX)) return null;
  return {
    semester: SEMESTERS.find((name) => same(name, semester ?? null)) ?? null,
    year,
  };
}

/** "CHEM 1010": its letters are the department, and the rest its number. */
function classFields(code: string): BackworkDraftFields {
  const [, department, number] = /^(\D*?)[\s-]*(\d.*)?$/.exec(code.trim())!;
  return {
    department_code: department?.toUpperCase() || null,
    course_number: number?.toUpperCase() || null,
    // The name that came with it was the other class's.
    course_name: null,
  };
}

/** The fields a pick of a detail sets. */
export function backworkDetailFields(
  detail: BackworkDetail,
  value: string,
): BackworkDraftFields {
  switch (detail) {
    case "class":
      return classFields(value);
    case "professor":
      return { professor_name: value };
    case "term":
      return termFields(value) ?? {};
    case "kind":
      return {
        assignment_type: ASSIGNMENT_TYPES.find((kind) => kind === value),
      };
    case "copy":
      return {
        document_variant: DOCUMENT_VARIANTS.find((copy) => copy === value),
      };
  }
}

/** Agreeing with a guess sets what it already says. */
export const backworkAgreed = (
  { fields }: Pick<BackworkItem, "fields">,
  detail: BackworkDetail,
): BackworkDraftFields =>
  Object.fromEntries(
    UNSURE_FIELDS[UNSURE_KEY[detail]].map((key) => [key, fields[key] ?? null]),
  );

export const isGuess = (
  { unsure }: Pick<BackworkItem, "unsure">,
  detail: BackworkDetail,
) => unsure.includes(UNSURE_KEY[detail]);

export type BackworkShared = {
  /** What most of them say, or null where none says. */
  value: string | null;
  /** Nobody has agreed with it yet. */
  guess: boolean;
  /** Every one of them says it. */
  all: boolean;
};

/** What a run of files says together of one detail. */
export function backworkShared(
  items: readonly BackworkItem[],
  detail: BackworkDetail,
): BackworkShared {
  const said = new Map<string, { value: string; n: number; guesses: number }>();
  for (const item of items) {
    const value = backworkDetail(item.fields, detail);
    if (!value) continue;
    const key = value.toLowerCase();
    const at = said.get(key) ?? { value, n: 0, guesses: 0 };
    at.n += 1;
    if (isGuess(item, detail)) at.guesses += 1;
    said.set(key, at);
  }
  const top = [...said.values()].sort((a, b) => b.n - a.n)[0];
  return top
    ? {
        value: top.value,
        guess: top.guesses * 2 > top.n,
        all: top.n === items.length,
      }
    : { value: null, guess: false, all: items.length > 0 };
}

/** Something on a file's row for a person to settle. */
type BackworkDoubt = { detail: BackworkDetail; value: string | null };

export type BackworkUploadRow<F extends BackworkFile = BackworkFile> = {
  item: BackworkItem<F>;
  title: string;
  doubts: readonly BackworkDoubt[];
  /** Its pages wait for a look. */
  page: boolean;
  /** What it says apart from the rest: its copy, and a term of its own. */
  notes: readonly string[];
  /** Names covered on it, or null while it has none. */
  covered: number | null;
};

type BackworkUploadSection<F extends BackworkFile = BackworkFile> = {
  key: string;
  heading: string;
  rows: BackworkUploadRow<F>[];
};

type BackworkUploadGroup<F extends BackworkFile = BackworkFile> = {
  key: string;
  /** Its class, where there is more than one. */
  code: string | null;
  items: readonly BackworkItem<F>[];
  sections: BackworkUploadSection<F>[];
};

export type BackworkUploadView<F extends BackworkFile = BackworkFile> = {
  /** How many files are on the page, without the ones that weren't added. */
  total: number;
  groups: BackworkUploadGroup<F>[];
  check: BackworkUploadRow<F>[];
  /** What Publish sends. */
  ready: readonly BackworkItem<F>[];
  /** Each file in the order it is listed, for Next and Previous. */
  order: readonly BackworkItem<F>[];
  notAdded: readonly {
    id: string;
    name: string;
    reason: string;
    retryable: boolean;
  }[];
};

const BY_TITLE = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

/** The shared details a file says something of its own about. */
export function backworkApart<F extends BackworkFile>(
  { groups }: Pick<BackworkUploadView<F>, "groups">,
  item: BackworkItem<F>,
): BackworkSharedDetail[] {
  const group = groups.find(({ items }) => items.includes(item));
  if (!group) return [];
  return BACKWORK_SHARED_DETAILS.filter((detail) => {
    const shared =
      (detail === "class" && group.code) ||
      backworkShared(group.items, detail).value;
    const own = backworkDetail(item.fields, detail);
    return own ? !same(own, shared) : detail === "class" && shared !== null;
  });
}

/** Each class the files name for sure, the one with most files first. */
function classesIn(items: readonly BackworkItem[]): string[] {
  const found = new Map<string, { code: string; n: number }>();
  for (const item of items) {
    const code = backworkDetail(item.fields, "class");
    if (!code || isGuess(item, "class")) continue;
    const at = found.get(code.toLowerCase()) ?? { code, n: 0 };
    at.n += 1;
    found.set(code.toLowerCase(), at);
  }
  return [...found.values()].sort((a, b) => b.n - a.n).map(({ code }) => code);
}

function rowOf<F extends BackworkFile>(
  item: BackworkItem<F>,
  shared: Record<"class" | "term" | "professor", string | null>,
): BackworkUploadRow<F> {
  const { fields } = item;
  // A guess still on its way is nothing to answer yet.
  const known = item.stage === "saving" || item.stage === "saved";
  const doubts: BackworkDoubt[] = [];
  const kind = backworkDetail(fields, "kind");
  const asksKind = !kind || isGuess(item, "kind");
  const copy = backworkDetail(fields, "copy");
  if (asksKind) doubts.push({ detail: "kind", value: kind });
  else if (backworkAsksCopy(kind) && (!copy || isGuess(item, "copy"))) {
    doubts.push({ detail: "copy", value: copy });
  }
  const course = backworkDetail(fields, "class");
  if (
    course
      ? isGuess(item, "class") && !same(course, shared.class)
      : shared.class
  ) {
    doubts.push({ detail: "class", value: course ?? shared.class });
  }
  for (const detail of ["term", "professor"] as const) {
    const value = backworkDetail(fields, detail);
    if (value && isGuess(item, detail) && !same(value, shared[detail])) {
      doubts.push({ detail, value });
    }
  }
  const term = backworkDetail(fields, "term");
  const names = countBoxes(item.boxes);
  return {
    item,
    title: fields.title || item.file.name,
    doubts: known ? doubts : [],
    page: known && item.look,
    notes: [
      copy && copy !== "Student Copy" && !isGuess(item, "copy")
        ? BACKWORK_COPY_LABELS[copy as keyof typeof BACKWORK_COPY_LABELS]
        : null,
      term && !isGuess(item, "term") && !same(term, shared.term) ? term : null,
    ].filter((note): note is string => !!note),
    covered: names > 0 ? names : item.covered ? 0 : null,
  };
}

export function backworkUploadView<F extends BackworkFile>({
  items,
  turnedAway,
}: Pick<BackworkBatchState<F>, "items" | "turnedAway">): BackworkUploadView<F> {
  const here = items.filter((item) => item.stage !== "failed");
  const classes = classesIn(here);
  const inClass = new Map<string, BackworkItem<F>[]>(
    (classes.length > 1 ? classes : [""]).map((code) => [code, []]),
  );
  const [first] = inClass.keys();
  for (const item of here) {
    const said = backworkDetail(item.fields, "class");
    const code = classes.find((one) => same(one, said));
    (inClass.get(code ?? first!) ?? inClass.get(first!)!).push(item);
  }

  const check: BackworkUploadRow<F>[] = [];
  const ready: BackworkItem<F>[] = [];
  const groups = [...inClass].map(([code, inIt]): BackworkUploadGroup<F> => {
    const shared = {
      class: code || backworkShared(inIt, "class").value,
      term: backworkShared(inIt, "term").value,
      professor: backworkShared(inIt, "professor").value,
    };
    const byKind = new Map<BackworkKind | null, BackworkUploadRow<F>[]>();
    for (const item of inIt) {
      const row = rowOf(item, shared);
      if (row.doubts.length > 0 || row.page || item.refusal) {
        check.push(row);
        continue;
      }
      if (item.stage === "saved") ready.push(item);
      const kind = item.fields.assignment_type ?? null;
      byKind.set(kind, [...(byKind.get(kind) ?? []), row]);
    }
    return {
      key: code || "all",
      code: code || null,
      items: inIt,
      sections: [...BACKWORK_KINDS_IN_ORDER, null].flatMap((kind) => {
        const rows = byKind.get(kind);
        if (!rows) return [];
        rows.sort((a, b) => BY_TITLE.compare(a.title, b.title));
        return [
          {
            key: `${code}:${kind ?? "sorting"}`,
            heading: kind ? KIND_HEADINGS[kind] : BACKWORK_UPLOAD_WORDS.sorting,
            rows,
          },
        ];
      }),
    };
  });
  check.sort((a, b) => BY_TITLE.compare(a.title, b.title));
  return {
    total: here.length,
    groups,
    check,
    ready,
    order: [
      ...check,
      ...groups.flatMap(({ sections }) => sections.flatMap(({ rows }) => rows)),
    ].map(({ item }) => item),
    notAdded: [
      ...items.flatMap((item) =>
        item.stage === "failed"
          ? [
              {
                id: item.id,
                name: item.file.name,
                reason: item.reason ?? "",
                retryable: item.retryable,
              },
            ]
          : [],
      ),
      ...turnedAway.map((file) => ({ ...file, retryable: false })),
    ],
  };
}

/**
 * What picking a detail for a whole run of files changes: the ones that say
 * what the run says, and the ones that say nothing for sure. One someone set
 * apart stays as it is.
 */
export function forAll(
  detail: BackworkDetail,
  value: string,
  { value: was }: Pick<BackworkShared, "value">,
): (item: BackworkItem) => BackworkDraftFields | null {
  const fields = backworkDetailFields(detail, value);
  return (item) => {
    const says = backworkDetail(item.fields, detail);
    return !says || same(says, was) || isGuess(item, detail) ? fields : null;
  };
}

/** Why Publish can't be pressed, or null. */
export function backworkPublishUnmet(
  { total, ready }: Pick<BackworkUploadView, "total" | "ready">,
  reading: boolean,
): string | null {
  if (reading) return BACKWORK_UPLOAD_WORDS.stillReading;
  if (total === 0) return BACKWORK_UPLOAD_WORDS.nothingYet;
  return ready.length === 0 ? BACKWORK_UPLOAD_WORDS.checkFirst : null;
}

export type BackworkOption = { value: string; label: string };

const option = (value: string): BackworkOption => ({ value, label: value });

/** How many years back the list of terms goes; an older one can be typed. */
const TERM_YEARS = 6;
/** The month each can begin in: one that hasn't isn't offered yet. */
const TERM_BEGINS = { Spring: 0, Summer: 4, Fall: 7, Winter: 0 } as const;

/**
 * What a detail's list offers: what the chapter's library and these files
 * already say, and for a class, a professor or a term whatever is typed.
 */
export function backworkDetailOptions(
  detail: BackworkDetail,
  {
    items,
    known = [],
    now,
  }: {
    /** The files it would change. */
    items: readonly BackworkItem[];
    /** The library's classes or professors. */
    known?: readonly string[];
    now: Date;
  },
): {
  options: BackworkOption[];
  adds?: (typed: string) => BackworkOption | null;
} {
  if (detail === "kind") {
    return { options: BACKWORK_KINDS_IN_ORDER.map(option) };
  }
  if (detail === "copy") {
    return {
      options: DOCUMENT_VARIANTS.filter(
        (copy) =>
          copy !== "Student Copy" || items.every(({ coverable }) => coverable),
      ).map((copy) => ({ value: copy, label: BACKWORK_COPY_LABELS[copy] })),
    };
  }
  const here = items.flatMap(
    (item) => backworkDetail(item.fields, detail) ?? [],
  );
  const listed =
    detail === "term"
      ? Array.from({ length: TERM_YEARS + 1 }, (_, back) =>
          [...SEMESTERS]
            .reverse()
            .filter(
              (semester) => back > 0 || TERM_BEGINS[semester] <= now.getMonth(),
            )
            .map((semester) => `${semester} ${now.getFullYear() - back}`),
        ).flat()
      : known;
  const seen = new Map(
    [...here, ...listed].map((value) => [value.toLowerCase(), value]),
  );
  const values = [...seen.values()];
  if (detail !== "term") values.sort(BY_TITLE.compare);
  return {
    options: values.map(option),
    adds: (typed) => {
      const fields = backworkDetailFields(detail, typed);
      const value = backworkDetail(fields, detail);
      return value && !seen.has(value.toLowerCase())
        ? { value, label: `Add ${value}` }
        : null;
    },
  };
}
