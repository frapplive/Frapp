import { useEffect, useMemo, useRef } from "react";
import {
  AccessibilityInfo,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useAiSurfaces } from "@/lib/ai/availability";
import {
  dmSearchNoMatches,
  memberTitle,
  NEW_MESSAGE_TITLE,
  otherMemberId,
  useViewerUserId,
} from "@repo/hooks";
import { useNewMessage } from "@repo/hooks/use-new-message";
import {
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { channelPath } from "../shell/places";
import { scrollbar, size, space } from "@repo/theme/phone";
import { Chip } from "../ui/chip";
import { ToField } from "../ui/to-field";
import { Face } from "../ui/face";
import { Header, TitleMark } from "../ui/header";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";
import { Composer } from "./composer";
import {
  type ListedConversation,
  useListedConversations,
} from "./messages-list";
import { ConversationFrame, InRoom } from "./screen-channel";

/** Dictation in a new message: words for a direct conversation, never tidied. */
const NEW_MESSAGE_DICTATION = { key: "new-message", tidy: false } as const;

/**
 * A new message on the phone (#6989, step 4e2 of #6851; the phone's half of
 * R15Messages, "A new message"), pushed over Messages from its pencil: who
 * it is to, then the message, as web's `NewMessagePane` and as iMessage,
 * WhatsApp and Signal lay theirs out. One name starts a direct conversation
 * and several start a group, up to ten people. A name finds the
 * conversation you already have first, and a message to exactly the people
 * of one goes into it, never into a second conversation with the same
 * people.
 *
 * Who is offered, what a name finds, starting the conversation and the draft
 * a close keeps are `useNewMessage`'s, shared with web. The conversation
 * opens in this screen's place, so Back from it leads where New message was
 * opened from (Messages under its pencil; whichever tab the plus sheet's
 * Message tile was pressed on). Starting one needs the connection: offline,
 * Send waits and the line says why.
 */
export function NewMessageScreen() {
  const router = useRouter();
  const askAccess = useAiSurfaces().askAccess;
  const askHere = useMemo(
    () => ({ access: askAccess, busy: false, where: "new" as const }),
    [askAccess],
  );
  const { isOffline } = useConnection();
  const { ordered, previewOf } = useListedConversations();
  // In this screen's place, so Back from the conversation is where New
  // message was opened from.
  const openConversation = (channelId: string) =>
    router.replace(channelPath(channelId));
  const form = useNewMessage({
    conversations: ordered,
    draftOwner: useViewerUserId(),
    openConversation,
    failed: (line) =>
      errorToast({ line, track: "new-message-screen: error copy" }),
  });
  const { viewerId, picked, query, searching, note, nameOf } = form;
  const { conversations: found, people, avatarFor, avatarTintFor } = form;
  const count = found.length + people.length;
  const input = useRef<TextInput>(null);

  // Says what the name found to a screen reader, by hand: iOS has no live
  // region (as the search inside a conversation does).
  const counted =
    searching && form.ready
      ? count === 0
        ? dmSearchNoMatches(query)
        : NEW_MESSAGE_WORDS.resultCount(count)
      : "";
  useEffect(() => {
    if (counted) AccessibilityInfo.announceForAccessibility(counted);
  }, [counted]);

  const pick = (userId: string) => {
    form.pick(userId);
    input.current?.focus();
  };
  const remove = (userId: string) => {
    form.remove(userId);
    input.current?.focus();
  };
  // The keyboard's return takes the first thing the name found.
  const takeFirst = () => {
    if (!searching) return;
    const conversation = found[0];
    const member = people[0];
    if (conversation) openConversation(conversation.id);
    else if (member) pick(member.user_id);
  };
  const faceOf = (channel: ListedConversation) =>
    channel.type === "DM" ? otherMemberId(channel, viewerId) : null;

  return (
    <ConversationFrame
      header={
        <Header
          floating
          lead="back"
          title={NEW_MESSAGE_TITLE}
          titleIcon={<TitleMark symbol="compose" />}
        />
      }
    >
      <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
        {/* Under the glass header (#7834): the form starts below it, and its
            composer stays at the foot, under the list of people. */}
        <InRoom>
          <View style={styles.toWrap}>
            <ToField
              label={NEW_MESSAGE_WORDS.to}
              inputLabel={NEW_MESSAGE_WORDS.to}
              inputRef={input}
              chips={picked.map((userId) => (
                <Chip
                  key={userId}
                  label={nameOf(userId)}
                  lead={
                    <Face
                      name={nameOf(userId)}
                      src={avatarFor(userId)}
                      tint={avatarTintFor(userId)}
                      size="small"
                    />
                  }
                  onRemove={() => remove(userId)}
                  removeLabel={NEW_MESSAGE_WORDS.remove(nameOf(userId))}
                />
              ))}
              value={query}
              onChangeText={form.setQuery}
              // Backspace in an empty box takes the last person back.
              onBackspaceEmpty={() => {
                if (picked.length > 0) form.removeLast();
              }}
              onSubmitEditing={takeFirst}
              submitBehavior="submit"
              autoFocus
              autoCorrect={false}
              autoCapitalize="words"
              spellCheck={false}
              placeholder={
                picked.length === 0
                  ? NEW_MESSAGE_WORDS.toPlaceholder
                  : undefined
              }
            />
          </View>
          <ScrollView
            style={styles.fill}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            indicatorStyle={scrollbar.indicatorOnPhone}
          >
            {found.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title={NEW_MESSAGE_WORDS.haveAlready} />
                <Group>
                  {found.map((channel) => {
                    const title = form.titleOf(channel);
                    const other = faceOf(channel);
                    return (
                      <Row
                        key={channel.id}
                        lead={
                          <Face
                            name={title}
                            src={other ? avatarFor(other) : null}
                            tint={other ? avatarTintFor(other) : null}
                            size="medium"
                          />
                        }
                        title={title}
                        meta={previewOf(channel)}
                        onOpen={() => openConversation(channel.id)}
                      />
                    );
                  })}
                </Group>
              </View>
            ) : null}
            {people.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title={NEW_MESSAGE_WORDS.people} />
                <Group>
                  {people.map((member) => {
                    const name = nameOf(member.user_id);
                    // Their title under the name, as R15Messages draws
                    // "Events Chair"; the name alone when they have none.
                    const role = memberTitle(member);
                    return (
                      <Row
                        key={member.user_id}
                        size={role ? "large" : "base"}
                        lead={
                          <Face
                            name={name}
                            src={avatarFor(member.user_id)}
                            tint={avatarTintFor(member.user_id)}
                            size="medium"
                          />
                        }
                        title={name}
                        meta={role ?? undefined}
                        onOpen={() => pick(member.user_id)}
                      />
                    );
                  })}
                </Group>
              </View>
            ) : null}
            {form.loading ? (
              <Skeleton label={NEW_MESSAGE_WORDS.loading}>
                <SkeletonRow lead="person" />
                <SkeletonRow lead="person" width="long" />
                <SkeletonRow lead="person" width="short" />
              </Skeleton>
            ) : note ? (
              <EmptyLine
                line={note.line}
                action={
                  note.retry ? (
                    <LinkButton
                      label={CHANNEL_VIEW_WORDS.tryAgain}
                      onPress={note.retry}
                    />
                  ) : undefined
                }
              />
            ) : form.full ? (
              <EmptyLine line={NEW_MESSAGE_WORDS.full} />
            ) : searching && count === 0 ? (
              <EmptyLine line={dmSearchNoMatches(query)} />
            ) : null}
          </ScrollView>
          <Composer
            // No conversation yet to answer in (#7370): `@Frapp` is held.
            ask={askHere}
            placeholder={
              picked.length > 0
                ? COMPOSER_WORDS.personPlaceholder(form.toNames)
                : NEW_MESSAGE_WORDS.placeholder
            }
            draft={form.text}
            onDraft={form.setText}
            onSend={({ body }) => form.send(body)}
            canSend
            error={null}
            mentions={null}
            hold={isOffline ? NEW_MESSAGE_WORDS.offline : null}
            needs={picked.length === 0 ? NEW_MESSAGE_WORDS.needsSomeone : null}
            busy={form.starting}
            // A new message starts a direct conversation, whose words Frapp
            // Intelligence never reads: dictated, never tidied (#5826).
            dictation={NEW_MESSAGE_DICTATION}
          />
        </InRoom>
      </KeyboardAvoidingArea>
    </ConversationFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  toWrap: {
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  list: { gap: space[2], paddingBottom: space[3] },
  section: { gap: space[1] },
});
