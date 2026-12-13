import { useCallback } from "react";
import { PRESIDENCY_CLAIM_WORDS, presidencyClaimLine } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { useCurrentChapter } from "./use-chapters";
import { useClaimPresidency, usePresidencyClaimStatus } from "./use-roles";

/** What a claim came to, as the one toast line each app shows. */
export type PresidencyClaimResult = { ok: boolean; line: string };

/**
 * Claiming a vacant presidency (#7517; spec/behavior/rbac.md § Presidency
 * Transfer "Edge case"), for both apps' new shells and Roles pages.
 *
 * The status read waits for the chapter's `needs_president`, so no member
 * asks who can claim a presidency that isn't vacant. `eligible` is true only
 * on a read that answered yes: a failed read never offers Claim presidency,
 * and `line` keeps it apart from "nobody is eligible".
 */
export function usePresidencyClaim() {
  const chapter = useCurrentChapter();
  const needsPresident = chapter.data?.needs_president ?? false;
  const status = usePresidencyClaimStatus({ enabled: needsPresident });
  const mutation = useClaimPresidency();
  const failed = status.isError;
  const eligible = needsPresident && !failed && status.data?.eligible === true;
  const line = needsPresident
    ? presidencyClaimLine({
        pending: status.isPending,
        failed,
        status: status.data,
      })
    : null;

  const { mutateAsync } = mutation;
  const claim = useCallback(async (): Promise<PresidencyClaimResult> => {
    try {
      await mutateAsync();
      return { ok: true, line: PRESIDENCY_CLAIM_WORDS.claimed };
    } catch (error) {
      return {
        ok: false,
        line: `${PRESIDENCY_CLAIM_WORDS.claimFailed}. ${errorCopy(
          error,
          PRESIDENCY_CLAIM_WORDS.claimFailedReason,
        )}`,
      };
    }
  }, [mutateAsync]);

  return {
    needsPresident,
    eligible,
    line,
    pending: mutation.isPending,
    claim,
  };
}
