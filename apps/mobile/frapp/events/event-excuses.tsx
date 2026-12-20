import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useDecideEventExcuse,
  useEditEventExcuse,
  useSendEventExcuse,
  useWithdrawEventExcuse,
} from "@repo/hooks";
import {
  eventExcusesCount,
  useAskExcuse,
  useEventExcuseDecisions,
  withdrawMyExcuse,
} from "@repo/hooks/event-excuses-view";
import {
  EVENT_PAGE_WORDS,
  type EventPageExcuse,
  type EventPageMyExcuse,
} from "@repo/hooks/event-page";
import { EVENT_EXCUSE_REASON_MAX } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { TextArea } from "../ui/field";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { StatusSymbol } from "../ui/status-symbol";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";
import { DraftRestored } from "../ui/unsaved-guard";

/**
 * The organizer's excuses (R3Phones, the third phone), web's
 * `EventExcuses`: "Excuses · 1 to decide", each with its reason and when it
 * was sent or decided, and Decline and Approve under one waiting for them.
 */
export function EventExcuses({
  eventId,
  excuses,
}: {
  eventId: string;
  excuses: { rows: EventPageExcuse[]; toDecide: number };
}) {
  const { busy, pending, decide } = useEventExcuseDecisions(
    useDecideEventExcuse(),
    eventId,
    (line) => toast({ line, track: "event-excuses: line" }),
  );

  function onDecide(row: EventPageExcuse, decision: "APPROVED" | "DECLINED") {
    // The buttons stay pressable while one is on its way; a second press
    // is ignored.
    if (busy) return;
    decide(row, decision);
  }

  return (
    <View>
      <SectionHeader
        title={EVENT_PAGE_WORDS.excuses}
        count={eventExcusesCount(excuses.toDecide)}
      />
      <Group>
        {excuses.rows.map((row) => (
          <View key={row.userId}>
            <Row
              size="base"
              lead={<Face name={row.name} />}
              title={row.name}
              meta={row.meta}
              trailing={
                row.mark ? (
                  <StatusSymbol
                    status={row.mark.status}
                    word={row.mark.word}
                    detail={row.mark.detail || undefined}
                  />
                ) : undefined
              }
            />
            {row.decidable ? (
              <View style={styles.decide}>
                <Button
                  variant="quiet"
                  label={EVENT_PAGE_WORDS.decline}
                  pending={pending(row, "DECLINED")}
                  onPress={() => onDecide(row, "DECLINED")}
                />
                <Button
                  variant="quiet"
                  label={EVENT_PAGE_WORDS.approve}
                  pending={pending(row, "APPROVED")}
                  onPress={() => onDecide(row, "APPROVED")}
                />
              </View>
            ) : null}
          </View>
        ))}
      </Group>
    </View>
  );
}

/**
 * The member's own excuse (R3Phones, the first phone), web's `MyExcuse`:
 * Ask to be excused while it can be asked, else the excuse with where it
 * stands, and Edit and Withdraw while they are allowed.
 */
export function MyExcuse({
  eventId,
  mine,
  onAsk,
}: {
  eventId: string;
  mine: EventPageMyExcuse;
  onAsk: () => void;
}) {
  const withdraw = withdrawMyExcuse(useWithdrawEventExcuse(), eventId, (line) =>
    toast({ line, track: "event-excuses: line" }),
  );
  if (mine.kind === "none") return null;
  if (mine.kind === "offer") {
    return (
      <View style={styles.offer}>
        <Button label={EVENT_PAGE_WORDS.ask} onPress={onAsk} />
      </View>
    );
  }
  return (
    <View accessibilityLabel={mine.title} style={styles.card}>
      <Text style={styles.title}>{mine.title}</Text>
      {mine.reason ? <Text style={styles.reason}>“{mine.reason}”</Text> : null}
      {mine.meta ? <Text style={styles.meta}>{mine.meta}</Text> : null}
      {mine.detail ? <Text style={styles.meta}>{mine.detail}</Text> : null}
      {mine.canEdit || mine.canWithdraw ? (
        <View style={styles.actions}>
          {mine.canEdit ? (
            <Button
              variant="quiet"
              label={EVENT_PAGE_WORDS.editExcuse}
              onPress={onAsk}
            />
          ) : null}
          {mine.canWithdraw ? (
            <Button
              variant="quiet"
              label={EVENT_PAGE_WORDS.withdraw}
              pending={withdraw.pending}
              onPress={withdraw.withdraw}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Ask to be excused as a sheet over the event (R15Calendar, "Asking to be
 * excused on the phone"), web's `AskExcuseDialog`: the event and its time
 * under the title, the reason, and Send at its foot, grey until there is a
 * reason. The same sheet changes a sent excuse (`editing`), with Save.
 * What was typed is kept while it is closed, so closing asks nothing.
 */
export function AskExcuseSheet({
  eventId,
  subtitle,
  editing,
  open,
  onClose,
}: {
  eventId: string;
  subtitle: string;
  /** The sent excuse's reason, when this changes it. */
  editing: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const ask = useAskExcuse(useSendEventExcuse(), useEditEventExcuse(), editing);
  const { write, trimmed, title } = ask;
  const [wasOpen, setWasOpen] = useState(open);
  const [restored, setRestored] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setRestored(
        editing === null ? trimmed !== "" : ask.reason !== editing,
      );
    }
  }

  const close = () => {
    if (write.isPending) return;
    ask.clearProblem();
    onClose();
  };
  const submit = () => {
    if (!trimmed || write.isPending) return;
    ask.clearProblem();
    write.mutate(
      { eventId, reason: trimmed },
      {
        onSuccess: () => {
          ask.sent();
          onClose();
        },
        onError: ask.failed,
      },
    );
  };

  return (
    <Sheet
      track="event-excuses: title"
      open={open}
      onClose={close}
      title={title}
      meta={subtitle}
      height="fit"
      // The reason lives in `useAskExcuse` and survives the close.
      changed={false}
      commit={{
        label: ask.submitLabel,
        track: "event-excuses: submit label",
        unmet: trimmed ? null : EVENT_PAGE_WORDS.askUnmet,
        pending: write.isPending,
        onPress: submit,
      }}
    >
      <View style={styles.sheet}>
        {restored ? (
          <DraftRestored
            onDiscard={() => {
              ask.sent();
              setRestored(false);
            }}
          />
        ) : null}
        <TextArea
          value={ask.reason}
          autoFocus
          placeholder={EVENT_PAGE_WORDS.askPlaceholder}
          accessibilityLabel={EVENT_PAGE_WORDS.askPlaceholder}
          maxLength={EVENT_EXCUSE_REASON_MAX}
          onChangeText={ask.type}
        />
        {ask.problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {ask.problem}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  decide: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: space[3],
    paddingBottom: space[3],
  },
  offer: { paddingHorizontal: size.screenInset, alignItems: "flex-start" },
  card: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
    gap: space[1],
  },
  title: { ...text("body", "semibold"), color: color.text },
  reason: { ...text("label"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  actions: { flexDirection: "row", gap: space[2], marginTop: space[2] },
  sheet: { gap: space[3], paddingBottom: space[2] },
  problem: { ...text("meta"), color: color.bad },
});
