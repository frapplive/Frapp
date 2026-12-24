import * as DocumentPicker from "expo-document-picker";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { MEETING_TRANSCRIPT_COPY } from "@repo/validation";
import { expect, it, vi } from "vitest";
import { errorToast } from "../ui/toast";
import { pickTranscriptText } from "./pick-transcript";

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));
vi.mock("../ui/toast", () => ({ errorToast: vi.fn() }));

it("says a picker that threw in one toast, and records its code (#9010)", async () => {
  vi.spyOn(console, "warn").mockImplementationOnce(() => {});
  vi.mocked(DocumentPicker.getDocumentAsync).mockRejectedValueOnce(
    Object.assign(new Error("busy"), { code: "ERR_PICKING_IN_PROGRESS" }),
  );

  await expect(pickTranscriptText()).resolves.toBeNull();

  expect(errorToast).toHaveBeenCalledWith(
    expect.objectContaining({ line: MEETING_TRANSCRIPT_COPY.unreadable }),
  );
  expect(vi.mocked(captureUiEvent).mock.calls).toEqual([
    [
      "upload-failed",
      { kind: "error", status: "none", code: "ERR_PICKING_IN_PROGRESS" },
    ],
  ]);
});
