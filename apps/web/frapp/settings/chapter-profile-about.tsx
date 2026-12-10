"use client";

import { useState } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  usePatchOrgConfig,
  type ChapterProfileSettings,
} from "@repo/hooks";
import {
  CHAPTER_TAB_COPY,
  CHAPTER_VOCABULARY_TERMS,
  chapterArchetypeSwitchPatch,
  chapterIdentityDraftOf,
  chapterIdentityFieldDiff,
  chapterVocabularyDraftOf,
  chapterVocabularyFieldPatch,
  foundedYearProblem,
  type ChapterIdentityDraft,
} from "@repo/hooks/chapter-tab";
import {
  ARCHETYPES,
  getArchetype,
  type ArchetypeKey,
} from "@repo/org-archetypes";
import { CONTROL_WORDS, type PatchChapterConfig } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { SectionHeader } from "../ui/section-header";
import { toast } from "../ui/toast";
import {
  Choices,
  ConfigGate,
  ReadOnlyLine,
} from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * Chapter profile's About the chapter pages on web (3F4, #7446): Identity
 * and founding, School and council, and Vocabulary, each saving through
 * the audited config PATCH with only the key it changed, so a page's
 * cached config never undoes another officer's newer save. The phone's are
 * in `apps/mobile/frapp/settings/chapter-profile-about.tsx`.
 */

/** A config save on its own: sends nothing for a diff with nothing in it. */
function useConfigSave() {
  const patch = usePatchOrgConfig();
  return (diff: PatchChapterConfig) =>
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

/**
 * Identity and founding: Greek letters (never for an organization that
 * hides them), the chapter designation, the school's short name and the
 * founded year, each saved on its own. The year is checked by the wizards'
 * rule before anything is sent.
 */
export function IdentityView({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const save = useConfigSave();
  const { isOffline } = useNetwork();
  const disabled = !settings.canManage || isOffline;
  const stored = chapterIdentityDraftOf(settings.branding);
  const field =
    (key: keyof ChapterIdentityDraft) =>
    (next: string): Promise<true | string> =>
      save({
        branding: chapterIdentityFieldDiff(settings.branding, key, next),
      });
  return (
    <ConfigGate settings={settings} rows={4}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <div className="fr:flex fr:flex-col fr:gap-3">
        {settings.lettersHidden ? null : (
          <SavedField
            label={WORDS.greekLetters}
            value={stored.greekLetters}
            maxLength={8}
            placeholder={WORDS.greekLettersPlaceholder}
            disabled={disabled}
            onSave={field("greekLetters")}
          />
        )}
        <SavedField
          label={WORDS.designation}
          value={stored.designation}
          placeholder={WORDS.designationPlaceholder}
          disabled={disabled}
          onSave={field("designation")}
        />
        <SavedField
          label={WORDS.schoolShort}
          value={stored.schoolShort}
          placeholder={WORDS.schoolShortPlaceholder}
          disabled={disabled}
          onSave={field("schoolShort")}
        />
        <SavedField
          label={WORDS.foundedYear}
          value={stored.foundedYear}
          inputMode="numeric"
          maxLength={4}
          placeholder={WORDS.foundedYearPlaceholder}
          disabled={disabled}
          check={(next) =>
            foundedYearProblem(next, settings.branding.founded_at)
          }
          onSave={field("foundedYear")}
        />
      </div>
    </ConfigGate>
  );
}

const TYPE_OPTIONS = Object.values(ARCHETYPES).map((archetype) => ({
  value: archetype.key,
  title: archetype.label,
  meta: archetype.council,
}));

/**
 * School and council: the organization's type. Switching resets modules
 * and vocabulary to the new type's defaults, so it asks first
 * (`CHAPTER_TAB_COPY.typeConfirm*`); roles and identity stay.
 */
export function TypeView({ settings }: { settings: ChapterProfileSettings }) {
  const patch = usePatchOrgConfig();
  const { isOffline } = useNetwork();
  // Who is being asked about stays while the dialog fades out.
  const [asking, setAsking] = useState<ArchetypeKey | null>(null);
  const [open, setOpen] = useState(false);
  const confirm = () => {
    if (!asking) return;
    setOpen(false);
    patch
      .mutateAsync(chapterArchetypeSwitchPatch(asking))
      .catch(() => toast({ line: WORDS.typeFailed }));
  };
  const next = getArchetype(asking ?? settings.archetype.key);
  return (
    <ConfigGate settings={settings} rows={5}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <Choices<ArchetypeKey>
        label={WORDS.type}
        value={settings.archetype.key}
        options={TYPE_OPTIONS}
        editable={settings.canManage && !isOffline && !patch.isPending}
        onChange={(key) => {
          setAsking(key);
          setOpen(true);
        }}
      />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={CHAPTER_TAB_COPY.typeConfirmTitle(next)}
        line={CHAPTER_TAB_COPY.typeConfirmBody(next)}
        actions={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="main" onClick={confirm}>
              {CHAPTER_TAB_COPY.typeConfirmAction}
            </Button>
          </>
        }
      />
    </ConfigGate>
  );
}

/**
 * Vocabulary: the chapter's six words (#6531), each saved on its own when
 * left. A blank one reads as the type's word, its placeholder; Points term
 * stores one and many, since a plural isn't always the word with an s.
 */
export function VocabularyView({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const save = useConfigSave();
  const { isOffline } = useNetwork();
  const disabled = !settings.canManage || isOffline;
  const words = chapterVocabularyDraftOf(settings.vocabulary);
  return (
    <ConfigGate settings={settings} rows={6}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <div className="fr:flex fr:flex-col fr:gap-3">
        {CHAPTER_VOCABULARY_TERMS.map((term) => {
          const fields = term.fields.map((field) => (
            <SavedField
              key={field.key}
              label={term.fields.length > 1 ? field.label : term.title}
              value={words[field.key]}
              placeholder={field.placeholder(settings.archetype)}
              disabled={disabled}
              onSave={(next) =>
                save(chapterVocabularyFieldPatch(field.key, next))
              }
            />
          ));
          return term.fields.length > 1 ? (
            <section
              key={term.id}
              className="fr:mt-2 fr:flex fr:flex-col fr:gap-3"
            >
              <SectionHeader title={term.title} />
              {fields}
            </section>
          ) : (
            fields
          );
        })}
      </div>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {CHAPTER_TAB_COPY.vocabularyHint(settings.archetype)}
      </p>
    </ConfigGate>
  );
}
