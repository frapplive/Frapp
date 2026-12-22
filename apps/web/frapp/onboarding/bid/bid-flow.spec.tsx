import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BID_WORDS } from "@repo/validation";
import { timing } from "@repo/theme/tokens";

/**
 * The bid page on web (Cutover 4.3, #6561): every case of `M-Bid` and
 * `N-BidStates` the page draws. People are made up (Northfield, Leo Park,
 * Dev Patel), as on the boards.
 */
const state = vi.hoisted(() => ({
  preview: {} as Record<string, unknown>,
  mine: {} as Record<string, unknown>,
  session: {
    state: "signed-out" as string,
    user: null as null | { id: string; email: string | null },
  },
  recheck: vi.fn(),
  me: undefined as unknown,
  accept: vi.fn(),
  decline: vi.fn(),
  declinePending: false,
  select: vi.fn(async () => true),
  replace: vi.fn(),
  acceptedHouse: null as unknown,
  signOut: vi.fn(async () => undefined),
  welcome: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useBidPreview: () => state.preview,
  useMyBids: () => state.mine,
  useCurrentUser: () => ({ data: state.me }),
  useAcceptedBidHouse: () => state.acceptedHouse,
  useAcceptBid: () => ({ mutateAsync: state.accept }),
  useDeclineBid: () => ({
    mutateAsync: state.decline,
    isPending: state.declinePending,
  }),
}));
vi.mock("../join/join-session", () => ({
  useJoinSession: () => ({ ...state.session, recheck: state.recheck }),
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: state.signOut,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: {} }),
}));
vi.mock("../../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({
    confirmDrop: async () => true,
    dialog: null,
  }),
}));
vi.mock("./bid-welcome", () => ({
  BidWelcome: (props: {
    className: string | null;
    channelId: string | null;
    prefill: unknown;
  }) => {
    state.welcome(props);
    return <p>Your room step</p>;
  },
}));

const { BidFlow } = await import("./bid-flow");

const SPRING = { id: "s27", name: "Spring 2027" };

function bid(overrides: Record<string, unknown> = {}) {
  return {
    status: "open",
    chapter: { id: "ch1", name: "Northfield", accent_color: null },
    first_name: "Leo",
    class: SPRING,
    class_yes: 2,
    class_out: 3,
    house: {
      classes: [{ id: "f26", name: "Fall 2026" }],
      members: [
        {
          id: "m1",
          initials: "AV",
          avatar_url: null,
          pledge_class_id: "s27",
          joined_at: "2027-02-08T00:00:00.000Z",
        },
        {
          id: "m2",
          initials: "KS",
          avatar_url: null,
          pledge_class_id: "s27",
          joined_at: "2027-02-08T00:00:00.000Z",
        },
        {
          id: "m3",
          initials: "MH",
          avatar_url: null,
          pledge_class_id: "f26",
          joined_at: "2026-09-01T00:00:00.000Z",
        },
      ],
      invited_pending: 0,
    },
    extended_by: {
      first_name: "Dev",
      last_initial: "P",
      role_title: "Recruitment chair",
      avatar_url: null,
    },
    masked_email: "l•••@state.edu",
    expires_at: "2027-02-15T17:00:00.000Z",
    ...overrides,
  };
}

const read = (data: unknown, extra: Record<string, unknown> = {}) => ({
  data,
  isLoading: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  ...extra,
});

