import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Sentry from "@sentry/react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  postEvent,
  postFindTime,
  postPoll,
  postTask,
  SIGNED_OUT_POST_COPY,
} from "@repo/chat-core/dispatch";
import { canSendAgain } from "@repo/chat-core/failed-send-notice";
import { plusCreateHold } from "@repo/chat-core/plus-menu";
import {
  addPollOption,
  canAddPollOption,
  canRemovePollOption,
  checkPollDraft,
  closesAtFor,
  emptyPollDraft,
  POLL_CLOSE_CHOICES,
  pollDraftUnmet,
  removePollOption,
  setPollOption,
  type PollCloseChoice,
  type PollDraft,
} from "@repo/chat-core/poll-draft";
import { buildPollMessage } from "@repo/chat-core/polls";
import { ConversationPeopleProvider, withChatRecordRefresh } from "@repo/hooks";
import {
  useCreateDraft,
  useWaitingCard,
  type CreateKind,
} from "@repo/hooks/create-drafts";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import type { PostFindTime } from "@repo/hooks/use-find-time-form";
import { pollFormComposerCard } from "@repo/hooks/composer-form-cards";
import {
  COMPOSER_CARD_WORDS,
  CREATE_CARD_WORDS,
  isBetweenChapters,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
} from "@repo/validation";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { channelPath } from "../shell/places";
import { FormTitle } from "@repo/ui/phone/form-title";
import {
  NewEventScreen,
  type EventFormChat,
} from "../events/event-form-screen";
import { NewTaskScreen, type TaskFormChat } from "../tasks/task-form-screen";
import { color, size, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import {
  useFailureToast,
  type ActionFailure,
} from "@repo/ui/phone/failure-toast";
import { TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Switch } from "@repo/ui/phone/switch";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { usePlusCreateContext } from "./plus-create-context";
import { FindTimeScreen } from "./find-time-form";
import { requestNewest } from "./jump-request";
import { useScreenChannel } from "./screen-channel";

/**
 * The plus's forms on the phone (#7037, step 4g2; the phone's half of web's
 * `CreatePane`, R6Composer): Poll, Find a time, then Event and Task, which
 * are Calendar's own New event and New task (3A9, #7008), posting their card
 * here when the thing can carry one, as web's pane decides.
 * Each is pushed over its conversation, which stays mounted under it: a
 * form with several sections to fill in is a pushed screen, not a sheet
 * (`frapp-ui.md` § Sheet). Its frame and its words are web's: "Draft
 * restored" when it opens on a kept one, the borderless title, what went
 * wrong on the last press, then one group of property rows in web's order.
 *
 * The poll's commit ("Create poll") sits in the bar beside Cancel, where every
 * phone form commits (`frapp-ui.md` § Bar), greyed with its reason until the
 * form is ready, as web's header button is (Paul, plan 125).
 *
 * The draft is kept per conversation (`useCreateDraft`, which web's pane
 * shares): a swipe back or Android's back keeps it, and the plus's row then
 * says "Draft". The X asks before it throws work away.
 *
 * It is opened from its conversation, which stays under it and owns the
 * outbox's flush (`useChatActionContext`). A link straight to it (nothing to
 * go back to) opens the conversation instead, where its plus offers it. A
 * form reached any other way is held by the plus's own rules
 * (`plusCreateHold`): a role that can't make polls, or a chapter with Polls
 * off, can't post one from here either. An event and a task are paid writes
 * as well (#841), which their forms hold, as on web.
 */
export function CreateScreen({
  kind,
  channelId,
}: {
  kind: CreateKind;
  channelId: string;
}) {
  const router = useRouter();
  const { channel } = useScreenChannel(channelId);
  // Between chapters only a poll is made.
  const opened =
    router.canGoBack() &&
    (kind === "poll" || !channel || !isBetweenChapters(channel));
  useEffect(() => {
    if (!opened) router.replace(channelPath(channelId));
  }, [opened, router, channelId]);
  if (!opened) return null;
  return (
    <ConversationPeopleProvider channel={channel ?? { id: channelId }}>
      <StagedForm kind={kind} channelId={channelId} />
    </ConversationPeopleProvider>
  );
}

/**
 * What the form makes waits in the conversation's box as a card, made on
 * Send there (#8187). While a card of this kind waits, this form can only
 * have been opened by its pencil (the plus greys the rest), so it opens on
 * the card's own draft as Edit, and Update puts the card back changed.
 */
function StagedForm({
  kind,
  channelId,
}: {
  kind: CreateKind;
  channelId: string;
}) {
  const { viewerId } = useChatActionContext();
  const [waiting, setWaiting] = useWaitingCard<ComposerCard>(
    viewerId,
    channelId,
  );
  // Read once as the form opens: Update replaces the card under it.
  const [editing] = useState(() =>
    waiting?.made && waiting.kind === kind ? waiting.draft : undefined,
  );
  const stage = (card: ComposerCard | null) => setWaiting(card);
  if (kind === "poll") {
    return (
      <PollScreen
        channelId={channelId}
        stage={stage}
        editing={editing as PollDraft | undefined}
      />
    );
  }
  return (
    <ChatFormScreen
      kind={kind}
      channelId={channelId}
      stage={stage}
      editing={editing}
    />
  );
}

/**
 * The poll's frame, as web's `FormPane`: the header's title,
 * Cancel (which asks before it throws work away) and the commit in the bar,
 * "Draft restored", the borderless title, what went wrong on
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
  failure: ActionFailure | null;
  title: ReactNode;
  children: ReactNode;
}) {
  useFailureToast(failure, {
    track: "create-screen: post failed",
    retry: onAction,
  });
  return (
    <Screen
      header={<Header title={heading} />}
      bar={{
        onCancel: () => guard.attempt(onClose),
        main: {
          label: actionLabel,
          track: "create-screen: action label",
          onPress: onAction,
          unmet,
          pending,
        },
      }}
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
          {title}
        </View>
        <Group>{children}</Group>
      </View>
      {guard.dialog}
    </Screen>
  );
}

function PollScreen({
  channelId,
  stage,
  editing: opened,
}: {
  channelId: string;
  stage?: (card: ComposerCard | null) => void;
  editing?: PollDraft;
}) {
  const router = useRouter();
  const { ctx, viewerId } = useChatActionContext();
  const kept = useCreateDraft<PollDraft>(
    { viewerId, channelId, onDone: () => router.back(), editing: opened },
    "poll",
    emptyPollDraft,
  );
  const editing = opened !== undefined;
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const closes = draft.closes;
  const checked = checkPollDraft(draft);
  const hold = plusCreateHold(usePlusCreateContext(), "poll");
  const unmet =
    hold.refused ??
    pollDraftUnmet(draft, checked) ??
    (editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null);

  const submit = () => {
    if (!checked.ok || hold.loading || hold.refused) return;
    if (stage) {
      // Waits in the composer; the poll is made when that message is sent.
      const card = pollFormComposerCard(
        {
          question: checked.question,
          options: checked.options,
          closes,
          multiple: draft.multiple,
        },
        new Date(),
      );
      kept.stage((held) => stage({ ...card, draft: held }));
      return;
    }
    void kept.send(async () => {
      // Through the outbox like a message, so it queues offline; the
      // channel under this screen owns the flush (`useChatActionContext`).
      if (!ctx) return { line: SIGNED_OUT_POST_COPY, retry: false };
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
        return {
          line: result.error || CREATE_CARD_WORDS.postFailed,
          retry: canSendAgain(result.cause),
        };
      }
      // Posted, but this phone couldn't finish saving it: said until
      // closed, so nobody posts it twice.
      if (result.warning)
        toast({
          line: result.warning,
          track: "create-screen: result warning",
          lasting: true,
        });
      return null;
    });
  };

  return (
    <CreateFrame
      heading={
        editing
          ? COMPOSER_CARD_WORDS.editTitle.poll
          : CREATE_CARD_WORDS.pollTitle
      }
      actionLabel={
        editing
          ? COMPOSER_CARD_WORDS.update
          : stage
            ? COMPOSER_CARD_WORDS.addToMessage
            : CREATE_CARD_WORDS.createPoll
      }
      unmet={unmet}
      pending={kept.posting || hold.loading}
      onAction={submit}
      onClose={() => {
        // Closing Edit poll drops its changes; the waiting card stays as it was.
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
          autoFocus={!draft.question.trim()}
        />
      }
    >
      <View style={styles.stacked}>
        <Text style={styles.label}>{CREATE_CARD_WORDS.options}</Text>
        {draft.options.map((option, index) => (
          <View key={option.key} style={styles.option}>
            <View style={styles.fill}>
              <TextField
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
                track="create-screen: remove option"
                symbol="close"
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
            size="small"
            label={CREATE_CARD_WORDS.closes}
            value={closes}
            options={POLL_CLOSE_CHOICES.map((choice) => ({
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
 * New event, Find a time and New task from the plus, posting through
 * the channel under this screen, so no second subscription opens
 * (`useChatActionContext`). Their commit is held by the plus's rules first
 * (role, module, connection: "Reconnect first"), then an event's and a
 * task's by the chapter's subscription, since both are paid writes (#841).
 * The phone's calendar has
 * no Realtime listener, so the write refreshes its lists itself, a lost
 * answer too (the thing may exist).
 */
function ChatFormScreen({
  kind,
  channelId,
  stage,
  editing,
}: {
  kind: Exclude<CreateKind, "poll">;
  channelId: string;
  stage: (card: ComposerCard | null) => void;
  editing: unknown;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { ctx, viewerId } = useChatActionContext();
  const hold = plusCreateHold(usePlusCreateContext(), kind);
  const close = () => router.back();
  // Through the outbox like a poll, so it queues offline.
  const findTime: PostFindTime = async (card) => {
    if (!ctx) return { ok: false, error: SIGNED_OUT_POST_COPY };
    const result = await postFindTime(ctx, channelId, card);
    if (!result.ok && result.cause !== undefined)
      Sentry.captureException(result.cause, {
        tags: { plus_menu_form: "find_time" },
      });
    if (result.ok) requestNewest(channelId);
    return result;
  };
  if (kind === "find_time") {
    return (
      <FindTimeScreen
        channelId={channelId}
        viewerId={viewerId}
        post={findTime}
        onClose={close}
      />
    );
  }
  if (kind === "event") {
    return (
      <NewEventScreen
        onClose={close}
        chat={{
          channelId,
          viewerId,
          hold,
          stage,
          editing: editing as EventFormChat["editing"],
          post: async (input) =>
            ctx
              ? withChatRecordRefresh(queryClient, "event", () =>
                  postEvent(ctx, channelId, input),
                )
              : { ok: false, error: SIGNED_OUT_POST_COPY },
          findTime,
        }}
      />
    );
  }
  return (
    <NewTaskScreen
      onClose={close}
      chat={{
        channelId,
        viewerId,
        hold,
        stage,
        editing: editing as TaskFormChat["editing"],
        post: async (input) =>
          ctx
            ? withChatRecordRefresh(queryClient, "task", () =>
                postTask(ctx, channelId, input),
              )
            : { ok: false, error: SIGNED_OUT_POST_COPY },
      }}
    />
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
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
});
