import { needsName } from "./onboarding-you";
import { tidyNamePart } from "./real-name";

/**
 * A member's nickname in one chapter (#8231; Paul's picks 2026-12-17), like
 * a server nickname: the real first and last name stays on the account and
 * is locked after setup (#8209), and the nickname is the member's own to set
 * or clear. Chat, mentions, pushes and the member card show it; the
 * Directory, attendance, minutes and records keep the real name. Officers
 * can turn nicknames off for their chapter, which hides every one without
 * clearing it. Both apps and the API read this rule.
 */

/** The longest nickname, in characters; the database holds it too. */
export const NICKNAME_MAX_LENGTH = 32;

/** Anything that reads as a link: a scheme, `www.`, or a dotted host. */
const LINK_PATTERN =
  /(?:[a-z][a-z0-9+.-]*:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|app|dev|me|gg|ly|us|edu|xyz|live)\b)/i;

export type NicknameProblem = "too-long" | "link" | "line-break";

/** A nickname as it is saved: trimmed, each run of spaces made one. */
export function tidyNickname(value: string | null | undefined): string {
  return tidyNamePart(value);
}

/**
 * What's wrong with a nickname as typed, or null when it may be saved. An
 * empty one is fine: saving it clears the nickname.
 */
export function nicknameProblem(
  value: string | null | undefined,
): NicknameProblem | null {
  if (/[\r\n]/.test(value ?? "")) return "line-break";
  const tidy = tidyNickname(value);
  if ([...tidy].length > NICKNAME_MAX_LENGTH) return "too-long";
  if (LINK_PATTERN.test(tidy)) return "link";
  return null;
}

export const NICKNAME_COPY = {
  label: "Nickname",
  /** The officer's switch on the Members settings page. */
  switchLabel: "Members can pick nicknames",
  tooLong: `${NICKNAME_MAX_LENGTH} characters at most`,
  link: "No links",
  lineBreak: "One line",
  /** The API's 400 for a nickname the rule refuses. */
  refusal: `A nickname is one line of at most ${NICKNAME_MAX_LENGTH} characters, with no links.`,
  /** The API's 400 for another member's real name (no impersonating). */
  taken: "That's another member's name.",
  /** The API's 403 while the chapter has them off. */
  off: "Your chapter has nicknames turned off.",
  saved: "Nickname saved",
  saveFailed: "Couldn't save your nickname",
  /** Your room's offer to keep an old name a member chose. */
  keepOld: (name: string) => `Keep “${name}” as your nickname`,
  /** Your room, when keeping it failed; the name itself is saved. */
  keepFailed: "Couldn't save your nickname. You can add it on Profile.",
} as const;

/** The line under the nickname box for a problem, or null. */
export function nicknameLine(problem: NicknameProblem | null): string | null {
  if (problem === "too-long") return NICKNAME_COPY.tooLong;
  if (problem === "link") return NICKNAME_COPY.link;
  if (problem === "line-break") return NICKNAME_COPY.lineBreak;
  return null;
}

/**
 * The name chat, mentions, pushes and the member card show: the nickname
 * when there is one, else the real name. The API leaves the nickname out
 * where the chapter has them off, so callers needn't check.
 */
export function shownName(
  realName: string,
  nickname: string | null | undefined,
): string {
  const tidy = tidyNickname(nickname);
  return tidy || realName;
}

/**
 * Whether two names read as the same name: case, spacing and punctuation
 * aside ("chris lee", "Chris-Lee"). A nickname may not be another member's
 * real name in the chapter (#8231), since chat shows it with no real name
 * under it.
 */
export function sameName(a: string, b: string): boolean {
  const plain = (value: string) =>
    value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const left = plain(a);
  return left.length > 0 && left === plain(b);
}

/**
 * The old display name a member chose, offered as their nickname when they
 * confirm a different real name (Paul's pick 2026-12-17): a member who went
 * by "Big Mike" or "jreyes2027" types "Michael Smith" and may keep the old
 * one. Only a name that isn't the sign-in stand-in (`needsName`), differs
 * from the real name typed (and isn't just a part of it), and passes the
 * nickname rule is offered.
 */
export function offeredNickname(
  me: { display_name?: string | null; email?: string | null },
  typed: { first: string; last: string },
): string | null {
  const old = tidyNickname(me.display_name);
  if (!old || needsName(old, me.email ?? null)) return null;
  const first = tidyNamePart(typed.first);
  const last = tidyNamePart(typed.last);
  const real = [first, last].join(" ").trim();
  if (!real) return null;
  // Their own name, or a part of it, is no nickname: "Jordan" beside Jordan
  // Reyes, or "Reyes, Jordan".
  if ([real, first, last, `${last} ${first}`].some((own) => sameName(own, old)))
    return null;
  // Nor an older form of it: "Jordan Reyes" for someone who now types
  // Jordan O'Neil-Reyes starts with the first name they typed.
  const oldFirst = old.split(" ")[0] ?? "";
  if (first && sameName(oldFirst, first)) return null;
  return nicknameProblem(old) === null ? old : null;
}

/**
 * `candidates` plus one more entry per member whose shown nickname differs
 * from their name, carrying the nickname as its `display_name` (#8231). Read
 * by the mention resolvers, so `@Sammy` reaches the member whose nickname it
 * is, the same way `@Sam Rivera` does. Role membership and `@here` stay on the
 * plain roster: an alias is a second way to name a member, never a second
 * member. Each alias is marked `alias`, so a real name always answers first
 * and a nickname never makes a role's name ambiguous (`matchTiers`).
 */
export function withNicknameAliases<
  T extends { user_id: string; display_name: string },
>(
  candidates: readonly T[],
  nicknames: ReadonlyMap<string, string>,
): Array<T & { alias?: boolean }> {
  if (nicknames.size === 0) return [...candidates];
  const aliases: Array<T & { alias: boolean }> = [];
  for (const candidate of candidates) {
    const nickname = nicknames.get(candidate.user_id)?.trim();
    if (
      nickname &&
      nickname.toLowerCase() !== candidate.display_name.trim().toLowerCase()
    )
      aliases.push({ ...candidate, display_name: nickname, alias: true });
  }
  return [...candidates, ...aliases];
}

/** `user_id` → nickname for the rows that carry one, for {@link withNicknameAliases} and a chat name. */
export function nicknamesOf(
  rows: readonly { user_id: string; nickname?: string | null }[],
): Map<string, string> {
  return new Map(
    rows.flatMap((row) => {
      const nickname = row.nickname?.trim();
      return nickname ? [[row.user_id, nickname] as const] : [];
    }),
  );
}