function signedIn(email = "leo@state.edu") {
  state.session = { state: "signed-in", user: { id: "u1", email } };
  state.me = { id: "u1", display_name: "Leo Park", avatar_url: null };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.preview = read(bid());
  state.mine = read([]);
  state.session = { state: "signed-out", user: null };
  state.me = undefined;
  state.declinePending = false;
  state.acceptedHouse = null;
  state.accept.mockResolvedValue({
    status: "joined",
    chapter_id: "ch1",
    member_id: "mem-leo",
    class: SPRING,
    class_yes: 3,
    class_size: 5,
    class_channel_id: "chan-s27",
    prefill: { first_name: "Leo", last_name: "Park" },
  });
  state.decline.mockResolvedValue({ status: "declined" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const holdButton = () =>
  screen.getByRole("button", { name: BID_WORDS.holdToAccept });

describe("the bid page, signed out", () => {
  it("shows the room, who extended it, and the ways in under the masked rush email", () => {
    render(<BidFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: "Leo, your room is ready." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Dev P., Recruitment chair · open until February 15"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sign in with your rush email, l•••@state.edu"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Continue with Apple" }),
    ).toBeInTheDocument();
    // No yes before sign-in.
    expect(
      screen.queryByRole("button", { name: BID_WORDS.holdToAccept }),
    ).toBeNull();
  });

  it("draws the chapter's house, your window kept for you", () => {
    const { container } = render(<BidFlow token="tok-1" />);
    expect(container.querySelector('[data-house-state="lit"]')).not.toBeNull();
    expect(
      screen.getByRole("img", { name: /^The chapter's house: \d+ of \d+/ }),
    ).toBeInTheDocument();
  });

  it("keeps the link's token aside when a way in leaves for Apple", async () => {
    render(<BidFlow token="tok-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "Continue with Apple" }),
    );
    expect(window.sessionStorage.getItem("frapp.bid.return")).toBe("tok-1");
    window.sessionStorage.clear();
  });

  it("says a link that opens no bid doesn't work", () => {
    state.preview = read(undefined, {
      isError: true,
      error: { status: 404 },
    });
    render(<BidFlow token="tok-x" />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.goneTitle }),
    ).toBeInTheDocument();
  });
});

describe("the bid page, signed in", () => {
  it("has the bid, the one-yes rule, Hold to accept and Say no", () => {
    signedIn();
    render(<BidFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: "You have a bid, Leo." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Spring 2027 class · open until February 15"),
    ).toBeInTheDocument();
    expect(screen.getByText(BID_WORDS.oneYes)).toBeInTheDocument();
    expect(holdButton()).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: BID_WORDS.sayNo }),
    ).toBeInTheDocument();
  });

  it("says in an error toast that the yes didn't go, and keeps the bid open", async () => {
    signedIn();
    state.accept.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<BidFlow token="tok-1" />);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      ),
    );
    expect(state.select).not.toHaveBeenCalled();
    expect(holdButton()).toBeInTheDocument();
  });

  it("joins on the yes: Welcome home and the class's count, then Your room", async () => {
    signedIn();
    render(<BidFlow token="tok-1" />);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    expect(state.accept).toHaveBeenCalledTimes(1);
    expect(state.accept).toHaveBeenCalledWith({
      token: "tok-1",
      accept_terms: true,
    });
    expect(state.select).toHaveBeenCalledWith("ch1");
    expect(
      await screen.findByRole("heading", { name: "Welcome home, Leo." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "3 of 5 in Spring 2027 have said yes.",
    );
    const { container } = { container: document.body };
    expect(
      container.querySelector('[data-house-state="arriving"]'),
    ).not.toBeNull();
    await waitFor(
      () => expect(screen.getByText("Your room step")).toBeInTheDocument(),
      { timeout: timing.arrivedBeat + 1000 },
    );
    // The welcome ends in the class's channel, by the id the yes answered.
    expect(state.welcome).toHaveBeenCalledWith({
      className: "Spring 2027",
      channelId: "chan-s27",
      prefill: { first_name: "Leo", last_name: "Park" },
    });
  });

  it("sends one yes for a double press", async () => {
    signedIn();
    let settle: (value: unknown) => void = () => undefined;
    state.accept.mockImplementation(
      () => new Promise((resolve) => (settle = resolve)),
    );
    render(<BidFlow token="tok-1" />);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Enter}");
    expect(state.accept).toHaveBeenCalledTimes(1);
    await act(async () => settle({ status: "closed", reason: "expired" }));
  });

  it("says Wrong account before the hold when the masked emails differ", async () => {
    signedIn("jordan@gmail.com");
    render(<BidFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.wrongAccountTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(BID_WORDS.wrongAccountLine("l•••@state.edu")),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: BID_WORDS.holdToAccept }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.signInRush }),
    );
    expect(state.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(state.recheck).toHaveBeenCalled();
  });

  it("says Wrong account when the yes answers so", async () => {
    // Masks alike, accounts not: l•••@state.edu for both.
    signedIn("lara@state.edu");
    state.accept.mockResolvedValue({
      status: "wrong_account",
      masked_email: "l•••@state.edu",
    });
    render(<BidFlow token="tok-1" />);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    expect(
      await screen.findByRole("heading", { name: BID_WORDS.wrongAccountTitle }),
    ).toBeInTheDocument();
    expect(state.select).not.toHaveBeenCalled();
  });

  it("says no from a sheet over the house, with a note", async () => {
    signedIn();
    render(<BidFlow token="tok-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.sayNo }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Say no to Northfield?",
    });
    expect(dialog).toHaveTextContent(BID_WORDS.sayNoLine("Dev"));
    // The house stays behind it: this is no new screen.
    expect(
      screen.getByRole("heading", {
        name: "You have a bid, Leo.",
        hidden: true,
      }),
    ).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole("textbox", { name: BID_WORDS.noteLabel("Dev") }),
      "Thank you all.",
    );
    const sayNo = screen
      .getAllByRole("button", { name: BID_WORDS.sayNo })
      .find((button) => dialog.contains(button))!;
    // Not red: a fair answer, not a mistake.
    expect(sayNo.className).not.toContain("bg-bad");
    await userEvent.click(sayNo);
    expect(state.decline).toHaveBeenCalledWith({
      token: "tok-1",
      note: "Thank you all.",
    });
    expect(
      await screen.findByRole("heading", {
        name: "You said no to Northfield.",
      }),
    ).toBeInTheDocument();
  });

  it("keeps the bid open from the sheet", async () => {
    signedIn();
    render(<BidFlow token="tok-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.sayNo }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: BID_WORDS.keepOpen }),
    );
    expect(state.decline).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("a closed bid", () => {
  it("greys the house, says the day, and says who can reopen it", async () => {
    state.preview = read(bid({ status: "expired", house: null }));
    const { container } = render(<BidFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", {
        name: BID_WORDS.closedOn("2027-02-15T17:00:00.000Z"),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(BID_WORDS.closedLine("Dev"))).toBeInTheDocument();
    expect(
      container.querySelector('[data-house-state="greyed"]'),
    ).not.toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: BID_WORDS.askReopen("Dev") }),
    );
    // No contact details, and nothing sent: who can, and how.
    expect(screen.getByRole("status")).toHaveTextContent(
      BID_WORDS.askReopenHint("Dev"),
    );
    expect(screen.queryByText(/@/)).toBeNull();
  });
});

