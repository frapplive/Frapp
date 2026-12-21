import { useState } from "react";
import { errorCopy } from "./error-copy";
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
 * Each platform draws them its own way; `toast` is each platform's. The
 * writes come in from `@repo/hooks` (`useDecideEventExcuse` and the rest),
 * called by each platform, so a spec standing in for them there stands in
 * for them here too.
 */

type Toast = (line: string) => void;
type ExcuseDecision = "APPROVED" | "DECLINED";

/** "Excuses · 1 to decide": the header's count, none with nothing waiting. */
export function eventExcusesCount(toDecide: number): string | undefined {
  return toDecide > 0 ? EVENT_PAGE_WORDS.toDecide(toDecide) : undefined;
}

/**
 * The organizer's decisions: which one is on its way (one at a time), and
 * making one, with the failure said in a toast.
 */
export function useEventExcuseDecisions(
  mutation: ReturnType<typeof useDecideEventExcuse>,
  eventId: string,
  toast: Toast,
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
            toast(`${EVENT_PAGE_WORDS.decideFailed} ${errorCopy(error)}`),
          onSettled: () => setDeciding(null),
        },
      );
    },
  };
}

/** The member's Withdraw on their own excuse, the failure said in a toast. */
export function withdrawMyExcuse(
  mutation: ReturnType<typeof useWithdrawEventExcuse>,
  eventId: string,
  toast: Toast,
): { pending: boolean; withdraw: () => void } {
  return {
    pending: mutation.isPending,
    withdraw: () =>
      mutation.mutate(
        { eventId },
        {
          onError: (error) =>
            toast(`${EVENT_PAGE_WORDS.withdrawFailed} ${errorCopy(error)}`),
        },
      ),
  };
}

/**
 * Ask to be excused, or a sent excuse changed (`editing`, its reason): the
 * reason as typed, kept while it is closed so a slip doesn't lose it, its
 * title and its Send or Save, the save, and the problem under it. Each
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
  problem: string | null;
  title: string;
  submitLabel: string;
  /** True when reopened onto typed text kept across a dismiss. */
  restored: boolean;
  type: (next: string) => void;
  clearProblem: () => void;
  /** Empties the kept draft and clears the restored banner. */
  discard: () => void;
  sent: () => void;
  failed: (error: unknown) => void;
} {
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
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
    problem,
    title: editing === null ? EVENT_PAGE_WORDS.ask : EVENT_PAGE_WORDS.askEdit,
    submitLabel:
      editing === null ? EVENT_PAGE_WORDS.send : EVENT_PAGE_WORDS.save,
    restored,
    type: (next) => {
      setTyped(next);
      if (problem) setProblem(null);
    },
    clearProblem: () => setProblem(null),
    discard,
    sent: discard,
    failed: (error) =>
      setProblem(`${EVENT_PAGE_WORDS.sendFailed} ${errorCopy(error)}`),
  };
}
