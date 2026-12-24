import {
  formatDay,
  formatMessageTime,
  formatChangedDay,
  formatWeekdayDay,
  dayDelta,
  localIsoDate,
  parseBareDateLocalMidnight,
} from "@repo/formatting";
import type { components } from "@repo/api-sdk";
import { preferredFirstName, RECRUITMENT_TERM_MAX } from "@repo/validation";
import { anyFilterRow, type FilterRow } from "./filter-rows";
import { matchesWordStarts } from "./fuzzy-match";

/**
 * A council's Recruitment (#8788, `spec/behavior/ifc-recruitment.md`
 * § The council master list): everyone on its list, the form each filled
 * out and the chapters they picked, for web's page
 * (`apps/web/frapp/council/recruitment-page.tsx`) and the phone's screens
 * (`apps/mobile/frapp/council/recruitment-screen.tsx`), so the two count,
 * sort, filter and word it the same way.
 */

export type CouncilMasterList = components["schemas"]["MasterListDto"];
export type CouncilSeason = components["schemas"]["RecruitmentSeasonDto"];
export type CouncilCandidate = components["schemas"]["CouncilCandidateDto"];
export type CouncilCandidateForm =
  components["schemas"]["CouncilCandidateFormDto"];
export type CouncilChapterCounts =
  components["schemas"]["CouncilChapterCountsDto"];
export type CouncilDuplicatePair = components["schemas"]["DuplicatePairDto"];

export const COUNCIL_RECRUITMENT_WORDS = {
  title: "Recruitment",
  views: "Recruitment views",
  candidates: "Candidates",
  chapters: "Chapters",
  search: "Search",
  loading: "Loading candidates",
  cantLoad: "Recruitment didn't load",
  noAccess: "Your role can't open Recruitment",
  off: "This council doesn't run recruitment",
  // The list
  name: "Name",
  legalName: "Legal name",
  classYear: "Class",
  form: "Form",
  picked: "Chapters picked",
  signedUp: "Signed up",
  joined: "Joined",
  noneYet: "Nobody has signed up yet",
  noneSignedUp: "Nobody signed up",
  noChapters: "No chapters yet",
  noMatch: "Nobody matches",
  noChapterMatch: "No chapter matches",
  gone: "They're no longer on the list",
  chapterGone: "Chapter not found",
  council: "Council",
  councilForm: "Council's form",
  chapterForm: (chapter: string) => `${chapter}'s form`,
  formerChapter: "Former chapter",
  noForm: "No form",
  // One candidate
  forms: "Forms",
  email: "Email",
  phone: "Phone",
  show: "Show",
  showPhone: (name: string) => `Show ${name}'s phone number`,
  noPhone: "Not given",
  phoneFailed: "Couldn't show the number.",
  notYet: "Not yet",
  noneGiven: "Not given",
  nonePicked: "None",
  // One chapter
  chapter: "Chapter",
  interested: "Interested",
  nobodyPicked: "Nobody has picked them yet",
  joinedCount: (count: number) => `${count} joined`,
  invited: "Invited",
  more: (count: number) => `${count} more`,
  copyEmail: "Copy email",
  copyFailed: "Couldn't copy it. Select the address to copy it by hand.",
  bidsOut: "Bids out",
  // Filters
  anyForm: "Any form",
  anyChapter: "Any chapter",
  anyClass: "Any class",
  anyone: "Anyone",
  notJoined: "Not joined",
  // The season
  season: "season",
  seasons: "Seasons",
  newSeason: "New season",
  editSeason: "Edit dates",
  noSeason: "No season yet",
  seasonName: "Name",
  seasonNamePlaceholder: "Spring 2027",
  opens: "Sign-ups open",
  bidsFrom: "Bids from",
  bidsUntil: "Bids until",
  closes: "Season ends",
  addDate: "Add a date",
  create: "Create season",
  save: "Save",
  seasonFailed: "Couldn't save the season.",
  needName: "Name the season",
  needDates: "Pick the first and last day",
  // Duplicates
  compare: "Compare",
  samePerson: "Same person?",
  differentPeople: "Different people",
  merge: "Merge",
  merged: "Merged",
  mergeLine: "Merging can't be undone",
  mergeFailed: "Couldn't merge them.",
  cantCheck: "Couldn't check for double sign-ups",
  retry: "Try again",
  differentFailed: "Couldn't save that.",
  // Download
  download: "Download list",
  exportFile: "Recruitment",
} as const;

