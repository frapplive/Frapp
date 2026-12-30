"use client";

import { orgColorsFor, getArchetype } from "@repo/org-archetypes";
import { normalizeHex } from "@repo/color";
import {
  CHAPTER_PROFILE_PERMISSIONS,
  CHAT_BACKGROUND_LABELS,
  COUNCIL_OFFICERS_WORDS,
  LOCKED_WORDS,
  MAX_UPLOAD_LABEL,
  can,
  canAll,
  type ChatBackgroundKey,
} from "@repo/validation";
import {
  ACCENT_PRESETS,
  accentOrgNameOf,
  normalizeAccentInput,
  type AccentSwatch,
} from "./chapter-identity";
import { chapterLettersHidden, readChapterBranding } from "./chapter-tab";
import { useChatOnly } from "./chapter-gates";
import { useCurrentChapter } from "./use-chapters";
import { useOrgConfig } from "./use-org-config";
import { usePermissionList } from "./use-user";

/**
 * Settings › Chapter › Chapter profile in the new Frapp (3F4, #7446;
 * R15Settings): what web's page (`apps/web/frapp/settings/chapter-profile-page.tsx`)
 * and the phone's (`apps/mobile/frapp/settings/chapter-profile-screen.tsx`)
 * share: their words, what each row says it is set to, and one read of the
 * chapter, its config and who may change which.
 *
 * What each save sends is `chapter-tab.ts`'s, which today's two Chapter tabs
 * send too, so the new page stores exactly what they store.
 */

/** The page's words, the same on web and the phone. */
export const CHAPTER_PROFILE_WORDS = {
  /** The page's title, and the way back from each of its pages. */
  title: "Chapter profile",
  name: "Name",
  university: "University",
  donationLink: "Donation link",
  addDonationLink: "Add a link",
  /** The quiet mark a field shows once what was typed is stored. */
  saved: "Saved",
  mark: "Chapter mark",
  accent: "Accent color",
  background: "Chat background",
  identity: "Identity and founding",
  /** The page the school, its councils and the type share. */
  type: "School and council",
  organizationType: "Organization type",
  vocabulary: "Vocabulary",
  logo: "Logo",
  uploadLogo: "Upload logo",
  replaceLogo: "Replace logo",
  removeLogo: "Remove logo",
  /** Asked first (#7900): a removal used to run at once. */
  removeLogoTitle: "Remove the chapter's logo?",
  logoFailed: "Couldn't upload the logo",
  logoRemoveFailed: "Couldn't remove the logo",
  logoWrongType: "Logos can be JPEG, PNG, GIF or WebP.",
  logoTooLarge: `Logos can be up to ${MAX_UPLOAD_LABEL}.`,
  photoWrongType: "Pick a JPEG, PNG, GIF or WebP image.",
  photoTooLarge: `That photo is too large. Pick one up to ${MAX_UPLOAD_LABEL}.`,
  shortName: "Short name",
  showLetters: "Show Greek letters",
  greekLetters: "Greek letters",
  greekLettersPlaceholder: "e.g. ΣΦΕ",
  designation: "Chapter designation",
  designationPlaceholder: "e.g. California Eta",
  schoolShort: "School (short)",
  schoolShortPlaceholder: "e.g. UCLA",
  foundedYear: "Founded year",
  foundedYearPlaceholder: "e.g. 1901",
  organization: "Your organization",
  moreColors: "More colors",
  customColor: "Custom color",
  /** The chapter's color on its plate, and what picks another. */
  color: "Color",
  customColorProblem: "Enter a color as #RRGGBB.",
  photo: "Photo",
  replacePhoto: "Replace photo",
  current: "Current",
  saveFailed: "Couldn't save.",
  accentFailed: "Couldn't save the accent color.",
  lettersFailed: "Couldn't change Show Greek letters.",
  typeFailed: "Couldn't switch the organization type.",
  loadFailed: "The chapter profile didn't load",
  configLoadFailed: "The chapter's look and details didn't load",
  configLoading: "Loading the chapter's look and details",
  backgroundLoadFailed: "The chat background didn't load",
  offline: "You're offline. Reconnect to change this.",
  /** Over a page the viewer's role can only read. */
  readOnly: LOCKED_WORDS.why,
} as const;

/**
 * The pages this one opens, in its order, then the one only Needs you
 * opens: the matching School and council draws last, on its own (#8921).
 * The color has none: it is picked on its plate (`?view=accent` opens that).
 */
export type ChapterProfileView =
  | "mark"
  | "background"
  | "identity"
  | "type"
  | "vocabulary"
  | "council-officers";

/** Each page's title, which is its row's name. */
export const CHAPTER_PROFILE_VIEW_TITLES: Readonly<
  Record<ChapterProfileView, string>
> = {
  mark: CHAPTER_PROFILE_WORDS.mark,
  background: CHAPTER_PROFILE_WORDS.background,
  identity: CHAPTER_PROFILE_WORDS.identity,
  type: CHAPTER_PROFILE_WORDS.type,
  vocabulary: CHAPTER_PROFILE_WORDS.vocabulary,
  "council-officers": COUNCIL_OFFICERS_WORDS.matchPage,
};

/** An address that opens the page with its colors to pick from. */
export const opensColor = (view: string | null | undefined) =>
  view === "accent";

/** Whether an address's `?view=` names one of this page's own pages. */
export function chapterProfileView(
  view: string | null | undefined,
): ChapterProfileView | undefined {
  return view && view in CHAPTER_PROFILE_VIEW_TITLES
    ? (view as ChapterProfileView)
    : undefined;
}

// ── Accent ──────────────────────────────────────────────────────────────

