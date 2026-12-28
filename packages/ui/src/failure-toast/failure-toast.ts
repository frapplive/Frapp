import {
  type ActionFailure,
  type FailureLineOptions,
  useFailureLine,
} from "@repo/hooks/use-failure-line";
import type { dismissToast, errorToast } from "../toast/toast-store";

export {
  actionFailure,
  type ActionFailure,
} from "@repo/hooks/use-failure-line";

/** `useFailureToast`, over the toasts of the app it is in. */
export const failureToastOver = (toasts: {
  errorToast: typeof errorToast;
  dismissToast: typeof dismissToast;
}) =>
  /**
   * Says what failed on this screen in an error toast, for as long as its
   * state says so (`useFailureLine`). For a failure nothing keeps in state,
   * call `errorToast` itself.
   */
  function useFailureToast(
    failure: ActionFailure | string | null | undefined,
    options: FailureLineOptions,
  ): void {
    useFailureLine(toasts, failure, options);
  };
