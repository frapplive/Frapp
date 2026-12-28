import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WithdrawPage } from "./withdraw-page";

/**
 * The withdraw link's page in the new look (3G9, #7422), ported from today's
 * page's spec: the token from the fragment, one choice of two, a
 * confirmation step, then done; a dead link says what to do.
 */

const state = vi.hoisted(() => ({
  refetch: vi.fn(),
  preview: {
    isPending: false,
    isError: false,
    isFetching: false,
    error: undefined as unknown,
    data: { chapter_name: "Phi Gamma Delta", at_school: true } as
      { chapter_name: string; at_school: boolean } | undefined,
    refetch: vi.fn(),
  },
  mutate: vi.fn(),
  toast: vi.fn(),
  down: vi.fn(),
  tokens: [] as (string | null)[],
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    state.toast,
    state.down,
  ),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useInterestFormWithdrawalPreview: (token: string | null) => {
    state.tokens.push(token);
    return state.preview;
  },
  useWithdrawInterestForm: () => ({ mutate: state.mutate, isPending: false }),
}));

afterEach(cleanup);

const TOKEN = "t".repeat(43);

describe("the withdraw link's page in the new look", () => {
  beforeEach(() => {
    state.mutate.mockReset();
    state.toast.mockReset();
    state.refetch.mockReset();
    state.tokens = [];
    state.preview.isError = false;
    state.preview.isFetching = false;
    state.preview.error = undefined;
    state.preview.data = { chapter_name: "Phi Gamma Delta", at_school: true };
    state.preview.refetch = state.refetch;
    window.history.replaceState(null, "", `/withdraw#${TOKEN}`);
  });

  it("reads the token from the fragment, then drops it from the address bar", () => {
    render(<WithdrawPage />);
    expect(state.tokens).toContain(TOKEN);
    expect(window.location.hash).toBe("");
    expect(
      screen.getByRole("heading", { name: "Your recruitment information" }),
    ).toBeTruthy();
  });

  it("asks before it withdraws, then says it's done", () => {
    state.mutate.mockImplementation((_body, options) => options.onSuccess());
    render(<WithdrawPage />);
    const continueButton = screen.getByRole("button", { name: "Continue" });
    expect((continueButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Withdraw from Phi Gamma Delta/));
    fireEvent.click(continueButton);
    expect(state.mutate).not.toHaveBeenCalled();
    expect(screen.getByText(/This can't be undone/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.mutate).toHaveBeenCalledWith(
      { token: TOKEN, scope: "chapter" },
      expect.anything(),
    );
    expect(
      screen.getByText("You've withdrawn from Phi Gamma Delta."),
    ).toBeTruthy();
  });

  it("deletes everywhere when that is the pick", () => {
    state.mutate.mockImplementation((_body, options) => options.onSuccess());
    render(<WithdrawPage />);
    fireEvent.click(screen.getByLabelText(/Delete my information everywhere/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.mutate).toHaveBeenCalledWith(
      { token: TOKEN, scope: "everywhere" },
      expect.anything(),
    );
    expect(
      screen.getByText("Your recruitment information is deleted."),
    ).toBeTruthy();
  });

  it("keeps the done line when the spent link's preview fails afterwards", () => {
    state.mutate.mockImplementation((_body, options) => options.onSuccess());
    const { rerender } = render(<WithdrawPage />);
    fireEvent.click(screen.getByLabelText(/Withdraw from Phi Gamma Delta/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    state.preview.isError = true;
    rerender(<WithdrawPage />);
    expect(
      screen.getByText("You've withdrawn from Phi Gamma Delta."),
    ).toBeTruthy();
  });

  it("keeps the confirm step on screen when a background preview refetch fails", () => {
    const { rerender } = render(<WithdrawPage />);
    fireEvent.click(screen.getByLabelText(/Withdraw from Phi Gamma Delta/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("button", { name: "Confirm" })).toBeTruthy();

    state.preview.isError = true;
    state.preview.error = { status: 500 };
    rerender(<WithdrawPage />);

    expect(screen.getByRole("button", { name: "Confirm" })).toBeTruthy();
    expect(screen.queryByText("Couldn't open this link")).toBeNull();
    expect(screen.queryByText("This link doesn't work")).toBeNull();
  });

  it("keeps the token through React's development double run", () => {
    render(
      <StrictMode>
        <WithdrawPage />
      </StrictMode>,
    );
    expect(state.tokens.at(-1)).toBe(TOKEN);
    expect(screen.queryByText("This link doesn't work")).toBeNull();
  });

  it("goes back from the confirmation without withdrawing", () => {
    render(<WithdrawPage />);
    fireEvent.click(screen.getByLabelText(/Delete my information everywhere/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(state.mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
  });

  it("takes a failed withdrawal's Try again away on Back", () => {
    state.mutate.mockImplementation((_body, options) =>
      options.onError(new TypeError("Failed to fetch")),
    );
    render(<WithdrawPage />);
    fireEvent.click(screen.getByLabelText(/Delete my information everywhere/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.toast.mock.calls[0]![0].line).toBe(
      "Couldn't do that. No connection.",
    );
    expect(state.down).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(state.down).toHaveBeenCalledOnce();
  });

  it("says the link doesn't work when it has no token, or a used one", () => {
    window.history.replaceState(null, "", "/withdraw");
    render(<WithdrawPage />);
    expect(screen.getByText("This link doesn't work")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();

    window.history.replaceState(null, "", `/withdraw#${TOKEN}`);
    state.preview.isError = true;
    state.preview.error = { status: 400 };
    state.preview.data = undefined;
    render(<WithdrawPage />);
    expect(screen.getByText("This link doesn't work")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("offers Try again when the preview fails transiently, and opens the choices without the token in the address bar", () => {
    state.preview.isError = true;
    state.preview.error = { status: 500 };
    state.preview.data = undefined;
    const { rerender } = render(<WithdrawPage />);
    expect(window.location.hash).toBe("");
    expect(screen.getByText("Couldn't open this link")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);

    state.preview.isError = false;
    state.preview.error = undefined;
    state.preview.data = { chapter_name: "Phi Gamma Delta", at_school: true };
    rerender(<WithdrawPage />);
    expect(window.location.hash).toBe("");
    expect(
      screen.getByRole("heading", { name: "Your recruitment information" }),
    ).toBeTruthy();
    cleanup();

    window.history.replaceState(null, "", `/withdraw#${TOKEN}`);
    state.preview.isError = true;
    state.preview.error = new TypeError("Failed to fetch");
    state.preview.data = undefined;
    render(<WithdrawPage />);
    expect(screen.getByText("Couldn't open this link")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("says the link doesn't work when Confirm fails with 400, and says a 500 in the error toast", () => {
    state.mutate.mockImplementation((_body, options) =>
      options.onError({ status: 500 }),
    );
    render(<WithdrawPage />);
    fireEvent.click(screen.getByLabelText(/Withdraw from Phi Gamma Delta/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.toast).toHaveBeenCalledOnce();
    const said = state.toast.mock.calls[0]![0];
    expect(said).toMatchObject({ tone: "error", line: "Couldn't do that." });
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => said.retry());
    expect(state.mutate).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Confirm" })).toBeTruthy();

    state.mutate.mockImplementation((_body, options) =>
      options.onError({ status: 400 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(screen.getByText("This link doesn't work")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });
});
