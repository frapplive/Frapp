import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BID_WORDS } from "@repo/validation";
import { BidConfirmPage } from "./bid-confirm-page";

/**
 * The paper bid's confirm in the new look (3G9, #7422; Cutover 4.3, #6561's
 * `N-BidStates` "Paper bid, confirm it"): opening the page confirms nothing,
 * Yes confirms and goes on to sign in and move in, That wasn't me disowns
 * it, and a used link says so in one line.
 */

const {
  preview,
  confirm,
  confirmState,
  disown,
  session,
  push,
  invites,
  signOut,
  toast,
  resetConfirm,
} = vi.hoisted(() => ({
  toast: vi.fn(),
  invites: {
    current: {
      data: [] as { chapter_id: string }[] | undefined,
      isPending: false,
      isError: false,
    },
    userId: null as string | null,
  },
  signOut: vi.fn(async () => undefined),
  disown: {
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
    data: undefined as unknown,
  },
  session: { state: "signed-out" as string },
  push: vi.fn(),
  confirmState: { isError: false, error: undefined as unknown },
  preview: {
    current: {} as Record<string, unknown>,
    token: null as string | null,
  },
  confirm: vi.fn(),
  resetConfirm: vi.fn(),
}));

vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useRushBidConfirmationPreview: (token: string | null) => {
    preview.token = token;
    return preview.current;
  },
  useConfirmRushBidByToken: () => ({
    mutate: confirm,
    reset: resetConfirm,
    isPending: false,
    ...confirmState,
  }),
  useDisownBidConfirmation: () => disown,
  usePendingInvites: (userId: string | null) => {
    invites.userId = userId;
    return invites.current;
  },
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: signOut,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("../../onboarding/join/join-session", () => ({
  useJoinSession: () => ({
    ...session,
    user: session.state === "signed-in" ? { id: "u-leo" } : null,
    recheck: vi.fn(),
  }),
}));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: {} }),
}));

afterEach(cleanup);

const WAITING = {
  chapter_name: "FIJI",
  chapter_id: "ch-fiji",
  masked_email: "l•••@state.edu",
  recorded_by_name: "Chris",
  expires_at: "2026-12-01T12:00:00Z",
  status: "waiting",
  invite_sent: false,
};

function showing(data: unknown, extra: Record<string, unknown> = {}) {
  preview.current = {
    data,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    ...extra,
  };
}

beforeEach(() => {
  toast.mockReset();
  confirm.mockReset();
  disown.mutate.mockReset();
  disown.reset.mockReset();
  resetConfirm.mockReset();
  disown.isSuccess = false;
  disown.isError = false;
  disown.data = undefined;
  session.state = "signed-out";
  push.mockReset();
  confirmState.isError = false;
  confirmState.error = undefined;
  showing(WAITING);
  invites.current = { data: [], isPending: false, isError: false };
  invites.userId = null;
  signOut.mockClear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/recruitment/confirm#tok-123");
});

