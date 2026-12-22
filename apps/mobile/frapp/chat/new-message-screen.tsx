import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useAiSurfaces } from "@/lib/ai/availability";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  stageFirstMessage,
} from "@repo/chat-core/first-message";
import {
  conversationTitle,
  dmChannelIdOf,
  dmSearchNoMatches,
  memberLabel,
  memberTitle,
  messageableMembers,
  newMessagePeopleNote,
  NEW_MESSAGE_TITLE,
  newGroupFailedBody,
  otherMemberId,
  searchNewMessage,
  useActiveChapterId,
  useBlockedUserIds,
  useChapterRoster,
  useCreateGroupDm,
  useGetOrCreateDm,
  useMemberDisplayNames,
  useViewerUserId,
  type DmSearchMember,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { channelPath } from "../shell/places";
import {
  color,
  entryText,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "../theme";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { Header, TitleMark } from "../ui/header";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { useLastFailure } from "@repo/hooks/toast-store";
import { toastStore } from "../ui/toast";
import { Composer, type ComposerSend } from "./composer";
import {
  type ListedConversation,
  useListedConversations,
} from "./messages-list";
import { ConversationFrame, InRoom } from "./screen-channel";

/** How many conversations sit over the people: they come first, not instead. */
const CONVERSATIONS_SHOWN = 3;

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
 * Who is offered, and what a name finds, are the shared rules
 * (`messageableMembers`, `searchNewMessage` in `@repo/hooks/dm-search`):
 * never yourself, the system or a member you blocked, and nobody until the
 * block list has been read, which the list says in words.
 *
 * Send makes the conversation and opens it in this screen's place, so Back
 * from it leads where New message was opened from (Messages under its
 * pencil; whichever tab the plus sheet's Message tile was pressed on); the
 * words go with it and are sent there,
 * through the outbox every send goes through (`stageFirstMessage`). Until
 * the conversation has queued them the box keeps them, dimmed while it starts, and
 * they stay the kept draft. Leaving keeps the people and the words for the
 * pencil to bring back (principle 21), and a start that answers after the
 * screen closed sends nothing. Starting a conversation needs the
 * connection: offline, Send waits and the line says why.
 */
export function NewMessageScreen() {
  const router = useRouter();
  const askAccess = useAiSurfaces().askAccess;
  const askHere = useMemo(
    () => ({ access: askAccess, busy: false, where: "new" as const }),
    [askAccess],
  );
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const roster = useChapterRoster();
  const blockList = useBlockedUserIds();
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const { isOffline } = useConnection();
  const startDm = useGetOrCreateDm({ awaitRefetch: false }).mutateAsync;
  const startGroup = useCreateGroupDm().mutateAsync;
  const { ordered: conversations, previewOf } = useListedConversations();

  // Opens on what was left the last time, kept under the member the pencil
  // reads it by. Nothing is kept or read until who is signed in is known:
  // a draft kept under nobody would be the next member's to find.
  const [kept] = useState(() => readNewMessageDraft(viewerId, chapterId));
  const [picked, setPicked] = useState<readonly string[]>(kept.to);
  const [words, setWords] = useState(kept.text);
  // Who is signed in became known after the screen opened: what they kept
  // comes back, unless something has been written here since.
  const [keptFor, setKeptFor] = useState(viewerId);
  if (keptFor !== viewerId) {
    setKeptFor(viewerId);
    const theirs = readNewMessageDraft(viewerId, chapterId);
    if (picked.length === 0 && words === "") {
      setPicked(theirs.to);
      setWords(theirs.text);
    }
  }
  const [query, setQuery] = useState("");
  const [starting, setStarting] = useState(false);
  // Claimed in the press: a second tap landing before the next draw would
  // still read `starting` as false, and a group is made anew each time.
  const startingNow = useRef(false);
  const input = useRef<TextInput>(null);
  // Whether the screen is still open when a start it sent answers.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    if (viewerId === null) return;
    keepNewMessageDraft(viewerId, chapterId, { to: picked, text: words });
  }, [viewerId, chapterId, picked, words]);

  const blockListReady = blockList.status === "ready";
  const people = useMemo(
    () =>
      messageableMembers({
        roster: (roster.data ?? []) as DmSearchMember[],
        viewerId,
        blockedIds: blockList.ids,
        blockListReady,
      }),
    [roster.data, viewerId, blockList.ids, blockListReady],
  );
  // Someone kept from last time who can't be messaged anymore (blocked
  // since, or gone from the chapter) leaves the field once that is known.
  if (
    roster.data !== undefined &&
    blockListReady &&
    viewerId !== null &&
    picked.some((id) => !people.some((member) => member.user_id === id))
  ) {
    setPicked(
      picked.filter((id) => people.some((member) => member.user_id === id)),
    );
  }
  const result = useMemo(
    () =>
      searchNewMessage({
        query,
        pickedIds: picked,
        conversations,
        titleOf: (channel) => conversationTitle(channel, viewerId, byId),
        people,
        names: byId,
        viewerId,
      }),
    [query, picked, conversations, people, byId, viewerId],
  );
  const found = result.conversations.slice(0, CONVERSATIONS_SHOWN);
  const count = found.length + result.people.length;
  const searching = query.trim().length > 0;
  const nameOf = (userId: string) => memberLabel(byId[userId], userId);

  // Why nobody is listed, so an empty list never reads as "nobody matches".
  const {
    ready: peopleReady,
    loading,
    note,
  } = newMessagePeopleNote({ viewerId, roster, blockList });

  // Says what the name found to a screen reader, by hand: iOS has no live
  // region (as the search inside a conversation does).
  const counted =
    searching && peopleReady
      ? count === 0
        ? dmSearchNoMatches(query)
        : NEW_MESSAGE_WORDS.resultCount(count)
      : "";
  useEffect(() => {
    if (counted) AccessibilityInfo.announceForAccessibility(counted);
  }, [counted]);

  // In this screen's place, so Back from the conversation is where New
  // message was opened from.
  const openConversation = (channelId: string) =>
    router.replace(channelPath(channelId));
  const pick = (member: DmSearchMember) => {
    setPicked((now) =>
      now.includes(member.user_id) ? now : [...now, member.user_id],
    );
    setQuery("");
    input.current?.focus();
  };
  const remove = (userId: string) => {
    setPicked((now) => now.filter((id) => id !== userId));
    input.current?.focus();
  };
  // The keyboard's return takes the first thing the name found.
  const takeFirst = () => {
    if (!searching) return;
    const conversation = found[0];
    const member = result.people[0];
    if (conversation) openConversation(conversation.id);
    else if (member) pick(member);
  };

  // Why the last try didn't start one, until it is tried again.
  const sayNotStarted = useLastFailure(
    toastStore,
    "new-message-screen: error copy",
  );
  // The words stay in the box, dimmed, until the conversation has them:
  // nothing typed is ever cleared on a promise.
  const send = ({ body }: ComposerSend) => {
    if (startingNow.current || picked.length === 0) return;
    startingNow.current = true;
    setStarting(true);
    sayNotStarted(null);
    void (async () => {
      try {
        const existing = result.exact?.id ?? null;
        const made =
          existing ??
          dmChannelIdOf(
            picked.length === 1
              ? await startDm({ member_id: picked[0]! })
              : await startGroup({ member_ids: [...picked] }),
          );
        if (!made) throw new Error("No conversation came back");
        // Closed while it was starting: nothing is sent and nobody is
        // moved. The draft is still kept.
        if (!open.current) return;
        stageFirstMessage(
          made,
          body,
          () => keepNewMessageDraft(viewerId, chapterId, { to: [], text: "" }),
          viewerId,
        );
        openConversation(made);
      } catch (error) {
        if (!open.current) return;
        // The words are still in the box: nothing was sent.
        startingNow.current = false;
        setStarting(false);
        sayNotStarted(
          picked.length === 1
            ? errorCopy(error, NEW_MESSAGE_WORDS.startFailed)
            : newGroupFailedBody(error, NEW_MESSAGE_WORDS.startFailed),
        );
      }
    })();
  };

  const toNames =
    picked.length === 1
      ? nameOf(picked[0]!)
      : conversationTitle(
          { name: "", type: "GROUP_DM", member_ids: [...picked] },
          viewerId,
          byId,
        );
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
            {/* A press anywhere in the field is a press in its box. */}
            <Pressable
              accessible={false}
              onPress={() => input.current?.focus()}
              style={styles.to}
            >
              <Text
                style={styles.toLabel}
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                {NEW_MESSAGE_WORDS.to}
              </Text>
              {picked.map((userId) => (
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
              <TextInput
                ref={input}
                value={query}
                onChangeText={setQuery}
                // Backspace in an empty box takes the last person back.
                onKeyPress={(event) => {
                  if (
                    event.nativeEvent.key === "Backspace" &&
                    query === "" &&
                    picked.length > 0
                  ) {
                    setPicked(picked.slice(0, -1));
                  }
                }}
                onSubmitEditing={takeFirst}
                submitBehavior="submit"
                autoFocus
                autoCorrect={false}
                autoCapitalize="words"
                spellCheck={false}
                accessibilityLabel={NEW_MESSAGE_WORDS.to}
                placeholder={
                  picked.length === 0
                    ? NEW_MESSAGE_WORDS.toPlaceholder
                    : undefined
                }
                placeholderTextColor={color.textFaint}
                style={styles.toInput}
              />
            </Pressable>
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
                    const title = conversationTitle(channel, viewerId, byId);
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
            {result.people.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title={NEW_MESSAGE_WORDS.people} />
                <Group>
                  {result.people.map((member) => {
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
                        onOpen={() => pick(member)}
                      />
                    );
                  })}
                </Group>
              </View>
            ) : null}
            {loading ? (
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
            ) : result.full ? (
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
                ? COMPOSER_WORDS.personPlaceholder(toNames)
                : NEW_MESSAGE_WORDS.placeholder
            }
            draft={words}
            onDraft={setWords}
            onSend={send}
            canSend
            mentions={null}
            hold={isOffline ? NEW_MESSAGE_WORDS.offline : null}
            needs={picked.length === 0 ? NEW_MESSAGE_WORDS.needsSomeone : null}
            busy={starting}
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
  // The field's own edge and fill, as `TextField` draws them, grown to hold
  // the people picked.
  to: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
    minHeight: size.controlLarge,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[1.5],
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.fieldEdge,
    backgroundColor: color.fillField,
  },
  toLabel: {
    ...text("label"),
    color: color.textMuted,
    paddingRight: space[1],
  },
  toInput: {
    flexGrow: 1,
    flexShrink: 1,
    // Room to type a name beside the last chip before the box wraps.
    minWidth: "30%",
    height: size.chip,
    padding: 0,
    ...entryText("body"),
    color: color.text,
  },
  list: { gap: space[2], paddingBottom: space[3] },
  section: { gap: space[1] },
});
