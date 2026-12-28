import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NothingToCopy } from "@repo/hooks/use-copy-state";
import { writeClipboard } from "@repo/ui/web/copy";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: capture,
}));

/** The one write to the clipboard, and its record (#8313, #8554). */
describe("writeClipboard", () => {
  const write = vi.fn();
  const writeText = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    write.mockResolvedValue(undefined);
    writeText.mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { write, writeText } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(readonly parts: Record<string, Promise<Blob>>) {}
      },
    );
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("starts the write inside the press for words still being made, as Safari requires", async () => {
    let ready: (words: string) => void = () => undefined;
    const done = writeClipboard(
      () => new Promise<string>((yes) => (ready = yes)),
      "Make a link",
    );
    // Before anything has answered.
    expect(write).toHaveBeenCalledTimes(1);
    ready("the link");
    await done;
    const [item] = write.mock.calls[0]![0];
    expect((await item.parts["text/plain"]).size).toBe("the link".length);
    expect(capture).toHaveBeenCalledWith("copied", {
      target: "Make a link",
      ok: true,
    });
  });

  it("writes ready words as they are", async () => {
    await writeClipboard("words", "Copy link");
    expect(writeText).toHaveBeenCalledWith("words");
    expect(write).not.toHaveBeenCalled();
  });

  it.each([
    [
      "words that can't be built",
      () => {
        throw new Error("bad origin");
      },
    ],
    ["words that fail later", () => Promise.reject(new Error("bad origin"))],
  ])("records %s as a copy that failed", async (_, value) => {
    write.mockRejectedValue(new Error("NotAllowedError"));
    await expect(writeClipboard(value, "Copy link")).rejects.toThrow(
      "bad origin",
    );
    expect(capture).toHaveBeenCalledWith("copied", {
      target: "Copy link",
      ok: false,
    });
  });

  it("records nothing when there was nothing to copy", async () => {
    write.mockRejectedValue(new Error("NotAllowedError"));
    await expect(
      writeClipboard(() => Promise.reject(new NothingToCopy()), "Make a link"),
    ).rejects.toBeInstanceOf(NothingToCopy);
    expect(capture).not.toHaveBeenCalled();
  });
});
