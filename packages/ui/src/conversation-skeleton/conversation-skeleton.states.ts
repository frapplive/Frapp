import type { ConversationSkeletonProps } from "./conversation-skeleton.model";

export const conversationSkeletonStates: Record<
  string,
  ConversationSkeletonProps
> = { Cozy: {}, Compact: { density: "compact" } };
