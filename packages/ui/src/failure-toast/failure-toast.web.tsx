"use client";

import { dismissToast, errorToast } from "../toast/toast.web";
import { failureToastOver } from "./failure-toast";

export { actionFailure, type ActionFailure } from "./failure-toast";

export const useFailureToast = failureToastOver({ errorToast, dismissToast });
