/*
 * The 26 people in the chapter that the pages show, in the attendance list's
 * order. They are made up, like every name on the site.
 */

type Member = {
  name: string;
  /** Their initials. */
  who: string;
  trousers?: string;
  excused?: boolean;
};

const MEMBERS = [
  { name: "Andre", who: "AB", excused: true },
  { name: "Ava", who: "AC" },
  { name: "Ben", who: "BP" },
  { name: "Cole", who: "CH", trousers: "#3d2b4d" },
  { name: "Devin", who: "DO" },
  { name: "Elena", who: "EM" },
  { name: "Felix", who: "FN" },
  { name: "Grace", who: "GM" },
  { name: "Hugo", who: "HG" },
  { name: "Jonah", who: "JP" },
  { name: "Jordan", who: "JE" },
  { name: "Kira", who: "KT" },
  { name: "Luke", who: "LA" },
  { name: "Maya", who: "MK" },
  { name: "Nora", who: "NL", trousers: "#2c3a55" },
  { name: "Owen", who: "OB" },
  { name: "Peter", who: "PL" },
  { name: "Priya", who: "PR" },
  { name: "Quinn", who: "QT" },
  { name: "Rosa", who: "RS" },
  { name: "Sam", who: "SW" },
  { name: "Tess", who: "TV", trousers: "#3d2b4d" },
  { name: "Will", who: "WC" },
  { name: "Xavier", who: "XC" },
  { name: "Yara", who: "YD" },
  { name: "Zoe", who: "ZR", excused: true },
] as const satisfies readonly Member[];

export type Name = (typeof MEMBERS)[number]["name"];
export type Initials = (typeof MEMBERS)[number]["who"];

export const CHAPTER: readonly Member[] = MEMBERS;

/** Somebody by their initials. You aren't in it. */
export const memberOf = (who: string) => CHAPTER.find((m) => m.who === who);
