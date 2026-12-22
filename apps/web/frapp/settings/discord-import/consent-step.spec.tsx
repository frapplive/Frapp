import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

import { ConsentStep, DISCORD_NOTICE } from "./consent-step";

/** The consent step in the new look (#7697). */
describe("ConsentStep", () => {
  beforeEach(() => toast.mockReset());

  it("asks for one thing: post the notice, then tick the box", () => {
    const onChange = vi.fn();
    render(<ConsentStep acknowledged={false} onChange={onChange} />);
    expect(
      screen.getByText(/Post this in your Discord, then give members time/),
    ).toBeInTheDocument();
    expect(screen.getByText(DISCORD_NOTICE)).toBeInTheDocument();
    const box = screen.getByRole("checkbox", {
      name: "I posted it in our Discord server.",
    }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("shows the answer it was given, so Back keeps it", () => {
    render(<ConsentStep acknowledged onChange={() => {}} />);
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("hands the officer the notice to post, and copying it is not consent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const onChange = vi.fn();
    render(<ConsentStep acknowledged={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(DISCORD_NOTICE));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says how to copy it by hand when the clipboard refuses", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    render(<ConsentStep acknowledged={false} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Select the message and copy it manually.",
        }),
      ),
    );
  });
});
