import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  SignedUploadError,
  SignedUploadTimeoutError,
} from "./put-signed-upload";
import { ResumableUploadError } from "./resumable-upload";
import { recordPutFailure, recordUploadFailure } from "./upload-record";

vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: vi.fn(),
  getRecorder: () => null,
}));

const capture = vi.mocked(captureUiEvent);

describe("recordUploadFailure", () => {
  beforeEach(() => capture.mockClear());

  it.each([
    [
      "our own code crashing before any request (2026-12-22)",
      new TypeError("signal.throwIfAborted is not a function"),
      { kind: "error", status: "none", code: "TypeError" },
    ],
    [
      "a link the API refused",
      { statusCode: 429, code: "rate_limited", message: "Slow down" },
      { kind: "refused", status: 429, code: "rate_limited" },
    ],
    [
      "a file the storage bucket refused",
      new SignedUploadError(415, "That kind of file can't be uploaded."),
      { kind: "refused", status: 415, code: "SignedUploadError" },
    ],
    [
      "a request that got no answer",
      new SignedUploadTimeoutError(60_000),
      { kind: "network", status: "none", code: "TypeError" },
    ],
    [
      "a video that lost its connection",
      new ResumableUploadError("network"),
      { kind: "network", status: "none", code: "network" },
    ],
    [
      "a recording whose phone lost its connection",
      Object.assign(new Error("Unable to upload a file: Software caused it"), {
        code: "ERR_UNABLE_TO_UPLOAD",
      }),
      { kind: "network", status: "none", code: "ERR_UNABLE_TO_UPLOAD" },
    ],
    [
      "a photo whose iPhone lost its connection (2027-01-01)",
      Object.assign(new Error("Unable to upload the file"), {
        code: "ERR_FILESYSTEM_CANNOT_UPLOAD",
      }),
      { kind: "network", status: "none", code: "ERR_FILESYSTEM_CANNOT_UPLOAD" },
    ],
    [
      "a photo whose Android phone lost its connection",
      Object.assign(new Error("Software caused connection abort"), {
        code: "FileSystemLegacyModule",
      }),
      { kind: "network", status: "none", code: "FileSystemLegacyModule" },
    ],
  ])("records %s", (_what, error, properties) => {
    recordUploadFailure(error);
    // With the error itself, by which the recorder knows what it was during.
    expect(capture.mock.calls).toEqual([["upload-failed", properties, error]]);
  });

  it("records a failed PUT once, though the surface it failed under records too", () => {
    const error = new SignedUploadError(500, "It didn't go through.");
    recordPutFailure(error);
    recordUploadFailure(error);
    expect(capture).toHaveBeenCalledTimes(1);
  });

  it("says nothing of an upload its member stopped", () => {
    recordUploadFailure(new DOMException("Stopped", "AbortError"));
    recordUploadFailure(undefined);
    expect(capture).not.toHaveBeenCalled();
  });
});
