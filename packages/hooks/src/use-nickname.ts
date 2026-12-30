import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  NICKNAME_COPY,
  nicknameLine,
  nicknameProblem,
  tidyNickname,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { onFirstTry } from "./first-try";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** The viewer's own nickname read, per chapter (#8231). */
function ownNicknameQueryKey(chapterId: string | null | undefined) {
  return ["members", chapterId, "me", "nickname"] as const;
}

/**
 * The viewer's nickname in the active chapter and whether the chapter shows
 * nicknames at all (#8231): `GET /v1/members/me/nickname`. Profile's
 * Nickname row reads it, and is hidden while `enabled` is false.
 */
export function useOwnNickname(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ownNicknameQueryKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/members/me/nickname", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: !!chapterId && (options?.enabled ?? true),
  });
}

/**
 * Sets or clears (`null`) the viewer's nickname in the active chapter:
 * `PATCH /v1/members/me/nickname`. The roster and the member card re-read,
 * so chat shows the new name at once.
 */
export function useSetOwnNickname() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "set-own-nickname"],
    mutationFn: async (nickname: string | null) => {
      const { data, error } = await client.PATCH("/v1/members/me/nickname", {
        body: { nickname },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(ownNicknameQueryKey(chapterId), data);
      return queryClient.invalidateQueries({
        queryKey: ["members", chapterId],
      });
    },
  });
}

/**
 * Profile's Nickname row (#8231), on both apps: shown only while the chapter
 * shows nicknames, holding the saved one (`null` reads Add). `save` takes
 * what was typed and resolves to `problem`, the line for under the box, or
 * `null` once it is saved; `saved` says a write happened (nothing changed
 * writes nothing). Blank clears it.
 */
export function useOwnNicknameRow(options?: { enabled?: boolean }) {
  const read = useOwnNickname(options);
  const set = useSetOwnNickname();
  const value = read.data?.nickname ?? null;
  return {
    shown: read.data?.enabled === true,
    /** Whether the chapter shows nicknames is still being read. */
    coming: onFirstTry(read),
    label: NICKNAME_COPY.label,
    value,
    pending: set.isPending,
    save: async (
      typed: string,
    ): Promise<{ problem: string | null; saved: boolean }> => {
      const problem = nicknameLine(nicknameProblem(typed));
      if (problem) return { problem, saved: false };
      const tidy = tidyNickname(typed) || null;
      if (tidy === value) return { problem: null, saved: false };
      try {
        await set.mutateAsync(tidy);
        return { problem: null, saved: true };
      } catch (error) {
        return {
          // The API's refusals are written for the member: the name is
          // someone else's, or the chapter turned nicknames off.
          problem: failureLine(error, NICKNAME_COPY.saveFailed, {
            serverWritesForMembers: true,
          }),
          saved: false,
        };
      }
    },
  };
}
