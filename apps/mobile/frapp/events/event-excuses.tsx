import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useDecideEventExcuse,
  useEditEventExcuse,
  useSendEventExcuse,
  useWithdrawEventExcuse,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  EVENT_PAGE_WORDS,
  type EventPageExcuse,
  type EventPageMyExcuse,
} from "@repo/hooks/event-page";
import { CONTROL_WORDS, EVENT_EXCUSE_REASON_MAX } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { TextArea } from "../ui/field";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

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
  const decide = useDecideEventExcuse();
  const [deciding, setDeciding] = useState<string | null>(null);

  function onDecide(row: EventPageExcuse, decision: "APPROVED" | "DECLINED") {
    if (deciding !== null) return;
    setDeciding(`${row.userId}:${decision}`);
    decide.mutate(
      { eventId, userId: row.userId, decision },
      {
        onError: (error) =>
          toast({
            line: `${EVENT_PAGE_WORDS.decideFailed} ${errorCopy(error)}`,
          }),
        onSettled: () => setDeciding(null),
      },
    );
  }

  return (
    <View>
      <SectionHeader
        title={EVENT_PAGE_WORDS.excuses}
        count={
          excuses.toDecide > 0
            ? EVENT_PAGE_WORDS.toDecide(excuses.toDecide)
            : undefined
        }
      />
      <Group>
        {excuses.rows.map((row) => (
          <View key={row.userId}>
            <Row
              size="base"
              lead={<Face name={row.name} />}
              title={row.name}
              meta={row.meta}
            />
            {row.decidable ? (
              <View style={styles.decide}>
                <Button
                  variant="quiet"
                  label={EVENT_PAGE_WORDS.decline}
                  pending={deciding === `${row.userId}:DECLINED`}
                  onPress={() => onDecide(row, "DECLINED")}
                />
                <Button
                  variant="quiet"
                  label={EVENT_PAGE_WORDS.approve}
                  pending={deciding === `${row.userId}:APPROVED`}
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
  const withdraw = useWithdrawEventExcuse();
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
              pending={withdraw.isPending}
              onPress={() =>
                withdraw.mutate(
                  { eventId },
                  {
                    onError: (error) =>
                      toast({
                        line: `${EVENT_PAGE_WORDS.withdrawFailed} ${errorCopy(error)}`,
                      }),
                  },
                )
              }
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
 * under the title, the reason, and Cancel and Send, Send grey until there is
 * a reason. The same sheet changes a sent excuse (`editing`), with Save.
 * What was typed is kept while it is closed.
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
  const send = useSendEventExcuse();
  const edit = useEditEventExcuse();
  const write = editing === null ? send : edit;
  const [typed, setTyped] = useState<string | null>(null);
  const reason = typed ?? editing ?? "";
  const trimmed = reason.trim();
  const [problem, setProblem] = useState<string | null>(null);
  const title =
    editing === null ? EVENT_PAGE_WORDS.ask : EVENT_PAGE_WORDS.askEdit;

  const close = () => {
    if (write.isPending) return;
    setProblem(null);
    onClose();
  };
  const submit = () => {
    if (!trimmed || write.isPending) return;
    setProblem(null);
    write.mutate(
      { eventId, reason: trimmed },
      {
        onSuccess: () => {
          setTyped(null);
          onClose();
        },
        onError: (error) =>
          setProblem(`${EVENT_PAGE_WORDS.sendFailed} ${errorCopy(error)}`),
      },
    );
  };

  return (
    <Sheet open={open} onClose={close} label={title} height="fit">
      <View style={styles.sheet}>
        <View style={styles.sheetHead}>
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            {title}
          </Text>
          <Text style={styles.meta}>{subtitle}</Text>
        </View>
        <TextArea
          value={reason}
          autoFocus
          placeholder={EVENT_PAGE_WORDS.askPlaceholder}
          accessibilityLabel={EVENT_PAGE_WORDS.askPlaceholder}
          maxLength={EVENT_EXCUSE_REASON_MAX}
          onChangeText={(next) => {
            setTyped(next);
            if (problem) setProblem(null);
          }}
        />
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        <View style={styles.sheetActions}>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            variant="main"
            label={
              editing === null ? EVENT_PAGE_WORDS.send : EVENT_PAGE_WORDS.save
            }
            unmet={trimmed ? null : EVENT_PAGE_WORDS.askUnmet}
            pending={write.isPending}
            onPress={submit}
          />
        </View>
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
  sheet: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  sheetHead: { gap: space[1] },
  sheetTitle: { ...text("title"), color: color.text },
  problem: { ...text("meta"), color: color.bad },
  sheetActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
