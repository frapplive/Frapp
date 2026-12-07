/**
 * The chapter wizard's identity step, shared by web and mobile.
 *
 * Both first-officer wizards (`apps/web/components/onboarding/chapter-wizard.tsx`
 * and `apps/mobile/app/(auth)/create-chapter.tsx`) collect the same fields and
 * send them on the same `POST /v1/chapters/onboard` payload. Each used to carry
 * its own copy of these helpers, and the copies drifted: mobile uppercased the
 * accent and web did not, and mobile defaulted to the retired Frapp bronze while
 * web used the Signet seed (#1642, #2102). One definition means one input
 * produces one stored value on either surface. The same goes for how the
 * Organization field drives the short name and the letters switch
 * (`lettersHiddenBy`, `withOrgName`, `directoryMatchMarkFields`, on
 * `@repo/org-archetypes`' profiles): both wizards read them (#3466).
 *
 * Deliberately pure: no React, no react-query. It is a subpath export, like
 * `./display-names`, so importing it does not pull a query client into a
 * plain-function graph.
 */

import { normalizeHex } from "@repo/color";
import {
  orgHidingGreekLettersIn,
  orgMarkFieldsFor,
  type OrgMarkFields,
} from "@repo/org-archetypes";
import { HOUSE_SEED } from "@repo/chapter-theme/accent-vars";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_NAME_MIN_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MIN_LENGTH,
  apiTextLength,
  resolveChapterMark,
} from "@repo/validation";

/**
 * The accent a chapter starts with when the directory has none and the founder
 * doesn't pick one: the accent engine's house seed itself, not a copy of its
 * hex, so a seed change moves both wizards together.
 *
 * Read from `@repo/chapter-theme/accent-vars`, the one module of that package
 * a bundler resolves from source: the package's `index.ts` re-exports through
 * `.js` specifiers Turbopack cannot resolve, so importing the barrel passes
 * vitest and fails `next build`. Until #6515 this read the legacy theme's copy
 * of the seed (`@repo/theme/signet`), which put the legacy theme behind every
 * import of this package; `packages/theme/src/signet.css.spec.ts` now holds
 * that copy to the engine's.
 */
export const DEFAULT_CHAPTER_ACCENT = HOUSE_SEED;

/** A named accent swatch: an organization's color or one of the presets. */
export type AccentSwatch = { name: string; hex: string };

/**
 * The common colors an accent picker offers every chapter, after its own
 * organization's colors (`orgColorsFor` in `@repo/org-archetypes`). They are
 * the hues Greek organizations use most, each a seed the accent engine reads
 * well on the app's dark surfaces. They are seeds, stored as the chapter's
 * accent and run through the engine: data, not a look, so both UI trees offer
 * the same eight. A chapter can still enter any hex.
 */
export const ACCENT_PRESETS: readonly AccentSwatch[] = Object.freeze(
  [
    { name: "Crimson", hex: "#A6192E" },
    { name: "Orange", hex: "#E87722" },
    { name: "Gold", hex: "#C9A227" },
    { name: "Green", hex: "#2E7D32" },
    { name: "Royal Blue", hex: "#1E4FA3" },
    { name: "Navy", hex: "#1D2F6F" },
    { name: "Purple", hex: "#5B2C83" },
    { name: "Rose", hex: "#D51A68" },
  ].map((swatch) => Object.freeze(swatch)),
);

export type ChapterIdentityForm = {
  name: string;
  university: string;
  greekLetters: string;
  /** The chapter mark's short name, e.g. "FIJI" (#2876). */
  shortName: string;
  /**
   * Whether the chapter shows its Greek letters. The directory autofill fills
   * `greekLetters` for every chapter it knows, FIJI's included, so a chapter
   * whose organization doesn't display its letters turns this off rather than
   * having to clear a field the wizard filled for it.
   */
  showGreekLetters: boolean;
  designation: string;
  schoolShort: string;
  foundedYear: string;
  colorAccent: string;
};

export const EMPTY_CHAPTER_IDENTITY: Readonly<ChapterIdentityForm> =
  Object.freeze({
    name: "",
    university: "",
    greekLetters: "",
    shortName: "",
    showGreekLetters: true,
    designation: "",
    schoolShort: "",
    foundedYear: "",
    colorAccent: DEFAULT_CHAPTER_ACCENT,
  });

