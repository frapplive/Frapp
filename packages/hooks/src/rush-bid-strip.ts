import type { RushWriteFailed } from "./rush-work";
import { useState } from "react";
import {
  BID_WORDS,
  RUSH_BID_RESCIND_REASON_MAX,
  sortRushStages,
} from "@repo/validation";
import {
  RUSH_BID_STRIP_WORDS as STRIP,
  RUSH_BID_WORDS,
  rushAcceptanceEmailProblem,
  rushBidActions,
  rushBidBadge,
  rushBidLines,
  rushBidMain,
  rushBidStatus,
} from "./rush-bids";
import {
  rushMovableStages,
  rushStageLabel,
  type RushPipelineAccess,
} from "./rush-pipeline";
import { useBidRushCandidate } from "./use-rush";
import {
  useConfirmRushAcceptance,
  useRecordRushAcceptance,
  useRecordRushDecline,
  useRescindRushBid,
  type RushPipelineCandidate,
  type RushStage,
} from "./use-rush-pipeline";

/**
 * The bid on a prospect (R15Recruit), everything web's and the phone's
 * `frapp/recruitment/bid-strip.tsx` share: the strip's line, which main
 * button and which "..." rows the bid gets, the writes behind them, and the
 * acceptance and rescind questions' state. Each app keeps only its drawing
 * (buttons, menus, dialogs, symbols) and says a toast its own way, passed in
 * as `onToast` and `onError`.
 */

/** A toast's line, said the app's own way. */
export type RushBidToast = (line: string) => void;

/** The strip under a prospect's name: its symbol, symbol word and line. */
export interface RushProspectStripView {
  status: "waiting" | "done" | "excused";
  /** The state's name on the symbol: "Bid extended", "Waiting to confirm". */
  word: string;
  lead: string;
  detail: string | null;
  /**
   * A quiet line under the strip (#6561): "Leo said it wasn't them" on an
   * open bid whose recorded yes the prospect disowned, or the note they left
   * with their no (the API sends it to `rush:manage` holders only).
   */
  aside: string | null;
}

/**
 * Where a prospect's bid stands, or why they were closed. A bid's strip
 * leads, since an open bid outranks a follow-up. `null` before a bid on an
 * open prospect.
 */
export function rushProspectStrip(
  candidate: RushPipelineCandidate,
  stages: readonly RushStage[],
  today: string,
): RushProspectStripView | null {
  const bid = rushBidLines(candidate, today);
  const status = rushBidStatus(candidate);
  const badge = rushBidBadge(candidate);
  if (bid && status && badge) {
    return {
      status,
      word: badge.label,
      lead: bid.title,
      detail: bid.detail,
      aside: rushBidAside(candidate),
    };
  }
  const current = stages.find((stage) => stage.key === candidate.stage);
  if (current?.category !== "closed") return null;
  // The Stage row's own words, so the strip and the row name it alike.
  return {
    status: "excused",
    word: current.label,
    lead: rushStageLabel(stages, candidate),
    detail: null,
    aside: null,
  };
}

/**
 * The bid's quiet line for the chair: a disowned recording while the bid is
 * still out, or the decline note under Declined.
 */
function rushBidAside(candidate: RushPipelineCandidate): string | null {
  if (candidate.bid_state === "extended" && candidate.bid_disowned_at) {
    return BID_WORDS.disownedFlag(candidate.display_name);
  }
  const note = candidate.bid_decline_note?.trim();
  if (candidate.bid_state === "declined" && note) {
    return BID_WORDS.declineNote(note);
  }
  return null;
}

/** The first working stage, where Reopen puts a closed prospect back. */
export function rushReopenStage(
  stages: readonly RushStage[],
): RushStage | null {
  return (
    sortRushStages(
      rushMovableStages(stages).filter((stage) => stage.category !== "closed"),
    )[0] ?? null
  );
}

/** The toast once an acceptance is confirmed. */
export function rushConfirmedLine(name: string, inviteSent: boolean): string {
  return `${RUSH_BID_WORDS.confirmed(name)}. ${
    inviteSent
      ? RUSH_BID_WORDS.confirmedInvited
      : RUSH_BID_WORDS.confirmedNotInvited
  }`;
}

/** The toast once an acceptance is recorded. */
export function rushRecordedLine(name: string, emailed: boolean): string {
  return `${RUSH_BID_WORDS.recorded}. ${
    emailed
      ? RUSH_BID_WORDS.recordedEmailed(name)
      : RUSH_BID_WORDS.recordedNotEmailed
  }`;
}

/** The rescind reason's count under its field ("12 of 200"). */
export function rushRescindCount(reason: string): string {
  return `${reason.length} of ${RUSH_BID_RESCIND_REASON_MAX}`;
}

/** Which row a bid's menu holds; each app gives it its own symbol. */
export type RushBidRowKind =
  "accepted" | "declined" | "rescind" | "extend" | "close" | "reopen";

