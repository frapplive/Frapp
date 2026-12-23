import { failureLine } from "@repo/hooks/error-copy";
import { errorToast } from "../ui/toast";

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