/**
 * Parses what a founder typed or pasted into the accent field into the value
 * the chapter stores. Anything that isn't a colour becomes
 * {@link DEFAULT_CHAPTER_ACCENT}.
 *
 * The contract is `@repo/color`'s `normalizeHex`, the one Settings saves
 * through, so the wizard and Settings store the same string for the same
 * colour: uppercase `#RRGGBB`, with a 3-digit shorthand expanded (the API's DTO
 * accepts only six digits).
 *
 * One affordance sits on top: a bare hex with no `#` (`DDB844`, as colour
 * pickers often copy it) is accepted. A value that unambiguously names a colour
 * shouldn't be swapped for the default. Settings can stay strict because it
 * shows an explicit unsavable state; the wizard has none, so a blank or
 * unparseable field takes the default instead. Web's native colour input can't
 * produce one, and mobile's accent picker only passes on a typed hex that
 * already parses, so neither wizard stores a colour the founder didn't see.
 */
export function normalizeAccentInput(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return DEFAULT_CHAPTER_ACCENT;
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return normalizeHex(withHash) || DEFAULT_CHAPTER_ACCENT;
}

/** The earliest founded year any chapter form accepts. */
export const FOUNDED_YEAR_MIN = 1776;

/**
 * The latest founded year any chapter form accepts: next year, so a chapter
 * chartering over New Year isn't refused. The wizards and Settings share this
 * bound. When the wizards allowed up to 9999, a mistyped `2999` was stored and
 * then blocked every later Settings > Org save until someone fixed the year.
 */
export function latestFoundedYear(now: Date = new Date()): number {
  return now.getFullYear() + 1;
}

/**
 * Guard-parse a founded-year input. Returns a year between
 * {@link FOUNDED_YEAR_MIN} and {@link latestFoundedYear}, or undefined.
 */
export function parseFoundedYear(
  raw: string,
  now: Date = new Date(),
): number | undefined {
  if (!raw.trim()) return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (
    !Number.isFinite(parsed) ||
    parsed < FOUNDED_YEAR_MIN ||
    parsed > latestFoundedYear(now)
  )
    return undefined;
  return parsed;
}

/**
 * Whether the identity step can submit. These are the API's own `MinLength`
 * and `MaxLength` bounds on `ChapterOnboardingDto`, from the shared limits in
 * `@repo/validation`, checked after a trim because the wizards send trimmed
 * values, and counted as the API counts (`apiTextLength`: an emoji is one).
 * The fields' `maxLength` stops typing past the top; this also catches a value
 * set from code that arrives longer (#5399).
 */
export function chapterIdentityIsValid(identity: ChapterIdentityForm): boolean {
  const name = apiTextLength(identity.name.trim());
  const university = apiTextLength(identity.university.trim());
  return (
    name >= CHAPTER_NAME_MIN_LENGTH &&
    name <= CHAPTER_NAME_MAX_LENGTH &&
    university >= CHAPTER_UNIVERSITY_MIN_LENGTH &&
    university <= CHAPTER_UNIVERSITY_MAX_LENGTH
  );
}

export type ChapterIdentityBranding = {
  greek_letters?: string;
  short_name?: string;
  show_greek_letters?: false;
  designation?: string;
  school_short?: string;
  founded_at?: number;
  colors: { accent: string };
};

/**
 * The `branding` block of `POST /v1/chapters/onboard`, built the same way on
 * both surfaces, so the same identity form always sends the same payload.
 */
export function chapterIdentityBranding(
  identity: ChapterIdentityForm,
): ChapterIdentityBranding {
  return {
    greek_letters: identity.greekLetters.trim() || undefined,
    short_name: identity.shortName.trim() || undefined,
    // Sent only as an opt-out; absent means shown, as it does in Settings.
    show_greek_letters: identity.showGreekLetters ? undefined : false,
    designation: identity.designation.trim() || undefined,
    school_short: identity.schoolShort.trim() || undefined,
    founded_at: parseFoundedYear(identity.foundedYear),
    colors: { accent: normalizeAccentInput(identity.colorAccent) },
  };
}

