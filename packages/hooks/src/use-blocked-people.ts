import { BLOCKED_MEMBERS_SCOPE } from "@repo/chat-core/block-copy";
import { formatChangedDay } from "@repo/formatting";
import { SUGGESTION_WORDS, memberFallbackLabel } from "@repo/validation";
import { useHeld, useUnblockAsk, type AskFirstWords } from "./ask-first";
import { useMemberDisplayNames } from "./use-members";
import { useBlockedUserIds } from "./use-chat-safety";
import { useCurrentChapter } from "./use-chapters";
import {
  useSuggestionBlocks,
  useUnblockSuggestionPerson,
} from "./use-suggestions";

/**
 * Someone you blocked here: a member of this chapter, blocked in its chat,
 * or whoever wrote something on the suggestions board from another chapter,
 * who has no name to show (`spec/behavior/suggestions.md` § Blocking).
 */
export type BlockedPerson = { key: string; name: string } & (
  | { from: "chapter"; userId: string }
  | { from: "suggestions"; blockId: string; when: string | undefined }
);

/**
 * Settings › Chat › Blocked members, on both apps: everyone you blocked in
 * this chapter, the one place a block can always be undone. Its members by
 * name, then the people no name can be said for, the newest first.
 */
export function useBlockedPeople() {
  const members = useBlockedUserIds();
  const { nameFor } = useMemberDisplayNames();
  // A council's space has no board, and its API refuses the read.
  const kind = useCurrentChapter().data?.kind;
  const hasBoard = kind !== undefined && kind !== "council";
  const others = useSuggestionBlocks({ enabled: hasBoard });

  const people: BlockedPerson[] = [
    ...[...members.ids]
      .map((userId) => ({
        key: userId,
        from: "chapter" as const,
        userId,
        // One the roster can't name (they left) reads "Member 1a2b3c", so
        // two such rows can be told apart.
        name: nameFor(userId) ?? memberFallbackLabel(userId),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    ...(others.data ?? []).map((block) => ({
      key: block.id,
      from: "suggestions" as const,
      blockId: block.id,
      name: SUGGESTION_WORDS.someoneBlocked,
      when: formatChangedDay(block.created_at) ?? undefined,
    })),
  ];
  const from = new Set(people.map((person) => person.from));
  const failed = members.status === "unavailable" || others.isError;
  const waiting =
    members.status === "loading" || (hasBoard && others.isPending);
  return {
    people,
    /** How far the blocks on your chapter's members reach, if any is listed. */
    scope: !from.has("suggestions")
      ? BLOCKED_MEMBERS_SCOPE
      : from.has("chapter")
        ? SUGGESTION_WORDS.blocksScope
        : null,
    status: failed
      ? ("unavailable" as const)
      : waiting
        ? ("loading" as const)
        : ("ready" as const),
    /** The first read waits for the network: a retry can't help. */
    isPaused:
      members.isPaused || (others.isPending && others.fetchStatus === "paused"),
    isRetrying: members.isRetrying || (others.isError && others.isFetching),
    retry: () => {
      if (members.status === "unavailable") members.retry();
      if (others.isError) void others.refetch();
    },
  };
}

/** Unblock whoever that row is, asked first. */
export function useUnblockPersonAsk(
  target: BlockedPerson | null,
): AskFirstWords {
  const shown = useHeld(target);
  const member = useUnblockAsk(target?.from === "chapter" ? target : null);
  const unblock = useUnblockSuggestionPerson();
  if (shown?.from !== "suggestions") return member;
  return {
    title: SUGGESTION_WORDS.unblockTitle,
    line: SUGGESTION_WORDS.unblockBody,
    commit: SUGGESTION_WORDS.unblock,
    done: SUGGESTION_WORDS.unblocked,
    failed: SUGGESTION_WORDS.unblockFailed,
    run: () => unblock.mutateAsync(shown.blockId),
  };
}
