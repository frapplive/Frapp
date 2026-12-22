import { failureLine } from "@repo/hooks/error-copy";
import { errorToast } from "../ui/toast";

/**
 * A refused write on Recruitment, said in a toast: what didn't happen, then
 * why, in the API's words ("Couldn't extend the bid. It expired."). Every
 * recruitment screen says a failure this one way.
 */
export function failed(title: string) {
  return (error: unknown) =>
    errorToast({
      line: failureLine(error, title),
      track: "failed: title",
    });
}
