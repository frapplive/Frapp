import type { QueryClient } from "@tanstack/react-query";
import { KEPT_SHELL_PARTS } from "@repo/hooks/kept-shell-parts";
import { createKeptRowRewriteGate, sameQueryKey } from "@repo/hooks/kept-rows";
import { currentUserIdOf } from "@repo/hooks/use-user";
import { onFetchedAnswer, type FetchedAnswer } from "./fetched-answers";
import {
  IDENTITY_PART,
  shellIdentityFrom,
  writeShellRow,
  type ShellScope,
} from "./shell-cache";

/**
 * Keeps each fetched answer for the next visit, those that landed `early`
 * first, and only for a key built for the current chapter. Sign-out closes
 * the store (`closeShellCache`), so an answer landing during the sign-out
 * round trip isn't written back.
 */
export function keepShellAnswers(
  queryClient: QueryClient,
  scope: ShellScope,
  early: readonly FetchedAnswer[] = [],
): () => void {
  // An unchanged refetch isn't written again, except to move its age on.
  const rewrite = createKeptRowRewriteGate();
  const write = (part: string, answer: unknown, data: unknown) => {
    const now = Date.now();
    if (rewrite(part, answer, now)) writeShellRow(scope, part, data, now);
  };
  const keep = ({ key, data }: FetchedAnswer) => {
    if (sameQueryKey(key, ["user", "me"])) {
      const identity = shellIdentityFrom(data);
      if (identity) write(IDENTITY_PART, data, identity);
      return;
    }
    const part = KEPT_SHELL_PARTS.find((p) =>
      sameQueryKey(key, p.key(scope.chapterId)),
    );
    if (!part) return;
    const kept = part.keep(
      data,
      scope.chapterId,
      currentUserIdOf(queryClient.getQueryData(["user", "me"])),
    );
    if (kept !== undefined) write(part.name, data, kept);
  };
  early.forEach(keep);
  return onFetchedAnswer(queryClient, keep);
}
