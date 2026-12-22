import { useRef } from "react";
import type { TextInput } from "react-native";
import {
  ADD_CHAPTER_KINDS,
  addChapterChoice,
  type AddChapterDraft,
} from "@repo/hooks/find-chapter";
import type { FoundingChoice } from "@repo/hooks/founding";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
  FIND_CHAPTER_WORDS,
} from "@repo/validation";
import { ChoiceRow, TypeRow } from "../../calendar/form-rows";
import { Button } from "../../ui/button";
import { Group } from "../../ui/row";
import { OnboardingFrame } from "../onboarding-frame";

/**
 * Add your chapter, on the phone (#8311): a chapter the directory doesn't
 * know, typed in four rows of one group (the organization, the chapter,
 * the school and its type), as an event's or a task's form is. Web's
 * `add-chapter.tsx`. It opens with what was searched for as the
 * organization and the cursor on the next thing to type; the keyboard's
 * Next walks down the typed rows (the school's key is Done: its type is
 * picked, not typed), and Continue rides the keyboard, grey until the
 * three rows the chapter can't be made without are in (`addChapterChoice`).
 * A name that names a known organization takes its letters rule and first
 * colour.
 *
 * What is typed is the page's (`draft`), not the form's: Back to the search
 * and Add again finds it as it was left (`addChapterDraft`).
 *
 * It replaced "Describe your chapter", the form behind "Not listed" (Paul,
 * 2026-12-19).
 */
export function AddChapter({
  draft,
  onChange,
  onBack,
  onChoose,
}: {
  draft: AddChapterDraft;
  onChange: (next: AddChapterDraft) => void;
  onBack: () => void;
  onChoose: (choice: FoundingChoice) => void;
}) {
  const chapterField = useRef<TextInput>(null);
  const schoolField = useRef<TextInput>(null);
  const { choice, complete } = addChapterChoice(draft);
  // The cursor starts on the next thing to type.
  const named = draft.org.length > 0;
  return (
    <OnboardingFrame
      label={FIND_CHAPTER_WORDS.addTitle}
      title={FIND_CHAPTER_WORDS.addTitle}
      onBack={onBack}
      foot={
        <Button
          wide
          variant="main"
          label={FIND_CHAPTER_WORDS.next}
          unmet={complete ? null : FIND_CHAPTER_WORDS.missing}
          onPress={() => onChoose(choice)}
        />
      }
    >
      <Group>
        <TypeRow
          title={FIND_CHAPTER_WORDS.org}
          value={draft.org}
          onChange={(org) => onChange({ ...draft, org })}
          placeholder={FIND_CHAPTER_WORDS.orgExample}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          names
          autoFocus={!named}
          onNext={() => chapterField.current?.focus()}
        />
        <TypeRow
          title={FIND_CHAPTER_WORDS.chapter}
          value={draft.chapter}
          onChange={(chapter) => onChange({ ...draft, chapter })}
          placeholder={FIND_CHAPTER_WORDS.chapterExample}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          names
          autoFocus={named}
          fieldRef={chapterField}
          onNext={() => schoolField.current?.focus()}
        />
        <TypeRow
          title={FIND_CHAPTER_WORDS.school}
          value={draft.school}
          onChange={(school) => onChange({ ...draft, school })}
          placeholder={FIND_CHAPTER_WORDS.schoolExample}
          maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
          names
          fieldRef={schoolField}
        />
        <ChoiceRow
          title={FIND_CHAPTER_WORDS.kind}
          value={draft.kind}
          options={ADD_CHAPTER_KINDS}
          onChange={(kind) => onChange({ ...draft, kind })}
          placeholder={FIND_CHAPTER_WORDS.kindExample}
        />
      </Group>
    </OnboardingFrame>
  );
}
