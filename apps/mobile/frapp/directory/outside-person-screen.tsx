import { useState } from "react";
import { StyleSheet } from "react-native";
import { DIRECTORY_WORDS, useViewerUserId } from "@repo/hooks";
import { useUnblockAsk } from "@repo/hooks/ask-first";
import { useOutsideFace } from "@repo/hooks/conversation-face";
import { useNextAfterRequest } from "@repo/hooks/message-requests";
import { nameCardColour } from "@repo/hooks/name-card";
import { useWriteToOutside } from "@repo/hooks/other-chapters";
import {
  useOutsideCard,
  type OutsideAction,
} from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Face } from "@repo/ui/phone/face";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import { NameCard } from "@repo/ui/phone/name-card";
import { SmallPlate } from "@repo/ui/phone/plate";
import {
  Skeleton,
  SkeletonNameCard,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { useLeaveRequest } from "../chat/leave-request";
import { AskFirst, BlockDialog } from "../chat/moderation-sheets";
import { ReportOutsideSheet } from "../chat/report-sheet";
import { channelPath, requestPath, SHELL_PATHS } from "../shell/places";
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
  openInRequest,
}: {
  userId: string;
  chapterId: string;
  /** The conversation this was opened from. */
  openIn: string | null;
  /** The request this was opened from. */
  openInRequest: string | null;
}) {
  const { loading, failed, empty, card, line, canMessage, actions } =
    useOutsideCard({ userId, chapterId }, { openIn, openInRequest });
  const nav = useShellNav();
  const faceOf = useOutsideFace();
  const write = useWriteToOutside(useViewerUserId(), {
    openConversation: (channelId) => nav(channelPath(channelId)),
    openRequest: (requestId) => nav(requestPath(requestId)),
    openNewMessage: () => nav(SHELL_PATHS.newMessage),
    tell: tellAs("outside-person: already asked"),
  });
  const [asking, setAsking] = useState<OutsideAction | null>(null);
  const close = () => setAsking(null);
  const next = useNextAfterRequest(openInRequest);
  const leaveRequest = useLeaveRequest({ card: true });
  // A report or a block over the request this was opened from answers it.
  const answered = () => {
    if (openInRequest && asking?.of && "requestId" in asking.of) {
      leaveRequest(next);
    }
  };
  const target = { userId, name: card?.name ?? "" };
  const unblock = useUnblockAsk(
    asking?.ask === "unblock" ? target : null,
    "between",
  );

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
            actions.length > 0 ? (
              <HeaderMenu
                surface="card"
                label={DIRECTORY_WORDS.memberActions(card.name)}
                entries={actions.map((action) => ({
                  label: action.label,
                  track: action.track,
                  icon: action.icon,
                  danger: action.danger,
                  onSelect: () => setAsking(action),
                }))}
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
            card && canMessage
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
      <ReportOutsideSheet
        of={asking?.ask === "report" ? asking.of : null}
        onClose={close}
        onSent={answered}
      />
      <BlockDialog
        target={asking?.ask === "block" ? target : null}
        met={asking?.of}
        onClose={close}
        onBlocked={answered}
      />
      <AskFirst open={asking?.ask === "unblock"} onClose={close} {...unblock} />
    </>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
});
