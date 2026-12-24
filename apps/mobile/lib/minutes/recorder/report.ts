import * as Sentry from "@sentry/react-native";
import type { RecorderReporter } from "@repo/hooks/recorder-controller";
import { reportRecorder as tellSentry } from "@repo/hooks/recorder-report";

/** The recorder's reports, told through the phone's Sentry SDK. */
export const reportRecorder: RecorderReporter = (report) =>
  tellSentry(report, {
    addBreadcrumb: Sentry.addBreadcrumb,
    captureException: Sentry.captureException,
    captureMessage: Sentry.captureMessage,
  });
