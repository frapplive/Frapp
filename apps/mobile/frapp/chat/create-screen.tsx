import { useEffect } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Sentry from "@sentry/react-native";
import { postPoll, SIGNED_OUT_POST_COPY } from "@repo/chat-core/dispatch";
import { plusCreateHold } from "@repo/chat-core/plus-menu";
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
import { useMyPermissions } from "@repo/hooks";
import { useCreateDraft, type CreateKind } from "@repo/hooks/create-drafts";
import {
  can,
  CREATE_CARD_WORDS,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
} from "@repo/validation";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { channelPath } from "../shell/places";
import { color, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { IconButton } from "../ui/button";
import { TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { useAccent } from "../ui/provider";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import { usePlusCreateContext } from "./composer-attach";

/**
 * The plus's forms on the phone (#7037, step 4g2; the phone's half of web's
 * `CreatePane`, R6Composer): Poll so far, Event and Task in 4g3. Each is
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
 * off, can't post one from here either.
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
  // Event and Task arrive in 4g3; the plus offers only Poll until then.
  if (!opened || kind !== "poll") return null;
  return <PollScreen channelId={channelId} />;
}

function PollScreen({ channelId }: { channelId: string }) {
  const router = useRouter();
  const accent = useAccent();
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
    <Screen
      header={
        <Header
          lead="close"
          title={CREATE_CARD_WORDS.pollTitle}
          onLead={() =>
            guard.attempt(() => {
              kept.drop();
              router.back();
            })
          }
        />
      }
      bar={
        <ActionBar
          main={{
            label: CREATE_CARD_WORDS.createPoll,
            onPress: submit,
            unmet,
            pending: kept.posting || hold.loading,
          }}
        />
      }
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {kept.restored ? <DraftRestored onDiscard={kept.discard} /> : null}
          <TextInput
            value={draft.question}
            onChangeText={(question) => kept.update({ ...draft, question })}
            maxLength={POLL_QUESTION_MAX_LENGTH}
            accessibilityLabel={CREATE_CARD_WORDS.question}
            placeholder={CREATE_CARD_WORDS.question}
            placeholderTextColor={color.textFaint}
            selectionColor={accent.text}
            keyboardAppearance="dark"
            autoFocus
            multiline
            style={styles.title}
          />
          {kept.failure ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {kept.failure}
            </Text>
          ) : null}
        </View>
        <Group>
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
                    onPress={() =>
                      kept.update(removePollOption(draft, option.key))
                    }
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
                onCheckedChange={(multiple) =>
                  kept.update({ ...draft, multiple })
                }
              />
            }
          />
        </Group>
      </View>
      {guard.dialog}
    </Screen>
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
});
