import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawQr } from "@repo/formatting/qr";
import { failureLine } from "@repo/hooks/error-copy";
import { FORM_CODE_WORDS as WORDS } from "@repo/hooks/form-code";
import { CONTROL_WORDS, interestFormPath } from "@repo/validation";
import { CodePane } from "./code-pane";

/**
 * A sign-up code beside Sign-ups (R14Signups, #6457 step 3G6): its code
 * carries the form's address (`interestFormPath` on this origin), Copy link
 * copies the same, Full screen gives it the window, Print opens the page made
 * for it and Save keeps it as a picture.
 */

const state = vi.hoisted(() => ({
  write: vi.fn(),
  print: vi.fn(),
  opened: vi.fn(),
  saved: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Theta Delta", logo_url: null } }),
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-interest-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSignUpPage: () => ({ mutateAsync: state.print, isPending: false }),
}));
vi.mock("../ui/open-in-tab", () => ({ openInTab: state.opened }));
vi.mock("@repo/ui/web/toast", () => ({ errorToast: state.toast }));
vi.mock("./code-picture", () => ({ saveCodePicture: state.saved }));
vi.mock("@repo/ui/web/copy", async () => {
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
  name: "Quad table",
  path: interestFormPath("k3mz8qpt2a", "quad-table"),
};
const URL_IN_FULL = `${window.location.origin}/f/k3mz8qpt2a?src=quad-table`;
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  state.saved.mockResolvedValue(undefined);
  state.opened.mockImplementation((link: () => Promise<string>) => link());
});
afterEach(cleanup);

describe("CodePane", () => {
  it("draws the code for its full address, and copies the same", async () => {
    render(<CodePane code={CODE} onClose={vi.fn()} />);
    const code = screen.getByRole("img", { name: WORDS.qrFor("Quad table") });
    expect(code.querySelector("path")).toHaveAttribute(
      "d",
      drawQr(URL_IN_FULL, { mark: true }).path,
    );
    await press(WORDS.copyLink);
    expect(state.write).toHaveBeenCalledWith(URL_IN_FULL, expect.any(String));
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
  });

  it("says that the clipboard refused (#8600)", async () => {
    state.write.mockRejectedValueOnce(new Error("refused"));
    render(<CodePane code={CODE} onClose={vi.fn()} />);
    await press(WORDS.copyLink);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: WORDS.copyFailed }),
      ),
    );
  });

  it("gives the code the window, named for the chapter, and closes it", async () => {
    const release = vi.fn();
    const request = vi.fn(() => Promise.resolve({ release }));
    vi.stubGlobal("navigator", { ...navigator, wakeLock: { request } });
    render(<CodePane code={CODE} onClose={vi.fn()} />);
    await press(WORDS.fullScreen);
    const full = screen.getByRole("dialog");
    expect(full).toHaveTextContent("Theta Delta");
    // The laptop stays lit while people queue, and sleeps again after.
    expect(request).toHaveBeenCalledWith("screen");
    // A press on the code or its link leaves it up; people are scanning it.
    await userEvent.click(full.querySelector('[role="img"] path')!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(
      full.querySelector(`[aria-label="${CONTROL_WORDS.close}"]`)!,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(release).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("opens the page to print, or says it couldn't be made", async () => {
    state.print.mockResolvedValueOnce("https://files.test/page.pdf");
    render(<CodePane code={CODE} onClose={vi.fn()} />);
    await press(WORDS.print);
    expect(state.print).toHaveBeenCalledWith("l1");
    expect(state.toast).not.toHaveBeenCalled();
    state.print.mockRejectedValueOnce(new Error("boom"));
    await press(WORDS.print);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith({
        line: failureLine(new Error("boom"), WORDS.printFailed),
      }),
    );
  });

  it("saves the code with the chapter's mark in it, or says it couldn't", async () => {
    render(<CodePane code={CODE} onClose={vi.fn()} />);
    await press(WORDS.save);
    expect(state.saved).toHaveBeenCalledWith(
      drawQr(URL_IN_FULL, { mark: true }),
      "Quad table",
      expect.objectContaining({ letters: expect.any(String) }),
    );
    expect(state.toast).not.toHaveBeenCalled();
    state.saved.mockRejectedValueOnce(new Error("no canvas"));
    await press(WORDS.save);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith({ line: WORDS.saveFailed }),
    );
  });
});
