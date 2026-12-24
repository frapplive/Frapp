"use client";

import { useState } from "react";
import { memberLabel, openTaskWhoEdit, type TaskWho } from "@repo/validation";
import { useOpenTaskOfficer } from "./open-task-officer";
import { POSTING_PAGE_WORDS, type PostingPage } from "./posting-page";
import { useMemberDisplayNames } from "./use-members";
import { useClaimPosting } from "./use-claim-posting";
import type { Tell } from "./use-failure-line";
import type { OpenTask } from "./use-open-tasks";

/**
 * Everything a posting's page does (#7840), on web's pane and the phone's
 * screen alike, which differ only in where they go after: Claim and a
 * hand-off open the new task in the posting's place (`openTask`), a take-down
 * leaves (`leave`), and every line is said with `say`. Take it down is asked
 * first, so the page draws its own confirm while `askingTakeDown` is set.
 */
export function usePostingMoves(go: {
  /** The posting as the list has it (`usePostingPage`). */
  read: PostingPage;
  say: Tell;
  openTask: (taskId: string | null) => void;
  leave: () => void;
  here?: boolean;
}) {
  const { read, say, openTask, leave, here } = go;
  const { claim, claiming } = useClaimPosting({ say, openTask, here });
  const [pressed, setPressed] = useState<PostingPage | null>(null);
  const { nameFor } = useMemberDisplayNames();
  const [askingTakeDown, setAskingTakeDown] = useState(false);
  const officer = useOpenTaskOfficer({
    onAssigned: (posting, userId, taskId) => {
      say(
        POSTING_PAGE_WORDS.assigned(
          posting.title,
          memberLabel(nameFor(userId) ?? null, userId),
        ),
      );
      openTask(taskId);
    },
    onScopeChanged: () => say(POSTING_PAGE_WORDS.whoChanged),
    onDeleted: (posting) => {
      setAskingTakeDown(false);
      say(POSTING_PAGE_WORDS.takenDown(posting.title));
      leave();
    },
    onProblem: (line) => say(line, "failed"),
  });

  return {
    /**
     * What the page draws. The list drops a posting as Claim is pressed, so
     * until the claim answers the page keeps the one it had, never the line
     * that says it can't be claimed.
     */
    page: claiming && pressed && read.status === "gone" ? pressed : read,
    claim: (posting: OpenTask) => {
      setPressed(read);
      return claim(posting.id);
    },
    claiming,
    /** Who can claim's pick, sent only when it changes anything. */
    changeWho: (posting: OpenTask, who: TaskWho | null) => {
      const edit = openTaskWhoEdit(posting, who);
      if (edit) officer.changeWho(posting, edit);
    },
    assign: officer.assign,
    busy: officer.busy,
    askingTakeDown,
    askTakeDown: () => setAskingTakeDown(true),
    cancelTakeDown: () => setAskingTakeDown(false),
    takeDown: officer.remove,
    takingDown: officer.removing,
  };
}
