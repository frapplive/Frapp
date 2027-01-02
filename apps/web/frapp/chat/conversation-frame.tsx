"use client";

import type { DrawnChatBackground } from "@repo/chat-core/chat-backgrounds";
import type { ChatDensity } from "@repo/chat-core/density";
import { LOADING_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { useChatDensity } from "@/lib/chat/chat-density";
import { FRAME_MEMBERS_ATTRIBUTE } from "@/lib/shell-cache/frame-copy";
import { useOverAPage } from "../shell/open-channel";
import { cn } from "../ui/cn";
import { Pane, paneEdgeClass } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { ConversationSkeleton } from "@repo/ui/web/conversation-skeleton";
import { SkeletonLine } from "@repo/ui/web/skeleton";
import { ChatBackground } from "@repo/ui/web/chat-background";
import { COMPOSER_BOX_CLASS, COMPOSER_PLACE_CLASS } from "./composer-look";
import { MembersSkeleton } from "./members-skeleton";
import { useMembersLeftOpen } from "./side-pane";
import { useRoomBeside } from "./use-room-beside";

/**
 * A channel before it is known which one: its header, its messages, its box
 * and its members, each where the conversation draws them, so the words land
 * on their bars and nothing moves. Drawn by the server too (`AppFrame`), so
 * the width it folds its members at is a breakpoint too.
 */
export function ConversationFrame({
  channelId = null,
  background = null,
}: {
  /** The channel, where the address says which: its density is known here. */
  channelId?: string | null;
  background?: DrawnChatBackground | null;
}) {
  const density = useChatDensity(channelId);
  const room = useRoomBeside();
  // Opened over another page, it is the conversation alone.
  const overAPage = useOverAPage();
  const membersShown = useMembersLeftOpen() && room && !overAPage;
  return (
    <>
      <ConversationPaneFrame density={density} background={background} />
      {membersShown ? (
        <Pane
          width="side"
          aria-label={SIDE_PANE_WORDS.members}
          {...{ [FRAME_MEMBERS_ATTRIBUTE]: "" }}
          className="fr:max-narrow:hidden"
        >
          <PaneHeader compact title={SIDE_PANE_WORDS.members} />
          <MembersSkeleton searchable className={paneEdgeClass("side")} />
        </Pane>
      ) : null}
    </>
  );
}

/** The conversation's own pane in that, or a request's, with its way back. */
export function ConversationPaneFrame({
  density,
  background = null,
  back,
  ...pane
}: {
  density: ChatDensity;
  background?: DrawnChatBackground | null;
  /** In a narrow window. */
  back?: { to: string; onBack: () => void };
  "aria-label"?: string;
}) {
  const frame = usePaneFrame();
  const side = frame?.spot === "side";
  return (
    <Pane {...pane}>
      {frame?.back || frame?.onClose ? (
        <PaneHeader
          title={LOADING_WORDS.label}
          arrow={back}
          titleMark={<SkeletonLine width="short" />}
        />
      ) : (
        <div className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-2.5 fr:px-pane-pad">
          {back ? <PaneBack {...back} /> : null}
          <SkeletonLine width="short" />
        </div>
      )}
      <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
        <ChatBackground background={background} />
        <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
          <ConversationSkeleton density={density} side={side} />
        </div>
      </div>
      <div
        aria-hidden="true"
        className={cn(
          "fr:shrink-0",
          paneEdgeClass(side ? "side" : "fill"),
          COMPOSER_PLACE_CLASS,
        )}
      >
        <div className={COMPOSER_BOX_CLASS} />
      </div>
    </Pane>
  );
}
