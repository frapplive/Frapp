import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE_ACCOUNT_WORDS } from "@repo/validation";

/**
 * The two ways out of the app that a gate, Settings and Find your chapter
 * share: signing out, and deleting the account after it asks.
 */
const state = vi.hoisted(() => ({
  deleteAccount: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
  failed: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useDeleteAccount: () => ({ mutateAsync: state.deleteAccount }),
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: state.signOut,
}));
vi.mock("@/lib/backwork-upload/session", () => ({
  backworkDropNotice: () => null,
}));

const { useLeaveAccount } = await import("./use-leave-account");

function Page() {
  const leave = useLeaveAccount({ onFailed: state.failed });
  return (
    <>
      <button type="button" onClick={leave.askToDelete}>
        Ask
      </button>
      <output>{leave.leaving ?? "here"}</output>
      {leave.confirmDialog}
    </>
  );
}

const assign = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  state.deleteAccount.mockImplementation(async () => undefined);
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, assign },
  });
});
afterEach(cleanup);

const confirm = () =>
  screen.getByRole("button", { name: DELETE_ACCOUNT_WORDS.confirm });

describe("useLeaveAccount", () => {
  it("asks before it deletes", async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(
      screen.getByRole("dialog", { name: DELETE_ACCOUNT_WORDS.title }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: DELETE_ACCOUNT_WORDS.cancel }),
    );
    expect(state.deleteAccount).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the question up, its Delete pending, while the account is deleted", async () => {
    let done!: () => void;
    state.deleteAccount.mockImplementation(
      () =>
        new Promise<undefined>((resolve) => (done = () => resolve(undefined))),
    );
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Ask" }));
    await userEvent.click(confirm());

    // The press is answered where it was made: nothing closes under it.
    expect(
      screen.getByRole("dialog", { name: DELETE_ACCOUNT_WORDS.title }),
    ).toBeInTheDocument();
    expect(confirm()).toHaveAttribute("aria-busy", "true");
    expect(
      screen.getByRole("button", { name: DELETE_ACCOUNT_WORDS.cancel }),
    ).toBeDisabled();
    // A second press deletes nothing twice.
    await userEvent.click(confirm());
    expect(state.deleteAccount).toHaveBeenCalledTimes(1);

    done();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/sign-in"));
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("closes the question and says so when the account couldn't be deleted", async () => {
    state.deleteAccount.mockRejectedValueOnce(new Error("no"));
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Ask" }));
    await userEvent.click(confirm());
    await waitFor(() => expect(state.failed).toHaveBeenCalledTimes(1));
    expect(state.failed.mock.calls[0]![0]).toContain(
      DELETE_ACCOUNT_WORDS.failedTitle,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("here");
  });
});
