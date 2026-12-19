/**
 * The founder's path (Cutover 4.4, #6562), the same story on web and the
 * phone: Find your chapter, its colour, the house opening, Bring them in, and
 * their rooms lighting as they join. Boards: `M-Found` and the "Marcus
 * founding" lane of `O-Paths`; `G-Found`'s flow and picks bind.
 *
 * Pure: no React, no react-query. A subpath export
 * (`@repo/hooks/founding`), like `./chapter-identity`, so a screen and its
 * spec read the same rules.
 */

import { codeOf } from "@repo/api-sdk";
import { contrastRatio, parseHex } from "@repo/color";
import {
  getArchetype,
  orgDefaultAccent,
  orgHidesGreekLetters,
} from "@repo/org-archetypes";
import { isDirectChannel } from "@repo/validation";
import {
  EMPTY_CHAPTER_IDENTITY,
  chapterIdentityBranding,
  directoryMatchMarkFields,
  lettersHiddenBy,
  normalizeAccentInput,
  withOrgName,
  type ChapterIdentityBranding,
  type ChapterIdentityForm,
} from "./chapter-identity";
import type { ChapterDirectoryResult } from "./use-chapter-directory";

/**
 * The founder's screens, in order. They start from a choice made on Find
 * your chapter (`holdFoundingChoice`), which is the page before them, not
 * one of them (#8311).
 */
export const FOUND_STEPS = [
  "colour",
  "open",
  "share",
  "moving",
] as const;

export type FoundStep = (typeof FOUND_STEPS)[number];

/**
 * The founder's path on both apps: web's `app/(frapp)/(standalone)/found`,
 * and the phone's `/found` (`FOUND_FLOW_PATH` in
 * `apps/mobile/frapp/onboarding/join/join-paths.ts`), whose gate exemptions
 * key on it.
 */
export const FOUND_PATH = "/found";

/**
 * The choice Find your chapter hands the founder's path: picked there (a
 * directory row's Start, or Add your chapter), read by `/found` when it
 * opens. Kept for the session, never stored: `/found` opened with nothing
 * held goes back to Find your chapter. Cleared once the chapter is made.
 */
let heldChoice: FoundingChoice | null = null;

export function holdFoundingChoice(choice: FoundingChoice | null): void {
  heldChoice = choice;
}

export function heldFoundingChoice(): FoundingChoice | null {
  return heldChoice;
}

/**
 * What Add your chapter opens with as the organization: what was searched
 * for. A search is typed without capitals (its field doesn't add them), so
 * words typed all in lower case get theirs; anything typed with a capital
 * is kept as it was typed.
 */
export function organizationFromSearch(typed: string): string {
  const words = typed.trim().replace(/\s+/g, " ");
  if (words !== words.toLowerCase()) return words;
  return words.replace(/(^|[\s-])(\p{Ll})/gu, (_, before, letter) =>
    `${before}${letter.toUpperCase()}`,
  );
}

/**
 * The API's refusal to found a chapter whose directory row a chapter on
 * Frapp already links (`CHAPTER_ALREADY_ON_FRAPP_CODE` in
 * `chapter-onboarding.service.ts`).
 */
export const CHAPTER_ALREADY_ON_FRAPP_CODE = "chapter.already_on_frapp";

/** Whether an onboarding error is that refusal: the founder goes back to Find. */
export function isAlreadyOnFrapp(error: unknown): boolean {
  return codeOf(error) === CHAPTER_ALREADY_ON_FRAPP_CODE;
}

/**
 * A directory row's name on Find your chapter, both apps alike:
 * "Phi Gamma Delta · Tau Nu", the organization's letters standing in for a
 * row with no name unless the organization hides them.
 */
export function directoryRowName(row: ChapterDirectoryResult): string {
  const org =
    row.org_name ||
    (orgHidesGreekLetters(row.org_name) ? "" : (row.org_letters ?? ""));
  return [org, row.chapter_designation].filter(Boolean).join(" · ");
}

/**
 * That name as a results row draws it, where it may take a second line: the
 * only place it breaks after the organization's words is before the
 * chapter, which stays whole ("Kappa Tau Gamma ·" over "Eta Tau", never
 * "Eta" over "Tau"). The words are `directoryRowName`'s; only the spaces
 * that may not break differ.
 */
export function directoryRowTitle(row: ChapterDirectoryResult): string {
  const name = directoryRowName(row);
  const at = name.lastIndexOf(" · ");
  if (at < 0) return name;
  const chapter = name.slice(at + 3).replace(/ /g, "\u00A0");
  return `${name.slice(0, at)}\u00A0· ${chapter}`;
}

/**
 * What a founder picked or typed: the identity form both of today's wizards
 * keep (`ChapterIdentityForm`), the directory row it came from, and the
 * organization type.
 */
