import { type ReactNode, useRef, useState } from "react";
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
  scheduledFailureCopy,
  scheduledMessageExtras,
  type ScheduledMessage,
} from "@repo/hooks";
import {
  useScheduledEdit,
  useScheduledLine,
} from "@repo/hooks/use-scheduled-line";
import { editMentionPicks } from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { BAR_EDGE } from "../ui/bar-move";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextArea } from "../ui/field";
import { type MenuEntry, menuParts, MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { WhenFields, whenStyles } from "../ui/when-menu";
import { dismissToast, errorToast, toast } from "../ui/toast";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { useComposerMentions } from "./composer-mentions";
import { MentionList } from "./mention-list";
import { useMentionList } from "./use-mention-list";
import { useFieldChips } from "./field-chips";

const TOASTS = { toast, errorToast, dismissToast };

/** Which of the line's sheets is open, and for which message. */
type Step =
  | { kind: "list" }
  | { kind: "row" | "edit" | "delete"; row: ScheduledMessage }
  | null;

/**
 * What the member has scheduled here (R15Messages, #4956), web's
 * `ScheduledLine`: hands the page's foot (`children`) a line over the words while there is any, "2 scheduled
 * messages · next tomorrow at 9:00 AM" with how many didn't send, which
 * opens the list in a sheet. Each row is its time and its words on one
 * line, or, for one that didn't send, why, in the bad colour; a press opens
 * its Edit, Send now (not for one that didn't send) and Delete. Only the
 * member sees them, and each posts as them at its time.
 *
 * With `threadRootId`, over a thread's reply box, only that thread's
 * (#5005). The line shows wherever the member reads the conversation, even
 * where they can't post now, so what they scheduled before can still be
 * changed or deleted. The sheets stand beside the foot, so one being
 * written in outlives the box under it giving way to a timeout.
 */
export function Scheduled({
  channelId,
  threadRootId = null,
  children,
}: {
  channelId: string;
  threadRootId?: string | null;
  children: (line: ReactNode) => ReactNode;
}) {
  const { rows, now, line, sendNow, sending, remove, removing } =
    useScheduledLine(channelId, threadRootId, TOASTS);
  const [step, setStep] = useState<Step>(null);
  const close = () => setStep(null);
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
            disabled: sending,
            onSelect: () => {
              setStep({ kind: "list" });
              sendNow(row.id);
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
      {children(
        line ? (
          <Pressable
            testID="scheduled-line"
            accessibilityRole="button"
            accessibilityLabel={
              line.failed > 0
                ? `${line.label}, ${SCHEDULE_COPY.notSent(line.failed)}`
                : line.label
            }
            onPress={() => setStep({ kind: "list" })}
            style={({ pressed }) => [styles.line, pressed && styles.pressed]}
          >
            {/* The symbol is what is red: small red words don't read on glass. */}
            {line.failed > 0 ? (
              <Symbol name="problem" size="small" tint={color.bad} />
            ) : (
              <Symbol name="remind" size="small" tint={color.textMuted} />
            )}
            <Text style={styles.lineWords} numberOfLines={1}>
              {line.failed > 0
                ? `${line.label} · ${SCHEDULE_COPY.notSent(line.failed)}`
                : line.label}
            </Text>
            <Symbol name="open" size="small" tint={color.textMuted} />
          </Pressable>
        ) : null,
      )}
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
              label={SCHEDULE_COPY.cancel}
              onPress={() => setStep({ kind: "list" })}
            />
            <Button
              variant="danger"
              label={SCHEDULE_COPY.delete}
              pending={removing}
              onPress={() => {
                if (step?.kind !== "delete") return;
                remove(step.row.id, () => setStep({ kind: "list" }));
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
 * The field has the composer's `@` list; what it saves is
 * `useScheduledEdit`.
 */
function EditScheduled({
  row,
  onClose,
}: {
  row: ScheduledMessage;
  onClose: () => void;
}) {
  const edit = useScheduledEdit(row, [webAppOrigin()]);
  const { opened } = edit;
  const field = useRef<TextInput>(null);
  const mentions = useComposerMentions(row.channel_id);
  const roster = {
    members: mentions?.members ?? [],
    roles: mentions?.roles ?? [],
  };
  const rostered = roster.members.length > 0 || roster.roles.length > 0;
  const list = useMentionList({
    field,
    text: edit.text,
    write: edit.write,
    mentions,
    // The people and roles it already picked stay picks: drawn as chips,
    // kept on save (#8371).
    edit: {
      key: `scheduled:${row.id}`,
      rostered,
      links: opened.links,
      ...editMentionPicks(opened.text, { people: row.mention_picks }, roster),
    },
  });
  // Its picked @s drawn as the chips the message draws, as in the composer.
  const fieldWords = useFieldChips(
    edit.text,
    list.chipsIn(edit.text),
    mentions,
  );

  const save = () =>
    edit.save(list, () => {
      list.clearPicks();
      // The field lets go before the sheet takes it away.
      field.current?.blur();
      onClose();
    });
  useFailureToast(edit.failure, {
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
      changed={edit.changed}
      commit={{
        label: SCHEDULE_COPY.save,
        pending: edit.saving,
        unmet: edit.unmet,
        onPress: save,
      }}
    >
      <View style={whenStyles.form}>
        <Field label={SCHEDULE_COPY.message}>
          <TextArea
            ref={field}
            {...fieldWords}
            {...list.fieldProps}
            disabled={edit.saving}
          />
        </Field>
        {list.open ? (
          <View style={menuParts.surface}>
            <MentionList
              rows={list.rows}
              mentions={mentions}
              onPick={list.pick}
            />
          </View>
        ) : null}
        <WhenFields
          words={{ day: SCHEDULE_COPY.date, time: SCHEDULE_COPY.time }}
          date={edit.date}
          time={edit.time}
          first={opened.days.first}
          last={opened.days.last}
          anchor={opened.parts.time || "09:00"}
          problem={edit.problem}
          onDate={edit.setDate}
          onTime={edit.setTime}
        />
        {edit.failed ? (
          <Text style={styles.note}>{SCHEDULE_COPY.sendAtOnce}</Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // The whole width of the bar, its words level with what is written under it.
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.touch,
    paddingHorizontal: BAR_EDGE + size.controlInset,
  },
  pressed: { backgroundColor: color.fillActive },
  lineWords: { ...text("meta"), flex: 1, color: color.text },
  list: { gap: space[3], paddingBottom: space[2] },
  note: { ...text("meta"), color: color.textMuted },
});
