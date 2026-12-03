import { describe, expect, it, vi } from "vitest";
import {
  parseDesktopUpdateProblem,
  reportDesktopUpdateProblem,
} from "./update-problem";

const problem = {
  kind: "download",
  runningVersion: "0.1.3000",
  offeredVersion: "0.1.3038",
  message: "sha512 checksum mismatch",
  at: Date.UTC(2026, 11, 3, 9, 0),
};

describe("parseDesktopUpdateProblem", () => {
  it("takes the shell's shape", () => {
    expect(parseDesktopUpdateProblem(problem)).toEqual(problem);
    expect(
      parseDesktopUpdateProblem({ ...problem, kind: "check", offeredVersion: null }),
    ).toEqual({ ...problem, kind: "check", offeredVersion: null });
  });

  it("is null for none, or anything malformed", () => {
    for (const value of [
      null,
      undefined,
      "x",
      { ...problem, kind: "crash" },
      { ...problem, message: 3 },
      { ...problem, offeredVersion: undefined },
      { ...problem, at: Number.NaN },
      { ...problem, runningVersion: null },
    ]) {
      expect(parseDesktopUpdateProblem(value)).toBeNull();
    }
  });
});

describe("reportDesktopUpdateProblem", () => {
  it("sends one warning naming the step, both versions and the error", () => {
    const captureMessage = vi.fn();
    reportDesktopUpdateProblem(parseDesktopUpdateProblem(problem)!, {
      captureMessage,
    });
    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(captureMessage).toHaveBeenCalledWith(
      "Desktop app update download failed: sha512 checksum mismatch",
      {
        level: "warning",
        fingerprint: ["desktop-update", "download", "0.1.3038"],
        tags: {
          "desktop.update.kind": "download",
          "desktop.update.running": "0.1.3000",
          "desktop.update.offered": "0.1.3038",
          "desktop.update.failed_at": "2026-12-03T09:00:00.000Z",
        },
      },
    );
  });

  it("names a quiet restart that did not take", () => {
    const captureMessage = vi.fn();
    reportDesktopUpdateProblem(
      { ...parseDesktopUpdateProblem(problem)!, kind: "quiet-restart", message: "came back on 0.1.3000" },
      { captureMessage },
    );
    expect(captureMessage.mock.calls[0]![0]).toBe(
      "Desktop app quiet restart did not install the update: came back on 0.1.3000",
    );
  });
});
