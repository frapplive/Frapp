import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRAPP_HOUSE, type HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../../legal-links";

const state = vi.hoisted(() => ({
  accept: {
    mutateAsync: vi.fn<() => Promise<void>>(),
    isPending: false,
    isSuccess: false,
  },
  signOut: vi.fn(),
  askToDelete: vi.fn(),
  leaving: null as string | null,
  toast: vi.fn(),
  view: null as HouseView | null,
}));

vi.mock("next/navigation", () => ({ usePathname: () => null }));
vi.mock("@repo/hooks/legal-acceptance", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAcceptLegalTerms: () => state.accept,
}));
vi.mock("../../gate/use-leave-account", () => ({
  useLeaveAccount: () => ({
    leaving: state.leaving,
    signOut: state.signOut,
    askToDelete: state.askToDelete,
    confirmDialog: null,
  }),
}));
vi.mock("./own-email", () => ({ useOwnEmail: () => "casey@example.com" }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));

const { TermsPage } = await import("./terms-page");

const agree = () => screen.getByRole("button", { name: START_WORDS.agree });
const inTheCorner = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name: START_WORDS.menu }));
  await userEvent.click(
    await screen.findByRole("menuitem", { name: new RegExp(name) }),
  );
};

/** What agreeing answers is `use-terms-step`'s. */
describe("the Terms that have changed, on the web", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.accept.mutateAsync.mockReset().mockResolvedValue();
    state.accept.isPending = false;
    state.leaving = null;
  });
  afterEach(cleanup);

  it("stands at Frapp's own house, with both documents a press away", () => {
    render(<TermsPage />);
    expect(
      screen.getByRole("heading", { name: START_WORDS.termsTitle }),
    ).toBeInTheDocument();
    expect(state.view).toEqual({ ...FRAPP_HOUSE, look: null });
    for (const [name, href] of [
      ["Terms", TERMS_URL],
      ["Privacy Policy", PRIVACY_URL],
    ]) {
      const link = screen.getByRole("link", { name: new RegExp(name!) });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
    }
  });

  it("agrees on the press itself, with no box to tick first", async () => {
    render(<TermsPage />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.click(agree());
    expect(state.accept.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("says what went wrong, stays, and agrees again from there", async () => {
    state.accept.mutateAsync.mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );
    render(<TermsPage />);
    await userEvent.click(agree());
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          tone: "error",
          line: expect.any(String),
          retry: expect.any(Function),
        }),
      ),
    );
    expect(agree()).toBeEnabled();
    state.toast.mock.calls[0]![0].retry();
    await waitFor(() =>
      expect(state.accept.mutateAsync).toHaveBeenCalledTimes(2),
    );
  });

  it("signs out or deletes the account from the corner, and only there", async () => {
    render(<TermsPage />);
    expect(screen.queryByText(START_WORDS.signOut)).toBeNull();
    await inTheCorner(START_WORDS.signOut);
    expect(state.signOut).toHaveBeenCalledTimes(1);
    await inTheCorner(START_WORDS.deleteAccount);
    expect(state.askToDelete).toHaveBeenCalledTimes(1);
  });

  it("agrees nothing while signing out", async () => {
    state.leaving = "sign-out";
    render(<TermsPage />);
    await userEvent.click(agree());
    expect(state.accept.mutateAsync).not.toHaveBeenCalled();
  });
});
