import { useLayoutEffect } from "react";
import { visibleTypingUsers, type BlockState } from "@repo/chat-core/blocks";
import { typingLine, type TypingLine } from "@repo/chat-core/typing-label";
import type { MemberAvatarTint } from "./member-avatar-color";
import { useMemberDisplayNames, useRosterCatchUp } from "./use-members";

/** A typist's face for the typing row: whose, and how it is painted. */
export type TypingFace = {
  id: string;
  name: string;
  src: string | null;
  tint: MemberAvatarTint;
};

/**
 * Who the typing row shows, for both apps' `TypingRow` (#8283): the typists
 * less the viewer and anyone they blocked (`visibleTypingUsers`, #2496), worded
 * by `typingLine` with each member's chat name (a nickname kept whole), and
 * the first two typists' faces, which lead the row. A typist the loaded roster
 * doesn't hold yet sets off one re-read of it (`useRosterCatchUp`, #4493), so
 * they are named a moment later instead of never.
 *
 * `onTypists` is told who the row draws, by what name, each time it is drawn,
 * and nobody once it is gone: the conversation checks them (`chat-checks.ts`).
 * Null where nothing does (a thread).
 */
export function useTypingRow(
  typingUsers: readonly string[],
  blockState: BlockState,
  viewerId: string | null,
  onTypists: ((typists: TypingLine["typists"]) => void) | null,
): { line: TypingLine | null; faces: readonly TypingFace[] } {
  const { typistLabelFor, nicknameFor, avatarFor, avatarTintFor } =
    useMemberDisplayNames();
  const typists = visibleTypingUsers(typingUsers, blockState, viewerId);
  useRosterCatchUp(typists);
  const line = typingLine(
    typists,
    typistLabelFor,
    (id) => nicknameFor(id) !== null,
  );
  useLayoutEffect(() => onTypists?.(line?.typists ?? []));
  useLayoutEffect(() => () => onTypists?.([]), [onTypists]);
  const faces = (line?.typists ?? []).slice(0, 2).map(({ id, name }) => ({
    id,
    name,
    src: avatarFor(id),
    tint: avatarTintFor(id),
  }));
  return { line, faces };
}