describe("the bid link with no token", () => {
  it("asks a signed-out visitor to sign in", () => {
    render(<BidFlow token={null} />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.openBid }),
    ).toBeInTheDocument();
  });

  it("opens the account's own open bid, and answers it by its id", async () => {
    signedIn();
    state.mine = read([{ ...bid(), bid_id: "bid-1" }]);
    render(<BidFlow token={null} />);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    expect(state.accept).toHaveBeenCalledWith({
      bid_id: "bid-1",
      accept_terms: true,
    });
  });

  it("keeps the welcome when the yes drops the bid from the account's list", async () => {
    signedIn();
    state.mine = read([{ ...bid(), bid_id: "bid-1" }]);
    state.accept.mockImplementation(async () => {
      // Accepted: `/v1/bids/mine` lists open bids only.
      state.mine = read([]);
      return {
        status: "joined",
        chapter_id: "ch1",
        member_id: "mem-leo",
        class: SPRING,
        class_yes: 3,
        class_size: 5,
        class_channel_id: "chan-s27",
        prefill: { first_name: "Leo", last_name: "Park" },
      };
    });
    const { container } = render(<BidFlow token={null} />);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    expect(
      await screen.findByRole("heading", { name: "Welcome home, Leo." }),
    ).toBeInTheDocument();
    // The house it opened on, your room lighting in it.
    expect(
      container.querySelector('[data-house-state="arriving"]'),
    ).not.toBeNull();
  });

  it("draws an accepted bid without its read's house: the member's own, and no count", () => {
    signedIn();
    state.preview = read(
      bid({ status: "accepted", house: null, class_yes: 0, class_out: 0 }),
    );
    state.acceptedHouse = { home: 9, total: 9, yours: "home" };
    const { container } = render(<BidFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: "Welcome home, Leo." }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/have said yes/)).toBeNull();
    expect(container.querySelector('[data-house-state="lit"]')).not.toBeNull();
  });

  it("says when the account has no open bid", () => {
    signedIn();
    render(<BidFlow token={null} />);
    expect(
      screen.getByRole("heading", { name: BID_WORDS.noneTitle }),
    ).toBeInTheDocument();
  });
});
