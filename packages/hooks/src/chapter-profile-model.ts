import { failureLine } from "./error-copy";
import { useState } from "react";
import {
  ARCHETYPES,
  getArchetype,
  type ArchetypeKey,
} from "@repo/org-archetypes";
import {
  CHAT_BACKGROUND_BUILT_INS,
  CHAT_BACKGROUND_LABELS,
  HOLIDAY_SEASON_COPY,
  type ChatBackgroundKey,
  type PatchChapterConfig,
} from "@repo/validation";
import type { AccentSwatch } from "./chapter-identity";
import {
  CHAPTER_VOCABULARY_KEYS,
  CHAPTER_VOCABULARY_TERMS,
  chapterArchetypeSwitchPatch,
  chapterIdentityFieldDiff,
  chapterIdentityValue,
  chapterMarkDraftOf,
  chapterMarkLettersDiff,
  chapterMarkShortNameDiff,
  chapterProfileFieldBody,
  chapterVocabularyDraftOf,
  chapterVocabularyFieldPatch,
  chapterVocabularyValue,
  type ChapterIdentityDraft,
  type ChapterProfileFields,
  type ChapterVocabularyKey,
} from "./chapter-tab";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  accentSwatchGroups,
  customAccentHex,
  type ChapterProfileSettings,
  type ChapterProfileView,
} from "./settings-chapter-profile";
import type { Mutation, SavedOrSaid } from "./screen-model-deps";
import type { Tell } from "./use-failure-line";
import { useConfirmAsking } from "./use-confirm-asking";

/*
 * Settings › Chapter › Chapter profile (3F4, #7446): the rules above the
 * drawing that web's pages (`apps/web/frapp/settings/chapter-profile-*.tsx`)
 * and the phone's screens (`apps/mobile/frapp/settings/chapter-profile-*`)
 * share. Each app hands in its own mutations, its toast and its
 * `savedOrSaid` (what a field that saves on its own resolves to), and keeps
 * only the drawing.
 */

/** Says a change can't be made offline, and is true when it can't. */
export function chapterProfileOfflineRefusal(
  isOffline: boolean,
  say: Tell,
): () => boolean {
  return () => {
    if (isOffline) say(WORDS.offline, "failed");
    return isOffline;
  };
}

// ── The page itself ─────────────────────────────────────────────────────

/**
 * Name, University and Donation link, each saved on its own with only what
 * changed (`chapterProfileFieldBody`), so a name stored before the API's
 * rule never refuses an edit of the link. A cleared link puts the saved one
 * back: the API has no way to clear one.
 */
export function chapterProfileFieldSave(
  profile: ChapterProfileFields,
  update: Pick<Mutation<Record<string, unknown>>, "mutateAsync">,
  savedOrSaid: SavedOrSaid,
): (
  field: keyof ChapterProfileFields,
) => (next: string) => Promise<true | string> {
  return (field) => (next) =>
    savedOrSaid(async () => {
      const body = chapterProfileFieldBody(profile, field, next);
      if (Object.keys(body).length > 0) await update.mutateAsync(body);
    });
}

/** About the chapter's rows, each with what it is set to. */
export function chapterAboutRows(
  settings: ChapterProfileSettings,
): { view: ChapterProfileView; value: string }[] {
  return [
    {
      view: "identity",
      value: chapterIdentityValue(settings.branding, settings.name),
    },
    { view: "type", value: settings.archetype.council },
    {
      view: "vocabulary",
      value: chapterVocabularyValue(
        settings.vocabulary,
        settings.archetype.key,
        CHAPTER_VOCABULARY_KEYS,
      ),
    },
  ];
}

// ── About the chapter ───────────────────────────────────────────────────

/**
 * A config save on its own, through the audited config PATCH with only the
 * key it changed, so a page's cached config never undoes another officer's
 * newer save. Sends nothing for a diff with nothing in it.
 */
