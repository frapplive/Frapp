import { photoCountLabel } from "./photo-albums";

const several = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The Chapter tab's own words (#9142). Each place's name is the shell's. */
export const CHAPTER_TAB_WORDS = {
  /** A council's own. */
  council: "Council",
  members: (count: number) => several(count, "member", "members"),
  /** "26 members, 12 alumni". */
  directory: (members: number, alumni: number) =>
    [
      CHAPTER_TAB_WORDS.members(members),
      ...(alumni > 0 ? [`${alumni} alumni`] : []),
    ].join(", "),
  /** "Founders Day, 48 photos". */
  photos: (album: string, count: number) =>
    `${album}, ${photoCountLabel(count)}`,
  /** "12 prospects, 4 to follow up". */
  recruitment: (prospects: number, toFollowUp: number) =>
    [
      several(prospects, "prospect", "prospects"),
      ...(toFollowUp > 0 ? [`${toFollowUp} to follow up`] : []),
    ].join(", "),
  /** A council's Chapters: "15 at Westminster College". */
  chapters: (count: number, school: string | null) =>
    school
      ? `${count.toLocaleString()} at ${school}`
      : several(count, "chapter", "chapters"),
  /** A council's Recruitment, once someone has. */
  signedUp: (count: number) => `${count.toLocaleString()} signed up`,
  /** Under two notes, where more wait. */
  seeAll: (count: number) => `See all ${count}`,
} as const;
