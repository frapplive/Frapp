"use client";

import type { ConversationBackground } from "@repo/chat-core/chat-backgrounds";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { SkeletonLine } from "../ui/states";
import { ChatBackground } from "./chat-background";
import { ConversationSkeleton } from "./conversation-skeleton";
import { MembersSkeleton } from "./members-skeleton";
import { useMembersShown } from "./side-pane";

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
  const [membersShown] = useMembersShown();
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
          className="fr:shrink-0 fr:px-pane-pad fr:pt-3.5 fr:pb-5"
        >
          <div className="fr:min-h-composer fr:rounded-composer fr:border fr:border-field-edge fr:bg-fill-field" />
        </div>
      </Pane>
      {membersShown ? (
        <Pane
          width="side"
          aria-label={SIDE_PANE_WORDS.members}
          className="fr:max-narrow:hidden"
        >
          <PaneHeader compact title={SIDE_PANE_WORDS.members} />
          <MembersSkeleton className={paneEdgeClass("side")} />
        </Pane>
      ) : null}
    </>
  );
}
