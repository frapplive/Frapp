import { failureLine } from "@repo/hooks/error-copy";
import type { RushMarkSays } from "@repo/hooks/rush-marks";
import { errorToast, tellNoticeAs } from "../ui/toast";

/**
 * A refused write on Recruitment, said in a toast: what didn't happen, then
 * why when a member could use it ("Couldn't mark them joined. No
 * connection."). Every recruitment screen says a failure this one way.
 */
export function failed(title: string) {
  return (error: unknown) =>
    errorToast({
      line: failureLine(error, title),
      track: "failed: title",
    });
}

/** How a mark on a prospect is said (`useRushMarks`): refused, or with Undo. */
export const MARK_SAYS: RushMarkSays = {
  failed,
  tell: tellNoticeAs("recruitment: marked"),
};
