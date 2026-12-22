"use client";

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
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { Picker } from "../../ui/picker";
import { OnboardingFrame } from "../onboarding-frame";

/**
 * Add your chapter, on web (#8311): a chapter the directory doesn't know,
 * typed as four fields in the phone's order (the organization, the chapter,
 * the school and its type), each under its name as Edit profile's are. The
 * phone's `add-chapter.tsx`. It opens with what was searched for as the
 * organization and the cursor on the next thing to type. Continue sits
 * under them at the trailing edge, grey until the three the chapter can't
 * be made without are in (`addChapterChoice`); Enter in a field presses it. A
 * name that names a known organization takes its letters rule and first
 * colour.
 *
 * What is typed is the page's (`draft`), not the form's: Back to the search
 * and Add again finds it as it was left, as does coming back from the
 * founder's colour step (`addChapterDraft`).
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
  const { choice, complete } = addChapterChoice(draft);
  // The cursor starts on the next thing to type.
  const named = draft.org.length > 0;
  return (
    <OnboardingFrame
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
              autoFocus={!named}
              value={draft.org}
              onChange={(event) =>
                onChange({ ...draft, org: event.target.value })
              }
            />
          </Field>
          <Field label={FIND_CHAPTER_WORDS.chapter}>
            <TextField
              placeholder={FIND_CHAPTER_WORDS.chapterExample}
              maxLength={CHAPTER_NAME_MAX_LENGTH}
              autoCapitalize="words"
              autoFocus={named}
              value={draft.chapter}
              onChange={(event) =>
                onChange({ ...draft, chapter: event.target.value })
              }
            />
          </Field>
          <Field label={FIND_CHAPTER_WORDS.school}>
            <TextField
              placeholder={FIND_CHAPTER_WORDS.schoolExample}
              maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
              autoCapitalize="words"
              value={draft.school}
              onChange={(event) =>
                onChange({ ...draft, school: event.target.value })
              }
            />
          </Field>
          <Field label={FIND_CHAPTER_WORDS.kind}>
            <Picker
              value={draft.kind}
              options={ADD_CHAPTER_KINDS}
              onChange={(kind) => onChange({ ...draft, kind })}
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
    </OnboardingFrame>
  );
}
