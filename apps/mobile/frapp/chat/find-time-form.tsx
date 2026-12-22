import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Sentry from "@sentry/react-native";
import {
  addFindTimeRow,
  checkFindTimeForm,
  emptyFindTimeDraft,
  FIND_TIME_FORM_WORDS,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";
import { canSendAgain } from "@repo/chat-core/failed-send-notice";
import {
  buildFindTimeMessage,
  FIND_TIME_CLOSE_CHOICES,
  FIND_TIME_DURATION_CHOICES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  findTimeClosesAt,
  type FindTimeCloseChoice,
  type FindTimePayload,
} from "@repo/chat-core/find-times";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import { FormTitle, ProblemLine, TypeRow } from "../calendar/form-rows";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { useFailureToast } from "../ui/failure-toast";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";

/** How a Find a time card posts: `@repo/chat-core/dispatch`'s `postFindTime`. */
export type PostFindTime = (card: {
  content: string;
  payload: FindTimePayload;
}) => Promise<
  { ok: true; warning?: string } | { ok: false; error: string; cause?: unknown }
>;

type Problems = Extract<
  ReturnType<typeof checkFindTimeForm>,
  { ok: false }
>["problems"];

/**
 * Find a time inside the phone's New event (Paul, 12-07: it stays there;
 * built for the phone 12-14, #7490), web's `FindTimePane`
 * (`apps/web/frapp/chat/find-time-pane.tsx`) as the same screen swapped in
 * place: "New event" above the name goes back, and both drafts are kept.
 * A few times to vote on, each picked in the bubble beside its pill, never a
 * sheet; Post queues the card into the conversation New event was opened
 * from, through the outbox as a poll does. Its draft is
 * `@repo/chat-core/find-time-draft`, which both apps hold, kept under the
 * same `<channel>:find-time` key web uses.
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
  onBackToEvent: () => void;
  onClose: () => void;
}) {
  const kept = useCreateDraft<FindTimeFormDraft>(
    { viewerId, channelId: `${channelId}:find-time`, onDone: onClose },
    "event",
    () => emptyFindTimeDraft(),
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const [problems, setProblems] = useState<Problems>({});
  const update = (next: FindTimeFormDraft) => {
    setProblems({});
    kept.update(next);
  };
  const setRow = (key: string, change: { date?: string; time?: string }) =>
    update({
      ...draft,
      times: draft.times.map((each) =>
        each.key === key ? { ...each, ...change } : each,
      ),
    });

  const submit = () => {
    const now = new Date();
    const checked = checkFindTimeForm(draft, now);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    void kept.send(async () => {
      const result = await post(
        buildFindTimeMessage({
          title: draft.title,
          note: draft.note,
          durationMinutes: draft.durationMinutes,
          startsAt: checked.startsAt,
          closesAt: findTimeClosesAt(draft.closes, now.getTime()),
        }),
      ).catch((error: unknown) => ({
        ok: false as const,
        error: FIND_TIME_FORM_WORDS.failed,
        cause: error,
      }));
      if (!result.ok) {
        if ("cause" in result && result.cause) {
          Sentry.captureException(result.cause, {
            tags: { plus_menu_form: "find_time" },
          });
        }
        return {
          line: result.error || FIND_TIME_FORM_WORDS.failed,
          retry: canSendAgain(result.cause),
        };
      }
      // Posted, but this phone couldn't finish saving it: said until
      // closed, so nobody posts it twice.
      if (result.warning)
        toast({
          line: result.warning,
          track: "find-time-form: result warning",
          lasting: true,
        });
      return null;
    });
  };
  useFailureToast(kept.failure, {
    track: "find-time-form: post failed",
    retry: submit,
  });

  return (
    <Screen
      header={
        <Header
          lead="cancel"
          title={FIND_TIME_FORM_WORDS.title}
          onLead={() =>
            guard.attempt(() => {
              kept.drop();
              onClose();
            })
          }
          action={
            <Button
              variant="main"
              size="base"
              label={FIND_TIME_FORM_WORDS.send}
              unmet={null}
              pending={kept.posting}
              onPress={submit}
            />
          }
        />
      }
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          <View style={styles.back}>
            <LinkButton
              label={FIND_TIME_FORM_WORDS.backToEvent}
              onPress={onBackToEvent}
            />
          </View>
          {kept.restored ? <DraftRestored onDiscard={kept.discard} /> : null}
          <FormTitle
            display
            value={draft.title}
            onChange={(title) => update({ ...draft, title })}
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
                  <DateField
                    size="chip"
                    label={FIND_TIME_FORM_WORDS.time(index + 1)}
                    value={row.date || null}
                    onChange={(date) => setRow(row.key, { date })}
                  />
                  <TimeField
                    size="chip"
                    label={FIND_TIME_FORM_WORDS.time(index + 1)}
                    value={row.time || null}
                    onChange={(time) => setRow(row.key, { time })}
                  />
                  <View style={styles.fill} />
                  {draft.times.length > FIND_TIME_OPTIONS_MIN ? (
                    <IconButton
                      track="find-time-form: remove time"
                      symbol="close"
                      size="base"
                      label={FIND_TIME_FORM_WORDS.removeTime(index + 1)}
                      onPress={() =>
                        update({
                          ...draft,
                          times: draft.times.filter(
                            (each) => each.key !== row.key,
                          ),
                        })
                      }
                    />
                  ) : null}
                </View>
                {problems.time?.[index] ? (
                  <Text accessibilityRole="alert" style={styles.failure}>
                    {problems.time[index]}
                  </Text>
                ) : null}
              </View>
            ))}
            {draft.times.length < FIND_TIME_OPTIONS_MAX ? (
              <View style={styles.add}>
                <LinkButton
                  label={FIND_TIME_FORM_WORDS.addTime}
                  onPress={() => update(addFindTimeRow(draft))}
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
                size="chip"
                label={FIND_TIME_FORM_WORDS.length}
                value={String(draft.durationMinutes)}
                options={FIND_TIME_DURATION_CHOICES.map((choice) => ({
                  value: String(choice.minutes),
                  label: choice.label,
                }))}
                onChange={(minutes) =>
                  update({ ...draft, durationMinutes: Number(minutes) })
                }
              />
            }
          />
          <Row
            size="base"
            title={FIND_TIME_FORM_WORDS.closes}
            trailing={
              <Picker<FindTimeCloseChoice>
                size="chip"
                label={FIND_TIME_FORM_WORDS.closes}
                value={draft.closes}
                options={FIND_TIME_CLOSE_CHOICES.map((choice) => ({
                  value: choice.id,
                  label: choice.label,
                }))}
                onChange={(closes) => update({ ...draft, closes })}
              />
            }
          />
          <TypeRow
            title={FIND_TIME_FORM_WORDS.details}
            placeholder={FIND_TIME_FORM_WORDS.detailsPlaceholder}
            value={draft.note}
            maxLength={FIND_TIME_NOTE_MAX_LENGTH}
            long
            onChange={(note) => update({ ...draft, note })}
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
  pills: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  fill: { flex: 1 },
  add: { alignSelf: "flex-start", paddingTop: space[1] },
});