export type CouncilRecruitmentView = "candidates" | "chapters";

export const COUNCIL_RECRUITMENT_VIEWS = [
  { value: "candidates", label: COUNCIL_RECRUITMENT_WORDS.candidates },
  { value: "chapters", label: COUNCIL_RECRUITMENT_WORDS.chapters },
] as const satisfies readonly {
  value: CouncilRecruitmentView;
  label: string;
}[];

/** Preferred first name and last name, as every list writes them. */
export function councilCandidateName(
  person: Pick<CouncilCandidate, "first_name" | "last_name" | "preferred_name">,
): string {
  return `${preferredFirstName(person)} ${person.last_name}`;
}

/** Their name as it is on a roster, when they go by another; else `null`. */
export function councilLegalName(
  person: Pick<CouncilCandidate, "first_name" | "last_name" | "preferred_name">,
): string | null {
  const legal = `${person.first_name} ${person.last_name}`;
  return legal === councilCandidateName(person) ? null : legal;
}

/** The member chapters by id, for the marks and names a candidate's ids need. */
export function councilChaptersById(
  list: Pick<CouncilMasterList, "chapters">,
): ReadonlyMap<string, CouncilChapterCounts> {
  return new Map(list.chapters.map((chapter) => [chapter.chapter_id, chapter]));
}

type ChaptersById = ReadonlyMap<string, Pick<CouncilChapterCounts, "name">>;

/** "Council" or the chapter's name: the Form column. */
export function councilFormShort(
  form: Pick<CouncilCandidateForm, "chapter_id">,
  chapters: ChaptersById,
): string {
  if (form.chapter_id === null) return COUNCIL_RECRUITMENT_WORDS.council;
  return (
    chapters.get(form.chapter_id)?.name ??
    COUNCIL_RECRUITMENT_WORDS.formerChapter
  );
}

/** "Council's form" or "Lambda Mu's form". */
export function councilFormName(
  form: Pick<CouncilCandidateForm, "chapter_id">,
  chapters: ChaptersById,
): string {
  return form.chapter_id === null
    ? COUNCIL_RECRUITMENT_WORDS.councilForm
    : COUNCIL_RECRUITMENT_WORDS.chapterForm(councilFormShort(form, chapters));
}

/** "Council's form +1", a phone row's second line. */
export function councilFormsLine(
  candidate: Pick<CouncilCandidate, "forms">,
  chapters: ChaptersById,
): string {
  const [first, ...rest] = candidate.forms;
  if (!first) return COUNCIL_RECRUITMENT_WORDS.noForm;
  const name = councilFormName(first, chapters);
  return rest.length > 0 ? `${name} +${rest.length}` : name;
}

/** "Quad table · 2:39 PM": the code it came from, and when. */
export function councilFormWhen(
  form: Pick<CouncilCandidateForm, "label" | "filled_at">,
  now: Date = new Date(),
): string {
  const when = formatMessageTime(form.filled_at, now);
  const today = dayDelta(now, new Date(form.filled_at)) >= 0;
  const said = today ? `Today at ${when}` : when;
  const label = councilCodeName(form.label);
  return label ? `${label} · ${said}` : said;
}

