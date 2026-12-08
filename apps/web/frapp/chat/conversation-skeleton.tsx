import { CHANNEL_VIEW_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { Skeleton, SkeletonLine } from "../ui/states";

/**
 * The message shapes the skeleton draws, newest last: a face, the name line
 * and one or two lines of words, as a run of messages starts (`message-row`).
 * More than any window shows, so the area is full at every height; the
 * oldest are clipped at the top, where a real conversation's would be.
 */
const SHAPES = [
  { name: "short", words: ["long", "medium"] },
  { name: "medium", words: ["full"] },
  { name: "short", words: ["medium"] },
  { name: "medium", words: ["long", "short"] },
  { name: "short", words: ["long"] },
  { name: "medium", words: ["medium", "long"] },
  { name: "short", words: ["full", "medium"] },
  { name: "medium", words: ["short"] },
  { name: "short", words: ["long", "medium"] },
  { name: "medium", words: ["medium"] },
  { name: "short", words: ["full"] },
  { name: "medium", words: ["long", "short"] },
] as const;

/**
 * A conversation while its messages load: the whole message area, filled
 * from the bottom up as messages are (Paul, 2026-12-08). Three list rows at
 * the top read as a list that loads downward, which no conversation does.
 */
export function ConversationSkeleton({ className }: { className?: string }) {
  return (
    <Skeleton
      label={CHANNEL_VIEW_WORDS.loading}
      className={cn(
        "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:justify-end fr:overflow-hidden fr:px-pane-pad fr:pb-4",
        className,
      )}
    >
      {SHAPES.map((shape, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="fr:mt-2 fr:flex fr:shrink-0 fr:gap-3.5 fr:py-1.5"
        >
          <span className="fr:mt-0.5 fr:block fr:size-face-large fr:shrink-0 fr:rounded-full fr:bg-fill-active" />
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
