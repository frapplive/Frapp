import { useState } from "react";
import { failureLine } from "./error-copy";
import {
  actionFailure,
  type ActionFailure,
  type Tell,
} from "./use-failure-line";
import { EVENT_PAGE_WORDS, type EventPageExcuse } from "./event-page";
import type {
  useDecideEventExcuse,
  useEditEventExcuse,
  useSendEventExcuse,
  useWithdrawEventExcuse,
} from "./use-event-excuses";

/**
 * What an event's excuses do above their drawing, for web's and the
 * phone's `frapp/events/event-excuses.tsx`: the organizer's Decline and
 * Approve, the member's Withdraw, and Ask to be excused's reason and save.
 * Each platform draws them its own way; `tell` is each platform's. The
 * writes come in from `@repo/hooks` (`useDecideEventExcuse` and the rest),
 * called by each platform, so a spec standing in for them there stands in
 * for them here too.
 */

type ExcuseDecision = "APPROVED" | "DECLINED";

/** "Excuses · 1 to decide": the header's count, none with nothing waiting. */
export function eventExcusesCount(toDecide: number): string | undefined {
  return toDecide > 0 ? EVENT_PAGE_WORDS.toDecide(toDecide) : undefined;
}

/**
 * The organizer's decisions: which one is on its way (one at a time), and
 * making one, with the failure said in the error toast.
 */
export function useEventExcuseDecisions(
  mutation: ReturnType<typeof useDecideEventExcuse>,
  eventId: string,
  tell: Tell,
): {
  /** A decision is on its way. */
  busy: boolean;
  pending: (row: EventPageExcuse, decision: ExcuseDecision) => boolean;
  decide: (row: EventPageExcuse, decision: ExcuseDecision) => void;
} {
  const [deciding, setDeciding] = useState<string | null>(null);
  return {
    busy: deciding !== null,
    pending: (row, decision) => deciding === `${row.userId}:${decision}`,
    decide: (row, decision) => {
      setDeciding(`${row.userId}:${decision}`);
      mutation.mutate(
        { eventId, userId: row.userId, decision },
        {
          onError: (error) =>
            tell(failureLine(error, EVENT_PAGE_WORDS.decideFailed), "failed"),
          onSettled: () => setDeciding(null),
        },
      );
    },
  };
}

/** The member's Withdraw on their own excuse, the failure said in the error
 * toast. */
export function withdrawMyExcuse(
  mutation: ReturnType<typeof useWithdrawEventExcuse>,
  eventId: string,
  tell: Tell,
): { pending: boolean; withdraw: () => void } {
  return {
    pending: mutation.isPending,
    withdraw: () =>
      mutation.mutate(
        { eventId },
        {
          onError: (error) =>
            tell(failureLine(error, EVENT_PAGE_WORDS.withdrawFailed), "failed"),
        },
      ),
  };
}

/**
 * Ask to be excused, or a sent excuse changed (`editing`, its reason): the
 * reason as typed, kept while it is closed so a slip doesn't lose it, its
 * title and its Send or Save, the save, and why it failed. Each
 * platform sends `trimmed` through `write` and calls `sent` or `failed`.
 */
export function useAskExcuse(
  send: ReturnType<typeof useSendEventExcuse>,
  edit: ReturnType<typeof useEditEventExcuse>,
  editing: string | null,
  open: boolean,
): {
  write:
    | ReturnType<typeof useSendEventExcuse>
    | ReturnType<typeof useEditEventExcuse>;
  reason: string;
  trimmed: string;
  /** Why the last send failed, for the error toast. */
  failure: ActionFailure | null;
  title: string;
  submitLabel: string;
  /** True when reopened onto typed text kept across a dismiss. */
  restored: boolean;
  type: (next: string) => void;
  clearFailure: () => void;
  /** Empties the kept draft and clears the restored banner. */
  discard: () => void;
  sent: () => void;
  failed: (error: unknown) => void;
} {
  const [typed, setTyped] = useState<string | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  const [restored, setRestored] = useState(false);
  const reason = typed ?? editing ?? "";
  const trimmed = reason.trim();
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setRestored(editing === null ? trimmed !== "" : reason !== editing);
    }
  }
  const discard = () => {
    setTyped(null);
    setRestored(false);
  };
  return {
    write: editing === null ? send : edit,
    reason,
    trimmed,
    failure,
    title: editing === null ? EVENT_PAGE_WORDS.ask : EVENT_PAGE_WORDS.askEdit,
    submitLabel:
      editing === null ? EVENT_PAGE_WORDS.send : EVENT_PAGE_WORDS.save,
    restored,
    type: setTyped,
    clearFailure: () => setFailure(null),
    discard,
    sent: discard,
    failed: (error) =>
      setFailure(
        actionFailure(error, failureLine(error, EVENT_PAGE_WORDS.sendFailed)),
      ),
  };
}
