import { failureLine } from "@repo/hooks/error-copy";
import type { RushWriteSays } from "@repo/hooks/rush-work";
import { errorToast, tellNoticeAs } from "@repo/ui/web/toast";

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

/** How a mark on a prospect, or a follow-up ticked off, is said: refused, or with Undo. */
export const RUSH_SAYS: RushWriteSays = {
  failed,
  tell: tellNoticeAs("recruitment: marked"),
};
