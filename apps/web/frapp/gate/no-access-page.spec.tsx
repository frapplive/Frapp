import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NO_ACCESS_WORDS,
  SHELL_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";

const leave = vi.hoisted(() => ({
  leaving: null as "sign-out" | "delete" | null,
  signOut: vi.fn<() => Promise<void>>(),
  onFailed: null as null | ((line: string, signOutFailed?: boolean) => void),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("./use-leave-account", () => ({
  useLeaveAccount: ({
    onFailed,
  }: {
    onFailed: (line: string, signOutFailed?: boolean) => void;
  }) => {
    leave.onFailed = onFailed;
    return {
      leaving: leave.leaving,
      signOut: leave.signOut,
      askToDelete: vi.fn(),
      confirmDialog: null,
    };
  },
}));

import { NoAccessPage } from "./no-access-page";

/**
 * The new tree's no-access page (#6459), drawn in place by the gate: the
 * phone's words, Check again and Sign out.
 */
describe("the no-access page", () => {
  beforeEach(() => {
    leave.leaving = null;
    leave.signOut.mockReset().mockResolvedValue();
  });

  it("says what is true in the phone's words, with Check again and Sign out", async () => {
    const user = userEvent.setup();
    const onCheckAgain = vi.fn();
    render(<NoAccessPage checking={false} onCheckAgain={onCheckAgain} />);
    expect(
      screen.getByRole("heading", { name: NO_ACCESS_WORDS.title }),
    ).toBeTruthy();
    expect(screen.getByText(NO_ACCESS_WORDS.line)).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: NO_ACCESS_WORDS.again }),
    );
    expect(onCheckAgain).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: SHELL_WORDS.signOut }));
    expect(leave.signOut).toHaveBeenCalledTimes(1);
  });

  it("says so when signing out fails", async () => {
    render(<NoAccessPage checking={false} onCheckAgain={vi.fn()} />);
    act(() => leave.onFailed?.("", true));
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: TERMS_PROMPT_COPY.signOutFailed,
        }),
      ),
    );
  });

  it("holds Check again while signing out", () => {
    leave.leaving = "sign-out";
    render(<NoAccessPage checking={false} onCheckAgain={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: NO_ACCESS_WORDS.again }),
    ).toBeDisabled();
  });
});