export function chapterConfigSave(
  patch: Pick<Mutation<PatchChapterConfig>, "mutateAsync">,
  savedOrSaid: SavedOrSaid,
): (diff: PatchChapterConfig) => Promise<true | string> {
  return (diff) =>
    savedOrSaid(async () => {
      const keys = Object.values(diff).filter(
        (value) =>
          value !== undefined &&
          !(
            typeof value === "object" &&
            value !== null &&
            Object.keys(value).length === 0
          ),
      );
      if (keys.length > 0) await patch.mutateAsync(diff);
    });
}

/** One Identity and founding field's save: its own key alone. */
export function chapterIdentityFieldSave(
  settings: ChapterProfileSettings,
  save: (diff: PatchChapterConfig) => Promise<true | string>,
): (
  key: keyof ChapterIdentityDraft,
) => (next: string) => Promise<true | string> {
  return (key) => (next) =>
    save({ branding: chapterIdentityFieldDiff(settings.branding, key, next) });
}

/** School and council's choices: every organization type, with its council. */
export const CHAPTER_TYPE_OPTIONS = Object.values(ARCHETYPES).map(
  (archetype) => ({
    value: archetype.key,
    title: archetype.label,
    meta: archetype.council,
  }),
);

/**
 * School and council: switching resets modules and vocabulary to the new
 * type's defaults, so a pick asks first; roles and identity stay.
 * `keepWhileClosing` is `useConfirmAsking`'s.
 */
export function useChapterTypeSwitch({
  settings,
  patch,
  say,
  keepWhileClosing,
}: {
  settings: ChapterProfileSettings;
  patch: Pick<Mutation<PatchChapterConfig>, "mutateAsync">;
  say: Tell;
  keepWhileClosing: boolean;
}) {
  const { asking, open, ask, close } =
    useConfirmAsking<ArchetypeKey>(keepWhileClosing);
  return {
    open,
    ask,
    close,
    /** The type being asked about, for the dialog's words. */
    next: getArchetype(asking ?? settings.archetype.key),
    confirm: () => {
      if (!asking) return;
      const key = asking;
      close();
      patch
        .mutateAsync(chapterArchetypeSwitchPatch(key))
        .catch((error: unknown) =>
          say(failureLine(error, WORDS.typeFailed), "failed"),
        );
    },
  };
}

/**
 * Vocabulary's six terms, each with its fields: a term of one word is that
 * field, titled with the term; Points term's two are a group under it. A
 * blank word reads as the type's word, its placeholder.
 */
export function chapterVocabularyTerms(settings: ChapterProfileSettings) {
  const words = chapterVocabularyDraftOf(settings.vocabulary);
  return CHAPTER_VOCABULARY_TERMS.map((term) => ({
    id: term.id,
    title: term.title,
    grouped: term.fields.length > 1,
    fields: term.fields.map((field) => ({
      key: field.key,
      label: term.fields.length > 1 ? field.label : term.title,
      value: words[field.key],
      placeholder: field.placeholder(settings.archetype),
    })),
  }));
}

/** One word's save: that word alone, trimmed. */
export function chapterVocabularyFieldSave(
  save: (diff: PatchChapterConfig) => Promise<true | string>,
): (key: ChapterVocabularyKey) => (next: string) => Promise<true | string> {
  return (key) => (next) => save(chapterVocabularyFieldPatch(key, next));
}

// ── Look ────────────────────────────────────────────────────────────────

/**
 * Chapter mark's short name and Show Greek letters, each through the
 * audited config PATCH with its own key.
 */
