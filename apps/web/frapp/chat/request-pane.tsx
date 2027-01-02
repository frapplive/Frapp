"use client";

import { dayDividerLabel } from "@repo/chat-core/grouping";
import type { ChatMessage, ReactionState } from "@repo/chat-core/types";
import { useMemberDisplayNames } from "@repo/hooks";
import { useOpenRequest } from "@repo/hooks/message-requests";
import { useChatRowPeople } from "@repo/hooks/use-chat-row-people";
import { useLocalDay } from "@repo/hooks/use-now";
import {
  BETWEEN_WORDS as WORDS,
  CHANNEL_VIEW_WORDS,
  CONVERSATION_MENU_WORDS,
} from "@repo/validation";
import { useChatDensity } from "@/lib/chat/chat-density";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { getRealtimeClient } from "@/lib/realtime/supabase-realtime";
import { Button } from "@repo/ui/web/button";
import { DayLine } from "@repo/ui/web/day-line";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Face } from "@repo/ui/web/face";
import { MoreMenu } from "@repo/ui/web/menu";
import { clearFailure, tellAs } from "@repo/ui/web/toast";
import { chatAddress, useGoToConversation } from "../shell/open-channel";
import { cn } from "../ui/cn";
import { Pane, PaneBody } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { ComposerClosed } from "./composer-held";
import { COMPOSER_PLACE_CLASS } from "./composer-look";
import { ConversationPaneFrame } from "./conversation-frame";
import { PersonFace, PersonName } from "./conversation-header";
import { DeclineDialog } from "./decline-dialog";
import { useOpenPerson, type PersonToOpen } from "../shell/box";
import { MessageRow, type RowKit } from "./message-row";
import { BlockDialog } from "./moderation-dialogs";
import { ReportOutsideDialog } from "./report-dialog";
import { systemAvatar } from "./row-people";
import { MESSAGES_LIST_CLASS, MESSAGES_SCROLL_CLASS } from "./timeline-look";

/** What a press on their name or face is recorded under. */
const PERSON_PRESS = "request-pane: person";
/** One name for both, which keeps a decline that failed out of who did what. */
const ANSWER_FAILED = "request-pane: decline request or accept";

type OpenRequest = ReturnType<typeof useOpenRequest>;

/**
 * A request between chapters, open: one someone sent the member, with Accept
 * and Decline under it, or one the member sent, with why no more can be
 * written. It is drawn as the conversation it becomes is, so once accepted
 * only what stands at the foot changes.
 */
export function RequestPane({
  id,
  back,
  onAnswered,
}: {
  id: string;
  /** In a narrow window, to the list it came from. */
  back?: { to: string; onBack: () => void };
  /** Declined, reported or blocked: on to the others, or Messages. */
  onAnswered: (to: "requests" | "messages") => void;
}) {
  const go = useGoToConversation();
  const frame = usePaneFrame();
  const density = useChatDensity(null);
  const openCard = useOpenPerson();
  const open = useOpenRequest(id, {
    supabase: getRealtimeClient(),
    openConversation: (channelId) =>
      go(chatAddress(channelId, "direct"), "replace"),
    leave: onAnswered,
    tell: tellAs(ANSWER_FAILED),
    clear: () => clearFailure(ANSWER_FAILED),
  });
  const { state, name, person, face, message, line, failed } = open;
  /** Their card, in which a report or a block answers the request. */
  const openFrom = (person: PersonToOpen) =>
    openCard({ ...person, request: { id, onAnswered: open.answered } });
  const kit = useRequestKit(open, openFrom);

  if (state === "loading") {
    return (
      <ConversationPaneFrame
        aria-label={WORDS.requestLoading}
        density={density}
        back={back}
      />
    );
  }
  if (!message || !face) {
    return (
      <Pane aria-label={WORDS.requests}>
        {back || frame?.back || frame?.onClose ? (
          <PaneHeader title={WORDS.requests} back={back} />
        ) : null}
        <PaneBody
          className={cn("fr:justify-center", !failed && "fr:items-center")}
        >
          {failed ? (
            <ErrorCard
              title={failed.title}
              error={failed.error}
              onRetry={failed.retry}
              retrying={failed.retrying}
            />
          ) : (
            <EmptyLine line={WORDS.requestGone} />
          )}
        </PaneBody>
      </Pane>
    );
  }
  const openPerson =
    person &&
    ((anchor: HTMLElement) => openFrom({ ...person, anchor, side: "bottom" }));
  return (
    <>
      <Pane aria-label={name}>
        <PaneHeader
          title={name}
          titleMark={
            openPerson ? (
              <PersonName
                name={name}
                track={PERSON_PRESS}
                onOpen={openPerson}
              />
            ) : undefined
          }
          lead={
            <>
              {back ? <PaneBack {...back} /> : null}
              <PersonFace track={PERSON_PRESS} onOpen={openPerson ?? undefined}>
                <Face name={name} {...face} size="medium" />
              </PersonFace>
            </>
          }
          meta={line ?? undefined}
          panes={
            open.actions.length > 0 ? (
              <MoreMenu
                label={CONVERSATION_MENU_WORDS.more}
                entries={open.actions.map(({ onPress, ...action }) => ({
                  label: action.label,
                  track: action.track,
                  icon: action.icon,
                  danger: action.danger,
                  movesFocus: true,
                  onSelect: onPress,
                }))}
              />
            ) : undefined
          }
        />
        <div className={MESSAGES_SCROLL_CLASS}>
          <div
            role="list"
            aria-label={CHANNEL_VIEW_WORDS.conversation(name)}
            className={MESSAGES_LIST_CLASS}
          >
            <SentOn at={message.created_at} />
            <MessageRow
              message={message}
              startsRun
              tombstone={false}
              receipt={state === "sent" ? "sent" : null}
              kit={{ ...kit, density }}
            />
          </div>
        </div>
        {open.locked ? (
          <ComposerClosed line={open.locked} />
        ) : (
          <RequestAnswer accept={open.accept} decline={open.decline} />
        )}
      </Pane>
      <DeclineDialog {...open.declining} />
      <ReportOutsideDialog
        of={open.reporting}
        onClose={open.closeAsk}
        onSent={open.answered}
      />
      <BlockDialog
        target={open.blocking?.target ?? null}
        met={open.blocking?.met}
        onClose={open.closeAsk}
        onNotAMember={open.closeAsk}
        onBlocked={open.answered}
      />
    </>
  );
}

