import { beforeEach, describe, expect, it, vi } from "vitest";
import { unpinWithUndo } from "./unpin-with-undo";

const setPinned =
  vi.fn<(messageId: string, pinned: boolean) => Promise<undefined>>();
const toast = vi.fn();
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  setPinned.mockReset();
  setPinned.mockResolvedValue(undefined);
  toast.mockReset();
});

describe("Unpin from the pinned list", () => {
  it("says so once it lands, and Undo pins it again and says that", async () => {
    unpinWithUndo("m1", setPinned, toast);
    expect(setPinned).toHaveBeenCalledWith("m1", false);
    expect(toast).not.toHaveBeenCalled();
    await settled();
    expect(toast).toHaveBeenCalledTimes(1);
    const { line, action } = toast.mock.calls[0]![0];
    expect(line).toBe("Unpinned");
    expect(action.label).toBe("Undo");

    action.onAction();
    expect(setPinned).toHaveBeenLastCalledWith("m1", true);
    await settled();
    expect(toast).toHaveBeenLastCalledWith({ line: "Pinned again" });
  });

  it("says nothing of its own when either write is refused", async () => {
    setPinned.mockRejectedValueOnce(new Error("no"));
    unpinWithUndo("m1", setPinned, toast);
    await settled();
    expect(toast).not.toHaveBeenCalled();

    unpinWithUndo("m1", setPinned, toast);
    await settled();
    setPinned.mockRejectedValueOnce(new Error("no"));
    toast.mock.calls[0]![0].action.onAction();
    await settled();
    expect(toast).toHaveBeenCalledTimes(1);
  });
});
