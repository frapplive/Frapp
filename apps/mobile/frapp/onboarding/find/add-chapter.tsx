import { useRef, useState } from "react";
import type { TextInput } from "react-native";
import {
  choiceByHand,
  foundingChoiceIsComplete,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { ARCHETYPES, type ArchetypeKey } from "@repo/org-archetypes";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
  FIND_CHAPTER_WORDS,
} from "@repo/validation";
import { ChoiceRow, TypeRow } from "../../calendar/form-rows";
import { Button } from "../../ui/button";
import { Group } from "../../ui/row";
import { FindFrame } from "./find-frame";

const KINDS = Object.values(ARCHETYPES).map((archetype) => ({
  value: archetype.key as ArchetypeKey,
  label: archetype.label,
}));

/**
 * Add your chapter, on the phone (#8311): a chapter the directory doesn't
 * know, typed in four rows of one group (the organization, the chapter,
 * the school and its type), as an event's or a task's form is. Web's
 * `add-chapter.tsx`. It opens with what was searched for as the
 * organization and the cursor on the next thing to type; the keyboard's
 * Next walks down the typed rows (the school's key is Done: its type is
 * picked, not typed), and Continue rides the keyboard, grey until the
 * three rows the chapter can't be made without are in (`choiceByHand`).
 * A name that names a known organization takes its letters rule and first
 * colour.
 *
 * It replaced "Describe your chapter", the form behind "Not listed" (Paul,
 * 2026-12-19).
 */
export function AddChapter({
  initialOrg,
  onBack,
  onChoose,
}: {
  /** What was typed into the search. */
  initialOrg: string;
  onBack: () => void;
  onChoose: (choice: FoundingChoice) => void;
}) {
  const [org, setOrg] = useState(initialOrg);
  const [chapter, setChapter] = useState("");
  const [school, setSchool] = useState("");
  const [kind, setKind] = useState<ArchetypeKey | null>(null);
  const chapterField = useRef<TextInput>(null);
  const schoolField = useRef<TextInput>(null);
  const choice = choiceByHand({ org, chapter, school, archetype: kind ?? "" });
  const complete = kind !== null && foundingChoiceIsComplete(choice);
  return (
    <FindFrame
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
          value={org}
          onChange={setOrg}
          placeholder={FIND_CHAPTER_WORDS.orgExample}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          names
          autoFocus={initialOrg.length === 0}
          onNext={() => chapterField.current?.focus()}
        />
        <TypeRow
          title={FIND_CHAPTER_WORDS.chapter}
          value={chapter}
          onChange={setChapter}
          placeholder={FIND_CHAPTER_WORDS.chapterExample}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          names
          autoFocus={initialOrg.length > 0}
          fieldRef={chapterField}
          onNext={() => schoolField.current?.focus()}
        />
        <TypeRow
          title={FIND_CHAPTER_WORDS.school}
          value={school}
          onChange={setSchool}
          placeholder={FIND_CHAPTER_WORDS.schoolExample}
          maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
          names
          fieldRef={schoolField}
        />
        <ChoiceRow
          title={FIND_CHAPTER_WORDS.kind}
          value={kind}
          options={KINDS}
          onChange={setKind}
          placeholder={FIND_CHAPTER_WORDS.kindExample}
        />
      </Group>
    </FindFrame>
  );
}
