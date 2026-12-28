import { dismissToast, errorToast } from "../toast/toast.phone";
import { failureToastOver } from "./failure-toast";

export { actionFailure, type ActionFailure } from "./failure-toast";

export const useFailureToast = failureToastOver({ errorToast, dismissToast });
