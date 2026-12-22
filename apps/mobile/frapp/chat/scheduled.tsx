import { useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInput,
  View,
} from "react-native";
import {
  formatScheduledFor,
  SCHEDULE_COPY,
  scheduleAtParts,
  scheduleDayRange,
  scheduledFailureCopy,
  scheduledLine,
  scheduledMessageExtras,
  scheduledSoonestFirst,
  scheduleParts,
  scheduleTimeProblem,
  scheduleTimeWord,
  useDeleteScheduledMessage,
  useRecordMentionLabelFor,
  useScheduledMessages,
  useSendScheduledMessageNow,
  useUpdateScheduledMessage,
  type ScheduledMessage,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  editMentionPicks,
  mentionPicksIn,
  recordTokensAsLabels,
} from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "../ui/failure-toast";
import { Field, TextArea } from "../ui/field";
import { type MenuEntry, menuParts, MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { WhenFields, whenStyles } from "../ui/when-menu";
import { errorToast, toast } from "../ui/toast";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { useComposerMentions } from "./composer-mentions";
import { MentionList } from "./mention-list";
import { useMentionList } from "./use-mention-list";
import { useFieldChips } from "./field-chips";

/** Which of the line's sheets is open, and for which message. */
type Step =
  | { kind: "list" }
  | { kind: "row" | "edit" | "delete"; row: ScheduledMessage }
  | null;

/**
 * What the member has scheduled here (R15Messages, #4956), web's
 * `ScheduledLine`: a line over the box while there is any, "2 scheduled
 * messages · next tomorrow at 9:00 AM" with how many didn't send, which
 * opens the list in a sheet. Each row is its time and its words on one
 * line, or, for one that didn't send, why, in the bad colour; a press opens
 * its Edit, Send now (not for one that didn't send) and Delete. Only the
 * member sees them, and each posts as them at its time.
 *
 * With `threadRootId`, over a thread's reply box, only that thread's
 * (#5005). The line shows wherever the member reads the conversation, even
 * where they can't post now, so what they scheduled before can still be
 * changed or deleted.
 */
export function ScheduledLine({
  channelId,
  threadRootId = null,
}: {
  channelId: string;
  threadRootId?: string | null;
}) {
  const { data } = useScheduledMessages(channelId, threadRootId);
  const rows = useMemo(() => scheduledSoonestFirst(data ?? []), [data]);
  const [step, setStep] = useState<Step>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { id: string }) | null
  >(null);
  const sendNow = useSendScheduledMessageNow();
  const remove = useDeleteScheduledMessage();
  const now = new Date();
  const line = scheduledLine(rows, now);
  const close = () => setStep(null);
  const sendAtOnce = (id: string) => {
    setFailure(null);
    sendNow.mutate(id, {
      onSuccess: () => toast({ line: SCHEDULE_COPY.sent }),
      onError: (error) =>
        setFailure({
          ...actionFailure(
            error,
            failureLine(error, SCHEDULE_COPY.couldntSend),
          ),
          id,
        }),
    });
  };
  useFailureToast(failure, {
    track: "Scheduled messages: send now failed",
    retry: () => {
      if (failure) sendAtOnce(failure.id);
    },
  });
  const picked = step && step.kind !== "list" ? step.row : null;

  const entriesFor = (row: ScheduledMessage): MenuEntry[] => [
    {
      label: SCHEDULE_COPY.edit,
      icon: "edit",
      onSelect: () => setStep({ kind: "edit", row }),
    },
    // A message that didn't send goes again through Edit, where an empty
    // time sends it at once.
    ...(row.status === "failed"
      ? []
      : [
          {
            label: SCHEDULE_COPY.sendNow,
            icon: "send" as const,
            disabled: sendNow.isPending,
            onSelect: () => {
              setStep({ kind: "list" });
              sendAtOnce(row.id);
            },
          },
        ]),
    "separator",
    {
      label: SCHEDULE_COPY.delete,
      icon: "delete",
      danger: true,
      onSelect: () => setStep({ kind: "delete", row }),
    },
  ];

  return (
    <>
      {line ? (
        <View pointerEvents="box-none" style={styles.lineWrap}>
          <Pressable
            testID="scheduled-line"
            accessibilityRole="button"
            accessibilityLabel={
              line.failed > 0
                ? `${line.label}, ${SCHEDULE_COPY.notSent(line.failed)}`
                : line.label
            }
            onPress={() => setStep({ kind: "list" })}
            style={({ pressed }) => [
              menuParts.surface,
              styles.line,
              pressed && styles.pressed,
            ]}
          >
            <Symbol name="remind" size="small" tint={color.textMuted} />
            <Text style={styles.lineWords} numberOfLines={1}>
              {line.label}
              {line.failed > 0 ? (
                <Text style={styles.bad}>
                  {` · ${SCHEDULE_COPY.notSent(line.failed)}`}
                </Text>
              ) : null}
            </Text>
            <Symbol name="open" size="small" tint={color.textMuted} />
          </Pressable>
        </View>
      ) : null}
      <Sheet
        scrolls={false}
        open={step?.kind === "list"}
        onClose={close}
        title={SCHEDULE_COPY.list}
        height={rows.length > 4 ? "tall" : "fit"}
      >
        <ScrollView contentContainerStyle={styles.list}>
          {rows.length > 0 ? (
            <Group>
              {rows.map((row) => (
                <ScheduledRow
                  key={row.id}
                  row={row}
                  now={now}
                  onOpen={() => setStep({ kind: "row", row })}
                />
              ))}
            </Group>
          ) : (
            <Text style={styles.note}>{SCHEDULE_COPY.listEmpty}</Text>
          )}
          <Text style={styles.note}>{SCHEDULE_COPY.listNote}</Text>
        </ScrollView>
      </Sheet>
      <MenuSheet
        track="scheduled: format scheduled for"
        open={step?.kind === "row"}
        entries={picked ? entriesFor(picked) : []}
        // Back to the list, as a phone's menu over a list goes.
        onClose={() => setStep(step ? { kind: "list" } : null)}
        title={
          picked
            ? formatScheduledFor(new Date(picked.send_at), now)
            : SCHEDULE_COPY.moreFor
        }
        label={SCHEDULE_COPY.moreFor}
      />
      {/* Mounted while open, so each opening starts from what is saved. */}
      {step?.kind === "edit" ? (
        <EditScheduled
          row={step.row}
          onClose={() => setStep({ kind: "list" })}
        />
      ) : null}
      <Dialog
        open={step?.kind === "delete"}
        title={SCHEDULE_COPY.deleteTitle}
        line={SCHEDULE_COPY.deleteLine}
        onClose={() => setStep({ kind: "list" })}
        actions={
          <>
            <Button
              size="base"
              label={SCHEDULE_COPY.cancel}
              onPress={() => setStep({ kind: "list" })}
            />
            <Button
              size="base"
              variant="danger"
              label={SCHEDULE_COPY.delete}
              pending={remove.isPending}
              onPress={() => {
                if (step?.kind !== "delete") return;
                remove.mutate(step.row.id, {
                  onSuccess: () => setStep({ kind: "list" }),
                  onError: (error) => {
                    setStep({ kind: "list" });
                    errorToast({
                      line: failureLine(error, SCHEDULE_COPY.couldntDelete),
                    });
                  },
                });
              }}
            />
          </>
        }
      />
    </>
  );
}