/** One row of a bid's menu, before an app draws it. */
export interface RushBidRow {
  kind: RushBidRowKind;
  label: string;
  onSelect: () => void;
  /** Destroys something: red, and last. */
  danger?: true;
}

/**
 * One row as an app's menu takes it, with that app's symbol for its kind.
 * `danger` is set only on the rescind row.
 */
export function rushBidMenuEntry<Icon>(
  row: RushBidRow,
  icons: Record<RushBidRowKind, Icon>,
): {
  label: string;
  track?: string;
  icon: Icon;
  onSelect: () => void;
  danger?: true;
} {
  return {
    label: row.label,
    track: `Bid: ${row.kind}`,
    icon: icons[row.kind],
    onSelect: row.onSelect,
    ...(row.danger ? { danger: true as const } : {}),
  };
}

/**
 * The bid's three menus (`useRushBidStrip`'s rows) as each app's menu
 * entries, with its own icons: Record an answer's menu, separator kept, the
 * header's "..." rows, and its red Rescind.
 */
export function rushBidMenus<Icon>(
  bid: {
    answerMenu: readonly (RushBidRow | "separator")[];
    entries: readonly RushBidRow[];
    danger: readonly RushBidRow[];
  },
  icons: Record<RushBidRowKind, Icon>,
) {
  const entry = (row: RushBidRow) => rushBidMenuEntry(row, icons);
  return {
    answerMenu: bid.answerMenu.map((row) =>
      row === "separator" ? row : entry(row),
    ),
    entries: bid.entries.map(entry),
    danger: bid.danger.map(entry),
  };
}

/** What each app's `useProspectBid` hands the prospect's header. */
export type RushProspectBid<Node, Entry> = {
  /** The main button, when the bid or Reopen takes it. */
  action: Node | null;
  /** Rows for the header's "...", in the order they go. */
  entries: Entry[];
  /** The rescind row, red and last of the "...". */
  danger: Entry[];
  /** The questions (and, on the phone, the answer sheet) they open. */
  dialogs: Node;
};

/** What a prospect's bid is drawn from, on either app. */
export interface RushProspectBidInput {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  access: RushPipelineAccess;
  viewerId: string | null;
  /** The paid-write hold's reason, or `null` when writes are open. */
  hold: string | null;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
}

/** Which question is open; `answer` is the phone's Record an answer sheet. */
export type RushBidAsking = "answer" | "accept" | "decline" | "rescind" | null;

/**
 * The prospect's bid and closing, before an app draws them: the one main
 * button when the bid or a closed prospect has one, the rest for the
 * header's "...", and the questions they open.
 *
 * - **Confirm** a recorded acceptance (`rush:manage`).
 * - **Record an answer** on an open bid: Accepted asks for their email for
 *   the one-tap confirmation; Declined asks first, since it ends the bid;
 *   Rescind the bid (`rush:manage`) is red and last, and asks why.
 * - **Extend again** on an expired bid; a first bid is "..."'s Extend bid.
 * - **Reopen** a closed prospect (`rush:add`), back to the first working
 *   stage: no read says which stage they left (#7476). Quiet, as drawn.
 * - **Close prospect** in "...", with the closed-reason question.
 *
 * The words of every question are today's (`RUSH_BID_WORDS`); #5932 is
 * Paul's. Every write keeps today's gates: the role's key and an open paid
 * write.
 */
