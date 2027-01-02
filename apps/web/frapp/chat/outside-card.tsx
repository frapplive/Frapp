"use client";

import { useState } from "react";
import { DIRECTORY_WORDS } from "@repo/hooks";
import { emailHref } from "@repo/hooks/council-officers";
import { useUnblockAsk } from "@repo/hooks/ask-first";
import { useOutsideFace } from "@repo/hooks/conversation-face";
import { nameCardColour } from "@repo/hooks/name-card";
import {
  useWriteToOutside,
  type OutsidePersonCard,
  type OutsidePersonOf,
} from "@repo/hooks/other-chapters";
import {
  useOutsideCard,
  type KnownOutsidePerson,
  type OutsideAction,
} from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { Button } from "@repo/ui/web/button";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Face } from "@repo/ui/web/face";
import { FactRow } from "@repo/ui/web/fact";
import { MoreMenu } from "@repo/ui/web/menu";
import { NameCard } from "@repo/ui/web/name-card";
import { SmallPlate } from "@repo/ui/web/plate";
import {
  Skeleton,
  SkeletonNameCard,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";
import { useOpen } from "@repo/ui/web/page-move";
import { tellAs } from "@repo/ui/web/toast";
import { MEMBER_CARD_CLASS } from "../directory/member-card";
import {
  chatAddress,
  NEW_MESSAGE_ADDRESS,
  requestAddress,
} from "../shell/open-channel";
import { AskFirst, BlockDialog } from "./moderation-dialogs";
import { OutsideFailed } from "./other-chapters";
import { ReportOutsideDialog } from "./report-dialog";

/**
 * Someone at another chapter, in the popup a member's card floats in
 * (`directory/member-popout.tsx`): who they are, their chapter and what they do there.
 * Nothing about whether they are online, or how to reach them outside Frapp but
 * the address a list of officers already gives where no message can be sent.
 */
export function OutsideCard({
  of,
  onClose,
  request,
  known,
}: {
  of: OutsidePersonOf;
  onClose: () => void;
  /**
   * The request it was opened from, which a report or a block from here is
   * about and so answers.
   */
  request?: { id: string; onAnswered: () => void };
  /** What the list it was opened from already says of them. */
  known?: KnownOutsidePerson;
}) {
  const { loading, failed, empty, card, email, line, canMessage, actions } =
    useOutsideCard(of, { openInRequest: request?.id, known });
  return (
    <div className={MEMBER_CARD_CLASS}>
      {card ? (
        <Person
          card={card}
          email={email}
          line={line}
          canMessage={canMessage}
          actions={actions}
          onClose={onClose}
          onAnswered={request?.onAnswered}
        />
      ) : failed ? (
        <OutsideFailed {...failed} />
      ) : loading ? (
        <Skeleton
          label={BETWEEN_WORDS.personLoading}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          <SkeletonNameCard />
          <SkeletonTicket />
        </Skeleton>
      ) : (
        <EmptyLine line={empty ?? ""} />
      )}
    </div>
  );
}

function Person({
  card,
  email,
  line,
  canMessage,
  actions,
  onClose,
  onAnswered,
}: {
  card: OutsidePersonCard;
  onClose: () => void;
  onAnswered?: () => void;
} & Pick<
  ReturnType<typeof useOutsideCard>,
  "email" | "line" | "canMessage" | "actions"
>) {
  const [asking, setAsking] = useState<OutsideAction | null>(null);
  const { src, tint } = useOutsideFace()(card);
  const open = useOpen();
  const openBeside = (address: string) => open(address, "side");
  const write = useWriteToOutside(useChatViewerId(), {
    openConversation: (channelId) =>
      openBeside(chatAddress(channelId, "direct")),
    openRequest: (requestId) => openBeside(requestAddress(requestId)),
    openNewMessage: () => openBeside(NEW_MESSAGE_ADDRESS),
    tell: tellAs("outside-card: already asked"),
  });
  const { user_id: userId, name, chapter } = card;
  const target = { userId, name };
  const closeAsk = () => setAsking(null);
  const answered = () => {
    if (asking?.of && "requestId" in asking.of) onAnswered?.();
  };
  const unblock = useUnblockAsk(
    asking?.ask === "unblock" ? target : null,
    "between",
  );
  return (
    <>
      <NameCard
        color={nameCardColour(userId)}
        // The plate under it says the chapter, so the face wears no letters.
        face={<Face size="card" name={name} src={src} tint={tint} />}
        name={name}
        line={line}
        bio={card.bio?.trim()}
        menu={
          actions.length > 0 ? (
            <MoreMenu
              label={DIRECTORY_WORDS.memberActions(name)}
              entries={actions.map((action) => ({
                label: action.label,
                track: action.track,
                icon: action.icon,
                danger: action.danger,
                movesFocus: true,
                onSelect: () => setAsking(action),
              }))}
              size="small"
            />
          ) : undefined
        }
      />
      <SmallPlate
        color={chapter.color}
        lead={
          <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
        }
        name={chapter.name}
        line={card.title}
      />
      {email ? (
        <div
          role="list"
          aria-label={name}
          className="fr:flex fr:flex-col fr:px-1"
        >
          <FactRow
            plain
            label={DIRECTORY_WORDS.email}
            value={email.email}
            {...(email.shared && {
              copy: {
                label: MEMBER_CONTACT_COPY.copyEmail,
                failed: MEMBER_CONTACT_COPY.copyEmailFailed,
                value: email.email,
              },
              href: emailHref([email.email]),
            })}
          />
        </div>
      ) : null}
      {canMessage ? (
        <Button
          label={DIRECTORY_WORDS.message}
          variant="main"
          symbol="chat"
          wide
          onClick={() => {
            onClose();
            write(card);
          }}
        />
      ) : null}
      <ReportOutsideDialog
        of={asking?.ask === "report" ? asking.of : null}
        onClose={closeAsk}
        onSent={answered}
      />
      <BlockDialog
        target={asking?.ask === "block" ? target : null}
        met={asking?.of}
        onClose={closeAsk}
        onNotAMember={closeAsk}
        onBlocked={answered}
      />
      <AskFirst
        open={asking?.ask === "unblock"}
        onClose={closeAsk}
        {...unblock}
      />
    </>
  );
}