export function chapterMarkControls({
  settings,
  patch,
  isOffline,
  lettersPending,
  savedOrSaid,
  say,
}: {
  settings: ChapterProfileSettings;
  patch: Pick<Mutation<PatchChapterConfig>, "mutateAsync">;
  isOffline: boolean;
  lettersPending: boolean;
  savedOrSaid: SavedOrSaid;
  say: Tell;
}) {
  const canManage = settings.canManage && !isOffline;
  return {
    canManage,
    saveShortName: (next: string) =>
      savedOrSaid(() =>
        patch.mutateAsync({
          branding: chapterMarkShortNameDiff(
            next,
            settings.branding,
            settings.lettersHidden,
          ),
        }),
      ),
    showLetters: chapterMarkDraftOf(settings.branding).showLetters,
    lettersDisabled: !canManage || lettersPending,
    setLetters: (next: boolean) => {
      void patch
        .mutateAsync({ branding: chapterMarkLettersDiff(next, false) })
        .catch((error: unknown) =>
          say(failureLine(error, WORDS.lettersFailed), "failed"),
        );
    },
  };
}

/**
 * Accent color: the organization's own colors first, then the common ones,
 * and a typed color for one that is neither. A pick saves at once and shows
 * at once; a failure says so and puts the stored one back.
 */
export function useAccentPicker({
  settings,
  update,
  isOffline,
  savedOrSaid,
  say,
}: {
  settings: ChapterProfileSettings;
  update: Pick<Mutation<{ accent_color: string }>, "mutateAsync">;
  isOffline: boolean;
  savedOrSaid: SavedOrSaid;
  say: Tell;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const shown = picking ?? settings.accent;
  const refuseOffline = chapterProfileOfflineRefusal(isOffline, say);
  const { organization, more } = accentSwatchGroups(settings.orgName);
  const groups: { title: string; swatches: readonly AccentSwatch[] }[] = [
    ...(organization.length > 0
      ? [{ title: WORDS.organization, swatches: organization }]
      : []),
    {
      title: organization.length > 0 ? WORDS.moreColors : WORDS.colors,
      swatches: more,
    },
  ];
  const named = groups
    .flatMap((entry) => entry.swatches)
    .find((swatch) => swatch.hex.toUpperCase() === shown.toUpperCase());
  return {
    shown,
    /** The color in words for a reader: its swatch's name, else its hex. */
    shownName: named?.name ?? shown,
    editable: settings.canEditProfile && !isOffline,
    groups,
    picked: (swatch: AccentSwatch) =>
      swatch.hex.toUpperCase() === shown.toUpperCase(),
    pick: (hex: string) => {
      if (refuseOffline() || hex.toUpperCase() === shown.toUpperCase()) return;
      setPicking(hex);
      update
        .mutateAsync({ accent_color: hex })
        .catch((error: unknown) =>
          say(failureLine(error, WORDS.accentFailed), "failed"),
        )
        .finally(() => setPicking(null));
    },
    checkCustom: (next: string) =>
      customAccentHex(next) ? null : WORDS.customColorProblem,
    saveCustom: (next: string) =>
      savedOrSaid(
        () => update.mutateAsync({ accent_color: customAccentHex(next)! }),
        WORDS.accentFailed,
      ),
  };
}

/** Chat background's choices: the built-in ones, then Photo. */
export const CHAPTER_BACKGROUND_OPTIONS = [
  ...CHAT_BACKGROUND_BUILT_INS.map((key) => ({
    value: key as ChatBackgroundKey,
    title: CHAT_BACKGROUND_LABELS[key],
  })),
  { value: "photo" as ChatBackgroundKey, title: CHAT_BACKGROUND_LABELS.photo },
];

/** The Holiday season switch (#6149), on until the chapter turns it off. */
export function holidaySeasonSwitch({
  stored,
  holiday,
  editable,
  isOffline,
  say,
}: {
  stored: boolean | undefined;
  holiday: {
    mutate: (
      next: boolean,
      options: { onError: (error: unknown) => void },
    ) => void;
  };
  editable: boolean;
  isOffline: boolean;
  say: Tell;
}) {
  return {
    label: HOLIDAY_SEASON_COPY.label,
    meta: HOLIDAY_SEASON_COPY.description,
    checked: stored ?? true,
    disabled: !editable || isOffline,
    onChange: (next: boolean) =>
      holiday.mutate(next, {
        onError: (error) =>
          say(failureLine(error, HOLIDAY_SEASON_COPY.saveFailed), "failed"),
      }),
  };
}
