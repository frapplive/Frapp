import { errorCopy } from "@repo/hooks/error-copy";
import { toast, toastLine } from "../ui/toast";

/**
 * A refused write on Recruitment, said in a toast: what didn't happen, then
 * why, in the API's words ("Couldn't extend the bid. It expired."). Web's
 * `apps/web/frapp/recruitment/failed.ts`, so every recruitment screen on
 * both apps says a failure this one way.
 */
export function failed(title: string) {
  return (error: unknown) =>
    toast({
      line: toastLine(title, errorCopy(error)),
      track: "failed: toast line",
    });
}
