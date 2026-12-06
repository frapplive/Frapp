import { CREATE_CARD_WORDS } from "@repo/validation";
import type { DispatchResult } from "./dispatch";

/** What a plus form does with its post's answer. */
export type CreateFormOutcome =
  { failure: string } | { failure: null; lasting: string | null };

/**
 * How the plus's Event and Task forms read a post through `postEvent` or
 * `postTask`, on web (`create-pane.tsx`) and the phone (`create-screen.tsx`)
 * alike, as today's plus reads it: a refusal keeps the form open and says
 * why (`failure`); a write that committed with a lost card, or whose answer
 * was lost, closes the form and says so in a toast that stays until closed
 * (`lasting`), so nobody makes it twice. Neither can be pieced together
 * later.
 *
 * A throw comes from cache bookkeeping after the request went out, so each
 * app reports it and passes `{ ok: true, unconfirmed: true }`: it reads as
 * unconfirmed, never as failed.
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
