import * as Sentry from "@sentry/react-native";
import type { RecorderReport } from "./controller";

/**
 * The recorder's start, told to Sentry (#7947). On 2026-12-14 a start on a
 * real phone never counted and left nothing to read, so every step leaves a
 * breadcrumb, and a refusal, a thrown start or a clock that never moved is
 * sent as its own event with the step in its tags. A start that never
 * finished (#7990) is sent with the last step it reached, because its
 * breadcrumbs alone would never leave the phone. Nothing here names the
 * meeting or carries audio.
 */
export function reportRecorder(report: RecorderReport): void {
  try {
    Sentry.addBreadcrumb({
      category: "recorder",
      level:
        report.step === "start_failed" || report.step === "start_hung"
          ? "error"
          : "info",
      message: report.step,
      data: breadcrumbData(report),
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
        // A thrown or hung start was sent as its own event just before.
        if (report.kind === "start_failed" || report.kind === "start_hung") {
          return;
        }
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
      case "start_hung":
        Sentry.captureMessage("Recorder: the start never finished", {
          // Still on a permission question: someone may have left the
          // system's prompt open. Anywhere past it, the phone stopped answering.
          level:
            report.lastStep === "mic_asked" || report.lastStep === "mic_answered"
              ? "warning"
              : "error",
          tags: { ...tags, recorder_last_step: report.lastStep },
          fingerprint: ["recorder", "start_hung", report.lastStep],
        });
        return;
      default:
        return;
    }
  } catch {
    // Reporting never stops a recording.
  }
}

function breadcrumbData(
  report: RecorderReport,
): Record<string, unknown> | undefined {
  switch (report.step) {
    case "start_refused":
      return { kind: report.kind };
    case "stalled":
      return { isRecording: report.isRecording, seconds: report.seconds };
    case "mic_answered":
      return { granted: report.granted };
    case "background_answered":
      return { allowed: report.allowed };
    case "start_hung":
      return { lastStep: report.lastStep };
    default:
      return undefined;
  }
}
