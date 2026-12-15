import { beforeEach, describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock("@sentry/react-native", () => sentry);

import { reportRecorder } from "./report";

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * What reaches Sentry from a start (#7947, #7990): each step a breadcrumb,
 * and only a start that went wrong an event of its own.
 */
describe("reportRecorder", () => {
  it("leaves a healthy start's steps as breadcrumbs only", () => {
    reportRecorder({ step: "start_requested" });
    reportRecorder({ step: "mic_asked" });
    reportRecorder({ step: "mic_answered", granted: true });
    reportRecorder({ step: "background_answered", allowed: true });
    reportRecorder({ step: "mode_set" });
    reportRecorder({ step: "prepared" });
    reportRecorder({ step: "recording" });
    reportRecorder({ step: "saved" });
    reportRecorder({ step: "started" });
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(9);
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ message: "mic_answered", data: { granted: true } }),
    );
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("sends a hung start with the step it stopped at", () => {
    reportRecorder({ step: "start_hung", lastStep: "mode_set" });
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "Recorder: the start never finished",
      {
        level: "error",
        tags: {
          area: "recorder",
          recorder_step: "start_hung",
          recorder_last_step: "mode_set",
        },
        fingerprint: ["recorder", "start_hung", "mode_set"],
      },
    );
  });

  it("sends a start still on the microphone question as a warning", () => {
    reportRecorder({ step: "start_hung", lastStep: "mic_asked" });
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "Recorder: the start never finished",
      expect.objectContaining({ level: "warning" }),
    );
  });

  it("sends the hung start once, not again as its refusal", () => {
    reportRecorder({ step: "start_refused", kind: "start_hung" });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    reportRecorder({ step: "start_refused", kind: "microphone_denied" });
    expect(sentry.captureMessage).toHaveBeenCalledTimes(1);
  });
});
