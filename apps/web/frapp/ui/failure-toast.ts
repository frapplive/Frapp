"use client";

import {
  type ActionFailure,
  type FailureLineOptions,
  useFailureLine,
} from "@repo/hooks/use-failure-line";
import { dismissToast, errorToast } from "./toast";

export {
  actionFailure,
  type ActionFailure,
} from "@repo/hooks/use-failure-line";

/**
 * Says what failed on this screen in an error toast, for as long as its
 * state says so (`useFailureLine`). For a failure nothing keeps in state,
 * call `errorToast` itself.
 */
export function useFailureToast(
  failure: ActionFailure | string | null | undefined,
  options: FailureLineOptions,
): void {
  useFailureLine({ errorToast, dismissToast }, failure, options);
}
