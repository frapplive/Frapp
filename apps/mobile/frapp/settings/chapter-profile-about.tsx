import { useState } from "react";
import { StyleSheet, View } from "react-native";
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
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { SectionHeader } from "../ui/section-header";
import { toast } from "../ui/toast";
import {
  Choices,
  ConfigGate,
  Footnote,
  ReadOnlyLine,
} from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * Chapter profile's About the chapter screens on the phone (3F4, #7446),
 * mirroring web's `apps/web/frapp/settings/chapter-profile-about.tsx`:
 * Identity and founding, School and council and Vocabulary, each field
 * saving through the audited config PATCH with only its own key.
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

/** Web's `IdentityView`. */
export function IdentityScreen({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const save = useConfigSave();
  const { isOffline } = useConnection();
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
      <View style={styles.fields}>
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
          keyboardType="number-pad"
          maxLength={4}
          placeholder={WORDS.foundedYearPlaceholder}
          disabled={disabled}
          check={(next) =>
            foundedYearProblem(next, settings.branding.founded_at)
          }
          onSave={field("foundedYear")}
        />
      </View>
    </ConfigGate>
  );
}

const TYPE_OPTIONS = Object.values(ARCHETYPES).map((archetype) => ({
  value: archetype.key,
  title: archetype.label,
  meta: archetype.council,
}));

/** Web's `TypeView`: a pick asks first, since it resets modules and words. */
export function TypeScreen({ settings }: { settings: ChapterProfileSettings }) {
  const patch = usePatchOrgConfig();
  const { isOffline } = useConnection();
  const [asking, setAsking] = useState<ArchetypeKey | null>(null);
  const confirm = () => {
    if (!asking) return;
    const key = asking;
    setAsking(null);
    patch
      .mutateAsync(chapterArchetypeSwitchPatch(key))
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
        onChange={setAsking}
      />
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={CHAPTER_TAB_COPY.typeConfirmTitle(next)}
        line={CHAPTER_TAB_COPY.typeConfirmBody(next)}
        actions={
          <>
            <Button
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(null)}
            />
            <Button
              size="base"
              variant="main"
              label={CHAPTER_TAB_COPY.typeConfirmAction}
              onPress={confirm}
            />
          </>
        }
      />
    </ConfigGate>
  );
}

/** Web's `VocabularyView`: six words, Points term's two included. */
export function VocabularyScreen({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const save = useConfigSave();
  const { isOffline } = useConnection();
  const disabled = !settings.canManage || isOffline;
  const words = chapterVocabularyDraftOf(settings.vocabulary);
  return (
    <ConfigGate settings={settings} rows={6}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <View style={styles.fields}>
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
            <View key={term.id} style={styles.fields}>
              <SectionHeader title={term.title} />
              {fields}
            </View>
          ) : (
            fields
          );
        })}
      </View>
      <Footnote>{CHAPTER_TAB_COPY.vocabularyHint(settings.archetype)}</Footnote>
    </ConfigGate>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space[3] },
});
