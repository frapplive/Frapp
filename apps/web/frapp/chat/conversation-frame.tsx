"use client";

import { useContext } from "react";
import type { ConversationBackground } from "@repo/chat-core/chat-backgrounds";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { FRAME_MEMBERS_ATTRIBUTE } from "@/lib/shell-cache/frame-copy";
import { PanelBesideContext } from "../shell/use-window-form";
import { cn } from "../ui/cn";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { SkeletonLine } from "@repo/ui/web/skeleton";
import { ChatBackground } from "./chat-background";
import { COMPOSER_BOX_CLASS, COMPOSER_PLACE_CLASS } from "./composer-look";
import { ConversationSkeleton } from "./conversation-skeleton";
import { MembersSkeleton } from "./members-skeleton";
import { useMembersLeftOpen } from "./side-pane";

/**
 * A channel before it is known which one: its header, its messages, its box
 * and its members, each where the conversation draws them, so the words land
 * on their bars and nothing moves. Drawn by the server too (`AppFrame`), so
 * the width it folds its members at is a breakpoint, not `useWindowForm`.
 */
export function ConversationFrame({
  background = null,
}: {
  background?: ConversationBackground | null;
}) {
  // With Frapp Intelligence docked there is no room for a third column.
  const beside = useContext(PanelBesideContext);
  const membersShown = useMembersLeftOpen() && !beside;
  return (
    <>
      <Pane>
        <div
          aria-hidden="true"
          className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:px-pane-pad"
        >
          <SkeletonLine width="short" />
        </div>
        <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
          <ChatBackground background={background} />
          <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
            <ConversationSkeleton />
          </div>
        </div>
        <div
          aria-hidden="true"
          className={cn("fr:shrink-0", COMPOSER_PLACE_CLASS)}
        >
          <div className={COMPOSER_BOX_CLASS} />
        </div>
      </Pane>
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
