/**
 * Group kinds (#4076, #5778): what each automatic group follows, and which
 * kinds can open a channel. One copy for the API and both apps.
 */

/**
 * Every kind a `chapter_groups` row can hold: the groups Frapp keeps from
 * member details. Manual groups were removed (#6290, 20261130163446).
 */
export const CHAPTER_GROUP_KINDS = [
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
 * alumni search) label the same facts. A constant can't read the chapter, so
 * a pledge class is "Class" here: "Pledge class" is only some chapters' word
 * for it (#8818), and a screen that has the chapter says its own
 * (`useClassWords`).
 */
export const CHAPTER_GROUP_KIND_LABELS: Readonly<
  Record<ChapterGroupKind, string>
> = {
  pledge_class: "Class",
  class_year: "Class year",
  major: "Major",
};

/**
 * A kind's label, or "Class or major" for none (an API from before the kind
 * was sent) or one this build doesn't know.
 */
export function chapterGroupKindLabel(kind: string | null | undefined): string {
  return (
    CHAPTER_GROUP_KIND_LABELS[kind as ChapterGroupKind] ?? "Class or major"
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
  /** The two lists on the new-look Settings class page, under the classes. */
  classYearsHeading: "Class years",
  majorsHeading: "Majors",
  /** Under both lists: what a switch there does. */
  footnote:
    "Switched on, anyone can @mention it. Off, only members who manage channels or roles can.",
  /** A switch's spoken name, beside the row's name. */
  switchLabel: (name: string) => `Anyone can @mention ${name}`,
  saveFailed: "Couldn't change who can @mention it",
} as const;

/**
 * Whether a group of this kind can open a channel that lists it, or be what
 * a task is "From". A class year or a major can't: members set their own,
 * so a list naming one would let anyone in by changing theirs. Both are for
 * `@`-mentions and task audiences only. `can_read_chat_channel`
 * (`20261130163446_remove_manual_group_schema.sql`) holds the same rule.
 * A kind this build doesn't know opens nothing.
 */
export function groupKindOpensChannels(kind: string): boolean {
  return kind === "pledge_class";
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