/** A code's stored label, "quad-table", as words: "Quad table". */
export function councilCodeName(label: string | null): string | null {
  const words = label?.replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

/** The day they signed up, as the list's last column. */
export function councilSignedUpDay(
  candidate: Pick<CouncilCandidate, "registered_at">,
  now: Date = new Date(),
): string {
  return formatChangedDay(candidate.registered_at, now) ?? "";
}

/** "Signed up today", under the name on their own page. */
export function councilSignedUpLine(
  candidate: Pick<CouncilCandidate, "registered_at">,
  now: Date = new Date(),
): string {
  const day = councilSignedUpDay(candidate, now);
  return `Signed up ${
    day === "Today" || day === "Yesterday" ? day.toLowerCase() : day
  }`;
}

// The season ------------------------------------------------------------------

export function councilSeasonEnded(
  season: Pick<CouncilSeason, "closes_at">,
  now: Date = new Date(),
): boolean {
  return Date.parse(season.closes_at) <= now.getTime();
}

/** Whether sign-ups can come in on it now. */
export function councilSeasonOpen(
  season: Pick<CouncilSeason, "opens_at" | "closes_at">,
  now: Date = new Date(),
): boolean {
  return (
    Date.parse(season.opens_at) <= now.getTime() &&
    !councilSeasonEnded(season, now)
  );
}

/**
 * Where the season stands: "Bids until Friday, February 12". The next date
 * that matters: when sign-ups open, then the bid window's, else the season's
 * own end.
 */
export function councilSeasonStanding(
  season: CouncilSeason,
  now: Date = new Date(),
): string {
  const day = (at: string) => formatWeekdayDay(at, now) ?? "";
  const at = (value: string | null) => (value ? Date.parse(value) : null);
  const bidsFrom = at(season.bid_window_opens_at);
  const bidsUntil = at(season.bid_window_closes_at);
  const time = now.getTime();
  if (councilSeasonEnded(season, now)) return `Ended ${day(season.closes_at)}`;
  if (Date.parse(season.opens_at) > time)
    return `Opens ${day(season.opens_at)}`;
  if (bidsFrom !== null && bidsFrom > time) {
    return `Bids from ${day(season.bid_window_opens_at!)}`;
  }
  if (bidsUntil !== null && bidsUntil > time) {
    return `Bids until ${day(season.bid_window_closes_at!)}`;
  }
  return `Ends ${day(season.closes_at)}`;
}

/** What the form edits: a name, and days on this device's calendar. */
export type CouncilSeasonDraft = {
  term: string;
  opens: string | null;
  bidsFrom: string | null;
  bidsUntil: string | null;
  closes: string | null;
};

export const EMPTY_SEASON_DRAFT: CouncilSeasonDraft = {
  term: "",
  opens: null,
  bidsFrom: null,
  bidsUntil: null,
  closes: null,
};

export function councilSeasonDraft(season: CouncilSeason): CouncilSeasonDraft {
  const day = (at: string | null) => (at ? localIsoDate(new Date(at)) : null);
  return {
    term: season.term,
    opens: day(season.opens_at),
    bidsFrom: day(season.bid_window_opens_at),
    bidsUntil: day(season.bid_window_closes_at),
    closes: day(season.closes_at),
  };
}

/** What still keeps the season from being saved, or `null`. */
export function councilSeasonProblem(draft: CouncilSeasonDraft): string | null {
  const WORDS = COUNCIL_RECRUITMENT_WORDS;
  if (!draft.term.trim()) return WORDS.needName;
  const { opens, closes, bidsFrom, bidsUntil } = draft;
  if (!opens || !closes) return WORDS.needDates;
  if (closes < opens) return "The season ends before sign-ups open";
  if ((bidsFrom === null) !== (bidsUntil === null)) {
    return "Pick the first and last day of bids";
  }
  if (bidsFrom && bidsUntil) {
    if (bidsUntil < bidsFrom) return "Bids end before they start";
    if (bidsFrom < opens || bidsUntil > closes) {
      return "Bids fall outside the season";
    }
  }
  return null;
}

/** The first moment of a day, and its last, on this device. */
function dayStart(day: string): string {
  return parseBareDateLocalMidnight(day)!.toISOString();
}
function dayEnd(day: string): string {
  const at = parseBareDateLocalMidnight(day)!;
  at.setDate(at.getDate() + 1);
  return new Date(at.getTime() - 1000).toISOString();
}

/** The draft as the API takes it: each day whole, the last one included. */
export function councilSeasonBody(draft: CouncilSeasonDraft) {
  return {
    term: draft.term.trim().slice(0, RECRUITMENT_TERM_MAX),
    opens_at: dayStart(draft.opens!),
    closes_at: dayEnd(draft.closes!),
    bid_window_opens_at: draft.bidsFrom ? dayStart(draft.bidsFrom) : null,
    bid_window_closes_at: draft.bidsUntil ? dayEnd(draft.bidsUntil) : null,
  };
}

/**
 * Only the dates that were changed. A day is read and saved on this device's
 * calendar, so sending back an untouched one from another time zone would
 * move it.
 */
export function councilSeasonChanges(
  draft: CouncilSeasonDraft,
  start: CouncilSeasonDraft,
): Partial<Omit<ReturnType<typeof councilSeasonBody>, "term">> {
  const body = councilSeasonBody(draft);
  return {
    ...(draft.opens !== start.opens ? { opens_at: body.opens_at } : {}),
    ...(draft.closes !== start.closes ? { closes_at: body.closes_at } : {}),
    ...(draft.bidsFrom !== start.bidsFrom
      ? { bid_window_opens_at: body.bid_window_opens_at }
      : {}),
    ...(draft.bidsUntil !== start.bidsUntil
      ? { bid_window_closes_at: body.bid_window_closes_at }
      : {}),
  };
}

// Counts ----------------------------------------------------------------------

export type CouncilStat = { key: string; value: number; label: string };

/** The page's four numbers. A finished season says its bids, not its week. */
export function councilStats(
  list: Pick<CouncilMasterList, "candidates" | "chapters" | "season">,
  now: Date = new Date(),
): CouncilStat[] {
  const { candidates, chapters, season } = list;
  const sum = (pick: (chapter: CouncilChapterCounts) => number) =>
    chapters.reduce((total, chapter) => total + pick(chapter), 0);
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const ended = season !== null && councilSeasonEnded(season, now);
  return [
    { key: "signed-up", value: candidates.length, label: "signed up" },
    ...(ended
      ? [{ key: "bids", value: sum((c) => c.bids), label: "bids" }]
      : [
          {
            key: "week",
            value: candidates.filter(
              (c) => Date.parse(c.registered_at) >= weekAgo,
            ).length,
            label: "this week",
          },
          { key: "bids-out", value: sum((c) => c.bids_out), label: "bids out" },
        ]),
    {
      key: "joined",
      value: candidates.filter((c) => c.joined_chapter_ids.length > 0).length,
      label: "joined",
    },
  ];
}

/** One chapter's three numbers, on its own page. */
export function councilChapterStats(
  chapter: CouncilChapterCounts,
  ended: boolean,
): CouncilStat[] {
  const interested = {
    key: "interested",
    value: chapter.interested,
    label: "interested",
  };
  if (chapter.invited) return [interested];
  return [
    interested,
    ended
      ? { key: "bids", value: chapter.bids, label: "bids" }
      : { key: "bids-out", value: chapter.bids_out, label: "bids out" },
    { key: "joined", value: chapter.joined, label: "joined" },
  ];
}

/**
 * "71 interested · 8 bids out", under a chapter's name on the phone. One that
 * is only invited has no bids to count.
 */
export function councilChapterLine(
  chapter: CouncilChapterCounts,
  ended: boolean,
): string {
  const interested = `${chapter.interested} interested`;
  if (chapter.invited) return interested;
  const bids = ended
    ? `${chapter.bids} ${chapter.bids === 1 ? "bid" : "bids"}`
    : `${chapter.bids_out} ${chapter.bids_out === 1 ? "bid" : "bids"} out`;
  return `${interested} · ${bids}`;
}

// Search, filters and sort ------------------------------------------------------

/** What is picked: `null` for any. */
export type CouncilRecruitmentPicks = {
  /** A chapter's id, or {@link COUNCIL_OWN_FORM}. */
  form: string | null;
  chapter: string | null;
  classYear: string | null;
  joined: "yes" | "no" | null;
};

export const COUNCIL_NO_FILTERS: CouncilRecruitmentPicks = {
  form: null,
  chapter: null,
  classYear: null,
  joined: null,
};

/** The Form row's council's own form; no chapter's id can be it. */
export const COUNCIL_OWN_FORM = "\u0000council";

export function councilRecruitmentFilter(
  candidates: readonly CouncilCandidate[],
  picks: CouncilRecruitmentPicks,
  query = "",
): CouncilCandidate[] {
  const typed = query.trim();
  return candidates.filter((c) => {
    if (
      picks.form !== null &&
      !c.forms.some((f) => (f.chapter_id ?? COUNCIL_OWN_FORM) === picks.form)
    ) {
      return false;
    }
    if (picks.chapter !== null && !c.chapter_ids.includes(picks.chapter)) {
      return false;
    }
    if (picks.classYear !== null && `${c.class_year}` !== picks.classYear) {
      return false;
    }
    if (
      picks.joined !== null &&
      c.joined_chapter_ids.length > 0 !== (picks.joined === "yes")
    ) {
      return false;
    }
    return (
      !typed ||
      // Both first names: a roster may have either.
      matchesWordStarts(
        [councilCandidateName(c), councilLegalName(c)].join(" "),
        typed,
      ) ||
      c.school_email.toLowerCase().startsWith(typed.toLowerCase())
    );
  });
}

/** The picks this list can still honour: a chapter that left drops out. */
export function councilLivePicks(
  picks: CouncilRecruitmentPicks,
  list: Pick<CouncilMasterList, "chapters" | "candidates">,
): CouncilRecruitmentPicks {
  const rows = councilRecruitmentFilterRows({
    picks: COUNCIL_NO_FILTERS,
    onChange: () => undefined,
    list,
  });
  const offered = (key: string, value: string | null) =>
    value === null ||
    rows.some(
      (row) => row.key === key && row.options.some((o) => o.value === value),
    );
  return {
    form: offered("form", picks.form) ? picks.form : null,
    chapter: offered("chapter", picks.chapter) ? picks.chapter : null,
    classYear: offered("class", picks.classYear) ? picks.classYear : null,
    joined: picks.joined,
  };
}

export function councilFilterCount(picks: CouncilRecruitmentPicks): number {
  return Object.values(picks).filter((value) => value !== null).length;
}

/** The Filter button's rows: Form, Chapter, Class, Joined. */
export function councilRecruitmentFilterRows({
  picks,
  onChange,
  list,
}: {
  picks: CouncilRecruitmentPicks;
  /** One row's change, merged into the latest picks (Clear all sets each). */
  onChange: (patch: Partial<CouncilRecruitmentPicks>) => void;
  list: Pick<CouncilMasterList, "chapters" | "candidates">;
}): FilterRow[] {
  const WORDS = COUNCIL_RECRUITMENT_WORDS;
  const used = new Set(
    list.candidates.flatMap((c) =>
      c.forms.map((f) => f.chapter_id ?? COUNCIL_OWN_FORM),
    ),
  );
  const years = [
    ...new Set(
      list.candidates.flatMap((c) => (c.class_year ? [c.class_year] : [])),
    ),
  ].sort((a, b) => a - b);
  const chapters = list.chapters.map((c) => ({
    value: c.chapter_id,
    label: c.name,
  }));
  return [
    anyFilterRow({
      key: "form",
      label: WORDS.form,
      anyLabel: WORDS.anyForm,
      options: [
        ...(used.has(COUNCIL_OWN_FORM)
          ? [{ value: COUNCIL_OWN_FORM, label: WORDS.councilForm }]
          : []),
        ...chapters
          .filter((c) => used.has(c.value))
          .map((c) => ({
            value: c.value,
            label: WORDS.chapterForm(c.label),
          })),
      ],
      value: picks.form,
      onChange: (form) => onChange({ form }),
    }),
    anyFilterRow({
      key: "chapter",
      label: WORDS.chapter,
      anyLabel: WORDS.anyChapter,
      options: chapters,
      value: picks.chapter,
      onChange: (chapter) => onChange({ chapter }),
    }),
    anyFilterRow({
      key: "class",
      label: WORDS.classYear,
      anyLabel: WORDS.anyClass,
      options: years.map((year) => ({ value: `${year}`, label: `${year}` })),
      value: picks.classYear,
      onChange: (classYear) => onChange({ classYear }),
    }),
    anyFilterRow({
      key: "joined",
      label: WORDS.joined,
      anyLabel: WORDS.anyone,
      options: [
        { value: "yes", label: WORDS.joined },
        { value: "no", label: WORDS.notJoined },
      ],
      value: picks.joined,
      onChange: (joined) =>
        onChange({ joined: joined as CouncilRecruitmentPicks["joined"] }),
    }),
  ].filter((row) => row.options.length > 1);
}

export type CouncilSortKey = "name" | "class" | "form" | "picked" | "signed_up";
export type CouncilSort = { key: CouncilSortKey; dir: "asc" | "desc" };

/** Newest sign-up first, as the list opens. */
export const COUNCIL_DEFAULT_SORT: CouncilSort = {
  key: "signed_up",
  dir: "desc",
};

export function councilNextSort(
  current: CouncilSort,
  key: CouncilSortKey,
): CouncilSort {
  if (current.key === key) {
    return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  }
  return { key, dir: key === "picked" || key === "signed_up" ? "desc" : "asc" };
}

export function councilSorted(
  candidates: readonly CouncilCandidate[],
  sort: CouncilSort,
  chapters: ChaptersById,
): CouncilCandidate[] {
  const byName = (a: CouncilCandidate, b: CouncilCandidate) =>
    councilCandidateName(a).localeCompare(councilCandidateName(b));
  const form = (c: CouncilCandidate) =>
    c.forms[0] ? councilFormShort(c.forms[0], chapters) : "\uffff";
  const compare = (a: CouncilCandidate, b: CouncilCandidate): number => {
    switch (sort.key) {
      case "name":
        return byName(a, b);
      case "class":
        return (a.class_year ?? Infinity) === (b.class_year ?? Infinity)
          ? 0
          : (a.class_year ?? Infinity) - (b.class_year ?? Infinity);
      case "form":
        return form(a).localeCompare(form(b));
      case "picked":
        return a.chapter_ids.length - b.chapter_ids.length;
      case "signed_up":
        return a.registered_at.localeCompare(b.registered_at);
    }
  };
  const turn = sort.dir === "asc" ? 1 : -1;
  return [...candidates].sort((a, b) => turn * compare(a, b) || byName(a, b));
}

/**
 * One chapter's candidates in the list's own order; once the season has
 * ended, the ones who joined it come first.
 */
export function councilPicked(
  candidates: readonly CouncilCandidate[],
  chapterId: string,
  ended: boolean,
): CouncilCandidate[] {
  const picked = candidates.filter((c) => c.chapter_ids.includes(chapterId));
  if (!ended) return picked;
  const joined = (c: CouncilCandidate) =>
    c.joined_chapter_ids.includes(chapterId) ? 0 : 1;
  return picked.sort((a, b) => joined(a) - joined(b));
}

/**
 * The chapters narrowed by what is typed: the most picked first, or once the
 * season has ended, the biggest new class first.
 */
export function councilChapterRows(
  chapters: readonly CouncilChapterCounts[],
  query = "",
  ended = false,
): CouncilChapterCounts[] {
  const typed = query.trim();
  return chapters
    .filter((c) => !typed || matchesWordStarts(c.name, typed))
    .sort(
      (a, b) =>
        (ended ? b.joined - a.joined : b.interested - a.interested) ||
        a.name.localeCompare(b.name),
    );
}

// Two records of one person -----------------------------------------------------

/** "2 people may have signed up twice". */
export function councilDuplicatesLine(pairs: number): string {
  return `${pairs === 1 ? "1 person" : `${pairs} people`} may have signed up twice`;
}

/**
 * The pairs with both people on the season shown. The API pairs up everyone
 * the council ever had, and two records of different seasons aren't the same
 * person listed twice.
 */
export function councilPairsHere(
  pairs: readonly CouncilDuplicatePair[],
  list: Pick<CouncilMasterList, "candidates">,
): CouncilDuplicatePair[] {
  const here = new Set(list.candidates.map((c) => c.id));
  return pairs.filter((pair) => here.has(pair.a.id) && here.has(pair.b.id));
}

export type CouncilComparePerson = CouncilDuplicatePair["a"];

/**
 * The pair as Compare draws it. The one who signed up first stays: merging
 * drops the other's email, and its class where they differ. Forms, chapters
 * and who joined are kept from both.
 */
export function councilCompare(
  pair: CouncilDuplicatePair,
  list: Pick<CouncilMasterList, "candidates" | "chapters">,
  now: Date = new Date(),
) {
  const WORDS = COUNCIL_RECRUITMENT_WORDS;
  const chapters = councilChaptersById(list);
  const byId = new Map(list.candidates.map((c) => [c.id, c]));
  const at = (id: string) => byId.get(id)?.registered_at ?? "\uffff";
  const [stays, goes] =
    at(pair.b.id) < at(pair.a.id) ? [pair.b, pair.a] : [pair.a, pair.b];
  const both = [stays, goes] as const;
  const cells = (text: (person: CouncilComparePerson) => string | null) =>
    both.map((person) => ({ text: text(person), kept: true }));
  const names = (ids: readonly string[]) =>
    ids.map((id) => chapters.get(id)?.name ?? WORDS.formerChapter).join(", ") ||
    null;
  const rows = [
    {
      key: "email",
      label: WORDS.email,
      cells: both.map((person) => ({
        text: person.school_email,
        kept: person === stays,
      })),
    },
    {
      key: "class",
      label: WORDS.classYear,
      cells: both.map((person) => ({
        text: person.class_year ? `${person.class_year}` : null,
        kept:
          person === stays ||
          !stays.class_year ||
          person.class_year === stays.class_year,
      })),
    },
    {
      key: "forms",
      label: WORDS.forms,
      cells: cells(
        (p) =>
          byId
            .get(p.id)
            ?.forms.map((form) => councilFormName(form, chapters))
            .join(", ") || null,
      ),
    },
    {
      key: "picked",
      label: WORDS.chapters,
      cells: cells((p) => names(byId.get(p.id)?.chapter_ids ?? [])),
    },
    {
      key: "joined",
      label: WORDS.joined,
      cells: cells((p) => names(byId.get(p.id)?.joined_chapter_ids ?? [])),
    },
  ].filter((row) => row.cells.some((cell) => cell.text !== null));
  return {
    stays,
    goes,
    heads: both.map((person) => {
      const candidate = byId.get(person.id);
      return {
        name: councilCandidateName(person),
        line: candidate ? councilSignedUpLine(candidate, now) : "",
      };
    }),
    rows,
  };
}

// Download ------------------------------------------------------------------------

/**
 * One candidate's row in a spreadsheet, the council's own or its school's
 * (#8827). A fact left `undefined` has no column.
 */
export function candidateExportRow(
  person: {
    first_name: string;
    last_name: string;
    preferred_name: string | null;
    class_year: number | null;
    registered_at: string;
    email?: string;
    phone?: string;
    forms?: readonly string[];
    picked?: readonly string[];
    joined?: readonly string[];
  },
  now: Date,
): Record<string, string> {
  const WORDS = COUNCIL_RECRUITMENT_WORDS;
  const column = (label: string, said: string | undefined) =>
    said === undefined ? {} : { [label]: said };
  return {
    [WORDS.name]: councilCandidateName(person),
    [WORDS.legalName]: `${person.first_name} ${person.last_name}`,
    ...column(WORDS.email, person.email),
    ...column(WORDS.phone, person.phone),
    [WORDS.classYear]: person.class_year?.toString() ?? "",
    ...column(WORDS.forms, person.forms?.join("; ")),
    ...column(WORDS.picked, person.picked?.join("; ")),
    ...column(WORDS.joined, person.joined?.join("; ")),
    [WORDS.signedUp]: formatDay(person.registered_at, now) ?? "",
  };
}

/** The rows a spreadsheet gets: what the list shows, one row a person. */
export function councilExportRows(
  candidates: readonly CouncilCandidate[],
  chapters: ChaptersById,
  now: Date = new Date(),
): Record<string, string>[] {
  const names = (ids: readonly string[]) =>
    ids.map(
      (id) => chapters.get(id)?.name ?? COUNCIL_RECRUITMENT_WORDS.formerChapter,
    );
  return candidates.map((c) =>
    candidateExportRow(
      {
        first_name: c.first_name,
        last_name: c.last_name,
        preferred_name: c.preferred_name,
        class_year: c.class_year,
        registered_at: c.registered_at,
        email: c.school_email,
        forms: c.forms.map((form) => councilFormName(form, chapters)),
        picked: names(c.chapter_ids),
        joined: names(c.joined_chapter_ids),
      },
      now,
    ),
  );
}
