import * as Sentry from "@sentry/react-native";
import type { RecorderReport } from "./controller";

/**
 * The recorder's start, told to Sentry (#7947). On 2026-12-14 a start on a
 * real phone never counted and left nothing to read, so every step leaves a
 * breadcrumb, and a refusal, a thrown start or a clock that never moved is
 * sent as its own event with the step in its tags. Nothing here names the
 * meeting or carries audio.
 */
export function reportRecorder(report: RecorderReport): void {
  try {
    Sentry.addBreadcrumb({
      category: "recorder",
      level: report.step === "start_failed" ? "error" : "info",
      message: report.step,
      data:
        report.step === "start_refused"
          ? { kind: report.kind }
          : report.step === "stalled"
            ? { isRecording: report.isRecording, seconds: report.seconds }
            : undefined,
    });
    const tags = { area: "recorder", recorder_step: report.step };
    switch (report.step) {
      case "start_failed":
        Sentry.captureException(report.error, {
          level: "error",
          tags,
          fingerprint: ["recorder", "start_failed"],
        });
        return;
      case "start_refused":
        // A thrown start was sent with its error just before.
        if (report.kind === "start_failed") return;
        Sentry.captureMessage(`Recorder: start refused (${report.kind})`, {
          level: "warning",
          tags: { ...tags, recorder_refusal: report.kind },
          fingerprint: ["recorder", "start_refused", report.kind],
        });
        return;
      case "stalled":
        Sentry.captureMessage("Recorder: the clock never moved after Start", {
          level: "error",
          tags: { ...tags, recorder_is_recording: String(report.isRecording) },
          extra: { seconds: report.seconds },
          fingerprint: ["recorder", "stalled"],
        });
        return;
      default:
        return;
    }
  } catch {
    // Reporting never stops a recording.
  }
}
