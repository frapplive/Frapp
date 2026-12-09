"use client";

import { useState, type ReactNode } from "react";
import {
  Ban,
  Check,
  ChevronDown,
  CircleCheck,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import {
  RUSH_BID_STRIP_WORDS as STRIP,
  RUSH_BID_WORDS,
  rushAcceptanceEmailProblem,
  rushBidActions,
  rushBidBadge,
  rushBidLines,
  rushBidMain,
  rushBidStatus,
  rushMovableStages,
  rushStageLabel,
  useBidRushCandidate,
  useConfirmRushAcceptance,
  useRecordRushAcceptance,
  useRecordRushDecline,
  useRescindRushBid,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  RUSH_BID_RESCIND_REASON_MAX,
  sortRushStages,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { Menu, type MenuEntry } from "../ui/menu";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { failed } from "./failed";


/**
 * The strip under a prospect's header (R15Recruit): where their bid stands,
 * or why they were closed, in one line with its symbol, where the follow-up
 * strip sits. A bid's strip leads, since an open bid outranks a follow-up.
 * Nothing before a bid on an open prospect.
 */
export function ProspectStrip({
  candidate,
  stages,
  today,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  today: string;
}) {
  const bid = rushBidLines(candidate, today);
  const status = rushBidStatus(candidate);
  const badge = rushBidBadge(candidate);
  if (bid && status && badge) {
    return (
      <Strip
        status={status}
        word={badge.label}
        lead={bid.title}
        detail={bid.detail}
      />
    );
  }
  const current = stages.find((stage) => stage.key === candidate.stage);
  if (current?.category !== "closed") return null;
  // The Stage row's own words, so the strip and the row name it alike.
  const line = rushStageLabel(stages, candidate);
  return (
    <Strip status="excused" word={current.label} lead={line} detail={null} />
  );
}

function Strip({
  status,
  word,
  lead,
  detail,
}: {
  status: "waiting" | "done" | "excused";
  /** The state's name on the symbol: "Bid extended", "Waiting to confirm". */
  word: string;
  lead: string;
  detail: string | null;
}) {
  return (
    <div
      data-strip="bid"
      className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2.5"
    >
      <StatusSymbol status={status} word={word} className="fr:shrink-0" />
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
        <span className="fr:font-semibold">{lead}</span>
        {detail ? (
          <span className="fr:text-text-muted">{` · ${detail}`}</span>
        ) : null}
      </p>
    </div>
  );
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

/**
 * The prospect's bid and closing, as the header draws them (R15Recruit): the
 * one main button when the bid or a closed prospect has one, the rest behind
 * "...", and the dialogs they open.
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
 * The words of every dialog are today's (`RUSH_BID_WORDS`); #5932 is Paul's.
 * Every write keeps today's gates: the role's key and an open paid write.
 */
export function useProspectBid({
  candidate,
  stages,
  access,
  viewerId,
  hold,
  onMove,
}: {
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
}): {
  /** The header's main button, when the bid or Reopen takes it. */
  action: ReactNode | null;
  /** Rows for the header's "...", in the order they go. */
  entries: MenuEntry[];
  /** The rescind row, red and last of the "...". */
  danger: MenuEntry[];
  dialogs: ReactNode;
} {
  const extend = useBidRushCandidate();
  const decline = useRecordRushDecline();
  const confirm = useConfirmRushAcceptance();
  const rescind = useRescindRushBid();
  const [asking, setAsking] = useState<
    "accept" | "decline" | "rescind" | null
  >(null);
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
      onError: failed(RUSH_BID_WORDS.failed.extend),
    });
  const doConfirm = () =>
    confirm.mutate(
      { candidateId: candidate.id },
      {
        onSuccess: (bid) =>
          toast({
            line: `${RUSH_BID_WORDS.confirmed(name)}. ${
              bid.invite_sent
                ? RUSH_BID_WORDS.confirmedInvited
                : RUSH_BID_WORDS.confirmedNotInvited
            }`,
          }),
        onError: failed(RUSH_BID_WORDS.failed.confirm),
      },
    );

  const answerRows: MenuEntry[] = [
    ...(actions.recordAcceptance
      ? [
          {
            label: STRIP.accepted,
            icon: <Check />,
            onSelect: () => setAsking("accept"),
          },
        ]
      : []),
    ...(actions.recordDecline
      ? [
          {
            label: STRIP.declined,
            icon: <X />,
            onSelect: () => setAsking("decline"),
          },
        ]
      : []),
  ];
  const rescindRow: MenuEntry[] = actions.rescind
    ? [
        {
          label: RUSH_BID_WORDS.rescindTitle,
          icon: <Ban />,
          danger: true,
          onSelect: () => setAsking("rescind"),
        },
      ]
    : [];

  let action: ReactNode | null = null;
  const entries: MenuEntry[] = [];
  let danger: MenuEntry[] = writable ? rescindRow : [];
  if (main === "confirm") {
    action = (
      <Button
        variant="main"
        unmet={hold}
        pending={confirm.isPending}
        onClick={doConfirm}
      >
        {STRIP.confirm}
      </Button>
    );
    if (writable) entries.push(...answerRows);
  } else if (main === "answer") {
    if (writable) {
      action = (
        <Menu
          label={STRIP.recordAnswer}
          entries={[
            ...answerRows,
            ...(rescindRow.length > 0 ? ["separator" as const] : []),
            ...rescindRow,
          ]}
          trigger={
            <Button variant="main" pending={decline.isPending}>
              {STRIP.recordAnswer}
              <ChevronDown aria-hidden="true" className="fr:size-icon-small" />
            </Button>
          }
        />
      );
      // Rescind lives in the answer's menu, as drawn.
      danger = [];
    } else {
      action = (
        <Button variant="main" unmet={hold}>
          {STRIP.recordAnswer}
        </Button>
      );
    }
  } else if (main === "extendAgain") {
    action = (
      <Button
        variant="main"
        unmet={hold}
        pending={extend.isPending}
        onClick={doExtend}
      >
        {STRIP.extendAgain}
      </Button>
    );
  } else if (reopenTo) {
    action = (
      <Button
        unmet={hold}
        onClick={() => onMove(candidate, [reopenTo])}
      >
        {STRIP.reopen}
      </Button>
    );
  }

  if (writable && actions.extend && main !== "extendAgain") {
    entries.unshift({
      label: RUSH_BID_WORDS.extend,
      icon: <Send />,
      onSelect: doExtend,
    });
  }
  if (
    writable &&
    access.move &&
    !closed &&
    candidate.bid_state !== "accepted" &&
    closedStages.length > 0
  ) {
    entries.push({
      label: STRIP.close,
      icon: <CircleCheck />,
      onSelect: () => onMove(candidate, closedStages),
    });
  }
  // A closed prospect whose bid holds the main button reopens from "...".
  if (writable && reopenTo && main !== null) {
    entries.push({
      label: STRIP.reopen,
      icon: <RotateCcw />,
      onSelect: () => onMove(candidate, [reopenTo]),
    });
  }

  const dialogs = (
    <>
      <RecordAcceptanceDialog
        // Each opening starts empty; the keys differ from the rescind's,
        // which shares this fragment.
        key={asking === "accept" ? "accept-open" : "accept-shut"}
        candidate={candidate}
        open={asking === "accept"}
        onOpenChange={(open) => setAsking(open ? "accept" : null)}
      />
      <Dialog
        open={asking === "decline"}
        onOpenChange={(open) => setAsking(open ? "decline" : null)}
        title={RUSH_BID_WORDS.declineQuestion(name)}
        line={RUSH_BID_WORDS.declineLine}
        actions={
          <>
            <Button variant="quiet" onClick={() => setAsking(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="main"
              onClick={() => {
                setAsking(null);
                decline.mutate(
                  { candidateId: candidate.id },
                  { onError: failed(RUSH_BID_WORDS.failed.decline) },
                );
              }}
            >
              {RUSH_BID_WORDS.recordDecline}
            </Button>
          </>
        }
      />
      <RescindDialog
        key={asking === "rescind" ? "rescind-open" : "rescind-shut"}
        name={name}
        open={asking === "rescind"}
        onCancel={() => setAsking(null)}
        onRescind={(reason) => {
          setAsking(null);
          rescind.mutate(
            { candidateId: candidate.id, reason },
            { onError: failed(RUSH_BID_WORDS.failed.rescind) },
          );
        }}
      />
    </>
  );

  return { action, entries, danger, dialogs };
}

/**
 * Record an acceptance (R15Recruit, "Recording a yes"): one question, their
 * email for the one-tap confirmation, which only Frapp sees. Left empty, a
 * linked member's account email is used, else someone who manages
 * recruitment confirms it. A mistyped address is said under the field; a
 * refusal of the bid itself in a toast, with the dialog left open.
 */
function RecordAcceptanceDialog({
  candidate,
  open,
  onOpenChange,
}: {
  candidate: RushPipelineCandidate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const record = useRecordRushAcceptance();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const linked = candidate.user_id !== null;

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
          onOpenChange(false);
          toast({
            line: `${RUSH_BID_WORDS.recorded}. ${
              bid.bid_confirm_emailed
                ? RUSH_BID_WORDS.recordedEmailed(candidate.display_name)
                : RUSH_BID_WORDS.recordedNotEmailed
            }`,
          });
        },
        // A refusal is about the bid (it expired, someone answered it),
        // not the address, so it is said as the other bid writes are.
        onError: failed(RUSH_BID_WORDS.failed.accept),
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && record.isPending) return;
        onOpenChange(next);
      }}
      title={RUSH_BID_WORDS.acceptanceTitle}
      line={RUSH_BID_WORDS.acceptanceLine(candidate.display_name)}
      actions={
        <>
          <Button
            variant="quiet"
            onClick={() => {
              // Not while it's sent: closing would drop what it answers.
              if (!record.isPending) onOpenChange(false);
            }}
          >
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            type="submit"
            form="recruitment-record-acceptance"
            variant="main"
            pending={record.isPending}
          >
            {RUSH_BID_WORDS.recordAcceptance}
          </Button>
        </>
      }
    >
      <form
        id="recruitment-record-acceptance"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={RUSH_BID_WORDS.acceptanceEmailLabel} error={problem}>
          <TextField
            type="email"
            autoFocus
            autoComplete="off"
            maxLength={320}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (problem) setProblem(null);
            }}
          />
        </Field>
        <p className="fr:m-0 fr:mt-1 fr:text-meta fr:text-text-muted">
          {linked
            ? RUSH_BID_WORDS.acceptanceLinkedHint
            : RUSH_BID_WORDS.acceptanceEmailHint}
        </p>
      </form>
    </Dialog>
  );
}

/**
 * Rescind (R15Recruit, "Rescinding a bid"): it asks why, up to 200
 * characters, and Rescind stays greyed until a reason is written.
 */
function RescindDialog({
  name,
  open,
  onCancel,
  onRescind,
}: {
  name: string;
  open: boolean;
  onCancel: () => void;
  onRescind: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const typed = reason.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={RUSH_BID_WORDS.rescindQuestion(name)}
      line={RUSH_BID_WORDS.rescindLine}
      actions={
        <>
          <Button variant="quiet" onClick={onCancel}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            unmet={typed ? null : RUSH_BID_WORDS.rescindReasonMissing}
            onClick={() => {
              if (typed) onRescind(typed);
            }}
          >
            {RUSH_BID_WORDS.rescindTitle}
          </Button>
        </>
      }
    >
      <Field label={RUSH_BID_WORDS.rescindReasonLabel}>
        <TextArea
          autoFocus
          value={reason}
          maxLength={RUSH_BID_RESCIND_REASON_MAX}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <p className="fr:m-0 fr:mt-1 fr:text-right fr:text-meta fr:text-text-muted">
        {`${reason.length} of ${RUSH_BID_RESCIND_REASON_MAX}`}
      </p>
    </Dialog>
  );
}
