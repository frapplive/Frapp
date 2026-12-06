import { useEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Sentry from "@sentry/react-native";
import { useQueryClient } from "@tanstack/react-query";
import { createFormOutcome } from "@repo/chat-core/create-form-outcome";
import {
  postEvent,
  postPoll,
  postTask,
  SIGNED_OUT_POST_COPY,
  type DispatchResult,
} from "@repo/chat-core/dispatch";
import {
  checkEventQuickDraft,
  eventEndFollowing,
  eventQuickDraftFrom,
  type EventQuickDraft,
} from "@repo/chat-core/event-quick-draft";
import {
  PLUS_MENU_CREATE_ROWS,
  plusCreateHold,
} from "@repo/chat-core/plus-menu";
import {
  addPollOption,
  canAddPollOption,
  canRemovePollOption,
  checkPollDraft,
  closesAtFor,
  emptyPollDraft,
  pollCloseChoicesFor,
  pollClosesAmong,
  pollDraftUnmet,
  removePollOption,
  setPollOption,
  type PollCloseChoice,
  type PollDraft,
} from "@repo/chat-core/poll-draft";
import { buildPollMessage } from "@repo/chat-core/polls";
import {
  useMemberDisplayNames,
  useMyPermissions,
  withChatRecordRefresh,
} from "@repo/hooks";
import { useCreateDraft, type CreateKind } from "@repo/hooks/create-drafts";
import {
  can,
  CREATE_CARD_WORDS,
  EVENT_NAME_MAX_LENGTH,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from "@repo/validation";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { channelPath } from "../shell/places";
import { color, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { IconButton } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { Face } from "../ui/face";
import { TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker, type PickerOption } from "../ui/picker";
import { useAccent } from "../ui/provider";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import { usePaidWriteHold } from "./chapter-modules";
import { usePlusCreateContext } from "./composer-attach";

/**
 * The plus's forms on the phone (#7037, step 4g2; the phone's half of web's
 * `CreatePane`, R6Composer): Poll, then Event and Task (#7090, step 4g3).
 * Each is
 * pushed over its conversation, which stays mounted under it: a form with
 * several sections to fill in is a pushed screen, not a sheet
 * (`frapp-ui.md` § Sheet). Its frame and its words are web's: "Draft
 * restored" when it opens on a kept one, the borderless title, what went
 * wrong on the last press, then one group of property rows in web's order.
 *
 * The commit ("Create poll") sits in the floating action bar, where a
 * phone form commits (`frapp-ui.md` § ActionBar), greyed with its reason
 * until the form is ready, as web's header button is (Paul, plan 125).
 *
 * The draft is kept per conversation (`useCreateDraft`, which web's pane
 * shares): a swipe back or Android's back keeps it, and the plus's row then
 * says "Draft". The X asks before it throws work away (principle 21).
 *
 * It is opened from its conversation, which stays under it and owns the
 * outbox's flush (`useChatActionContext`). A link straight to it (nothing to
 * go back to) opens the conversation instead, where its plus offers it. A
 * form reached any other way is held by the plus's own rules
 * (`plusCreateHold`): a role that can't make polls, or a chapter with Polls
 * off, can't post one from here either. An event and a task are paid writes
 * as well (#841, `usePaidWriteHold`), as on web.
 */
export function CreateScreen({
  kind,
  channelId,
}: {
  kind: CreateKind;
  channelId: string;
}) {
  const router = useRouter();
  const opened = router.canGoBack();
  useEffect(() => {
    if (!opened) router.replace(channelPath(channelId));
  }, [opened, router, channelId]);
  if (!opened) return null;
  if (kind === "poll") return <PollScreen channelId={channelId} />;
  if (kind === "event") return <EventScreen channelId={channelId} />;
  return <TaskScreen channelId={channelId} />;
}

/** Whether a route's `kind` names one of the plus's forms. */
export function isCreateKind(
  kind: string | null | undefined,
): kind is CreateKind {
  return (PLUS_MENU_CREATE_ROWS as readonly string[]).includes(kind ?? "");
}

/**
 * The frame every form shares, as web's `CreateFrame`: the header's title
 * and its X (which asks before it throws work away), the commit in the
 * action bar, "Draft restored", the borderless title, what went wrong on
 * the last press, then one group of property rows.
 */
function CreateFrame({
  heading,
  actionLabel,
  unmet,
  pending,
  onAction,
  onClose,
  guard,
  restored,
  onDiscard,
  failure,
  title,
  children,
}: {
  heading: string;
  /** The commit's words: "Create poll". */
  actionLabel: string;
  /** Why it can't be pressed yet, or `null`. */
  unmet: string | null;
  pending: boolean;
  onAction: () => void;
  /** The X, once nothing is lost or the member said so. */
  onClose: () => void;
  guard: ReturnType<typeof useUnsavedGuard>;
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <Screen
      header={
        <Header
          lead="close"
          title={heading}
          onLead={() => guard.attempt(onClose)}
        />
      }
      bar={
        <ActionBar
          main={{ label: actionLabel, onPress: onAction, unmet, pending }}
        />
      }
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
          {title}
          {failure ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {failure}
            </Text>
          ) : null}
        </View>
        <Group>{children}</Group>
      </View>
      {guard.dialog}
    </Screen>
  );
}

/** The borderless title a form opens on, with the cursor in it. */
function FormTitle({
  value,
  onChange,
  label,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  maxLength: number;
}) {
  const accent = useAccent();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      maxLength={maxLength}
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={color.textFaint}
      selectionColor={accent.text}
      keyboardAppearance="dark"
      autoFocus
      multiline
      style={styles.title}
    />
  );
}

function PollScreen({ channelId }: { channelId: string }) {
  const router = useRouter();
  const { ctx, viewerId } = useChatActionContext();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const kept = useCreateDraft<PollDraft>(
    { viewerId, channelId, onDone: () => router.back() },
    "poll",
    emptyPollDraft,
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  // "Doesn't close" is offered by `polls:create`, today's rule on both
  // clients (`pollCloseChoicesFor`), as web's form reads it.
  const choices = pollCloseChoicesFor(can("polls:create", permissions));
  const closes = pollClosesAmong(choices, draft.closes);
  const checked = checkPollDraft(draft);
  const hold = plusCreateHold(usePlusCreateContext(), "poll");
  const unmet = hold.refused ?? pollDraftUnmet(draft, checked);

  const submit = () => {
    if (!checked.ok || hold.loading || hold.refused) return;
    void kept.send(async () => {
      // Through the outbox like a message, so it queues offline; the
      // channel under this screen owns the flush (`useChatActionContext`).
      if (!ctx) return SIGNED_OUT_POST_COPY;
      const result = await postPoll(
        ctx,
        channelId,
        buildPollMessage({
          question: checked.question,
          options: checked.options,
          closesAt: closesAtFor(closes, new Date()),
          multiple: draft.multiple,
        }),
      );
      if (!result.ok) {
        // The sentence is the member's; the cause is for error reporting,
        // as web's poll form reports it.
        if ("cause" in result && result.cause) {
          Sentry.captureException(result.cause, {
            tags: { chat_send: "poll_form" },
          });
        }
        return result.error || CREATE_CARD_WORDS.postFailed;
      }
      // Posted, but this phone couldn't finish saving it: said until
      // closed, so nobody posts it twice.
      if (result.warning) toast({ line: result.warning, lasting: true });
      return null;
    });
  };

  return (
    <CreateFrame
      heading={CREATE_CARD_WORDS.pollTitle}
      actionLabel={CREATE_CARD_WORDS.createPoll}
      unmet={unmet}
      pending={kept.posting || hold.loading}
      onAction={submit}
      onClose={() => {
        kept.drop();
        router.back();
      }}
      guard={guard}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      title={
        <FormTitle
          value={draft.question}
          onChange={(question) => kept.update({ ...draft, question })}
          label={CREATE_CARD_WORDS.question}
          maxLength={POLL_QUESTION_MAX_LENGTH}
        />
      }
    >
      <View style={styles.stacked}>
        <Text style={styles.label}>{CREATE_CARD_WORDS.options}</Text>
        {draft.options.map((option, index) => (
          <View key={option.key} style={styles.option}>
            <View style={styles.fill}>
              <TextField
                size="base"
                value={option.text}
                maxLength={POLL_OPTION_MAX_LENGTH}
                accessibilityLabel={CREATE_CARD_WORDS.option(index + 1)}
                placeholder={CREATE_CARD_WORDS.option(index + 1)}
                onChangeText={(words) =>
                  kept.update(setPollOption(draft, option.key, words))
                }
              />
            </View>
            {canRemovePollOption(draft) ? (
              <IconButton
                symbol="close"
                size="base"
                label={CREATE_CARD_WORDS.removeOption(index + 1)}
                onPress={() => kept.update(removePollOption(draft, option.key))}
              />
            ) : null}
          </View>
        ))}
        {canAddPollOption(draft) ? (
          <View style={styles.add}>
            <LinkButton
              label={CREATE_CARD_WORDS.addOption}
              onPress={() => kept.update(addPollOption(draft))}
            />
          </View>
        ) : null}
      </View>
      <Row
        size="base"
        title={CREATE_CARD_WORDS.closes}
        trailing={
          <Picker<PollCloseChoice>
            size="chip"
            label={CREATE_CARD_WORDS.closes}
            value={closes}
            options={choices.map((choice) => ({
              value: choice.id,
              label: choice.label,
            }))}
            onChange={(next) => kept.update({ ...draft, closes: next })}
          />
        }
      />
      <Row
        size="base"
        title={CREATE_CARD_WORDS.multiple}
        trailing={
          <Switch
            label={CREATE_CARD_WORDS.multiple}
            checked={draft.multiple}
            onCheckedChange={(multiple) => kept.update({ ...draft, multiple })}
          />
        }
      />
    </CreateFrame>
  );
}

/**
 * A post through chat-core's `postEvent` or `postTask`, read by the rule
 * web's forms share (`createFormOutcome`): a refusal keeps the form open and
 * says why; a write that committed with a lost card, or whose answer was
 * lost, closes the form and says so until closed, so nobody makes it twice.
 * A throw comes from cache bookkeeping after the request went out, so it
 * reads as unconfirmed, never as failed.
 */
async function postFromForm(
  form: "event" | "task",
  post: () => Promise<DispatchResult>,
  unconfirmed: string,
): Promise<string | null> {
  let result: DispatchResult;
  try {
    result = await post();
  } catch (error) {
    Sentry.captureException(error, { tags: { plus_menu_form: form } });
    result = { ok: true, unconfirmed: true };
  }
  const outcome = createFormOutcome(result, unconfirmed);
  if (outcome.failure !== null) return outcome.failure;
  if (outcome.lasting) toast({ line: outcome.lasting, lasting: true });
  return null;
}

/**
 * A form's commit is held by the plus's rules (role, module, connection:
 * "Reconnect first"), then by the chapter's subscription, since an event
 * and a task are paid writes (#841), then by what the form still needs.
 */
function useFormHold(kind: "event" | "task", needs: string | null) {
  const plus = plusCreateHold(usePlusCreateContext(), kind);
  const paid = usePaidWriteHold();
  return {
    unmet: plus.refused ?? paid.hold ?? needs,
    loading: plus.loading || paid.loading,
  };
}

function EventScreen({ channelId }: { channelId: string }) {
  const router = useRouter();
  const { ctx, viewerId } = useChatActionContext();
  const kept = useCreateDraft<EventQuickDraft>(
    { viewerId, channelId, onDone: () => router.back() },
    "event",
    () => eventQuickDraftFrom(),
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const checked = checkEventQuickDraft(draft);
  const hold = useFormHold("event", checked.ok ? null : checked.problem);

  const submit = () => {
    if (!checked.ok || hold.unmet || hold.loading) return;
    void kept.send(async () => {
      // Through the channel under this screen, so no second subscription
      // opens (`useChatActionContext`).
      if (!ctx) return SIGNED_OUT_POST_COPY;
      return postFromForm(
        "event",
        () => postEvent(ctx, channelId, checked.input),
        CREATE_CARD_WORDS.eventUnconfirmed,
      );
    });
  };

  return (
    <CreateFrame
      heading={CREATE_CARD_WORDS.eventTitle}
      actionLabel={CREATE_CARD_WORDS.createEvent}
      unmet={hold.unmet}
      pending={kept.posting || hold.loading}
      onAction={submit}
      onClose={() => {
        kept.drop();
        router.back();
      }}
      guard={guard}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      title={
        <FormTitle
          value={draft.name}
          onChange={(name) => kept.update({ ...draft, name })}
          label={CREATE_CARD_WORDS.eventName}
          maxLength={EVENT_NAME_MAX_LENGTH}
        />
      }
    >
      <Row
        size="base"
        title={CREATE_CARD_WORDS.day}
        trailing={
          <DateField
            size="chip"
            label={CREATE_CARD_WORDS.day}
            value={draft.date || null}
            onChange={(date) => kept.update({ ...draft, date })}
          />
        }
      />
      <Row
        size="base"
        title={CREATE_CARD_WORDS.starts}
        trailing={
          <TimeField
            size="chip"
            label={CREATE_CARD_WORDS.starts}
            value={draft.startTime || null}
            onChange={(startTime) =>
              kept.update({
                ...draft,
                startTime,
                endTime: eventEndFollowing(draft, startTime),
              })
            }
          />
        }
      />
      <Row
        size="base"
        title={CREATE_CARD_WORDS.ends}
        trailing={
          <TimeField
            size="chip"
            label={CREATE_CARD_WORDS.ends}
            value={draft.endTime || null}
            anchor={draft.startTime || undefined}
            onChange={(endTime) => kept.update({ ...draft, endTime })}
          />
        }
      />
    </CreateFrame>
  );
}

type TaskDraft = {
  title: string;
  assigneeId: string | null;
  due: string | null;
};

const emptyTaskDraft = (): TaskDraft => ({
  title: "",
  assigneeId: null,
  due: null,
});

function TaskScreen({ channelId }: { channelId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { ctx, viewerId } = useChatActionContext();
  const kept = useCreateDraft<TaskDraft>(
    { viewerId, channelId, onDone: () => router.back() },
    "task",
    emptyTaskDraft,
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const names = useMemberDisplayNames();
  const people = useMemo(
    (): PickerOption<string>[] =>
      Object.entries(names.byId)
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ id, name }) => ({
          value: id,
          label: id === viewerId ? CREATE_CARD_WORDS.you(name) : name,
          lead: (
            <Face
              name={name}
              src={names.avatarFor(id)}
              tint={names.avatarTintFor(id)}
              size="small"
            />
          ),
        })),
    [names, viewerId],
  );
  const title = draft.title.trim();
  const hold = useFormHold(
    "task",
    !title
      ? CREATE_CARD_WORDS.needsTaskName
      : !draft.assigneeId
        ? CREATE_CARD_WORDS.needsAssignee
        : null,
  );

  const submit = () => {
    const assignee = draft.assigneeId;
    if (hold.unmet || hold.loading || !assignee) return;
    void kept.send(async () => {
      if (!ctx) return SIGNED_OUT_POST_COPY;
      // `postTask` writes the chat's cache, not the task board's; a lost
      // answer refreshes it too, since the task may exist. As web posts it.
      return postFromForm(
        "task",
        () =>
          withChatRecordRefresh(queryClient, "task", () =>
            postTask(ctx, channelId, {
              title,
              assignee_id: assignee,
              due_date: draft.due,
            }),
          ),
        CREATE_CARD_WORDS.taskUnconfirmed,
      );
    });
  };

  return (
    <CreateFrame
      heading={CREATE_CARD_WORDS.taskTitle}
      actionLabel={CREATE_CARD_WORDS.createTask}
      unmet={hold.unmet}
      pending={kept.posting || hold.loading}
      onAction={submit}
      onClose={() => {
        kept.drop();
        router.back();
      }}
      guard={guard}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      title={
        <FormTitle
          value={draft.title}
          onChange={(words) => kept.update({ ...draft, title: words })}
          label={CREATE_CARD_WORDS.taskName}
          maxLength={TASK_TITLE_MAX_LENGTH}
        />
      }
    >
      <Row
        size="base"
        title={CREATE_CARD_WORDS.assignee}
        trailing={
          <Picker<string>
            size="chip"
            label={CREATE_CARD_WORDS.assignee}
            placeholder={CREATE_CARD_WORDS.pickAssignee}
            value={draft.assigneeId}
            options={people}
            onChange={(assigneeId) => kept.update({ ...draft, assigneeId })}
          />
        }
      />
      <Row
        size="base"
        title={CREATE_CARD_WORDS.due}
        trailing={
          <View style={styles.trailing}>
            <DateField
              size="chip"
              label={CREATE_CARD_WORDS.due}
              placeholder={CREATE_CARD_WORDS.addDue}
              value={draft.due}
              onChange={(due) => kept.update({ ...draft, due })}
            />
            {draft.due ? (
              <IconButton
                symbol="close"
                size="base"
                label={CREATE_CARD_WORDS.clearDue}
                onPress={() => kept.update({ ...draft, due: null })}
              />
            ) : null}
          </View>
        }
      />
    </CreateFrame>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
  // The borderless title, as web's form opens on its question.
  title: {
    ...text("title", "semibold"),
    color: color.text,
    padding: 0,
  },
  failure: { ...text("meta"), color: color.bad },
  // A row whose value is a list (a poll's options) puts it under its name.
  stacked: {
    gap: space[2],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  label: { ...text("label"), color: color.textMuted },
  option: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  fill: { flex: 1 },
  add: { alignSelf: "flex-start", paddingTop: space[1] },
  // A value with its own clear, side by side at the row's end.
  trailing: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
});
