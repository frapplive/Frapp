import { formatChangedDay } from "@repo/formatting";
import { SUGGESTION_WORDS, memberLabel } from "@repo/validation";
import { useHeld, useUnblockAsk, type AskFirstWords } from "./ask-first";
import { useServesChapterFeatures } from "./tenant-kind";
import { useMemberDisplayNames } from "./use-members";
import { useBlockedUserIds } from "./use-chat-safety";
import {
  useSuggestionBlocks,
  useUnblockSuggestionPerson,
} from "./use-suggestions";

/**
 * Someone you blocked: in this chapter's chat, another's or between them, or
 * whoever wrote something on the suggestions board from another chapter, who
 * has no name to show (`spec/behavior/suggestions.md` § Blocking).
 */
export type BlockedPerson = { key: string; name: string } & (
  | {
      from: "chapter";
      userId: string;
      avatar: string | null;
      /** Their chapter, for someone who isn't in this one. */
      where: string | null;
    }
  | { from: "suggestions"; blockId: string; when: string | undefined }
);

/**
 * Settings › Chat › Blocked members, on both apps: everyone you blocked, the
 * one place a block can always be undone. By name, then the people no name can
 * be said for, the newest first.
 */
export function useBlockedPeople() {
  const members = useBlockedUserIds("between");
  const { nameFor, avatarFor } = useMemberDisplayNames();
  const rowById = new Map(
    members.people.map((person) => [person.user_id, person]),
  );
  // A council's space has no board, and its API refuses the read.
  const hasBoard = useServesChapterFeatures();
  const others = useSuggestionBlocks({ enabled: hasBoard });

  const people: BlockedPerson[] = [
    ...[...members.ids]
      .map((userId) => {
        const here = nameFor(userId);
        const row = rowById.get(userId);
        return {
          key: userId,
          from: "chapter" as const,
          userId,
          name: memberLabel(here ?? row?.name, userId),
          avatar: avatarFor(userId) ?? row?.avatar_url ?? null,
          where: here ? null : (row?.chapter_name ?? null),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    ...(others.data ?? []).map((block) => ({
      key: block.id,
      from: "suggestions" as const,
      blockId: block.id,
      name: SUGGESTION_WORDS.someoneBlocked,
      when: formatChangedDay(block.created_at) ?? undefined,
    })),
  ];
  const failed =
    members.status === "unavailable" || (hasBoard && others.isError);
  const waiting =
    members.status === "loading" || (hasBoard && others.isPending);
  return {
    people,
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
  const member = useUnblockAsk(
    target?.from === "chapter" ? target : null,
    "between",
  );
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
