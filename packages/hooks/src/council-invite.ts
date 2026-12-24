"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  COUNCIL_INVITE_WORDS as WORDS,
  CHANNELS_HOME_WORDS,
} from "@repo/validation";
import { useNeedsYouWrite, type NeedsYouCouncilRow } from "./needs-you";
import { useShellLook } from "./shell-look";
import {
  affiliationErrorCopy,
  chapterAffiliationsKey,
  decideChapterCouncil,
} from "./use-council-chapters";
import type { Notice } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * A council's invite in Needs you, one set for both apps (#8875): the row
 * opens a question, Join or Decline answers it for the chapter, and closing
 * the question leaves the invite where it was. The row leaves at once and
 * comes back if the answer didn't save. `notify` is the app's `tellNoticeAs`.
 */
export function useCouncilInvite(notify: (notice: Notice) => void): {
  /** The invite being answered, with its words; null while none is. */
  asking: { title: string; line?: string } | null;
  open: (row: NeedsYouCouncilRow) => void;
  close: () => void;
  answer: (answer: "accepted" | "declined") => void;
} {
  const chapterName = useShellLook().chapter?.name ?? "";
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const [row, setRow] = useState<NeedsYouCouncilRow | null>(null);
  const write = useNeedsYouWrite<{
    linkId: string;
    status: "accepted" | "declined";
  }>(
    "council-invite",
    async (input) => {
      // Needs you is `useNeedsYouWrite`'s to refresh, once no other write is
      // out; Settings' list of councils is refreshed here.
      try {
        await decideChapterCouncil(client, input);
      } finally {
        void queryClient.invalidateQueries({
          queryKey: chapterAffiliationsKey(chapterId),
        });
      }
    },
    (read, { linkId }) => ({
      ...read,
      council_invites: (read.council_invites ?? []).filter(
        (invite) => invite.link_id !== linkId,
      ),
    }),
  ).mutateAsync;

  const answer = useCallback(
    (status: "accepted" | "declined") => {
      if (!row) return;
      setRow(null);
      void write({ linkId: row.linkId, status }).then(
        () =>
          notify({
            line:
              status === "accepted"
                ? WORDS.joined(chapterName, row.councilName)
                : WORDS.declined,
          }),
        (error: unknown) =>
          notify({
            line: affiliationErrorCopy(error, CHANNELS_HOME_WORDS.failed),
            failed: true,
          }),
      );
    },
    [row, write, notify, chapterName],
  );

  return {
    asking: row
      ? { title: WORDS.title(row.councilName), line: WORDS.sees(row.recruits) }
      : null,
    open: setRow,
    close: useCallback(() => setRow(null), []),
    answer,
  };
}