/** One scheduled message in the list: when, and what or why it didn't send. */
function ScheduledRow({
  row,
  now,
  onOpen,
}: {
  row: ScheduledMessage;
  now: Date;
  onOpen: () => void;
}) {
  const when = formatScheduledFor(new Date(row.send_at), now);
  const words = row.content.trim() || scheduledMessageExtras(row) || "";
  const failed = row.status === "failed";
  const why = failed ? scheduledFailureCopy(row.failure_reason) : null;
  return (
    <Row
      title={when}
      meta={why ?? words}
      metaTone={failed ? "bad" : "muted"}
      label={[when, words, why].filter(Boolean).join(", ")}
      onOpen={onOpen}
    />
  );
}

/**
 * A scheduled message's words and time, changed in a sheet (web's dialog).
 * The field has the composer's `@` list, and the picks ride the save
 * (#3835): this edit's own first, then the stored ones, so a typo fix keeps
 * its mentions reaching the members picked; a role picked here goes by its
 * id (#7614). One that didn't send opens with its time empty, and left
 * empty it goes as soon as it is saved.
 */
function EditScheduled({
  row,
  onClose,
}: {
  row: ScheduledMessage;
  onClose: () => void;
}) {
  const update = useUpdateScheduledMessage();
  const failed = row.status === "failed";
  const linkLabelFor = useRecordMentionLabelFor();
  const [opened] = useState(() => {
    const shown = recordTokensAsLabels(row.content, linkLabelFor, undefined, [
      webAppOrigin(),
    ]);
    return {
      text: shown.text,
      links: shown.picks,
      parts: failed
        ? { date: "", time: "" }
        : scheduleParts(new Date(row.send_at)),
      days: scheduleDayRange(new Date()),
    };
  });
  const [value, setValue] = useState(opened.text);
  const [date, setDate] = useState(opened.parts.date);
  const [time, setTime] = useState(opened.parts.time);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const field = useRef<TextInput>(null);
  const mentions = useComposerMentions(row.channel_id);
  const roster = {
    members: mentions?.members ?? [],
    roles: mentions?.roles ?? [],
  };
  const rostered = roster.members.length > 0 || roster.roles.length > 0;
  const list = useMentionList({
    field,
    text: value,
    write: (next) => {
      setFailure(null);
      setValue(next);
    },
    mentions,
    // The people and roles it already picked stay picks: drawn as chips,
    // kept on save (#8371).
    // Read again once the chapter's names are in.
    edit: {
      key: rostered ? `scheduled:${row.id}:names` : `scheduled:${row.id}`,
      links: opened.links,
      ...editMentionPicks(opened.text, { people: row.mention_picks }, roster),
    },
  });
  // Its picked @s drawn as the chips the message draws, as in the composer.
  const fieldWords = useFieldChips(value, list.chipsIn(value), mentions);
  // Only both empty: a failed message sends as soon as it is saved.
  const sendAtOnce = failed && !date && !time;
  const at = scheduleAtParts(date, time);
  const problem = sendAtOnce ? null : scheduleTimeProblem(at, new Date());
  const timeChanged = date !== opened.parts.date || time !== opened.parts.time;
  // Photos go with or without words; the words are all a text message has.
  const empty = value.trim() === "" && row.attachments.length === 0;

  const save = () => {
    if (problem || empty || update.isPending) return;
    setFailure(null);
    const changedText = value !== opened.text;
    update.mutate(
      {
        id: row.id,
        ...(changedText
          ? {
              content: list.bodyFor(value),
              mentionPicks: mentionPicksIn(value, [
                ...list.picksFor(value),
                ...(row.mention_picks ?? []),
              ]),
              rolePicks: list.rolePicksFor(value),
            }
          : {}),
        ...(timeChanged && !sendAtOnce ? { sendAt: at } : {}),
      },
      {
        onSuccess: () => {
          list.clearPicks();
          // The field lets go before the sheet takes it away.
          field.current?.blur();
          onClose();
        },
        onError: (error) =>
          setFailure(
            actionFailure(error, failureLine(error, SCHEDULE_COPY.couldntSave)),
          ),
      },
    );
  };
  useFailureToast(failure, {
    track: "Scheduled messages: edit failed",
    retry: save,
  });

  return (
    <Sheet
      // As before: the form keeps its own height, so the mention list in
      // it is the one thing that scrolls (Android passes no nested drag).
      scrolls={false}
      open
      onClose={() => {
        // The field lets go before the sheet takes it away.
        Keyboard.dismiss();
        onClose();
      }}
      title={SCHEDULE_COPY.editTitle}
      changed={value !== opened.text || timeChanged}
      commit={{
        label: SCHEDULE_COPY.save,
        pending: update.isPending,
        unmet: empty
          ? SCHEDULE_COPY.emptyWord
          : problem
            ? scheduleTimeWord(at, new Date())
            : null,
        onPress: save,
      }}
    >
      <View style={whenStyles.form}>
        <Field label={SCHEDULE_COPY.message}>
          <TextArea
            ref={field}
            {...fieldWords}
            {...list.fieldProps}
            disabled={update.isPending}
          />
        </Field>
        {list.open ? (
          <MentionList
            rows={list.rows}
            mentions={mentions}
            onPick={list.pick}
          />
        ) : null}
        <WhenFields
          words={{ day: SCHEDULE_COPY.date, time: SCHEDULE_COPY.time }}
          date={date}
          time={time}
          first={opened.days.first}
          last={opened.days.last}
          anchor={opened.parts.time || "09:00"}
          problem={problem}
          onDate={setDate}
          onTime={setTime}
        />
        {failed ? (
          <Text style={styles.note}>{SCHEDULE_COPY.sendAtOnce}</Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lineWrap: {
    paddingHorizontal: size.screenInset,
    alignItems: "flex-start",
  },
  // Read over the messages, which pass under the composer, so solid (the
  // glass rule, #6445), as what is read over the box is.
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    minHeight: size.touch,
    paddingVertical: space[1],
    paddingHorizontal: space[3],
    borderRadius: radius.full,
  },
  pressed: { backgroundColor: color.held },
  lineWords: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  bad: { color: color.bad },
  list: { gap: space[3], paddingBottom: space[2] },
  note: { ...text("meta"), color: color.textMuted },
});
