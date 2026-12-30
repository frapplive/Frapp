import { useEffect, useEffectEvent, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import type { BlockState } from "@repo/chat-core/blocks";
import { dayDividerLabel } from "@repo/chat-core/grouping";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import { useOpenRequest } from "@repo/hooks/message-requests";
import {
  useHanukkahCandles,
  useHolidayFlair,
} from "@repo/hooks/use-chat-background";
import { useLocalDay } from "@repo/hooks/use-now";
import { BETWEEN_WORDS, CONTROL_WORDS } from "@repo/validation";
import { scrollbar, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { DayLine } from "@repo/ui/phone/day-line";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Symbol } from "@repo/ui/phone/symbol";
import { clearFailure, tellAs } from "@repo/ui/phone/toast";
import { TopName } from "@repo/ui/phone/top-name";
import { useChatDensity } from "@/lib/chat/chat-density";
import { getSupabaseClient } from "@/lib/supabase";
import { channelPath, otherPersonPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { DropAnswers, DropFoot } from "../ui/drop-foot";
import { useBackTo, useElsewhere, useOverRequests } from "./back-to";
import { ComposerRefusal } from "./composer-box";
import { useLeaveRequest } from "./leave-request";
import { MessageRow, type RowKit } from "./message-row";
import { BlockDialog } from "./moderation-sheets";
import { ReportOutsideSheet } from "./report-sheet";
import {
  ConversationFrame,
  ConversationStage,
  InRoom,
  useConversationRoom,
  Waiting,
} from "./screen-channel";

type OpenRequest = ReturnType<typeof useOpenRequest>;

/** What an answer that didn't go through is recorded under. */
const ANSWER_FAILED = "request-screen: answer failed";

/** Holds the line's height under the name while it loads. */
const NO_LINE = "\u00a0";

/**
 * One request between chapters, before it is a conversation
 * (`spec/behavior/chat/between-chapters.md`): the first message, with Accept
 * and Decline where the message box will be, or, on one the member sent, why
 * they can't write more yet. What it is and does is `useOpenRequest`'s, as on
 * web.
 *
 * It is drawn as its conversation will be, part for part, because accepting it
 * puts that one in its place and nothing may move: the same header, the same
 * row in the same spot, and a foot as tall.
 */
export function RequestScreen({ requestId }: { requestId: string }) {
  const router = useRouter();
  const nav = useShellNav();
  const focused = useIsFocused();
  const overRequests = useOverRequests();
  const backTo = useBackTo();
  const elsewhere = useElsewhere(undefined, backTo);
  // The conversation it became, until that has taken this screen's place.
  const [became, setBecame] = useState<string | null>(null);
  const form = useOpenRequest(requestId, {
    supabase: getSupabaseClient(),
    openConversation: setBecame,
    leave: useLeaveRequest(),
    tell: tellAs(ANSWER_FAILED),
    clear: () => clearFailure(ANSWER_FAILED),
  });
  const { state, name, face, person, actions, message } = form;

  const takePlace = useEffectEvent((channelId: string) => {
    // The list under it is empty now, so Back and the swipe go past it.
    if (overRequests && !form.othersWait) router.back();
    router.replace(channelPath(channelId, undefined, { still: true }));
  });
  useEffect(() => {
    // Accepted on another device while their card is over this: it waits, since
    // the screen in front is the one a replace would take away.
    if (became !== null && focused) takePlace(became);
  }, [became, focused]);

  const openPerson = person
    ? () =>
        nav(
          otherPersonPath(person.userId, person.chapterId, {
            openInRequest: requestId,
          }),
        )
    : undefined;
  const kit = useRequestKit(form, openPerson);
  const named = state !== "gone" && state !== "failed";

  return (
    <ConversationFrame
      lined={named}
      backTo={backTo}
      elsewhere={elsewhere}
      header={
        named ? (
          <TopName
            name={name}
            lead={
              face ? (
                // Whose chapter they are at is in the line under it.
                <Face
                  name={name}
                  src={face.src}
                  tint={face.tint}
                  size="small"
                />
              ) : undefined
            }
            entries={actions.map(({ label, track, icon, danger, onPress }) => ({
              label,
              track,
              icon,
              danger,
              onSelect: onPress,
            }))}
            line={{
              words: form.line ?? NO_LINE,
              track: "request-pane: person",
              onPress: openPerson,
            }}
          />
        ) : undefined
      }
    >
      <ConversationStage foot={<Foot form={form} />}>
        {message ? (
          <FirstMessage
            message={message}
            kit={kit}
            receipt={state === "sent" ? "sent" : null}
          />
        ) : form.failed ? (
          <InRoom>
            <ErrorCard {...form.failed} onRetry={form.failed.retry} />
          </InRoom>
        ) : state === "gone" ? (
          <InRoom>
            <EmptyLine line={BETWEEN_WORDS.requestGone} />
          </InRoom>
        ) : (
          <Waiting density={kit.density} />
        )}
      </ConversationStage>
      <DeclineDialog declining={form.declining} />
      <ReportOutsideSheet
        of={form.reporting}
        onClose={form.closeAsk}
        onSent={form.answered}
      />
      <BlockDialog
        target={form.blocking?.target ?? null}
        met={form.blocking?.met}
        onClose={form.closeAsk}
        onBlocked={form.answered}
      />
    </ConversationFrame>
  );
}

/** Where the message box will be. */
function Foot({ form }: { form: OpenRequest }) {
  const { state, locked } = form;
  if (state === "gone" || state === "failed") return null;
  if (locked !== null) return <ComposerRefusal line={locked} />;
  // The box, empty, so what is read has its room from the start.
  if (state === "loading") return <DropFoot>{null}</DropFoot>;
  return <RequestAnswers {...form} />;
}

/** The two answers to one they were sent. */
export function RequestAnswers({
  accept,
  decline,
}: Pick<OpenRequest, "accept" | "decline">) {
  return (
    <DropAnswers>
      <Button
        wide
        label={decline.label}
        says={decline.spoken}
        track="Decline request"
        unmet={decline.unmet}
        pending={decline.disabled}
        onPress={decline.press}
      />
      <Button
        wide
        variant="main"
        label={accept.label}
        says={accept.spoken}
        track="Accept request"
        unmet={accept.unmet}
        pending={accept.pending}
        onPress={accept.press}
      />
    </DropAnswers>
  );
}

/** The words, under their day, where a conversation's first message stands. */
function FirstMessage({
  message,
  kit,
  receipt,
}: {
  message: ChatMessage;
  kit: RowKit;
  receipt: "sent" | null;
}) {
  const room = useConversationRoom();
  // Named again when the day turns.
  useLocalDay();
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={{
        paddingTop: room.top + ABOVE_FIRST,
        paddingBottom: room.bottom,
      }}
      scrollIndicatorInsets={room}
      indicatorStyle={scrollbar.indicatorOnPhone}
      testID="request"
    >
      <DayLine label={dayDividerLabel(message.created_at)} />
      <MessageRow
        message={message}
        startsRun
        endsRun
        tombstone={false}
        kit={kit}
        receipt={receipt}
      />
    </ScrollView>
  );
}

/** Decline, asked first, with the two answers that go further. */
export function DeclineDialog({
  declining,
}: {
  declining: OpenRequest["declining"];
}) {
  const { open, title, line, pending, close, rows } = declining;
  return (
    <Dialog
      open={open}
      track="Decline request"
      title={title}
      line={line}
      busy={pending}
      onClose={close}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            pending={pending}
            onPress={close}
          />
          <Button
            variant="danger"
            label={declining.commit}
            track="Decline: confirm"
            pending={pending}
            onPress={declining.confirm}
          />
        </>
      }
    >
      <Group look="bare">
        {rows.map(({ label, track, icon, onPress }) => (
          <Row
            key={track}
            size="compact"
            track={track}
            lead={<Symbol name={icon} />}
            title={label}
            onOpen={pending ? undefined : onPress}
          />
        ))}
      </Group>
    </Dialog>
  );
}

