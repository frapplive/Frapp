import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  RUSH_BID_STRIP_WORDS as STRIP,
  RUSH_BID_WORDS,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import {
  rushBidMenus,
  rushProspectStrip,
  useRushAcceptanceForm,
  useRushBidStrip,
  useRushRescindReason,
  type RushBidRowKind,
  type RushProspectBid,
  type RushProspectBidInput,
} from "@repo/hooks/rush-bid-strip";
import { CONTROL_WORDS, RUSH_BID_RESCIND_REASON_MAX } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { MenuSheet, type MenuEntry } from "../ui/menu";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { failed } from "./failed";

const say = (line: string) => toast({ line, track: "bid-strip: line" });

/** Each bid row's symbol on the phone. */
const ICONS = {
  accepted: "check",
  declined: "close",
  rescind: "unavailable",
  extend: "messages",
  close: "done",
  reopen: "restart",
} as const satisfies Record<RushBidRowKind, string>;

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
  const view = rushProspectStrip(candidate, stages, today);
  if (!view) return null;
  const strip = (
    <View style={styles.strip} testID="bid-strip">
      <StatusSymbol status={view.status} word={view.word} />
      <Text style={styles.stripLine}>
        <Text style={styles.stripLead}>{view.lead}</Text>
        {view.detail ? (
          <Text style={styles.stripDetail}>{` · ${view.detail}`}</Text>
        ) : null}
      </Text>
    </View>
  );
  if (!view.aside) return strip;
  // The chair's quiet line under it (#6561): a disowned yes, or the note
  // left with a no.
  return (
    <View style={styles.stripStack}>
      {strip}
      <Text style={styles.stripAside} testID="bid-strip-aside">
        {view.aside}
      </Text>
    </View>
  );
}

/**
 * The prospect's bid and closing, as the screen draws them (R15Recruit), web's
 * `useProspectBid` on the phone: the one main button when the bid or a
 * closed prospect has one, the rest behind the header's "...", and the
 * sheet and questions they open. Which ones, and the writes behind them,
 * are `@repo/hooks/rush-bid-strip`'s `useRushBidStrip`, shared with web;
 * Record an answer opens a sheet here.
 */
export function useProspectBid(
  input: RushProspectBidInput,
): RushProspectBid<ReactNode, MenuEntry> {
  const { candidate, hold } = input;
  const bid = useRushBidStrip({ ...input, onToast: say, onError: failed });
  const { asking, setAsking, name } = bid;
  const menus = rushBidMenus(bid, ICONS);

  let action: ReactNode | null = null;
  if (bid.button === "confirm") {
    action = (
      <Button
        variant="main"
        size="base"
        label={STRIP.confirm}
        unmet={hold}
        pending={bid.confirm.pending}
        onPress={bid.confirm.run}
      />
    );
  } else if (bid.button === "answer") {
    action = (
      <Button
        variant="main"
        size="base"
        label={STRIP.recordAnswer}
        symbol="expand"
        unmet={hold}
        pending={bid.decline.pending}
        onPress={() => setAsking("answer")}
      />
    );
  } else if (bid.button === "extendAgain") {
    action = (
      <Button
        variant="main"
        size="base"
        label={STRIP.extendAgain}
        unmet={hold}
        pending={bid.extend.pending}
        onPress={bid.extend.run}
      />
    );
  } else if (bid.button === "reopen") {
    action = (
      <Button
        variant="quiet"
        size="base"
        label={STRIP.reopen}
        unmet={hold}
        onPress={bid.reopen}
      />
    );
  }

  const dialogs = (
    <>
      <MenuSheet
        open={asking === "answer" && bid.writable}
        onClose={() => setAsking((now) => (now === "answer" ? null : now))}
        title={STRIP.recordAnswer}
        label={`${STRIP.recordAnswer}: ${name}`}
        entries={menus.answerMenu}
      />
      <RecordAcceptanceDialog
        // Each opening starts empty.
        key={asking === "accept" ? "accept-open" : "accept-shut"}
        candidate={candidate}
        open={asking === "accept"}
        onClose={() => setAsking(null)}
      />
      <Dialog
        track="bid-strip: decline question"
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
              onPress={bid.decline.run}
            />
          </>
        }
      />
      <RescindDialog
        key={asking === "rescind" ? "rescind-open" : "rescind-shut"}
        name={name}
        open={asking === "rescind"}
        onCancel={() => setAsking(null)}
        onRescind={bid.rescind}
      />
    </>
  );

  return { action, entries: menus.entries, danger: menus.danger, dialogs };
}

/**
 * Record an acceptance (R15Recruit, "Recording a yes"): their email for the
 * one-tap confirmation, as `useRushAcceptanceForm` keeps it. A refusal of
 * the bid itself is a toast, with the question left open.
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
  const form = useRushAcceptanceForm({
    candidate,
    onClose,
    onToast: say,
    onError: failed,
  });

  return (
    <Dialog
      open={open}
      onClose={form.close}
      title={RUSH_BID_WORDS.acceptanceTitle}
      line={RUSH_BID_WORDS.acceptanceLine(candidate.display_name)}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={form.close}
          />
          <Button
            variant="main"
            size="base"
            label={RUSH_BID_WORDS.recordAcceptance}
            pending={form.pending}
            onPress={form.submit}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={RUSH_BID_WORDS.acceptanceEmailLabel} error={form.problem}>
          <TextField
            size="base"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            keyboardType="email-address"
            maxLength={320}
            value={form.email}
            onChangeText={form.change}
            onSubmitEditing={form.submit}
          />
        </Field>
        <Text style={styles.hint}>
          {form.linked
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
  const why = useRushRescindReason();
  return (
    <Dialog
      track="bid-strip: rescind question"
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
            unmet={why.unmet}
            onPress={() => {
              if (why.typed) onRescind(why.typed);
            }}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={RUSH_BID_WORDS.rescindReasonLabel}>
          <TextArea
            autoFocus
            value={why.reason}
            maxLength={RUSH_BID_RESCIND_REASON_MAX}
            onChangeText={why.setReason}
          />
        </Field>
        <Text style={[styles.hint, styles.count]}>{why.count}</Text>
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
  stripStack: { gap: space[1.5] },
  stripAside: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.controlInset,
  },
  fields: { gap: space[1] },
  hint: { ...text("meta"), color: color.textMuted },
  count: { textAlign: "right" },
});
