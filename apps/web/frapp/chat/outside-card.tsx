"use client";

import { useState } from "react";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import { DIRECTORY_WORDS } from "@repo/hooks";
import { useUnblockAsk } from "@repo/hooks/ask-first";
import { useOutsideFace } from "@repo/hooks/conversation-face";
import { nameCardColour } from "@repo/hooks/name-card";
import {
  useWriteToOutside,
  type OutsidePersonCard,
  type OutsidePersonOf,
} from "@repo/hooks/other-chapters";
import { useOutsideCard } from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS } from "@repo/validation";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { Button } from "@repo/ui/web/button";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Face } from "@repo/ui/web/face";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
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
  const { loading, failed, empty, card, line, can } = useOutsideCard(of);
  return (
    <div className={MEMBER_CARD_CLASS}>
      {card ? (
        <Person card={card} line={line} can={can} onClose={onClose} />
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
  can,
  onClose,
}: {
  card: OutsidePersonCard;
  onClose: () => void;
} & Pick<ReturnType<typeof useOutsideCard>, "line" | "can">) {
  const [asking, setAsking] = useState<"report" | "block" | "unblock" | null>(
    null,
  );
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
  const entries: MenuEntry[] = [];
  if (can.report) {
    entries.push({
      label: BETWEEN_WORDS.report,
      icon: "report",
      danger: true,
      movesFocus: true,
      onSelect: () => setAsking("report"),
    });
  }
  if (can.block) {
    entries.push({
      label: blockActionLabel(name),
      track: "Block",
      icon: "block",
      danger: true,
      movesFocus: true,
      onSelect: () => setAsking("block"),
    });
  }
  if (can.unblock) {
    entries.push({
      label: unblockActionLabel(name),
      track: "Unblock",
      icon: "block",
      movesFocus: true,
      onSelect: () => setAsking("unblock"),
    });
  }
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
          entries.length > 0 ? (
            <MoreMenu
              label={DIRECTORY_WORDS.memberActions(name)}
              entries={entries}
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
      {can.message ? (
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