export type FoundingChoice = {
  identity: ChapterIdentityForm;
  /** The directory row it came from; null when described by hand. */
  directoryId: string | null;
  /** The organization the row names, which decides the letters rule. */
  matchedOrgName: string | null;
  archetype: string;
};

/**
 * The identity a directory row fills in, as both of today's wizards fill it
 * (`applyDirectoryMatch` in `chapter-wizard.tsx` and `create-chapter.tsx`):
 * the row's names, letters and founding year, the mark fields its
 * organization's profile decides, and the organization's own first colour
 * over the directory's placeholder gold. `previous` is the choice before
 * this pick, so a row picked over another undoes what the other set.
 */
export function identityFromDirectoryRow(
  row: ChapterDirectoryResult,
  previous: { identity: ChapterIdentityForm; matchedOrgName: string | null },
): ChapterIdentityForm {
  return {
    name: row.org_name ?? "",
    university: row.university ?? "",
    greekLetters: row.org_letters ?? "",
    // The directory knows letters, not whether an organization shows them:
    // the row's profile decides (#3466).
    ...directoryMatchMarkFields(
      row.org_name,
      previous.matchedOrgName,
      previous.identity,
    ),
    designation: row.chapter_designation ?? "",
    schoolShort: row.university_short ?? "",
    foundedYear: row.founded_year ? String(row.founded_year) : "",
    colorAccent: normalizeAccentInput(
      orgDefaultAccent(row.org_name) ?? row.default_colors?.accent,
    ),
  };
}

/** The founder's choice after picking a row from Find your chapter. */
export function choiceFromDirectoryRow(
  row: ChapterDirectoryResult,
  previous: FoundingChoice | null,
): FoundingChoice {
  return {
    identity: identityFromDirectoryRow(row, {
      identity: previous?.identity ?? EMPTY_CHAPTER_IDENTITY,
      matchedOrgName: previous?.matchedOrgName ?? null,
    }),
    directoryId: row.id,
    matchedOrgName: row.org_name ?? null,
    archetype: getArchetype(row.archetype).key,
  };
}

/**
 * The founder's choice from Add your chapter: the organization, chapter and
 * school typed by hand. A name that names an organization fills its short
 * name and letters rule as typing it would (`withOrgName`), and its own
 * first colour is the starting colour.
 */
export function choiceByHand(fields: {
  org: string;
  chapter: string;
  school: string;
  archetype: string;
}): FoundingChoice {
  const named = withOrgName(EMPTY_CHAPTER_IDENTITY, fields.org.trim(), false);
  return {
    identity: {
      ...named,
      university: fields.school.trim(),
      designation: fields.chapter.trim(),
      colorAccent: normalizeAccentInput(orgDefaultAccent(fields.org)),
    },
    directoryId: null,
    matchedOrgName: null,
    archetype: getArchetype(fields.archetype).key,
  };
}

/**
 * What the chapter is called on the founder's screens: its designation
 * ("Tau Nu") when it has one, as the boards' "Northfield is open" names the
 * chapter rather than its organization, else its short name, else its name.
 */
export function foundingChapterName(identity: ChapterIdentityForm): string {
  return (
    identity.designation.trim() ||
    identity.shortName.trim() ||
    identity.name.trim() ||
    "Your chapter"
  );
}

export type FoundChapterBody = {
  name: string;
  university: string;
  org_archetype: string;
  directory_id?: string;
  accept_terms_privacy: true;
  branding: ChapterIdentityBranding & { show_greek_letters?: false };
};

/**
 * `POST /v1/chapters/onboard`'s body for the founder's choice: today's
 * wizards' payload. Open <chapter> is the founder's acceptance of the Terms
 * (the line under the button says so), as the wizard's checkbox was. A row
 * whose organization hides its letters sends them off however the name was
 * edited (`lettersHiddenBy`).
 */
export function foundChapterBody(choice: FoundingChoice): FoundChapterBody {
  const hiddenBy = lettersHiddenBy(choice.matchedOrgName, choice.identity);
  return {
    name: choice.identity.name.trim(),
    university: choice.identity.university.trim(),
    org_archetype: choice.archetype,
    ...(choice.directoryId ? { directory_id: choice.directoryId } : {}),
    accept_terms_privacy: true,
    branding: {
      ...chapterIdentityBranding(choice.identity),
      ...(hiddenBy ? { show_greek_letters: false as const } : {}),
    },
  };
}

/**
 * The chapter as the house's gable draws it before it exists: the name and
 * branding the onboarding body sends (`chapters.name`, so the mark reads the
 * same once the chapter opens), with an organization that hides its letters
 * keeping them out of the mark here too.
 */
export function foundingMarkChapter(choice: FoundingChoice): {
  name: string;
  branding: Record<string, unknown>;
} {
  return {
    name: choice.identity.name.trim() || foundingChapterName(choice.identity),
    branding: foundChapterBody(choice).branding as Record<string, unknown>,
  };
}

