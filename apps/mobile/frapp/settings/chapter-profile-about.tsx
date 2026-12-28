import { StyleSheet, View } from "react-native";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  usePatchOrgConfig,
  type ChapterProfileSettings,
} from "@repo/hooks";
import {
  settingTestId,
  vocabularySettingId,
} from "@repo/hooks/settings-search";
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
import { CONTROL_WORDS } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { tellAs } from "@repo/ui/phone/toast";
import { SchoolAndCouncil } from "./chapter-profile-affiliations";
import { Choices, ConfigGate, ReadOnlyLine } from "./chapter-profile-field";
import { SavedField } from "./saved-field";
import { GroupNote } from "@repo/ui/phone/group";

/**
 * Chapter profile's About the chapter screens on the phone (3F4, #7446),
 * mirroring web's `apps/web/frapp/settings/chapter-profile-about.tsx`:
 * Identity and founding, School and council and Vocabulary, each field
 * saving through the audited config PATCH with only its own key.
 */

/** A config save on its own (`chapterConfigSave`). */
function useConfigSave() {
  return chapterConfigSave(usePatchOrgConfig());
}

/** Web's `IdentityView`. */
export function IdentityScreen({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const save = useConfigSave();
  const { isOffline } = useConnection();
  const disabled = isOffline;
  const locked = !settings.canManage;
  const stored = chapterIdentityDraftOf(settings.branding);
  const field = chapterIdentityFieldSave(settings, save);
  return (
    <ConfigGate settings={settings} rows={4}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <View style={styles.fields}>
        {settings.lettersHidden ? null : (
          <View testID={settingTestId("greek-letters")}>
            <SavedField
              label={WORDS.greekLetters}
              value={stored.greekLetters}
              maxLength={8}
              placeholder={WORDS.greekLettersPlaceholder}
              disabled={disabled}
              locked={locked}
              onSave={field("greekLetters")}
            />
          </View>
        )}
        <View testID={settingTestId("designation")}>
          <SavedField
            label={WORDS.designation}
            value={stored.designation}
            placeholder={WORDS.designationPlaceholder}
            disabled={disabled}
            locked={locked}
            onSave={field("designation")}
          />
        </View>
        <View testID={settingTestId("school-short")}>
          <SavedField
            label={WORDS.schoolShort}
            value={stored.schoolShort}
            placeholder={WORDS.schoolShortPlaceholder}
            disabled={disabled}
            locked={locked}
            onSave={field("schoolShort")}
          />
        </View>
        <View testID={settingTestId("founded-year")}>
          <SavedField
            label={WORDS.foundedYear}
            value={stored.foundedYear}
            keyboardType="number-pad"
            maxLength={4}
            placeholder={WORDS.foundedYearPlaceholder}
            disabled={disabled}
            locked={locked}
            check={(next) =>
              foundedYearProblem(next, settings.branding.founded_at)
            }
            onSave={field("foundedYear")}
          />
        </View>
      </View>
    </ConfigGate>
  );
}

/** Web's `TypeView`: a pick asks first, since it resets modules and words. */
export function TypeScreen({ settings }: { settings: ChapterProfileSettings }) {
  const patch = usePatchOrgConfig();
  const { isOffline } = useConnection();
  const typeSwitch = useChapterTypeSwitch({
    settings,
    patch,
    say: tellAs("chapter-profile-about: line"),
    keepWhileClosing: false,
  });
  const { next } = typeSwitch;
  return (
    <>
      {/* First: a council's invite is answered here, and its notice opens
          this page (#8916). The type under it is picked once. */}
      <SchoolAndCouncil />
      <ConfigGate settings={settings} rows={5}>
        {settings.canManage ? null : <ReadOnlyLine />}
        <View testID={settingTestId("organization-type")}>
          <SectionHeader title={WORDS.organizationType} />
          <Choices<ArchetypeKey>
            label={WORDS.organizationType}
            value={settings.archetype.key}
            options={CHAPTER_TYPE_OPTIONS}
            editable={settings.canManage && !isOffline && !patch.isPending}
            onChange={typeSwitch.ask}
          />
        </View>
        <Dialog
          track="chapter-profile-about: type confirm title"
          open={typeSwitch.open}
          onClose={typeSwitch.close}
          title={CHAPTER_TAB_COPY.typeConfirmTitle(next)}
          line={CHAPTER_TAB_COPY.typeConfirmBody(next)}
          actions={
            <>
              <Button label={CONTROL_WORDS.cancel} onPress={typeSwitch.close} />
              <Button
                variant="main"
                label={CHAPTER_TAB_COPY.typeConfirmAction}
                onPress={typeSwitch.confirm}
              />
            </>
          }
        />
      </ConfigGate>
    </>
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
  const disabled = isOffline;
  const locked = !settings.canManage;
  const saveWord = chapterVocabularyFieldSave(save);
  return (
    <ConfigGate settings={settings} rows={6}>
      {settings.canManage ? null : <ReadOnlyLine />}
      <View testID={settingTestId("vocabulary")} style={styles.fields}>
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
            <View
              key={term.id}
              testID={settingTestId(vocabularySettingId(term.id))}
              style={styles.fields}
            >
              <SectionHeader title={term.title} />
              {fields}
            </View>
          ) : (
            <View
              key={term.id}
              testID={settingTestId(vocabularySettingId(term.id))}
            >
              {fields}
            </View>
          );
        })}
      </View>
      <GroupNote>
        {CHAPTER_TAB_COPY.vocabularyHint(settings.archetype)}
      </GroupNote>
    </ConfigGate>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space[3] },
});
