import { conversationShapes } from "@repo/chat-core/conversation-skeleton";
import type { ChatDensity } from "@repo/chat-core/density";

export type ConversationSkeletonProps = {
  /** The conversation's density, once it is known which one opens. */
  density?: ChatDensity;
};

/**
 * What it draws: a face over its name and words, which Bubbles loads as too,
 * or in Compact, which has no face, a time and a name on one line of words.
 */
export function shapesOf({ density }: ConversationSkeletonProps) {
  const compact = density === "compact";
  return {
    density: compact ? ("compact" as const) : ("cozy" as const),
    compact,
    shapes: conversationShapes(compact),
  };
}
