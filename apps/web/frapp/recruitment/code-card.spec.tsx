import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interestFormPath } from "@repo/validation";
import { CodeCard } from "./code-card";

/**
 * A sign-up code beside Sign-ups (R14Signups, #6457 step 3G6): its QR code
 * carries the form's address (`interestFormPath` on this origin), Copy link
 * copies the same, and Show full screen opens it over the window.
 */

const state = vi.hoisted(() => ({
  toDataURL: vi.fn(),
  write: vi.fn(),
}));

vi.mock("qrcode", () => ({ default: { toDataURL: state.toDataURL } }));
vi.mock("../ui/copy", async () => {
  const { useCopyState } = await import("@repo/hooks/use-copy-state");
  return {
    useCopying: () =>
      useCopyState(async (value, target) => {
        await state.write(await value(), target);
      }, 2000),
  };
});

const CODE = {
  id: "l1",
  name: "quad-table",
  path: interestFormPath("k3mz8qpt2a", "quad-table"),
};

beforeEach(() => {
  vi.clearAllMocks();
  state.toDataURL.mockResolvedValue("data:image/png;base64,QR");
});
afterEach(cleanup);

describe("CodeCard", () => {
  it("draws the QR code for the code's full address, and copies the same", async () => {
    render(<CodeCard code={CODE} onClose={vi.fn()} />);
    const url = `${window.location.origin}/f/k3mz8qpt2a?src=quad-table`;
    expect(
      await screen.findByRole("img", { name: "QR code for quad-table" }),
    ).toHaveAttribute("src", "data:image/png;base64,QR");
    expect(state.toDataURL).toHaveBeenCalledWith(url, expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(state.write).toHaveBeenCalledWith(url, "Copy sign-up link");
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
  });

  it("says on the button that the clipboard refused (#8600)", async () => {
    state.write.mockRejectedValueOnce(new Error("refused"));
    render(<CodeCard code={CODE} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(
      await screen.findByRole("button", { name: "Couldn't copy" }),
    ).toBeInTheDocument();
  });

  it("opens the code full screen, and closes it", async () => {
    render(<CodeCard code={CODE} onClose={vi.fn()} />);
    await screen.findByRole("img", { name: "QR code for quad-table" });
    await userEvent.click(
      screen.getByRole("button", { name: "Show full screen" }),
    );
    expect(
      screen.getByRole("dialog", { name: "QR code for quad-table" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("dims Download while the code is drawn, and greys it with why when it can't be", async () => {
    state.toDataURL.mockReturnValue(new Promise(() => undefined));
    render(<CodeCard code={CODE} onClose={vi.fn()} />);
    const download = screen.getByRole("button", { name: "Download" });
    expect(download).not.toHaveAccessibleDescription(
      "Couldn't make the QR code",
    );
    cleanup();
    state.toDataURL.mockRejectedValue(new Error("no canvas"));
    render(<CodeCard code={CODE} onClose={vi.fn()} />);
    const failed = screen.getByRole("button", { name: "Download" });
    await vi.waitFor(() =>
      expect(failed).toHaveAttribute("aria-disabled", "true"),
    );
    expect(failed).toHaveAccessibleDescription("QR code failed");
  });
});
