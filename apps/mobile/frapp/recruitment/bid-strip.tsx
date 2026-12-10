import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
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
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { MenuSheet, type MenuEntry } from "../ui/menu";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { failed } from "./failed";

/**
 * The strip under a prospect's name (R15Recruit), web's `bid-strip.tsx` on
 * the phone: where their bid stands, or why they were closed, in one line
 * with its symbol. A bid's strip leads, since an open bid outranks a
 * follow-up. Nothing before a bid on an open prospect.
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
    <View style={styles.strip} testID="bid-strip">
      <StatusSymbol status={status} word={word} />
      <Text style={styles.stripLine}>
        <Text style={styles.stripLead}>{lead}</Text>
        {detail ? (
          <Text style={styles.stripDetail}>{` · ${detail}`}</Text>
        ) : null}
      </Text>
    </View>
  );
}

/** The first working stage, where Reopen puts a closed prospect back. */
function rushReopenStage(
  stages: readonly RushStage[],
): RushStage | null {
  return (
    sortRushStages(
      rushMovableStages(stages).filter((stage) => stage.category !== "closed"),
    )[0] ?? null
  );
}

/**
 * The prospect's bid and closing, as the screen draws them (R15Recruit), web's
 * `useProspectBid` on the phone: the one main button when the bid or a
 * closed prospect has one, the rest behind the header's "...", and the
 * sheet and questions they open.
 *
 * - **Confirm** a recorded acceptance (`rush:manage`).
 * - **Record an answer** on an open bid opens a sheet: Accepted asks for
 *   their email for the one-tap confirmation; Declined asks first, since it
 *   ends the bid; Rescind the bid (`rush:manage`) is red and last, and asks
 *   why.
 * - **Extend again** on an expired bid; a first bid is "..."'s Extend bid.
 * - **Reopen** a closed prospect, back to the first working stage: no read
 *   says which stage they left (#7476). Quiet, as drawn.
 * - **Close prospect** in "...", with the closed-reason question.
 *
 * The words of every question are today's (`RUSH_BID_WORDS`); #5932 is
 * Paul's. Every write keeps today's gates: the role's key and an open paid
 * write.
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
  /** The screen's main button, when the bid or Reopen takes it. */
  action: ReactNode | null;
  /** Rows for the header's "...", in the order they go. */
  entries: MenuEntry[];
  /** The rescind row, red and last of the "...". */
  danger: MenuEntry[];
  /** The answer sheet and the questions. */
  dialogs: ReactNode;
} {
  const extend = useBidRushCandidate();
  const decline = useRecordRushDecline();
  const confirm = useConfirmRushAcceptance();
  const rescind = useRescindRushBid();
  const [asking, setAsking] = useState<
    "answer" | "accept" | "decline" | "rescind" | null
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
            icon: "check" as const,
            onSelect: () => setAsking("accept"),
          },
        ]
      : []),
    ...(actions.recordDecline
      ? [
          {
            label: STRIP.declined,
            icon: "close" as const,
            onSelect: () => setAsking("decline"),
          },
        ]
      : []),
  ];
  const rescindRow: MenuEntry[] = actions.rescind
    ? [
        {
          label: RUSH_BID_WORDS.rescindTitle,
          icon: "unavailable",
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
        size="base"
        label={STRIP.confirm}
        unmet={hold}
        pending={confirm.isPending}
        onPress={doConfirm}
      />
    );
    if (writable) entries.push(...answerRows);
  } else if (main === "answer") {
    action = (
      <Button
        variant="main"
        size="base"
        label={STRIP.recordAnswer}
        symbol="expand"
        unmet={hold}
        pending={decline.isPending}
        onPress={() => setAsking("answer")}
      />
    );
    // Rescind lives in the answer's sheet, as drawn.
    if (writable) danger = [];
  } else if (main === "extendAgain") {
    action = (
      <Button
        variant="main"
        size="base"
        label={STRIP.extendAgain}
        unmet={hold}
        pending={extend.isPending}
        onPress={doExtend}
      />
    );
  } else if (reopenTo) {
    action = (
      <Button
        variant="quiet"
        size="base"
        label={STRIP.reopen}
        unmet={hold}
        onPress={() => onMove(candidate, [reopenTo])}
      />
    );
  }

  if (writable && actions.extend && main !== "extendAgain") {
    entries.unshift({
      label: RUSH_BID_WORDS.extend,
      icon: "messages",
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
      icon: "done",
      onSelect: () => onMove(candidate, closedStages),
    });
  }
  // A closed prospect whose bid holds the main button reopens from "...".
  if (writable && reopenTo && main !== null) {
    entries.push({
      label: STRIP.reopen,
      icon: "restart",
      onSelect: () => onMove(candidate, [reopenTo]),
    });
  }

  const dialogs = (
    <>
      <MenuSheet
        open={asking === "answer" && writable}
        onClose={() => setAsking((now) => (now === "answer" ? null : now))}
        title={STRIP.recordAnswer}
        label={`${STRIP.recordAnswer}: ${name}`}
        entries={[
          ...answerRows,
          ...(rescindRow.length > 0 ? ["separator" as const] : []),
          ...rescindRow,
        ]}
      />
      <RecordAcceptanceDialog
        // Each opening starts empty.
        key={asking === "accept" ? "accept-open" : "accept-shut"}
        candidate={candidate}
        open={asking === "accept"}
        onClose={() => setAsking(null)}
      />
      <Dialog
        open={asking === "decline"}
        onClose={() => setAsking(null)}
        title={RUSH_BID_WORDS.declineQuestion(name)}
        line={RUSH_BID_WORDS.declineLine}
        actions={
          <>
            <Button
              variant="quiet"
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(null)}
            />
            <Button
              variant="main"
              size="base"
              label={RUSH_BID_WORDS.recordDecline}
              onPress={() => {
                setAsking(null);
                decline.mutate(
                  { candidateId: candidate.id },
                  { onError: failed(RUSH_BID_WORDS.failed.decline) },
                );
              }}
            />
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
 * refusal of the bid itself in a toast, with the question left open.
 */
function RecordAcceptanceDialog({
  candidate,
  open,
  onClose,
}: {
  candidate: RushPipelineCandidate;
  open: boolean;
  onClose: () => void;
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
          onClose();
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

  // Not while it's sent: closing would drop what it answers.
  const close = () => {
    if (!record.isPending) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={RUSH_BID_WORDS.acceptanceTitle}
      line={RUSH_BID_WORDS.acceptanceLine(candidate.display_name)}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            variant="main"
            size="base"
            label={RUSH_BID_WORDS.recordAcceptance}
            pending={record.isPending}
            onPress={submit}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={RUSH_BID_WORDS.acceptanceEmailLabel} error={problem}>
          <TextField
            size="base"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            keyboardType="email-address"
            maxLength={320}
            value={email}
            onChangeText={(next) => {
              setEmail(next);
              if (problem) setProblem(null);
            }}
            onSubmitEditing={submit}
          />
        </Field>
        <Text style={styles.hint}>
          {linked
            ? RUSH_BID_WORDS.acceptanceLinkedHint
            : RUSH_BID_WORDS.acceptanceEmailHint}
        </Text>
      </View>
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
      onClose={onCancel}
      title={RUSH_BID_WORDS.rescindQuestion(name)}
      line={RUSH_BID_WORDS.rescindLine}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onCancel}
          />
          <Button
            variant="danger"
            size="base"
            label={RUSH_BID_WORDS.rescindTitle}
            unmet={typed ? null : RUSH_BID_WORDS.rescindReasonMissing}
            onPress={() => {
              if (typed) onRescind(typed);
            }}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={RUSH_BID_WORDS.rescindReasonLabel}>
          <TextArea
            autoFocus
            value={reason}
            maxLength={RUSH_BID_RESCIND_REASON_MAX}
            onChangeText={setReason}
          />
        </Field>
        <Text style={[styles.hint, styles.count]}>
          {`${reason.length} of ${RUSH_BID_RESCIND_REASON_MAX}`}
        </Text>
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  stripLine: { flex: 1, ...text("label"), color: color.text },
  stripLead: { ...text("label", "semibold"), color: color.text },
  stripDetail: { ...text("label"), color: color.textMuted },
  fields: { gap: space[1] },
  hint: { ...text("meta"), color: color.textMuted },
  count: { textAlign: "right" },
});
