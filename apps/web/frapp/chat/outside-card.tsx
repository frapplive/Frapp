"use client";

import { useState } from "react";
import { DIRECTORY_WORDS } from "@repo/hooks";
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
  type OutsideAction,
} from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS } from "@repo/validation";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { Button } from "@repo/ui/web/button";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Face } from "@repo/ui/web/face";
import { MoreMenu } from "@repo/ui/web/menu";
import { NameCard } from "@repo/ui/web/name-card";
import { SmallPlate } from "@repo/ui/web/plate";
import {
  Skeleton,
  SkeletonNameCard,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";
import { MEMBER_CARD_CLASS } from "../directory/member-card";
import {
  chatAddress,
  NEW_MESSAGE_ADDRESS,
  useGoToConversation,
} from "../shell/open-channel";
import { AskFirst, BlockDialog } from "./moderation-dialogs";
import { OutsideFailed } from "./other-chapters";
import { ReportConversationDialog } from "./report-dialog";

/**
 * Someone at another chapter, in the popup a member's card floats in
 * (`member-popout.tsx`): who they are, their chapter and what they do there.
 * Nothing about how to reach them outside Frapp, or whether they are online.
 */
export function OutsideCard({
  of,
  onClose,
}: {
  of: OutsidePersonOf;
  onClose: () => void;
}) {
  const { loading, failed, empty, card, line, canMessage, actions } =
    useOutsideCard(of);
  return (
    <div className={MEMBER_CARD_CLASS}>
      {card ? (
        <Person
          card={card}
          line={line}
          canMessage={canMessage}
          actions={actions}
          onClose={onClose}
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
  line,
  canMessage,
  actions,
  onClose,
}: {
  card: OutsidePersonCard;
  onClose: () => void;
} & Pick<
  ReturnType<typeof useOutsideCard>,
  "line" | "canMessage" | "actions"
>) {
  const [asking, setAsking] = useState<OutsideAction["ask"] | null>(null);
  const { src, tint } = useOutsideFace()(card);
  const go = useGoToConversation();
  const write = useWriteToOutside(useChatViewerId(), {
    openConversation: (channelId) => go(chatAddress(channelId, "direct")),
    openNewMessage: () => go(NEW_MESSAGE_ADDRESS),
  });
  const { user_id: userId, name, chapter, channel_id: channelId } = card;
  const target = { userId, name };
  const closeAsk = () => setAsking(null);
  const unblock = useUnblockAsk(
    asking === "unblock" ? target : null,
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
              entries={actions.map(({ ask, ...row }) => ({
                ...row,
                movesFocus: true,
                onSelect: () => setAsking(ask),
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
      <ReportConversationDialog
        channelId={asking === "report" ? channelId : null}
        onClose={closeAsk}
      />
      <BlockDialog
        target={asking === "block" ? target : null}
        sharedChannelId={channelId}
        onClose={closeAsk}
        onNotAMember={closeAsk}
      />
      <AskFirst open={asking === "unblock"} onClose={closeAsk} {...unblock} />
    </>
  );
}