/** The day it was sent, which "Today" stops being at midnight. */
function SentOn({ at }: { at: string }) {
  useLocalDay();
  return <DayLine label={dayDividerLabel(at)} />;
}

/** The two answers, in the message box's place and as tall as it. */
export function RequestAnswer({
  accept,
  decline,
}: Pick<OpenRequest, "accept" | "decline">) {
  return (
    <div className={cn("fr:shrink-0", COMPOSER_PLACE_CLASS)}>
      <div className="fr:flex fr:min-h-composer fr:items-end fr:justify-end fr:gap-2">
        <Button
          label={decline.label}
          says={decline.spoken}
          track="Decline request"
          variant="quiet"
          disabled={decline.disabled}
          unmet={decline.unmet}
          onClick={decline.press}
        />
        <Button
          label={accept.label}
          says={accept.spoken}
          track="Accept request"
          variant="main"
          pending={accept.pending}
          unmet={accept.unmet}
          onClick={accept.press}
        />
      </div>
    </div>
  );
}

const NO_MESSAGES: readonly ChatMessage[] = [];
const NO_REACTIONS: ReactionState = {};
const nothing = () => undefined;

/**
 * What its one row shares with a conversation's: who wrote it, as the
 * conversation will say it. Nothing in it can be pressed but a name.
 */
function useRequestKit(
  { state, request, name, face, person }: OpenRequest,
  openCard: (person: PersonToOpen) => void,
): RowKit {
  const viewerId = useChatViewerId();
  const names = useMemberDisplayNames();
  const people = useChatRowPeople({
    channelId: request?.id ?? "",
    messages: NO_MESSAGES,
    viewerId,
    systemAvatar,
  });
  const sent = state === "sent" && viewerId !== null;
  return {
    viewerId,
    flair: people.flair,
    nameOf: people.nameOf,
    // Between chapters the member goes by their name, never the nickname or
    // the role color of their own chapter.
    authorOf: () =>
      sent
        ? {
            ...people.faceOf(viewerId),
            name: names.nameFor(viewerId) ?? people.nameOf(viewerId),
            profileId: viewerId,
            flair: true,
          }
        : {
            name,
            src: face?.src ?? null,
            tint: face?.tint ?? null,
            profileId: person?.userId ?? null,
            flair: true,
            tag: request && {
              chapter: request.chapter,
              role: request.person.title,
            },
          },
    openProfile: (userId, anchor) =>
      openCard({
        userId,
        chapterId: userId === person?.userId ? person.chapterId : undefined,
        anchor,
        side: "right",
      }),
    mentionedIn: () => null,
    forwardOf: () => null,
    reactionsOf: () => NO_REACTIONS,
    menuOf: () => [],
    links: false,
    canReply: false,
    canReact: false,
    startReply: nothing,
    toggleReaction: nothing,
    retry: nothing,
    discard: nothing,
    replay: null,
    openThread: null,
    jumpTo: nothing,
    act: null,
    readerIds: null,
  };
}
