import { StyleSheet, Text, View } from "react-native";
import {
  FIND_TIME_FORM_WORDS,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";
import {
  FIND_TIME_CLOSE_CHOICES,
  FIND_TIME_DURATION_CHOICES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_TITLE_MAX_LENGTH,
  type FindTimeCloseChoice,
} from "@repo/chat-core/find-times";
import { plusCreateHold } from "@repo/chat-core/plus-menu";
import {
  type PostFindTime,
  useFindTimeForm,
} from "@repo/hooks/use-find-time-form";
import { FIND_TIME_ENDINGS } from "@repo/validation";
import { ProblemLine } from "../calendar/form-rows";
import { TypeRow } from "@repo/ui/phone/form-row";
import { FormTitle } from "@repo/ui/phone/form-title";
import { color, size, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { DateField } from "@repo/ui/phone/date-field";
import { TimeField } from "@repo/ui/phone/time-field";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "@repo/ui/phone/link-button";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { usePlusCreateContext } from "./plus-create-context";

/**
 * Find a time on the phone (#7490, #9181), web's `FindTimePane`: a few times
 * to vote on, each picked in the bubble beside its pill, never a sheet, and
 * posted into the conversation it was opened from, by the plus's own row or
 * by New event's "Find a time instead", which it then goes back to. Post goes
 * through the outbox as a poll does, so it queues offline, and is held by the
 * plus's own rules for its row. Its fields and its post are
 * `useFindTimeForm`, web's too.
 */
export function FindTimeScreen({
  channelId,
  viewerId,
  post,
  onBackToEvent,
  onClose,
}: {
  channelId: string;
  viewerId: string | null;
  post: PostFindTime;
  /** Back to New event, where it was opened from there. */
  onBackToEvent?: () => void;
  onClose: () => void;
}) {
  const {
    kept,
    draft,
    problems,
    unmet,
    change,
    setTime,
    addTime,
    removeTime,
    submit,
  } = useFindTimeForm({
    viewerId,
    channelId,
    post,
    onDone: onClose,
    onWarning: (line) =>
      toast({ line, track: "find-time-form: result warning", lasting: true }),
  });
  const guard = useUnsavedGuard({ changed: kept.changed });
  const hold = plusCreateHold(usePlusCreateContext(), "find_time");
  useFailureToast(kept.failure, {
    track: "find-time-form: post failed",
    retry: submit,
  });

  return (
    <Screen
      bar={{
        onCancel: () =>
          guard.attempt(() => {
            kept.drop();
            onClose();
          }),
        main: {
          label: FIND_TIME_FORM_WORDS.send,
          unmet: hold.refused ?? unmet,
          pending: kept.posting || hold.loading,
          onPress: submit,
        },
      }}
      header={<Header title={FIND_TIME_FORM_WORDS.title} />}
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {onBackToEvent ? (
            <View style={styles.back}>
              <LinkButton
                label={FIND_TIME_FORM_WORDS.backToEvent}
                onPress={onBackToEvent}
              />
            </View>
          ) : null}
          {kept.restored ? <DraftRestored onDiscard={kept.discard} /> : null}
          <FormTitle
            display
            value={draft.title}
            onChange={(title) => change({ title })}
            label={FIND_TIME_FORM_WORDS.name}
            maxLength={FIND_TIME_TITLE_MAX_LENGTH}
          />
          {problems.title ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {problems.title}
            </Text>
          ) : null}
        </View>
        <Group>
          <View style={styles.stacked}>
            <Text style={styles.label}>{FIND_TIME_FORM_WORDS.times}</Text>
            {draft.times.map((row, index) => (
              <View key={row.key} style={styles.time}>
                <View style={styles.pills}>
                  <View style={styles.when}>
                    <DateField
                      size="small"
                      label={FIND_TIME_FORM_WORDS.time(index + 1)}
                      value={row.date || null}
                      onChange={(date) => setTime(row.key, { date })}
                    />
                    <TimeField
                      size="small"
                      label={FIND_TIME_FORM_WORDS.time(index + 1)}
                      value={row.time || null}
                      onChange={(time) => setTime(row.key, { time })}
                    />
                  </View>
                  {removeTime ? (
                    <View style={styles.remove}>
                      <IconButton
                        track="find-time-form: remove time"
                        symbol="close"
                        size="small"
                        label={FIND_TIME_FORM_WORDS.removeTime(index + 1)}
                        onPress={() => removeTime(row.key)}
                      />
                    </View>
                  ) : null}
                </View>
                {problems.time?.[index] ? (
                  <Text accessibilityRole="alert" style={styles.failure}>
                    {problems.time[index]}
                  </Text>
                ) : null}
              </View>
            ))}
            {addTime ? (
              <View style={styles.add}>
                <LinkButton
                  label={FIND_TIME_FORM_WORDS.addTime}
                  onPress={addTime}
                />
              </View>
            ) : (
              <Text style={styles.label}>
                {FIND_TIME_FORM_WORDS.atMost(FIND_TIME_OPTIONS_MAX)}
              </Text>
            )}
          </View>
        </Group>
        <ProblemLine problem={problems.times ?? null} />
        <Group>
          <Row
            size="base"
            title={FIND_TIME_FORM_WORDS.length}
            trailing={
              <Picker<string>
                size="small"
                label={FIND_TIME_FORM_WORDS.length}
                value={String(draft.durationMinutes)}
                options={FIND_TIME_DURATION_CHOICES.map((choice) => ({
                  value: String(choice.minutes),
                  label: choice.label,
                }))}
                onChange={(minutes) =>
                  change({ durationMinutes: Number(minutes) })
                }
              />
            }
          />
          <Row
            size="base"
            title={FIND_TIME_FORM_WORDS.closes}
            trailing={
              <Picker<FindTimeCloseChoice>
                size="small"
                label={FIND_TIME_FORM_WORDS.closes}
                value={draft.closes}
                options={FIND_TIME_CLOSE_CHOICES.map((choice) => ({
                  value: choice.id,
                  label: choice.label,
                }))}
                onChange={(closes) => change({ closes })}
              />
            }
          />
          <Row
            size="base"
            title={FIND_TIME_FORM_WORDS.onEnd}
            trailing={
              <Picker<FindTimeFormDraft["onEnd"]>
                size="small"
                label={FIND_TIME_FORM_WORDS.onEnd}
                value={draft.onEnd}
                options={FIND_TIME_ENDINGS.map((value) => ({
                  value,
                  label: FIND_TIME_FORM_WORDS.endings[value],
                }))}
                onChange={(onEnd) => change({ onEnd })}
              />
            }
          />
          <TypeRow
            title={FIND_TIME_FORM_WORDS.details}
            placeholder={FIND_TIME_FORM_WORDS.detailsPlaceholder}
            value={draft.note}
            maxLength={FIND_TIME_NOTE_MAX_LENGTH}
            long
            onChange={(note) => change({ note })}
          />
        </Group>
        <ProblemLine problem={problems.note ?? null} />
      </View>
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
  back: { alignSelf: "flex-start" },
  failure: { ...text("meta"), color: color.bad },
  stacked: {
    gap: space[2],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  label: { ...text("label"), color: color.textMuted },
  time: { gap: space[1] },
  pills: { flexDirection: "row", alignItems: "center" },
  // Beside an X, the time goes under its day where the two don't fit.
  when: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
  // Its glyph has room around it, so it sits out toward the card's edge.
  remove: { marginRight: -space[2.5] },
  add: { alignSelf: "flex-start", paddingTop: space[1] },
});