describe("the bid confirmation in the new look", () => {
  it("asks if this is you saying yes, and confirms only on the tap", async () => {
    render(<BidConfirmPage />);
    expect(preview.token).toBe("tok-123");
    expect(
      screen.getByRole("heading", { name: BID_WORDS.confirmTitle }),
    ).toBeTruthy();
    expect(screen.getByText("Chris marked your paper bid")).toBeTruthy();
    expect(document.querySelector("[data-house-state]")).not.toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.confirmYes }),
    );
    expect(confirm).toHaveBeenCalledWith("tok-123");
  });

  // N-BidStates, "Paper bid, confirm it" (#6561): who marked it and when,
  // the house with the class's floor, and the class's count.
  it("draws who marked it and when, the class's floor and its count", () => {
    showing({
      ...WAITING,
      recorded_by_name: "Dev Patel",
      recorded_at: "2027-02-10T21:14:00",
      class: { id: "s27", name: "Spring 2027" },
      class_yes: 3,
      class_size: 5,
      house: {
        classes: [{ id: "f26", name: "Fall 2026" }],
        members: [
          {
            id: "m1",
            initials: "MH",
            avatar_url: null,
            pledge_class_id: "f26",
            joined_at: "2026-09-01T00:00:00Z",
          },
        ],
        invited_pending: 0,
      },
    });
    render(<BidConfirmPage />);
    expect(
      screen.getByText(
        /^Dev Patel marked your paper bid · February 10, 9:14\sPM$/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("3 of 5 in Spring 2027 have said yes."),
    ).toBeTruthy();
    expect(document.querySelector('[data-house-state="lit"]')).not.toBeNull();
  });

  it("keeps the token in the address bar, so a reload still opens the bid", () => {
    render(<BidConfirmPage />);
    expect(window.location.hash).toBe("#tok-123");
  });

  it("after Yes, goes to sign in and on to joining, where the seat waits", () => {
    showing({ ...WAITING, status: "confirmed", invite_sent: true });
    render(<BidConfirmPage />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.confirmedTitle }),
    ).toBeTruthy();
    expect(
      screen.getByText("To move in, sign in with l•••@state.edu."),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Continue with Apple" }),
    ).toBeTruthy();
  });

  it("after Yes, a signed-in visitor whose invites hold the seat moves in on joining's page", async () => {
    session.state = "signed-in";
    invites.current.data = [{ chapter_id: "ch-fiji" }];
    showing({ ...WAITING, status: "confirmed", invite_sent: true });
    render(<BidConfirmPage />);
    expect(invites.userId).toBe("u-leo");
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.moveIn }),
    );
    expect(push).toHaveBeenCalledWith("/join");
  });

  it("after Yes, an account with no seat in the chapter is the Wrong account, with a way out", async () => {
    session.state = "signed-in";
    invites.current.data = [{ chapter_id: "ch-other" }];
    showing({ ...WAITING, status: "confirmed", invite_sent: true });
    render(<BidConfirmPage />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.wrongAccountTitle }),
    ).toBeTruthy();
    expect(
      screen.getByText(BID_WORDS.wrongAccountLine("l•••@state.edu")),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: BID_WORDS.moveIn })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.signInRush }),
    );
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(push).not.toHaveBeenCalled();
  });

  it("back from Apple or Google with the link spent, checks the seat it kept", () => {
    showing({ ...WAITING, status: "confirmed", invite_sent: true });
    render(<BidConfirmPage />);
    cleanup();
    // The return lands on the page with no fragment.
    window.history.replaceState(null, "", "/recruitment/confirm");
    session.state = "signed-in";
    invites.current.data = [];
    render(<BidConfirmPage />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.wrongAccountTitle }),
    ).toBeTruthy();
  });

  it("says the chapter will be in touch when the seat couldn't be saved", () => {
    showing({ ...WAITING, status: "confirmed", invite_sent: false });
    render(<BidConfirmPage />);
    expect(screen.getByText("Accepted · confirmed by you")).toBeTruthy();
    expect(
      screen.getByText("FIJI will be in touch about joining.", {
        exact: false,
      }),
    ).toBeTruthy();
  });

  it("disowns it with That wasn't me", async () => {
    render(<BidConfirmPage />);
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.disown }),
    );
    expect(disown.mutate).toHaveBeenCalledWith("tok-123");
    expect(confirm).not.toHaveBeenCalled();
    cleanup();
    disown.isSuccess = true;
    disown.data = { status: "disowned", chapter_name: "FIJI" };
    render(<BidConfirmPage />);
    expect(screen.getByText(BID_WORDS.disownedLine("FIJI"))).toBeTruthy();
  });

  it("offers nothing to confirm on a closed bid", () => {
    showing({ ...WAITING, status: "closed" });
    render(<BidConfirmPage />);
    expect(
      screen.getByText(/This bid is closed, so there's nothing to confirm/),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says the link is gone when the bid closed before the tap", () => {
    confirmState.isError = true;
    confirmState.error = { status: 404 };
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: BID_WORDS.confirmYes }),
    ).toBeNull();
  });

  it("says why a tap failed, and offers it again", () => {
    confirmState.isError = true;
    confirmState.error = new TypeError("Failed to fetch");
    render(<BidConfirmPage />);
    expect(toast).toHaveBeenCalledOnce();
    const said = toast.mock.calls[0]![0];
    expect(said).toMatchObject({
      tone: "error",
      line: "Couldn't confirm. No connection.",
    });
    expect(screen.queryByRole("alert")).toBeNull();
    said.retry();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("lets go of one answer's failure as the other goes", () => {
    render(<BidConfirmPage />);
    fireEvent.click(screen.getByRole("button", { name: BID_WORDS.confirmYes }));
    expect(disown.reset).toHaveBeenCalledOnce();
    expect(resetConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: BID_WORDS.disown }));
    expect(resetConfirm).toHaveBeenCalledOnce();
    expect(disown.mutate).toHaveBeenCalledOnce();
  });

  it("says a disown that failed in the error toast", () => {
    disown.isError = true;
    render(<BidConfirmPage />);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: BID_WORDS.disownFailed }),
    );
  });

  it("says a used or missing link doesn't work any more", () => {
    showing(undefined, { isError: true, error: { status: 404 } });
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    cleanup();

    // A token the API refuses outright, from a cut-off link.
    showing(undefined, { isError: true, error: { status: 400 } });
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    cleanup();

    window.history.replaceState(null, "", "/recruitment/confirm");
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
  });
});
