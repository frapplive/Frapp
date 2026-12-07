import { CREATE_CARD_WORDS } from "@repo/validation";
import type { DispatchResult, TaskInput } from "./dispatch";

/**
 * What the plus's Poll, Event and Task forms share between web
 * (`create-pane.tsx`) and the phone (`create-screen.tsx`), so the two can't
 * drift: the Task form's draft and its readiness rule, and how a form reads
 * its post's answer. Each app keeps its own fields, error reporting and
 * toast. The Event form's draft is `event-quick-draft.ts`; the Poll form's,
 * `poll-draft.ts`.
 */

/** The Task form's draft: what it names, who it's for, when it's due. */
export type TaskDraft = {
  title: string;
  assigneeId: string | null;
  /** `YYYY-MM-DD`, or `null` for no due date. */
  due: string | null;
};

export const emptyTaskDraft = (): TaskDraft => ({
  title: "",
  assigneeId: null,
  due: null,
});

/**
 * Whether the Task form can post, and what: a name first, then someone it's
 * for, each greyed with its reason until then, the way `/task` makes it.
 */
export function checkTaskDraft(
  draft: TaskDraft,
): { ok: true; input: TaskInput } | { ok: false; problem: string } {
  const title = draft.title.trim();
  if (!title) return { ok: false, problem: CREATE_CARD_WORDS.needsTaskName };
  if (!draft.assigneeId) {
    return { ok: false, problem: CREATE_CARD_WORDS.needsAssignee };
  }
  return {
    ok: true,
    input: { title, assignee_id: draft.assigneeId, due_date: draft.due },
  };
}

/** What a plus form does with its post's answer. */
export type CreateFormOutcome =
  { failure: string } | { failure: null; lasting: string | null };

/**
 * How the plus's Event and Task forms read a post through `postEvent` or
 * `postTask`, as today's plus reads it: a refusal keeps the form open and
 * says why (`failure`); a write that committed with a lost card, or whose
 * answer was lost, closes the form and says so in a toast that stays until
 * closed (`lasting`), so nobody makes it twice. Neither can be pieced
 * together later.
 */
export function createFormOutcome(
  result: DispatchResult,
  unconfirmed: string,
): CreateFormOutcome {
  if (!result.ok) {
    return { failure: result.error || CREATE_CARD_WORDS.postFailed };
  }
  if (result.unconfirmed) {
    return { failure: null, lasting: result.warning ?? unconfirmed };
  }
  return { failure: null, lasting: result.warning ?? null };
}

/** Where each app sends what a form's post leaves to say. */
export interface CreateFormSinks {
  /** A throw, for error reporting. */
  report: (error: unknown) => void;
  /** A line that stays until it is closed. */
  lasting: (line: string) => void;
}

/**
 * Posts a form and reads the answer by {@link createFormOutcome}: what went
 * wrong, for the form to keep showing, or `null` when it closes. A throw
 * comes from cache bookkeeping after the request went out, so it is
 * reported and reads as unconfirmed, never as failed.
 */
export async function postFromForm(
  post: () => Promise<DispatchResult>,
  unconfirmed: string,
  sinks: CreateFormSinks,
): Promise<string | null> {
  let result: DispatchResult;
  try {
    result = await post();
  } catch (error) {
    sinks.report(error);
    result = { ok: true, unconfirmed: true };
  }
  const outcome = createFormOutcome(result, unconfirmed);
  if (outcome.failure !== null) return outcome.failure;
  if (outcome.lasting) sinks.lasting(outcome.lasting);
  return null;
}
