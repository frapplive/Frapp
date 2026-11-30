/**
 * Group kinds (#4076, #5778): what each automatic group follows, and which
 * kinds can open a channel. One copy for the API and both apps.
 */

/**
 * Every kind a `chapter_groups` row can hold. `GET /v1/groups` never returns
 * `manual` (#6290); the kind stays until the schema step drops it (#6294).
 */
export const CHAPTER_GROUP_KINDS = [
  "manual",
  "pledge_class",
  "class_year",
  "major",
] as const;

export type ChapterGroupKind = (typeof CHAPTER_GROUP_KINDS)[number];

/**
 * What a member sees one of these called (Shawn, 2026-11-30, #6317): never
 * "Group", since manual groups are gone (#6290) and what is left is a pledge
 * class, a class year or a major, each named for what it is, as Greek-life
 * rosters (OmegaFi, GreekTrack) and campus directories (Handshake, LinkedIn's
 * alumni search) label the same facts. `manual` keeps a word only for an
 * older API's row.
 */
export const CHAPTER_GROUP_KIND_LABELS: Readonly<
  Record<ChapterGroupKind, string>
> = {
  manual: "Class or major",
  pledge_class: "Pledge class",
  class_year: "Class year",
  major: "Major",
};

/**
 * A kind's label, or "Class or major" for none (an API from before the kind
 * was sent) or one this build doesn't know.
 */
export function chapterGroupKindLabel(kind: string | null | undefined): string {
  return (
    CHAPTER_GROUP_KIND_LABELS[kind as ChapterGroupKind] ??
    CHAPTER_GROUP_KIND_LABELS.manual
  );
}

/**
 * The words for who may `@` a pledge class, class year or major (#6317),
 * the same switch a role and a tier carry ("Anyone can @mention this role",
 * Discord's "Allow anyone to @mention this role", Slack's user-group
 * mentions). Off, only a member who can manage channels or roles can ping
 * it. On by default.
 */
export const CLASS_MENTION_COPY = {
  /** The switch on one pledge class's settings page. */
  pledgeClass: "Anyone can @mention this class",
  /** The two lists on the pledge classes settings page, under the classes. */
  classYearsHeading: "Class years",
  majorsHeading: "Majors",
  /** Under both lists: what a switch there does. */
  footnote:
    "Switched on, anyone can @mention it. Off, only members who manage channels or roles can.",
  /** A switch's spoken name, beside the row's name. */
  switchLabel: (name: string) => `Anyone can @mention ${name}`,
  saveFailed: "Couldn't change who can @mention it",
  /** After `saveFailed`, when the error says nothing more useful. */
  retry: "Try again in a moment.",
} as const;

/**
 * Whether a group of this kind can open a channel that lists it, or be what
 * a task is "From". A class year or a major can't: members set their own,
 * so a list naming one would let anyone in by changing theirs. Both are for
 * `@`-mentions and task audiences only. A manual group opens nothing either:
 * manual groups are gone (#6290), and one an older API made after
 * `20261130024358_remove_manual_groups.sql` ran is never served.
 * `can_read_chat_channel` (`20261121173330_major_groups.sql`) still keeps out
 * only class years and majors, so it would admit such a manual group's
 * members; step 3 (#6294) makes it allow pledge classes only.
 * A kind this build doesn't know opens nothing.
 */
export function groupKindOpensChannels(kind: string): boolean {
  return kind === "pledge_class";
}

/**
 * The form majors match on, as `chapter_major_key` folds it in the
 * database: trimmed, each run of whitespace one space, lower case. `""` for
 * no major. "mechE" and " MechE " are the same major; "MechE" and
 * "Mechanical Engineering" are not.
 */
export function majorGroupKey(major: string | null | undefined): string {
  return (major ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * The chapter's majors to suggest under the profile's Major field (#5778),
 * so a member picks an existing one rather than make a near twin: those
 * containing what is typed (any case), ones starting with it first, then
 * alphabetical. Nothing once the field already holds one of them exactly,
 * and at most `limit`.
 */
export function majorSuggestions(
  majors: readonly string[],
  typed: string,
  limit = 6,
): string[] {
  const query = majorGroupKey(typed);
  const seen = new Set<string>();
  const unique = majors.filter((major) => {
    const key = majorGroupKey(major);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (query && seen.has(query)) return [];
  return unique
    .filter((major) => majorGroupKey(major).includes(query))
    .sort((a, b) => {
      const aStarts = majorGroupKey(a).startsWith(query) ? 0 : 1;
      const bStarts = majorGroupKey(b).startsWith(query) ? 0 : 1;
      return aStarts - bStarts || a.localeCompare(b);
    })
    .slice(0, limit);
}

/**
 * The standings a class-year group also goes by (#5786), most senior first.
 * `@Seniors` reaches the same members as the class year it stands for.
 */
export const CLASS_STANDINGS = [
  "Seniors",
  "Juniors",
  "Sophomores",
  "Freshmen",
] as const;

export type ClassStanding = (typeof CLASS_STANDINGS)[number];

/**
 * The month (0-based, UTC) the academic year turns over and every class
 * moves up a standing (#5786): June 1, after spring graduations. A fixed
 * date rather than the chapter's semester rollover, which an officer runs by
 * hand twice a year and can't say which of the two ends the year.
 */
export const ACADEMIC_YEAR_ROLLOVER_MONTH = 5;

/**
 * The graduation year of this academic year's seniors: the calendar year
 * the academic year ends in. 2027 from June 1, 2026 through May 31, 2027.
 */
export function seniorClassYear(now: Date = new Date()): number {
  const year = now.getUTCFullYear();
  return now.getUTCMonth() >= ACADEMIC_YEAR_ROLLOVER_MONTH ? year + 1 : year;
}

/**
 * The standing a graduation year has now (#5786), or `null` for a year more
 * than three out (not in college yet) or already past (alumni, or a
 * fifth-year who hasn't moved their graduation year on). Those keep only
 * their "Class of" group.
 */
export function classStanding(
  classYear: number | null | undefined,
  now: Date = new Date(),
): ClassStanding | null {
  if (classYear == null || !Number.isInteger(classYear)) return null;
  return CLASS_STANDINGS[classYear - seniorClassYear(now)] ?? null;
}

/**
 * A graduation year as a member's profile shows it (#6290): "Class of 2029",
 * led by its standing while it has one, "Sophomores · Class of 2029"
 * (in 2026-27).
 */
export function classYearLabel(
  classYear: number,
  now: Date = new Date(),
): string {
  const standing = classStanding(classYear, now);
  const name = `Class of ${classYear}`;
  return standing ? `${standing} · ${name}` : name;
}
