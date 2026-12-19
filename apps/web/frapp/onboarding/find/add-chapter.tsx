"use client";

import { useState } from "react";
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
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { Picker, type PickerOption } from "../../ui/picker";
import { FindFrame } from "./find-frame";

const KINDS: readonly PickerOption<ArchetypeKey>[] = Object.values(
  ARCHETYPES,
).map((archetype) => ({
  value: archetype.key as ArchetypeKey,
  label: archetype.label,
}));

/**
 * Add your chapter, on web (#8311): a chapter the directory doesn't know,
 * typed as four fields in the phone's order (the organization, the chapter,
 * the school and its type), each under its name as Edit profile's are. The
 * phone's `add-chapter.tsx`. It opens with what was searched for as the
 * organization and the cursor on the next thing to type. Continue sits
 * under them at the trailing edge, grey until the three the chapter can't
 * be made without are in (`choiceByHand`); Enter in a field presses it. A
 * name that names a known organization takes its letters rule and first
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
  const choice = choiceByHand({ org, chapter, school, archetype: kind ?? "" });
  const complete = kind !== null && foundingChoiceIsComplete(choice);
  return (
    <FindFrame
      label={FIND_CHAPTER_WORDS.addTitle}
      title={FIND_CHAPTER_WORDS.addTitle}
      onBack={onBack}
    >
      <form
        noValidate
        className="fr:flex fr:flex-col fr:items-end fr:gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (complete) onChoose(choice);
        }}
      >
        <div className="fr:flex fr:flex-col fr:gap-5 fr:self-stretch">
          <Field label={FIND_CHAPTER_WORDS.org}>
            <TextField
              placeholder={FIND_CHAPTER_WORDS.orgExample}
              maxLength={CHAPTER_NAME_MAX_LENGTH}
              autoCapitalize="words"
              autoFocus={initialOrg.length === 0}
              value={org}
              onChange={(event) => setOrg(event.target.value)}
            />
          </Field>
          <Field label={FIND_CHAPTER_WORDS.chapter}>
            <TextField
              placeholder={FIND_CHAPTER_WORDS.chapterExample}
              maxLength={CHAPTER_NAME_MAX_LENGTH}
              autoCapitalize="words"
              autoFocus={initialOrg.length > 0}
              value={chapter}
              onChange={(event) => setChapter(event.target.value)}
            />
          </Field>
          <Field label={FIND_CHAPTER_WORDS.school}>
            <TextField
              placeholder={FIND_CHAPTER_WORDS.schoolExample}
              maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
              autoCapitalize="words"
              value={school}
              onChange={(event) => setSchool(event.target.value)}
            />
          </Field>
          <Field label={FIND_CHAPTER_WORDS.kind}>
            <Picker
              value={kind}
              options={KINDS}
              onChange={setKind}
              placeholder={FIND_CHAPTER_WORDS.kindExample}
              className="fr:self-start"
            />
          </Field>
        </div>
        {/* Enter in a field presses it, and says why while it can't be. */}
        <Button
          type="submit"
          variant="main"
          unmet={complete ? null : FIND_CHAPTER_WORDS.missing}
        >
          {FIND_CHAPTER_WORDS.next}
        </Button>
      </form>
    </FindFrame>
  );
}
