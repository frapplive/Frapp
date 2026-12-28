import { failureLine } from "@repo/hooks/error-copy";
import type { RushWriteSays } from "@repo/hooks/rush-work";
import { errorToast, tellNoticeAs } from "@repo/ui/phone/toast";

/**
 * A refused write on Recruitment, said in a toast: what didn't happen, then
 * why, in the API's words ("Couldn't mark them joined. They already joined."). Web's
 * `apps/web/frapp/recruitment/failed.ts`, so every recruitment screen on
 * both apps says a failure this one way.
 */
export function failed(title: string) {
  return (error: unknown) =>
    errorToast({
      line: failureLine(error, title),
      track: "failed: toast line",
    });
}

/** How a mark on a prospect, or a follow-up ticked off, is said: refused, or with Undo. */
export const RUSH_SAYS: RushWriteSays = {
  failed,
  tell: tellNoticeAs("recruitment: marked"),
};
