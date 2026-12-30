import { useEffect, useMemo, useRef } from "react";
import {
  AccessibilityInfo,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useAiSurfaces } from "@/lib/ai/availability";
import { memberTitle, NEW_MESSAGE_TITLE, useViewerUserId } from "@repo/hooks";
import type { OutsidePerson } from "@repo/hooks/other-chapters";
import { useNewMessage } from "@repo/hooks/use-new-message";
import {
  BETWEEN_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { channelPath, requestPath } from "../shell/places";
import { color, scrollbar, size, space, text } from "@repo/theme/phone";
import { Chip } from "@repo/ui/phone/chip";
import { ToField } from "@repo/ui/phone/to-field";
import { Face } from "@repo/ui/phone/face";
import { dropParts } from "../ui/drop-foot";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast, tellAs } from "@repo/ui/phone/toast";
import { Composer } from "./composer";
import { useListedConversations } from "./messages-list";
import { OtherChaptersRow, OutsidePeople } from "./other-chapters";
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
 * Someone at another chapter is found by name under the chapter's own people,
 * or from the row over them, which opens the other chapters. They are written
 * to alone, and the box says so when the first message goes as a request.
 *
 * Who is offered, what a name finds, starting the conversation and the draft
 * a close keeps are `useNewMessage`'s, shared with web. The conversation
 * opens in this screen's place, so Back from it leads where New message was
 * opened from. Starting one needs the connection: offline, Send waits and
 * the line says why.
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
    openRequest: (requestId) => router.replace(requestPath(requestId)),
    tell: tellAs("new-message-screen: already asked"),
    failed: (line) =>
      errorToast({ line, track: "new-message-screen: error copy" }),
  });
  const { query, searching, note, nameOf, outsidePeople } = form;
  const { conversations: found, people, avatarFor, avatarTintFor } = form;
  const input = useRef<TextInput>(null);

  // Says what the name found to a screen reader, by hand: iOS has no live
  // region (as the search inside a conversation does).
  const { heard } = form;
  useEffect(() => {
    if (heard) AccessibilityInfo.announceForAccessibility(heard);
  }, [heard]);

  const { asRequest } = form;
  useEffect(() => {
    if (asRequest) {
      AccessibilityInfo.announceForAccessibility(BETWEEN_WORDS.goesAsRequest);
    }
  }, [asRequest]);

  // The box keeps the keyboard through whatever a press put in it or took out.
  const andType = (change: () => void) => {
    change();
    input.current?.focus();
  };
  const pick = (userId: string) => andType(() => form.pick(userId));
  // Written to alone, the words box takes it instead; and nothing takes it
  // behind what the press opened.
  const pickOutside = (person: OutsidePerson) => {
    if (form.pickOutside(person)) input.current?.focus();
  };
  // The keyboard's return takes the first thing the name found.
  const takeFirst = () => {
    if (!searching) return;
    const conversation = found[0];
    const member = people[0];
    const outside = outsidePeople[0];
    if (conversation) openConversation(conversation.id);
    else if (member) pick(member.user_id);
    else if (outside) pickOutside(outside.person);
  };

  return (
    <ConversationFrame header={<Header title={NEW_MESSAGE_TITLE} />}>
      <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
        {/* The form starts under the title, and its composer stays at the
            foot, under the list of people. */}
        <InRoom>
          <View style={styles.toWrap}>
            <ToField
              label={NEW_MESSAGE_WORDS.to}
              inputLabel={NEW_MESSAGE_WORDS.to}
              inputRef={input}
              chips={form.chips.map(({ key, name, face, remove }) => (
                <Chip
                  key={key}
                  label={name}
                  lead={<Face name={name} {...face} size="small" />}
                  onRemove={() => andType(remove)}
                  removeLabel={NEW_MESSAGE_WORDS.remove(name)}
                />
              ))}
              value={query}
              onChangeText={form.setQuery}
              // Backspace in an empty box takes the last person back.
              onBackspaceEmpty={form.removeLast}
              closed={form.alone}
              onSubmitEditing={takeFirst}
              submitBehavior="submit"
              autoFocus
              autoCorrect={false}
              autoCapitalize="words"
              spellCheck={false}
              placeholder={
                form.toSomeone ? undefined : NEW_MESSAGE_WORDS.toPlaceholder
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
                    const face = form.faceOf(channel);
                    return (
                      <Row
                        key={channel.id}
                        lead={<Face name={title} {...face} size="medium" />}
                        title={title}
                        // The letters on their face are only drawn.
                        label={
                          face?.chapter && `${title}, ${face.chapter.name}`
                        }
                        meta={previewOf(channel)}
                        onOpen={() => openConversation(channel.id)}
                      />
                    );
                  })}
                </Group>
              </View>
            ) : null}
            {form.chaptersRow ? (
              <OtherChaptersRow {...form.chaptersRow} />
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
            {outsidePeople.length > 0 ? (
              <View style={styles.section}>
                <OutsidePeople
                  title={form.outsideTitle}
                  people={outsidePeople}
                  onPick={pickOutside}
                />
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
              <EmptyLine line={form.full} />
            ) : form.noMatch ? (
              <EmptyLine line={form.noMatch} />
            ) : null}
            {form.outsideFailed ? (
              <ErrorCard
                {...form.outsideFailed}
                onRetry={form.outsideFailed.retry}
              />
            ) : null}
          </ScrollView>
          <Composer
            // No conversation yet to answer in (#7370): `@Frapp` is held.
            ask={askHere}
            placeholder={
              form.toSomeone
                ? COMPOSER_WORDS.personPlaceholder(form.toNames)
                : NEW_MESSAGE_WORDS.placeholder
            }
            draft={form.text}
            onDraft={form.setText}
            onSend={({ body }) => form.send(body)}
            canSend
            takesFocus={form.wordsNext}
            error={null}
            mentions={null}
            hold={isOffline ? NEW_MESSAGE_WORDS.offline : null}
            needs={form.needs}
            over={
              asRequest ? (
                <Text style={[dropParts.line, styles.note]}>
                  {BETWEEN_WORDS.goesAsRequest}
                </Text>
              ) : null
            }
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
  note: { ...text("small"), color: color.textMuted },
});