/**
 * The letters' colour on the picked colour before the chapter's palette is
 * derived (the accent engine runs on the server): whichever of the app's two
 * inks contrasts more with it, the same rule on both apps. Null for a value
 * that isn't a colour.
 */
export function foundingMarkInk(
  seed: string,
  inks: { light: string; dark: string },
): string | null {
  const rgb = parseHex(seed);
  const light = parseHex(inks.light);
  const dark = parseHex(inks.dark);
  if (!rgb || !light || !dark) return null;
  return contrastRatio(light, rgb) >= contrastRatio(dark, rgb)
    ? inks.light
    : inks.dark;
}

/** Whether the founder can go on from the colour step. */
export function foundingChoiceIsComplete(choice: FoundingChoice): boolean {
  return (
    choice.identity.name.trim().length >= 2 &&
    choice.identity.university.trim().length >= 2
  );
}

/**
 * The chapter's channels the open screen names (`mf2`), in the order the
 * list keeps them: no direct messages, nothing hidden.
 */
export function foundingChannelNames(channels: unknown): string[] {
  if (!Array.isArray(channels)) return [];
  return (
    channels as { name?: unknown; type?: string; hidden?: boolean | null }[]
  )
    .filter(
      (channel) =>
        typeof channel.name === "string" &&
        !channel.hidden &&
        !isDirectChannel({ type: channel.type ?? "" }),
    )
    .map((channel) => channel.name as string);
}

/**
 * The seeded channels as the open screen shows them (`mf2`): the first
 * three as chips, then "and 3 more".
 */
export function foundingChannelChips(
  names: readonly string[],
  shown = 3,
): { chips: string[]; more: number } {
  return {
    chips: names.slice(0, shown),
    more: Math.max(0, names.length - shown),
  };
}

type HouseMemberLike = {
  id: string;
  display_name: string;
  pledge_class_id: string | null;
  joined_at: string;
};

export type FoundingArrival = {
  /** Everyone home, the founder included. */
  home: number;
  /** Who moved in most recently, other than the founder; null before anyone. */
  newest: { memberId: string; name: string; className: string | null } | null;
  /** The members who moved in since `since`, for the house's `newFaces`. */
  arrivedIds: string[];
};

/**
 * "They are moving in": how many are home, and the one line naming who just
 * moved in (`mf4`). Read from the house itself after each change ping, never
 * from the ping, which carries nothing (20261213172443_house_change_ping).
 * `since` is when the founder's share screen opened, so the line names a
 * brother who arrived while they watched, not the founder.
 */
export function foundingArrival(
  house: {
    members: readonly HouseMemberLike[];
    classes: readonly { id: string; name: string }[];
    viewer_member_id: string | null;
  },
  since: string | null,
): FoundingArrival {
  const others = house.members.filter(
    (member) => member.id !== house.viewer_member_id,
  );
  const sinceTime = since ? Date.parse(since) : Number.NaN;
  const arrived = Number.isNaN(sinceTime)
    ? others
    : others.filter((member) => Date.parse(member.joined_at) >= sinceTime);
  const newest =
    [...others].sort(
      (a, b) => Date.parse(b.joined_at) - Date.parse(a.joined_at),
    )[0] ?? null;
  const className = newest?.pledge_class_id
    ? (house.classes.find((klass) => klass.id === newest.pledge_class_id)
        ?.name ?? null)
    : null;
  return {
    home: house.members.length,
    newest: newest
      ? { memberId: newest.id, name: newest.display_name, className }
      : null,
    arrivedIds: arrived.map((member) => member.id),
  };
}

/**
 * The founder's own class, for "One room lit: yours. Spring 2025 class.": the
 * class their membership sits on, or null for the ground floor (a founder
 * sets their class later, and the board's note says the ground floor until
 * then).
 */
export function founderClassName(house: {
  members: readonly HouseMemberLike[];
  classes: readonly { id: string; name: string }[];
  viewer_member_id: string | null;
}): string | null {
  const me = house.members.find(
    (member) => member.id === house.viewer_member_id,
  );
  if (!me?.pledge_class_id) return null;
  return (
    house.classes.find((klass) => klass.id === me.pledge_class_id)?.name ?? null
  );
}

/** The founder's message under the link, joined as the share sheet sends it. */
export function foundingShareText(message: string, url: string): string {
  const trimmed = message.trim();
  return trimmed ? `${trimmed} ${url}` : url;
}

/**
 * How often a founder's screen reads the house again while they watch the
 * rooms light (Cutover 4.4, #6562): the net under the change ping, which a
 * broadcast that never arrived can't replay. Both apps read it only while
 * that screen is up.
 */
export const FOUNDING_HOUSE_REREAD_MS = 30_000;
