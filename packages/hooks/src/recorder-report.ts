import type { AnalyticsProperties } from "@repo/validation";
import type { RecorderReport } from "./recorder-controller";

type Tags = Record<string, string>;

/**
 * The three Sentry calls a report is told through, handed in by the app
 * because the phone and the web have a Sentry SDK each. Only the calls: the
 * whole SDK handed over puts all of it in the web's bundle (#8692).
 */
export interface RecorderSentry {
  addBreadcrumb: (crumb: {
    category: string;
    level: "info" | "warning" | "error";
    message: string;
  }) => void;
  captureException: (
    error: unknown,
    context: { level: "error"; tags: Tags; fingerprint: string[] },
  ) => void;
  captureMessage: (
    message: string,
    context: {
      level: "warning" | "error";
      tags: Tags;
      fingerprint: string[];
    },
  ) => void;
}

/**
 * The recorder, told to Sentry (#7947). On 2026-12-14 a start on a real
 * phone never counted and left nothing to read, so every step leaves a
 * breadcrumb, and a refusal, a thrown start or a clock that never moved is
 * sent as its own event with the step in its tags. A start that never
 * finished (#7990) is sent with the last step it reached, because its
 * breadcrumbs alone would never leave the device.
 *
 * A recording under way is told the same way (#8045, after a meeting that
 * recorded 1:38 of its 18 minutes without a word): the microphone being
 * lost and found, each Pause and Resume, and how the recording ended are
 * breadcrumbs; a microphone still taken after a minute, and a recorder whose
 * clock stopped while it said it was recording, are events of their own.
 * Nothing here names the meeting or carries audio.
 *
 * Frapp's Sentry hooks keep a breadcrumb's `message` and an event's
 * `tags`, and drop a breadcrumb's `data` and an event's `extra`
 * (`packages/observability/src/sentry-scrubbing.ts`). So a report's numbers
 * are written into the breadcrumb's message ("interrupted seconds=98
 * wallSeconds=120") and an event's into its tags; the phone's
 * `report.spec.ts` runs both through those hooks.
 */
