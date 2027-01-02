import { ASSIGNMENT_TYPES, SEMESTERS, YEAR_MAX } from "@repo/validation";
import type { BackworkDraftFields } from "./use-backwork";

/**
 * What a file's folders and name say about it: "CHEM 1010/Fall 2025/exam 2
 * key.pdf". Worked out on the device, so a row has its details the moment it
 * is dropped. Frapp Intelligence, where it is on, answers a moment later from
 * the file itself and replaces these.
 */
export type BackworkNameGuess = Pick<
  BackworkDraftFields,
  | "title"
  | "department_code"
  | "course_number"
  | "semester"
  | "year"
  | "assignment_type"
  | "assignment_number"
  | "document_variant"
>;

type Kind = (typeof ASSIGNMENT_TYPES)[number];
type Semester = (typeof SEMESTERS)[number];

/** Each kind by the words a file name uses for it, the surest first. */
const KINDS: [RegExp, Kind][] = [
  [/\b(?:study guide|cheat ?sheet|review(?: sheet)?)\b/, "Study Guide"],
  [
    /\bfinal(?: exam)?\b(?! (?:project|paper|report|draft|version))/,
    "Final Exam",
  ],
  [/\b(?:mid ?terms?|mt)\b/, "Midterm"],
  [/\b(?:exams?|tests?|prelims?)\b/, "Exam"],
  [/\b(?:quiz(?:zes)?|qz)\b/, "Quiz"],
  [/\b(?:home ?work|hw|problem ?sets?|psets?|ps|assignments?)\b/, "Homework"],
  [/\blabs?\b/, "Lab"],
  [/\b(?:projects?|papers?|reports?)\b/, "Project"],
  [/\b(?:activity|activities|worksheets?|in ?class)\b/, "Activity"],
  [/\bnotes?\b/, "Notes"],
  [/\b(?:slides?|lectures?|lec|deck)\b/, "Slides"],
];

/** What a number after a kind's word may also be called by. */
const NUMBERED =
  /\b(?:exams?|tests?|prelims?|mid ?terms?|mt|quiz(?:zes)?|qz|home ?work|hw|problem ?sets?|psets?|ps|assignments?|labs?|projects?|activity|worksheets?|lectures?|lec|week|unit|chapter|ch)\s*#?\s*(\d{1,2})\b/;

const TERMS: [RegExp, Semester][] = [
  [/\b(?:fall|fa|f)\s*'?(20\d\d|\d\d)\b/, "Fall"],
  [/\b(?:spring|sp|s)\s*'?(20\d\d|\d\d)\b/, "Spring"],
  [/\b(?:summer|su)\s*'?(20\d\d|\d\d)\b/, "Summer"],
  [/\b(?:winter|wi|w)\s*'?(20\d\d|\d\d)\b/, "Winter"],
  [/\b(20\d\d)\s*fall\b/, "Fall"],
  [/\b(20\d\d)\s*spring\b/, "Spring"],
  [/\b(20\d\d)\s*summer\b/, "Summer"],
  [/\b(20\d\d)\s*winter\b/, "Winter"],
];

/** Letters in front of a number that aren't a department. */
const NOT_A_DEPARTMENT = new Set(
  "exam exams test tests quiz final mid term prelim hw ps pset lab week unit ch chap page pages lec notes slide slides fall sp spring su summer wi winter fa scan img image photo doc file copy ver rev draft part vol no may june july aug sept oct nov dec jan feb mar apr".split(
    " ",
  ),
);

const COURSE = /\b([a-z]{2,5})\s*-?\s*(\d{3,4}[a-z]{0,2})\b/g;

/** Words apart, as someone would type them: "itws4310_f26" is "itws4310 f26". */
function spaced(text: string): string {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[_.()[\]{}+,&-]+/g, " ")
    .replace(/([a-z]{2,})(\d)/g, "$1 $2")
    .replace(/(\d)([a-z]{3,})/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function term(text: string): { semester: Semester; year: number } | null {
  for (const [pattern, semester] of TERMS) {
    const found = pattern.exec(text)?.[1];
    if (!found) continue;
    const year = found.length === 2 ? 2000 + Number(found) : Number(found);
    if (year <= Math.min(YEAR_MAX, new Date().getFullYear() + 1)) {
      return { semester, year };
    }
  }
  return null;
}

function course(
  text: string,
): { department_code: string; course_number: string } | null {
  for (const [, letters, number] of text.matchAll(COURSE)) {
    if (NOT_A_DEPARTMENT.has(letters!)) continue;
    // "fall 2025" and "math 2025" look alike; a year after a word is a year.
    if (/^20[0-3]\d$/.test(number!) && letters!.length > 4) continue;
    return {
      department_code: letters!.toUpperCase(),
      course_number: number!.toUpperCase(),
    };
  }
  return null;
}

/** Looks in the name, then in the folder nearest it, and so on outward. */
function nearest<T>(
  steps: readonly string[],
  look: (text: string) => T | null,
): T | null {
  for (const step of [...steps].reverse()) {
    const found = look(step);
    if (found) return found;
  }
  return null;
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function guessFromPath(path: string): BackworkNameGuess {
  const parts = path.split("/").filter(Boolean);
  const file = (parts.at(-1) ?? "").replace(/\.[a-z0-9]{1,8}$/i, "");
  const steps = [...parts.slice(0, -1), file].map(spaced);
  const name = steps.at(-1)!;
  const kindIn = (text: string): Kind | null =>
    KINDS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  const kind = nearest(steps, kindIn);
  // A number is the file's own: a folder called "Week 2" numbers nothing in it.
  const number = Number(NUMBERED.exec(name)?.[1] ?? 0);
  const variant = /\b(?:key|solutions?|soln?s?|answers?)\b/.test(name)
    ? "Answer Key"
    : /\bblank\b/.test(name)
      ? "Blank Copy"
      : null;
  return {
    title: titleOf(file, name, kind, number),
    ...nearest(steps, course),
    ...nearest(steps, term),
    ...(kind ? { assignment_type: kind } : {}),
    ...(kind && number > 0 ? { assignment_number: number } : {}),
    ...(variant ? { document_variant: variant } : {}),
  };
}

/** The 2 of "Exam 2", or null for a title that numbers nothing. */
export const numberInTitle = (title: string | null): number | null =>
  guessFromPath((title ?? "").replaceAll("/", " ")).assignment_number ?? null;

/**
 * A name to show: "Lecture 7" or "Exam 2" where the file says it, else its own
 * name with its words apart.
 */
function titleOf(
  file: string,
  name: string,
  kind: Kind | null,
  number: number,
): string {
  if (kind && number > 0) {
    const lecture = /\b(?:lectures?|lec)\b/.test(name);
    const base = lecture ? "Lecture" : kind;
    const part = lecture && kind === "Notes" ? " notes" : "";
    return `${base} ${number}${part}`;
  }
  const words = file.replace(/[_\s]+/g, " ").trim();
  return sentence(words).slice(0, 255) || "Untitled";
}
