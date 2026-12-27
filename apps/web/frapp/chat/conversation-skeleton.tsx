import { CONVERSATION_SKELETON_SHAPES } from "@repo/chat-core/conversation-skeleton";
import { CHANNEL_VIEW_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { RUN_START_FACE_CLASS, RUN_START_ROW_CLASS } from "./row-lead";

/**
 * A conversation while its messages load: the whole message area, filled
 * from the bottom up as a full conversation is (Paul, 2026-12-08), so a short
 * one's first message lands inside it too. Three list rows at
 * the top read as a list that loads downward, which no conversation does.
 * Each shape is a run's first row, at the row's own measures: a face, the
 * name line and its words (`CONVERSATION_SKELETON_SHAPES`, shared with the
 * phone).
 */
export function ConversationSkeleton() {
  return (
    <Skeleton
      label={CHANNEL_VIEW_WORDS.loading}
      className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:justify-end fr:overflow-hidden fr:px-pane-pad fr:pb-4"
    >
      {CONVERSATION_SKELETON_SHAPES.map((shape, index) => (
        <div
          key={index}
          aria-hidden="true"
          className={cn("fr:flex fr:shrink-0", RUN_START_ROW_CLASS)}
        >
          <span
            className={cn(
              "fr:block fr:size-face-large fr:shrink-0 fr:rounded-full fr:bg-fill-active",
              RUN_START_FACE_CLASS,
            )}
          />
          <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-2 fr:pt-1">
            <SkeletonLine width={shape.name} size="meta" />
            {shape.words.map((width, line) => (
              <SkeletonLine key={line} width={width} />
            ))}
          </div>
        </div>
      ))}
    </Skeleton>
  );
}