export function reportRecorder(
  report: RecorderReport,
  sentry: RecorderSentry,
): void {
  try {
    sentry.addBreadcrumb({
      category: "recorder",
      level: breadcrumbLevel(report),
      message: breadcrumbLine(report),
    });
    const tags = { area: "recorder", recorder_step: report.step };
    switch (report.step) {
      case "start_failed":
        sentry.captureException(report.error, {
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
        sentry.captureMessage(`Recorder: start refused (${report.kind})`, {
          level: "warning",
          tags: { ...tags, recorder_refusal: report.kind },
          fingerprint: ["recorder", "start_refused", report.kind],
        });
        return;
      case "stalled":
        sentry.captureMessage("Recorder: the clock never moved after Start", {
          level: "error",
          tags: {
            ...tags,
            recorder_is_recording: String(report.isRecording),
            recorder_seconds: String(report.seconds),
          },
          fingerprint: ["recorder", "stalled"],
        });
        return;
      case "start_hung":
        sentry.captureMessage("Recorder: the start never finished", {
          // Still on a permission question: someone may have left the
          // system's prompt open. Anywhere past it, the phone stopped answering.
          level:
            report.lastStep === "mic_asked" ||
            report.lastStep === "mic_answered"
              ? "warning"
              : "error",
          tags: { ...tags, recorder_last_step: report.lastStep },
          fingerprint: ["recorder", "start_hung", report.lastStep],
        });
        return;
      case "interruption_long":
        sentry.captureMessage(
          "Recorder: the microphone was taken and hasn't come back",
          {
            level: "warning",
            tags: {
              ...tags,
              recorder_gap_seconds: String(report.gapSeconds),
              recorder_tries: String(report.tries),
            },
            fingerprint: ["recorder", "interruption_long"],
          },
        );
        return;
      case "clock_stuck":
        sentry.captureMessage(
          "Recorder: recording, and the clock stopped moving",
          {
            level: "error",
            tags: { ...tags, recorder_seconds: String(report.seconds) },
            fingerprint: ["recorder", "clock_stuck"],
          },
        );
        return;
      default:
        return;
    }
  } catch {
    // Reporting never stops a recording.
  }
}

function breadcrumbLevel(report: RecorderReport): "info" | "warning" | "error" {
  switch (report.step) {
    case "start_failed":
    case "start_hung":
    case "clock_stuck":
      return "error";
    case "interrupted":
    case "interruption_long":
      return "warning";
    case "paused":
    case "resumed":
      return report.ok ? "info" : "warning";
    default:
      return "info";
  }
}

/** A report as one breadcrumb line: its step, then each fact as `name=value`. */
function breadcrumbLine(report: RecorderReport): string {
  const facts = Object.entries(breadcrumbFacts(report) ?? {}).map(
    ([name, value]) => `${name}=${value}`,
  );
  return [report.step, ...facts].join(" ");
}

function breadcrumbFacts(
  report: RecorderReport,
): Record<string, string | number | boolean> | undefined {
  switch (report.step) {
    case "start_refused":
      return { kind: report.kind, lastStep: report.lastStep, ms: report.ms };
    case "started":
      return { ms: report.ms, ...report.marks };
    case "paused":
    case "resumed":
      return { ok: report.ok };
    case "interrupted":
      return { seconds: report.seconds, wallSeconds: report.wallSeconds };
    case "interruption_long":
      return { gapSeconds: report.gapSeconds, tries: report.tries };
    case "recording_again":
      return {
        by: report.by,
        gapSeconds: report.gapSeconds,
        tries: report.tries,
      };
    case "clock_stuck":
      return { seconds: report.seconds };
    case "ended":
      return { from: report.from, seconds: report.seconds };
    case "end_undone":
      return { seconds: report.seconds };
    case "finished":
      return {
        end: report.end,
        seconds: report.seconds,
        wallSeconds: report.wallSeconds,
        interruptedSeconds: report.interruptedSeconds,
        pausedSeconds: report.pausedSeconds,
        interruptions: report.interruptions,
      };
    case "found_after_restart":
      return { end: report.end, seconds: report.seconds };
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

/**
 * The recorder's product events (`spec/behavior/observability.md` § Recorder
 * Telemetry), named once here so a typo can't split one into two. They go
 * through `AnalyticsContext` like every client event, so a chapter that
 * opted out sends none, and they carry lengths and counts only: no meeting,
 * no event name, no audio.
 */
export const RECORDER_EVENTS = {
  started: "recorder-started",
  startRefused: "recorder-start-refused",
  interrupted: "recorder-interrupted",
  recordingAgain: "recorder-recording-again",
  clockStuck: "recorder-clock-stuck",
  finished: "recorder-finished",
} as const;

/** The product event a report is sent as, or null when it is only a breadcrumb. */
export function recorderEvent(
  report: RecorderReport,
): { name: string; properties: AnalyticsProperties } | null {
  switch (report.step) {
    case "started": {
      const properties: AnalyticsProperties = { total_ms: report.ms };
      for (const [step, ms] of Object.entries(report.marks)) {
        properties[`${step}_ms`] = ms;
      }
      return { name: RECORDER_EVENTS.started, properties };
    }
    case "start_refused":
      return {
        name: RECORDER_EVENTS.startRefused,
        properties: {
          kind: report.kind,
          last_step: report.lastStep,
          ms: report.ms,
        },
      };
    case "interrupted":
      return {
        name: RECORDER_EVENTS.interrupted,
        properties: {
          recorded_seconds: report.seconds,
          wall_seconds: report.wallSeconds,
        },
      };
    case "recording_again":
      return {
        name: RECORDER_EVENTS.recordingAgain,
        properties: {
          by: report.by,
          gap_seconds: report.gapSeconds,
          tries: report.tries,
        },
      };
    case "clock_stuck":
      return {
        name: RECORDER_EVENTS.clockStuck,
        properties: { recorded_seconds: report.seconds },
      };
    case "finished":
      return {
        name: RECORDER_EVENTS.finished,
        properties: {
          end: report.end,
          recorded_seconds: report.seconds,
          wall_seconds: report.wallSeconds,
          interrupted_seconds: report.interruptedSeconds,
          paused_seconds: report.pausedSeconds,
          interruptions: report.interruptions,
        },
      };
    case "found_after_restart":
      // The app was not running to keep the rest of the tally.
      return {
        name: RECORDER_EVENTS.finished,
        properties: {
          end: report.end,
          recorded_seconds: report.seconds,
          after_restart: true,
        },
      };
    default:
      return null;
  }
}