/**
 * The organization whose Greek letters setup must not draw, or `null`: the
 * picked directory row's organization first (`matchedOrgName`), because a
 * chapter from FIJI's row is FIJI whatever its name field says later, then
 * the name as typed ("FIJI", "Phi Gamma Delta Tau Nu"). The match
 * (`orgHidingGreekLettersIn`) can hide letters, never show them.
 */
export function lettersHiddenBy(
  matchedOrgName: string | null | undefined,
  identity: Pick<ChapterIdentityForm, "name">,
): string | null {
  return (
    orgHidingGreekLettersIn(matchedOrgName) ??
    orgHidingGreekLettersIn(identity.name) ??
    null
  );
}

/**
 * The identity after the Organization field changes. By hand, the short name
 * and the letters switch follow `orgMarkFieldsFor`: naming an organization
 * fills an empty short name from its profile and turns the switch off when it
 * hides its letters, typing on past it ("Phi Gamma Delta Tau Nu") keeps both,
 * and leaving it undoes both. A short name the founder typed is never
 * replaced. After a directory pick the row decides the organization, so
 * renaming the chapter ("Tau Nu Chapter") changes the name alone.
 */
export function withOrgName(
  identity: ChapterIdentityForm,
  name: string,
  fromDirectory: boolean,
): ChapterIdentityForm {
  if (fromDirectory) return { ...identity, name };
  return {
    ...identity,
    name,
    ...orgMarkFieldsFor(name, identity.name, identity),
  };
}

/**
 * The short name and letters switch after the founder picks a directory row
 * of `rowOrgName`. The directory knows letters, not whether an organization
 * shows them, so the row's profile decides (`orgMarkFieldsFor`): FIJI's
 * switches them off and fills an empty short name.
 *
 * The organization being left is the one that set the form's fields: the
 * previously picked row's (`matchedOrgName`) when there is one, because
 * renaming a picked row changes the name alone (`withOrgName`), and the typed
 * name otherwise. Reading the edited name instead would let FIJI's short name
 * and switch survive a pick of another row once FIJI's row had been renamed,
 * and a row renamed "FIJI" would block FIJI's own row from filling them.
 */
export function directoryMatchMarkFields(
  rowOrgName: string | null | undefined,
  matchedOrgName: string | null | undefined,
  identity: ChapterIdentityForm,
): OrgMarkFields {
  return orgMarkFieldsFor(
    rowOrgName,
    matchedOrgName ?? identity.name,
    identity,
  );
}

/**
 * A chapter's mark for any screen that draws one: its logo, or its letters,
 * resolved from the logo and the `chapters.branding` jsonb; a chapter that
 * set none of it gets initials.
 *
 * It is `resolveChapterMark` with one rule in front: an organization that
 * never displays its Greek letters (FIJI) keeps them out of the mark even
 * when its stored switch was never turned off, as for a chapter created
 * before the profile knew to. The match reads the organization's name
 * inside the chapter's ("Phi Gamma Delta Tau Nu"), and it can hide letters,
 * never show them.
 *
 * One function for every crest web draws, in the current app
 * (`components/layout/crest-tile.tsx`) and the new one
 * (`frapp/shell/chapter-mark.tsx`), so the two never disagree (#6447).
 */
export function chapterMarkFor(chapter: {
  name: string | null | undefined;
  logo_url?: string | null;
  branding?: Parameters<typeof resolveChapterMark>[0]["branding"];
}): ReturnType<typeof resolveChapterMark> {
  const branding = orgHidingGreekLettersIn(chapter.name)
    ? { ...chapter.branding, show_greek_letters: false }
    : chapter.branding;
  return resolveChapterMark({
    logoUrl: chapter.logo_url,
    branding,
    name: chapter.name,
  });
}

/**
 * The name that keys a chapter's organization's colors in the accent pickers
 * (`orgColorsFor`): the organization's name from the directory row the chapter
 * was created from (`org_name` on `GET /v1/chapters/current`), which a rename
 * leaves alone, else the chapter's own name, which is its organization's for a
 * chapter created by hand under that name (#3372). One rule for web and the
 * phone, so the two never offer different swatches for one chapter.
 */
export function accentOrgNameOf(
  chapter:
    { org_name?: string | null; name?: string | null } | null | undefined,
): string | null {
  return chapter?.org_name ?? chapter?.name ?? null;
}
