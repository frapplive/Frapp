import { useRef } from "react";
import { TOAST_UNDO_WORD, firstNameOf } from "@repo/validation";
import { rushStanding, type RushPipelineAccess } from "./rush-pipeline";
import { RUSH_MARK_FAILED } from "./rush-prospect-actions";
import type { RushWriteFailed } from "./rush-work";
import type { Notice } from "./use-failure-line";
import { useMemberDisplayNames } from "./use-members";
import {
  useRushMark,
  useSetRushFollowUp,
  type RushMark,
  type RushPipelineCandidate,
  type RushStage,
} from "./use-rush-pipeline";
import { useViewerUserId } from "./use-user";

/** How a screen says a mark: a refused one, and one that offers an Undo. */
export type RushMarkSays = {
  failed: RushWriteFailed;
  /** The app's `tellNoticeAs`. */
  tell: (notice: Notice) => void;
};

/**
 * The marks that take a prospect off the board, so off the screen they were
 * pressed on: what the toast says, and the mark its Undo sends.
 */
const LEAVES = {
  joined: {
    line: (name: string) => `Marked ${name} joined`,
    undo: "notJoined",
  },
  saidNo: {
    line: (name: string) => `Marked that ${name} said no`,
    undo: "notSaidNo",
  },
} as const satisfies Partial<
  Record<RushMark, { line: (name: string) => string; undo: RushMark }>
>;

/**
 * Marks prospects, one way on the prospect's page, web's board and the
 * phone's: the mark shows at once, a refused one is said, and one that takes
 * them off the board offers Undo once it is saved. Said no also clears their
 * follow-up, so its Undo sets it again for a role that may.
 *
 * A second press on the same prospect waits for the first.
 */
export function useRushMarks({
  stages,
  access,
  says: { failed, tell },
}: {
  stages: readonly RushStage[];
  access: Pick<RushPipelineAccess, "add">;
  says: RushMarkSays;
}): {
  mark: (mark: RushMark, candidate: RushPipelineCandidate) => void;
  pending: boolean;
} {
  const writes = {
    bidGiven: useRushMark("bidGiven"),
    bidNotGiven: useRushMark("bidNotGiven"),
    saidNo: useRushMark("saidNo"),
    notSaidNo: useRushMark("notSaidNo"),
    joined: useRushMark("joined"),
    notJoined: useRushMark("notJoined"),
  } satisfies Record<RushMark, unknown>;
  const followUp = useSetRushFollowUp();
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const marking = useRef(new Set<string>());

  // Promises rather than `mutate`'s callbacks, which TanStack drops once the
  // page has closed: a refusal and an Undo are still said then.
  const send = (mark: RushMark, candidate: RushPipelineCandidate) =>
    writes[mark].mutateAsync({
      candidateId: candidate.id,
      byName: viewerId ? nameFor(viewerId) : null,
    });

  const undo = async (
    mark: keyof typeof LEAVES,
    was: RushPipelineCandidate,
  ) => {
    const back = LEAVES[mark].undo;
    try {
      await send(back, was);
    } catch (error) {
      failed(RUSH_MARK_FAILED[back])(error);
      return;
    }
    if (mark !== "saidNo" || !was.follow_up_on || !access.add) return;
    await followUp
      .mutateAsync({
        candidateId: was.id,
        dueOn: was.follow_up_on,
        note: was.follow_up_note ?? undefined,
        forUserId: was.follow_up_user_id ?? undefined,
      })
      .catch(failed("Couldn't put their follow-up back"));
  };

  const mark = (mark: RushMark, candidate: RushPipelineCandidate) => {
    if (marking.current.has(candidate.id)) return;
    marking.current.add(candidate.id);
    // One already closed is off the board, and an Undo would reopen them.
    const leaves =
      (mark === "joined" || mark === "saidNo") &&
      rushStanding(candidate, stages) !== "closed"
        ? mark
        : null;
    void send(mark, candidate)
      .then(() => {
        if (!leaves) return;
        const name =
          firstNameOf(candidate.display_name) ?? candidate.display_name;
        let undone = false;
        tell({
          line: LEAVES[leaves].line(name),
          action: {
            label: TOAST_UNDO_WORD,
            onAction: () => {
              if (undone) return;
              undone = true;
              void undo(leaves, candidate);
            },
          },
        });
      }, failed(RUSH_MARK_FAILED[mark]))
      .finally(() => marking.current.delete(candidate.id));
  };

  return {
    mark,
    pending: Object.values(writes).some((write) => write.isPending),
  };
}
