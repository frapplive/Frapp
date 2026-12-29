"use client";

import {
  CHAPTER_PROFILE_WORDS as WORDS,
  usePatchOrgConfig,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { settingMark, vocabularySettingId } from "@repo/hooks/settings-search";
import {
  CHAPTER_TYPE_OPTIONS,
  chapterConfigSave,
  chapterIdentityFieldSave,
  chapterVocabularyFieldSave,
  chapterVocabularyTerms,
  useChapterTypeSwitch,
} from "@repo/hooks/chapter-profile-model";
import {
  CHAPTER_TAB_COPY,
  chapterIdentityDraftOf,
  foundedYearProblem,
} from "@repo/hooks/chapter-tab";
import type { ArchetypeKey } from "@repo/org-archetypes";
import type { ReactNode } from "react";
import { CONTROL_WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { TwoColumns } from "../ui/two-columns";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { ViewOnly } from "@repo/ui/web/locked";
import { SectionHeader } from "@repo/ui/web/section-header";
import { tellAs } from "@repo/ui/web/toast";
import { SchoolAndCouncil } from "./chapter-profile-affiliations";
import {
  Choices,
  ConfigGate,
  ReadOnlyLine,
  SkeletonField,
} from "./chapter-profile-field";
import { SavedField } from "./saved-field";
import { SkeletonSection } from "./skeleton-section";

/**
 * Chapter profile's About the chapter pages on web (3F4, #7446): Identity
 * and founding, School and council, and Vocabulary, each saving through
 * the audited config PATCH with only the key it changed, so a page's
 * cached config never undoes another officer's newer save. The phone's are
 * in `apps/mobile/frapp/settings/chapter-profile-about.tsx`.
 */

/** A page's fields, two to a row where it has the room. */
function Fields({ children }: { children: ReactNode }) {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-x-6 fr:gap-y-3 fr:@two-up:grid-cols-2">
        {children}
      </div>
    </div>
  );
}

/** A page's fields while they are read. */
function FieldBars({ count }: { count: number }) {
  return (
    <Fields>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonField key={index} />
      ))}
    </Fields>
  );
}

/** A config save on its own (`chapterConfigSave`). */
function useConfigSave() {
  return chapterConfigSave(usePatchOrgConfig());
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
  const disabled = isOffline;
  const locked = !settings.canManage;
  const stored = chapterIdentityDraftOf(settings.branding);
  const field = chapterIdentityFieldSave(settings, save);
  return (
    <ConfigGate settings={settings} bars={<FieldBars count={4} />}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <Fields>
        {settings.lettersHidden ? null : (
          <div {...settingMark("greek-letters")}>
            <SavedField
              label={WORDS.greekLetters}
              value={stored.greekLetters}
              maxLength={8}
              placeholder={WORDS.greekLettersPlaceholder}
              disabled={disabled}
              locked={locked}
              onSave={field("greekLetters")}
            />
          </div>
        )}
        <div {...settingMark("designation")}>
          <SavedField
            label={WORDS.designation}
            value={stored.designation}
            placeholder={WORDS.designationPlaceholder}
            disabled={disabled}
            locked={locked}
            onSave={field("designation")}
          />
        </div>
        <div {...settingMark("school-short")}>
          <SavedField
            label={WORDS.schoolShort}
            value={stored.schoolShort}
            placeholder={WORDS.schoolShortPlaceholder}
            disabled={disabled}
            locked={locked}
            onSave={field("schoolShort")}
          />
        </div>
        <div {...settingMark("founded-year")}>
          <SavedField
            label={WORDS.foundedYear}
            value={stored.foundedYear}
            inputMode="numeric"
            maxLength={4}
            placeholder={WORDS.foundedYearPlaceholder}
            disabled={disabled}
            locked={locked}
            check={(next) =>
              foundedYearProblem(next, settings.branding.founded_at)
            }
            onSave={field("foundedYear")}
          />
        </div>
      </Fields>
    </ConfigGate>
  );
}

/**
 * School and council, then the organization's type. Switching resets modules
 * and vocabulary to the new type's defaults, so it asks first
 * (`CHAPTER_TAB_COPY.typeConfirm*`); roles and identity stay.
 */
export function TypeView({ settings }: { settings: ChapterProfileSettings }) {
  const patch = usePatchOrgConfig();
  const { isOffline } = useNetwork();
  const typeSwitch = useChapterTypeSwitch({
    settings,
    patch,
    say: tellAs("chapter-profile-about: line"),
    // Who is being asked about stays while the dialog fades out.
    keepWhileClosing: true,
  });
  const { next } = typeSwitch;
  return (
    <>
      <TwoColumns
        // First: a council's invite is answered here, and its notice opens
        // this page (#8916). The type beside it is picked once.
        first={<SchoolAndCouncil />}
        side={
          <ConfigGate
            settings={settings}
            bars={
              <SkeletonSection rows={CHAPTER_TYPE_OPTIONS.length} row={{}} />
            }
          >
            <div
              {...settingMark("organization-type")}
              className="fr:flex fr:flex-col fr:gap-1"
            >
              <SectionHeader
                title={WORDS.organizationType}
                action={
                  settings.canManage ? undefined : (
                    <ViewOnly why={WORDS.readOnly} />
                  )
                }
              />
              <Choices<ArchetypeKey>
                label={WORDS.organizationType}
                value={settings.archetype.key}
                options={CHAPTER_TYPE_OPTIONS}
                editable={settings.canManage && !isOffline && !patch.isPending}
                onChange={typeSwitch.ask}
              />
            </div>
          </ConfigGate>
        }
      />
      <Dialog
        track="chapter-profile-about: type confirm title"
        open={typeSwitch.open}
        onOpenChange={(open) => {
          if (!open) typeSwitch.close();
        }}
        title={CHAPTER_TAB_COPY.typeConfirmTitle(next)}
        line={CHAPTER_TAB_COPY.typeConfirmBody(next)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onClick={typeSwitch.close}
            />
            <Button
              label={CHAPTER_TAB_COPY.typeConfirmAction}
              variant="main"
              onClick={typeSwitch.confirm}
            />
          </>
        }
      />
    </>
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
  const disabled = isOffline;
  const locked = !settings.canManage;
  const saveWord = chapterVocabularyFieldSave(save);
  return (
    <ConfigGate settings={settings} bars={<FieldBars count={6} />}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <div {...settingMark("vocabulary")}>
        <Fields>
          {chapterVocabularyTerms(settings).map((term) => {
            const fields = term.fields.map((field) => (
              <SavedField
                key={field.key}
                label={field.label}
                value={field.value}
                placeholder={field.placeholder}
                disabled={disabled}
                locked={locked}
                onSave={saveWord(field.key)}
              />
            ));
            return term.grouped ? (
              <section
                key={term.id}
                {...settingMark(vocabularySettingId(term.id))}
                className="fr:col-span-full fr:mt-2 fr:flex fr:flex-col fr:gap-3"
              >
                <SectionHeader title={term.title} />
                <Fields>{fields}</Fields>
              </section>
            ) : (
              <div key={term.id} {...settingMark(vocabularySettingId(term.id))}>
                {fields}
              </div>
            );
          })}
        </Fields>
      </div>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {CHAPTER_TAB_COPY.vocabularyHint(settings.archetype)}
      </p>
    </ConfigGate>
  );
}