function sameHex(a: string | null | undefined, b: string): boolean {
  return (a ?? "").toUpperCase() === b.toUpperCase();
}

/**
 * The swatches an accent picker offers: the organization's own colors
 * first, then the common presets it doesn't already hold. Today's two
 * pickers each filter the presets this way (`accent-swatches.tsx`,
 * `accent-picker.tsx`); the new page reads it here once for both apps.
 */
export function accentSwatchGroups(orgName: string | null | undefined): {
  organization: readonly AccentSwatch[];
  more: readonly AccentSwatch[];
} {
  const organization = orgColorsFor(orgName);
  const more = ACCENT_PRESETS.filter(
    (preset) => !organization.some((swatch) => sameHex(swatch.hex, preset.hex)),
  );
  return { organization, more };
}

/**
 * The chapter's stored accent seed, as `spec/behavior/branding.md` §
 * Accent Color orders it: `branding.colors.accent` is authoritative and
 * `accent_color` its mirror. Always a `#RRGGBB`: none stored is the house
 * seed every chapter starts on.
 */
export function storedChapterAccent(
  chapter:
    { accent_color?: string | null; branding?: unknown } | null | undefined,
): string {
  const branding =
    chapter?.branding && typeof chapter.branding === "object"
      ? (chapter.branding as Record<string, unknown>)
      : undefined;
  const colors = branding?.colors;
  const fromBranding =
    colors && typeof colors === "object"
      ? (colors as Record<string, unknown>).accent
      : undefined;
  return normalizeAccentInput(
    typeof fromBranding === "string" ? fromBranding : chapter?.accent_color,
  );
}

/** The chapter's own color as stored, for a plate cut from it. */
export function useChapterColor(): string {
  return storedChapterAccent(useCurrentChapter().data);
}

/**
 * What the color is called: the swatch's name when the accent is one
 * of the swatches the picker offers ("Crimson", the organization's
 * "Royal Purple"), else the color as stored.
 */
export function accentColorName(
  hex: string,
  orgName: string | null | undefined,
): string {
  const { organization, more } = accentSwatchGroups(orgName);
  return (
    [...organization, ...more].find((swatch) => sameHex(swatch.hex, hex))
      ?.name ?? hex.toUpperCase()
  );
}

/**
 * A typed custom color, as the accent save sends it, or `null` when it
 * isn't one (`@repo/color`'s rule, which the API's DTO holds too). A hex
 * without its `#` is taken, as the wizards take it.
 */
export function customAccentHex(typed: string): string | null {
  const trimmed = typed.trim();
  if (!trimmed) return null;
  return (
    normalizeHex(trimmed.startsWith("#") ? trimmed : `#${trimmed}`) || null
  );
}

// ── Chat background ─────────────────────────────────────────────────────

/** The Chat background row's value: "Plain", "Midnight", "Photo". */
export function chatBackgroundValue(
  background: string | null | undefined,
): string | null {
  if (!background) return null;
  return (
    CHAT_BACKGROUND_LABELS[background as ChatBackgroundKey] ??
    CHAT_BACKGROUND_LABELS.plain
  );
}

// ── The read ────────────────────────────────────────────────────────────

/**
 * Everything the page and its pages read, from today's routes, and who may
 * change which. Two gates, because two routes: the profile, the logo, the
 * accent and the chat background go through `PATCH /v1/chapters/current`,
 * its logo routes and the chat background's, which take
 * `CHAPTER_PROFILE_PERMISSIONS` (`canEditProfile`); the mark's short name and
 * switch, identity, type and vocabulary go through the audited config PATCH,
 * which takes `chapter-config:manage` (`canManage`). The config read takes
 * `chapter-config:view`, so it isn't asked for without it.
 *
 * The phone's Chapter settings reads the same through its own
 * `useChapterTab` (`apps/mobile/lib/settings/chapter-tab.ts`), which goes
 * with today's screens at the cutover's sweep.
 *
 * A council (`council: true`, web's Council profile, #7695) never asks for
 * the config: the route refuses a council, and its page draws only what
 * the profile routes serve.
 */
export function useChapterProfileSettings(options?: { council?: boolean }) {
  const permissions = usePermissionList();
  const canView = can("chapter-config:view", permissions);
  // A chat only chapter reads its profile and changes none of it (#8877).
  const writes = !useChatOnly();
  const chapterQuery = useCurrentChapter();
  const configQuery = useOrgConfig({ enabled: canView && !options?.council });
  const chapter = chapterQuery.data;
  const config = configQuery.data;
  const name = chapter?.name ?? "";
  return {
    chapterQuery,
    configQuery,
    canManage: writes && can("chapter-config:manage", permissions),
    canEditProfile: writes && canAll(CHAPTER_PROFILE_PERMISSIONS, permissions),
    /** The profile as stored, or `undefined` until the chapter is read. */
    profile: chapter
      ? {
          name,
          university: chapter.university ?? "",
          donation_url: chapter.donation_url ?? "",
        }
      : undefined,
    name,
    logoUrl: chapter?.logo_url || null,
    accent: storedChapterAccent(chapter),
    /** Whose official colors lead the swatches (`accentOrgNameOf`, #3372). */
    orgName: accentOrgNameOf(chapter),
    /** Read key by key, so one malformed key never empties the rest (#2844). */
    branding: readChapterBranding(config?.branding),
    /** FIJI's chapters never show their letters. */
    lettersHidden: chapterLettersHidden(name),
    archetype: getArchetype(config?.org_archetype ?? "ifc"),
    vocabulary: (config?.vocabulary ?? {}) as Record<
      string,
      string | undefined
    >,
  };
}

export type ChapterProfileSettings = ReturnType<
  typeof useChapterProfileSettings
>;
