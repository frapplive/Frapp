import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "@repo/ui/web/copy-button";

const state = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", () => ({
  toast: state.toast,
  errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function clipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
}

describe("CopyButton", () => {
  it("copies the value, turns into a check that says Copied, then back", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    clipboard(writeText);
    render(
      <CopyButton value="cole@example.edu" label="Copy email" failed="x" />,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Copy email" }).click();
    });
    expect(writeText).toHaveBeenCalledWith("cole@example.edu");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    act(() => vi.advanceTimersByTime(2000));
    expect(
      screen.getByRole("button", { name: "Copy email" }),
    ).toBeInTheDocument();
  });

  it("says how to copy by hand when the clipboard refuses", async () => {
    clipboard(() => Promise.reject(new Error("no")));
    render(
      <CopyButton
        value="cole@example.edu"
        label="Copy email"
        failed="Select the email and copy it manually."
      />,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Copy email" }).click();
    });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Select the email and copy it manually.",
      }),
    );
  });
});