/**
 * What the message's row needs of its conversation, which there isn't one of
 * yet: who wrote it, as that will draw them, and nothing to press but them. No
 * menu, no reaction, no thread, and a link in it is only its words.
 */
function useRequestKit(
  { state, name, face, person, request }: OpenRequest,
  openPerson: (() => void) | undefined,
): RowKit {
  const viewerId = useViewerUserId();
  const viewer = viewerId ?? "";
  const names = useMemberDisplayNames();
  const density = useChatDensity();
  const flair = {
    // Not until the chapter's names have loaded, as in a conversation.
    on: useHolidayFlair() && !names.isPending,
    candles: useHanukkahCandles(),
  };
  return {
    viewerId,
    density,
    flair,
    authorOf: () =>
      state === "sent"
        ? {
            name: names.nameFor(viewer) ?? "",
            src: names.avatarFor(viewer),
            tint: names.avatarTintFor(viewer),
            roleColor: null,
            flair: true,
          }
        : {
            name,
            src: face?.src ?? null,
            tint: face?.tint ?? null,
            roleColor: null,
            flair: true,
            profileId: person?.userId,
            tag: request && {
              chapter: request.chapter,
              role: request.person.title,
            },
          },
    openProfile: openPerson,
    links: false,
    canReact: false,
    blockState: NOBODY_BLOCKED,
    toggleReaction: nothing,
    retry: nothing,
    discard: nothing,
    nameOf: () => name,
    act: null,
    readerIds: null,
  };
}

const NOBODY_BLOCKED: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};
const nothing = () => undefined;

/** What a conversation leaves over its first message (`Timeline`'s ends). */
const ABOVE_FIRST = space[2] * 2;

const styles = StyleSheet.create({ fill: { flex: 1 } });