export function useRushBidStrip({
  candidate,
  stages,
  access,
  viewerId,
  hold,
  onMove,
  onToast,
  onError,
}: RushProspectBidInput & { onToast: RushBidToast; onError: RushWriteFailed }) {
  const extend = useBidRushCandidate();
  const decline = useRecordRushDecline();
  const confirm = useConfirmRushAcceptance();
  const rescind = useRescindRushBid();
  const [asking, setAsking] = useState<RushBidAsking>(null);
  const writable = hold === null;
  const name = candidate.display_name;
  const actions = rushBidActions(candidate, access, viewerId);
  const main = rushBidMain(candidate, actions);
  const current = stages.find((stage) => stage.key === candidate.stage);
  const closed =
    current?.category === "closed" && candidate.bid_state !== "accepted";
  const reopenTo = closed && access.move ? rushReopenStage(stages) : null;
  const closedStages = rushMovableStages(stages).filter(
    (stage) => stage.category === "closed",
  );

  const doExtend = () =>
    extend.mutate(candidate.id, {
      onError: onError(RUSH_BID_WORDS.failed.extend),
    });
  const doConfirm = () =>
    confirm.mutate(
      { candidateId: candidate.id },
      {
        onSuccess: (bid) => onToast(rushConfirmedLine(name, !!bid.invite_sent)),
        onError: onError(RUSH_BID_WORDS.failed.confirm),
      },
    );
  const doDecline = () => {
    setAsking(null);
    decline.mutate(
      { candidateId: candidate.id },
      { onError: onError(RUSH_BID_WORDS.failed.decline) },
    );
  };
  const doRescind = (reason: string) => {
    setAsking(null);
    rescind.mutate(
      { candidateId: candidate.id, reason },
      { onError: onError(RUSH_BID_WORDS.failed.rescind) },
    );
  };
  const doReopen = () => {
    if (reopenTo) onMove(candidate, [reopenTo]);
  };

  const answerRows: RushBidRow[] = [
    ...(actions.recordAcceptance
      ? [
          {
            kind: "accepted" as const,
            label: STRIP.accepted,
            onSelect: () => setAsking("accept"),
          },
        ]
      : []),
    ...(actions.recordDecline
      ? [
          {
            kind: "declined" as const,
            label: STRIP.declined,
            onSelect: () => setAsking("decline"),
          },
        ]
      : []),
  ];
  const rescindRow: RushBidRow[] = actions.rescind
    ? [
        {
          kind: "rescind",
          label: RUSH_BID_WORDS.rescindTitle,
          danger: true,
          onSelect: () => setAsking("rescind"),
        },
      ]
    : [];
  /** Record an answer's own menu: the answers, then Rescind, red and last. */
  const answerMenu: (RushBidRow | "separator")[] = [
    ...answerRows,
    ...(rescindRow.length > 0 ? ["separator" as const] : []),
    ...rescindRow,
  ];

  /** The main button: the bid's, else Reopen on a closed prospect. */
  const button: "confirm" | "answer" | "extendAgain" | "reopen" | null =
    main ?? (reopenTo ? "reopen" : null);

  const entries: RushBidRow[] = [];
  if (writable && actions.extend && main !== "extendAgain") {
    entries.push({
      kind: "extend",
      label: RUSH_BID_WORDS.extend,
      onSelect: doExtend,
    });
  }
  if (main === "confirm" && writable) entries.push(...answerRows);
  if (
    writable &&
    access.move &&
    !closed &&
    candidate.bid_state !== "accepted" &&
    closedStages.length > 0
  ) {
    entries.push({
      kind: "close",
      label: STRIP.close,
      onSelect: () => onMove(candidate, closedStages),
    });
  }
  // A closed prospect whose bid holds the main button reopens from "...".
  if (writable && reopenTo && main !== null) {
    entries.push({ kind: "reopen", label: STRIP.reopen, onSelect: doReopen });
  }
  // Rescind lives in the answer's own menu, as drawn.
  const danger: RushBidRow[] = writable && main !== "answer" ? rescindRow : [];

  return {
    name,
    writable,
    button,
    asking,
    setAsking,
    answerMenu,
    entries,
    danger,
    extend: { run: doExtend, pending: extend.isPending },
    confirm: { run: doConfirm, pending: confirm.isPending },
    decline: { run: doDecline, pending: decline.isPending },
    rescind: doRescind,
    reopen: doReopen,
  };
}

/**
 * Record an acceptance (R15Recruit, "Recording a yes"): one question, their
 * email for the one-tap confirmation, which only Frapp sees. Left empty, a
 * linked member's account email is used, else someone who manages
 * recruitment confirms it. A mistyped address is said under the field; a
 * refusal of the bid itself in a toast, with the question left open.
 */
export function useRushAcceptanceForm({
  candidate,
  onClose,
  onToast,
  onError,
}: {
  candidate: RushPipelineCandidate;
  onClose: () => void;
  onToast: RushBidToast;
  onError: RushWriteFailed;
}) {
  const record = useRecordRushAcceptance();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function submit() {
    if (record.isPending) return;
    const wrong = rushAcceptanceEmailProblem(email);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    record.mutate(
      { candidateId: candidate.id, email: email.trim() || null },
      {
        onSuccess: (bid) => {
          onClose();
          onToast(
            rushRecordedLine(candidate.display_name, !!bid.bid_confirm_emailed),
          );
        },
        // A refusal is about the bid (it expired, someone answered it),
        // not the address, so it is said as the other bid writes are.
        onError: onError(RUSH_BID_WORDS.failed.accept),
      },
    );
  }

  return {
    email,
    problem,
    pending: record.isPending,
    linked: candidate.user_id !== null,
    change: (next: string) => {
      setEmail(next);
      if (problem) setProblem(null);
    },
    submit,
    // Not while it's sent: closing would drop what it answers.
    close: () => {
      if (!record.isPending) onClose();
    },
  };
}

/**
 * Rescind (R15Recruit, "Rescinding a bid"): it asks why, up to 200
 * characters, and Rescind stays greyed until a reason is written.
 */
export function useRushRescindReason() {
  const [reason, setReason] = useState("");
  const typed = reason.trim();
  return {
    reason,
    setReason,
    typed,
    count: rushRescindCount(reason),
    /** Why Rescind is greyed, or `null` once a reason is written. */
    unmet: typed ? null : RUSH_BID_WORDS.rescindReasonNeeded,
  };
}
