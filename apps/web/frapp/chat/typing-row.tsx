"use client";

import type { BlockState } from "@repo/chat-core/blocks";
import { useTypingRow } from "@repo/hooks";
import { TypingRow as Row } from "@repo/ui/web/typing-row";

/** Who is typing, under the last message of a channel or a thread. */
export function TypingRow({
  typingUsers,
  blockState,
  viewerId,
  named,
  onTypists,
}: {
  typingUsers: readonly string[];
  blockState: BlockState;
  viewerId: string | null;
  /** False where the header already names the one it can be. */
  named?: boolean;
  /** Told who it draws; null in a thread, which checks nothing. */
  onTypists: Parameters<typeof useTypingRow>[3];
}) {
  const { line, faces } = useTypingRow(
    typingUsers,
    blockState,
    viewerId,
    onTypists,
  );
  return <Row line={line} faces={faces} named={named} />;
}
