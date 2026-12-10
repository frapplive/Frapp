import { useState } from "react";
import {
  INTEREST_QUESTION_TYPES,
  newInterestFormId,
} from "./interest-form-questions";
import {
  NEW_QUESTION,
  RECRUITMENT_WORDS as WORDS,
  newInterestQuestion,
  questionProblem,
  type useInterestFormEditor,
} from "./recruitment-settings";
import type { InterestFormQuestion } from "./use-interest-form";

/**
 * Settings › Chapter › Recruitment › Interest form's logic (3F9, #7451), one
 * model for web's view (`apps/web/frapp/settings/recruitment-form.tsx`) and
 * the phone's screens (`apps/mobile/frapp/settings/recruitment-form.tsx`).
 * Each app draws its own fields and passes in whether the viewer is locked
 * out (no `rush:manage`, or offline).
 */

type Editor = ReturnType<typeof useInterestFormEditor>;

/** The kinds a question can be, as the kind picker lists them. */
export const INTEREST_QUESTION_KINDS = INTEREST_QUESTION_TYPES.map((entry) => ({
  value: entry.type,
  label: entry.label,
}));

/** Why Add question is held: the form is full, or the viewer is offline. */
export function addQuestionUnmet(
  editor: Pick<Editor, "questionsFull">,
  offline: boolean,
): string | null {
  return editor.questionsFull
    ? WORDS.questionsFull
    : offline
      ? WORDS.offline
      : null;
}

/**
 * One question being edited (`item` is its id, or `NEW_QUESTION`). A change
 * shows at once and saves the whole list once the question is ready; until
 * then `problem` says why, but only after the first change. `draft` is null
 * when the question is gone from the form.
 */
export function useInterestQuestionDraft(
  item: string,
  editor: Pick<Editor, "questions" | "saveQuestion">,
  locked: boolean,
) {
  const [draft, setDraft] = useState<InterestFormQuestion | null>(() => {
    const saved = editor.questions.find((question) => question.id === item);
    return saved ? saved : item === NEW_QUESTION ? newInterestQuestion() : null;
  });
  const [touched, setTouched] = useState(false);
  const options = draft?.options ?? [];

  /** The question as changed: shown at once, saved once it's ready. */
  const commit = (next: InterestFormQuestion) => {
    setDraft(next);
    setTouched(true);
    if (locked || questionProblem(next)) return;
    void editor.saveQuestion(next);
  };
  /** A typed change, saved on blur through `commit`. */
  const edit = (patch: Partial<InterestFormQuestion>) => {
    if (draft) setDraft({ ...draft, ...patch });
  };

  return {
    draft,
    problem: draft && touched ? questionProblem(draft) : null,
    /** Already on the form, rather than new here. */
    onForm:
      draft !== null &&
      editor.questions.some((question) => question.id === draft.id),
    options,
    commit,
    setTitle: (title: string) => edit({ title }),
    setOption: (id: string, label: string) =>
      edit({
        options: options.map((option) =>
          option.id === id ? { ...option, label } : option,
        ),
      }),
    addOption: () =>
      edit({ options: [...options, { id: newInterestFormId(), label: "" }] }),
    removeOption: (id: string) => {
      if (draft) {
        commit({
          ...draft,
          options: options.filter((each) => each.id !== id),
        });
      }
    },
  };
}
