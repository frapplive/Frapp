import { useState } from "react";
import { StyleSheet } from "react-native";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import { DIRECTORY_WORDS, useViewerUserId } from "@repo/hooks";
import { useUnblockAsk } from "@repo/hooks/ask-first";
import { useOutsideFace } from "@repo/hooks/conversation-face";
import { nameCardColour } from "@repo/hooks/name-card";
import { useWriteToOutside } from "@repo/hooks/other-chapters";
import { useOutsideCard } from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Face } from "@repo/ui/phone/face";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { NameCard } from "@repo/ui/phone/name-card";
import { SmallPlate } from "@repo/ui/phone/plate";
import {
  Skeleton,
  SkeletonNameCard,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";
import { AskFirst, BlockDialog } from "../chat/moderation-sheets";
import { ReportConversationSheet } from "../chat/report-sheet";
import { channelPath, SHELL_PATHS } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Screen } from "../ui/screen";

/**
 * Someone at another chapter, pushed over what named them: who they are, and
 * the chapter and office they hold. Message is the bar's own button. What is
 * offered is `useOutsideCard`'s, as on web.
 */
export function OutsidePersonScreen({
  userId,
  chapterId,
  openIn,
}: {
  userId: string;
  chapterId: string;
  /** The conversation this was opened from. */
  openIn: string | null;
}) {
  const { loading, failed, empty, card, line, can } = useOutsideCard(
    { userId, chapterId },
    { openIn },
  );
  const nav = useShellNav();
  const faceOf = useOutsideFace();
  const write = useWriteToOutside(useViewerUserId(), {
    openConversation: (channelId) => nav(channelPath(channelId)),
    openNewMessage: () => nav(SHELL_PATHS.newMessage),
  });
  const [asking, setAsking] = useState<"report" | "block" | "unblock" | null>(
    null,
  );
  const close = () => setAsking(null);
  const target = { userId, name: card?.name ?? "" };
  const unblock = useUnblockAsk(
    asking === "unblock" ? target : null,
    "between",
  );

  const entries: MenuEntry[] = [];
  if (can.report) {
    entries.push({
      label: BETWEEN_WORDS.report,
      icon: "report",
      onSelect: () => setAsking("report"),
    });
  }
  if (can.block) {
    entries.push({
      label: blockActionLabel(target.name || null),
      track: "Block",
      icon: "block",
      danger: true,
      onSelect: () => setAsking("block"),
    });
  }
  if (can.unblock) {
    entries.push({
      label: unblockActionLabel(target.name || null),
      track: "Unblock",
      icon: "block",
      onSelect: () => setAsking("unblock"),
    });
  }

  let body;
  if (failed) {
    body = <ErrorCard {...failed} onRetry={failed.retry} />;
  } else if (empty) {
    body = <EmptyLine line={empty} />;
  } else if (loading || !card) {
    body = (
      <Skeleton label={BETWEEN_WORDS.personLoading}>
        <AtInset style={styles.page}>
          <SkeletonNameCard />
          <SkeletonTicket small />
        </AtInset>
      </Skeleton>
    );
  } else {
    const { chapter, title } = card;
    const { src, tint } = faceOf(card);
    body = (
      <AtInset style={styles.page}>
        <NameCard
          color={nameCardColour(userId)}
          face={<Face size="card" name={card.name} src={src} tint={tint} />}
          name={card.name}
          line={line}
          bio={card.bio}
          menu={
            entries.length > 0 ? (
              <HeaderMenu
                surface="card"
                label={DIRECTORY_WORDS.memberActions(card.name)}
                entries={entries}
              />
            ) : null
          }
        />
        <SmallPlate
          color={chapter.color}
          lead={
            <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
          }
          name={chapter.name}
          line={title}
        />
      </AtInset>
    );
  }

  return (
    <>
      <Screen
        refreshable
        bar={{
          main:
            card && can.message
              ? {
                  label: DIRECTORY_WORDS.message,
                  symbol: "message",
                  onPress: () => write(card),
                }
              : null,
        }}
      >
        {body}
      </Screen>
      <ReportConversationSheet
        channelId={asking === "report" ? (card?.channel_id ?? null) : null}
        onClose={close}
      />
      <BlockDialog
        target={asking === "block" ? target : null}
        sharedChannelId={card?.channel_id ?? null}
        onClose={close}
      />
      <AskFirst open={asking === "unblock"} onClose={close} {...unblock} />
    </>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
});
