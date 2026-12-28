import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast as plumbingToast } from "@/lib/hooks/use-toast";
import { ToastBridge } from "./toast-bridge";

const kit = vi.hoisted(() => ({ toast: vi.fn(), errorToast: vi.fn() }));
vi.mock("@repo/ui/web/toast", () => kit);

let sent: ReturnType<typeof plumbingToast> | null = null;

beforeEach(() => {
  kit.toast.mockClear();
  kit.errorToast.mockClear();
});
afterEach(() => {
  // The store outlives a test.
  act(() => sent?.dismiss());
  sent = null;
  cleanup();
});

describe("the plumbing's toasts in the new look", () => {
  it("draws one that says something failed as an error toast (#8544)", () => {
    render(<ToastBridge />);
    act(() => {
      sent = plumbingToast({
        title: "Couldn't react",
        description: "You're offline.",
        variant: "destructive",
      });
    });
    expect(kit.errorToast).toHaveBeenCalledOnce();
    expect(kit.errorToast.mock.calls[0]![0].line).toBe(
      "Couldn't react. You're offline.",
    );
    expect(kit.toast).not.toHaveBeenCalled();
  });

  it("draws any other as a plain line", () => {
    render(<ToastBridge />);
    act(() => {
      sent = plumbingToast({ title: "Status saved" });
    });
    expect(kit.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Status saved" }),
    );
    expect(kit.errorToast).not.toHaveBeenCalled();
  });
});
