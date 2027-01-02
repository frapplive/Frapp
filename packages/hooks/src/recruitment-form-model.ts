import { useEffect, useRef, useState } from "react";
import {
  INTEREST_QUESTION_TYPES,
  newInterestFormId,
} from "./interest-form-questions";
import {
  findKeptDraft,
  hasKeptDraft,
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "./kept-drafts";
import {
  NEW_QUESTION,
  RECRUITMENT_WORDS as WORDS,
  newInterestQuestion,
  questionProblem,
  type useInterestFormEditor,
} from "./recruitment-settings";
import type { InterestFormQuestion } from "./use-interest-form";

/**
 * Settings › Chapter › Recruitment › Sign-up form's logic (3F9, #7451), one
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
 *
 * What isn't saved, because the save failed or the question isn't ready, is
 * kept for when it is opened again (`restored`), a new one for the next time
 * one is added. It is kept by the question's own id, so several wait apart.
 * One on its way isn't kept: the form's list has it, and adding another opens
 * an empty one.
 */
export function useInterestQuestionDraft(
  item: string,
  editor: Pick<Editor, "questions" | "saveQuestion">,
  locked: boolean,
) {
  const keys = useKeptDraftKeys();
  const keyOf = (id: string) => keys.draft(`interest-question:${id}`);
  const onForm = (id: string) =>
    editor.questions.find((question) => question.id === id);
  const fresh = (id: string): InterestFormQuestion | null =>
    onForm(id) ?? (item === NEW_QUESTION ? newInterestQuestion() : null);
  const [opening] = useState(() =>
    item === NEW_QUESTION
      ? findKeptDraft<InterestFormQuestion>(
          keyOf(""),
          (question) => !onForm(question.id),
        )
      : readKeptDraft<InterestFormQuestion>(keyOf(item)),
  );
  const [draft, setDraft] = useState(() => opening ?? fresh(item));
  const [touched, setTouched] = useState(false);
  const id = draft?.id ?? item;
  const kept = useKeptFormDraft(
    `interest-question:${id}`,
    draft !== null,
    draft,
    { restoredAtMount: opening !== undefined },
  );
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  });
  const sent = useRef<InterestFormQuestion | null>(null);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  // Typed in since its field was last left.
  const typed = useRef(false);
  const options = draft?.options ?? [];

  /** The question as changed: shown at once, saved once it's ready. */
  const commit = (next: InterestFormQuestion) => {
    typed.current = false;
    setDraft(next);
    setTouched(true);
    if (locked || questionProblem(next)) return;
    sent.current = next;
    kept.hold();
    void editor.saveQuestion(next).then((saved) => {
      // A later change is on its way, and says what becomes of both.
      if (sent.current !== next) return;
      if (saved && latest.current === next) {
        if (here.current) kept.discard();
        return;
      }
      // It failed, or was changed since it was sent: that is still to be
      // saved. One opened again meanwhile may have kept a newer change.
      if (!hasKeptDraft(keyOf(id))) kept.release();
    });
  };
  /** A typed change, saved as its field is left (`leaveField`). */
  const edit = (patch: Partial<InterestFormQuestion>) => {
    if (!draft) return;
    typed.current = true;
    setDraft({ ...draft, ...patch });
  };
  /** A field was left, which saves the question where the form hasn't it. */
  const leaveField = () => {
    if (!draft) return;
    typed.current = false;
    if (JSON.stringify(draft) !== JSON.stringify(onForm(id))) commit(draft);
  };
  // Back, and a window that closes, take the question away with the cursor
  // still in a field, and no blur says so.
  const gone = useRef(() => {});
  useEffect(() => {
    gone.current = () => {
      if (typed.current) leaveField();
    };
  });
  useEffect(() => () => gone.current(), []);

  return {
    draft,
    problem: draft && touched ? questionProblem(draft) : null,
    /** Already on the form, rather than new here. */
    onForm: onForm(id) !== undefined,
    options,
    /** It opened on what an earlier visit couldn't save. */
    restored: kept.restored,
    discard: () => {
      kept.discard();
      typed.current = false;
      setDraft(fresh(id));
      setTouched(false);
    },
    /** It was deleted, so nothing of it is kept. */
    forget: () => {
      typed.current = false;
      kept.drop();
    },
    commit,
    /** `forDiscard`: left to press Discard, which throws it away instead. */
    leaveField: (forDiscard = false) => {
      if (!forDiscard) leaveField();
    },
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
