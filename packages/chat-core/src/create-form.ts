import { CREATE_CARD_WORDS } from "@repo/validation";
import type { DispatchResult } from "./dispatch";
import { canSendAgain, type ActionFailure } from "./failed-send-notice";

/**
 * What the plus's Event and Task forms share between web and the phone, so
 * the two can't drift: how a form reads its post's answer. Each app keeps
 * its own error reporting and toast. New event's draft is `event-form.ts`,
 * New task's `task-form.ts`, and the Poll form's `poll-draft.ts`.
 */

/** What a plus form does with its post's answer. */
export type CreateFormOutcome =
  { failure: ActionFailure } | { failure: null; lasting: string | null };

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
    return {
      failure: {
        line: result.error || CREATE_CARD_WORDS.postFailed,
        retry: canSendAgain(result.cause),
      },
    };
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
 * wrong, for the form to say, or `null` when it closes. A throw
 * comes from cache bookkeeping after the request went out, so it is
 * reported and reads as unconfirmed, never as failed.
 */
export async function postFromForm(
  post: () => Promise<DispatchResult>,
  unconfirmed: string,
  sinks: CreateFormSinks,
): Promise<ActionFailure | null> {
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
