import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deadInviteCopy, EXISTING_MEMBER_COPY } from "@repo/hooks";
import {
  JOIN_WORDS,
  LOADING_WORDS,
  POSSIBLE_EXISTING_MEMBER_CODE,
} from "@repo/validation";
import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { timing } from "@repo/theme/tokens";
import { rememberJoinMark } from "@/lib/auth/join-visit";

/**
 * The invite's house on web (Cutover 4.2, #6560): each case of
 * `N-InviteStates`, signed out and in, and what a sign-in from the page
 * comes back to do. People are made up (Northfield, State University).
 */
const state = vi.hoisted(() => ({
  details: {} as Record<string, unknown>,
  session: { state: "signed-out" as string, user: null as unknown },
  recheck: vi.fn(),
  me: undefined as unknown,
  memberships: [] as unknown[],
  redeem: vi.fn(async () => ({ chapter_id: "ch1" })),
  ask: vi.fn(async () => undefined),
  record: vi.fn(),
  toast: vi.fn(),
  select: vi.fn(async () => true),
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  params: new URLSearchParams("token=tok-1"),
  phone: null as null | "ios" | "android",
  startOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
  activeChapter: null as string | null,
  ownHouse: undefined as unknown,
  qr: vi.fn<(url: string, options?: unknown) => Promise<string>>(
    async () => "data:image/png;base64,qr",
  ),
}));

vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({
    replace: state.replace,
    push: state.push,
    refresh: state.refresh,
  }),
  useSearchParams: () => state.params,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useInviteDetails: () => state.details,
  useAccessibleChapters: () => ({
    data: state.memberships,
    isLoading: false,
    refetch: vi.fn(),
  }),
  useCurrentUser: () => ({ data: state.me }),
  useAskForNewLink: () => ({ mutateAsync: state.ask, isPending: false }),
  useInviteFunnel: () => state.record,
  useInviteCardViewed: () => undefined,
}));
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRedeemInvite: () => ({ mutateAsync: state.redeem }),
}));
vi.mock(
  "../../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActiveChapterId: () => state.activeChapter,
  }),
);
vi.mock("@repo/hooks/use-house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (options?: { enabled?: boolean }) => ({
    data: options?.enabled === false ? undefined : state.ownHouse,
  }),
}));
vi.mock("./join-session", () => ({
  useJoinSession: () => ({ ...state.session, recheck: state.recheck }),
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/auth/session", () => ({ signOutCurrentSession: vi.fn() }));
vi.mock("@/lib/use-phone-platform", () => ({
  usePhonePlatform: () => state.phone,
}));
vi.mock("@/lib/app-install", () => ({
  useAppInstall: () => ({
    app: { name: "Frapp", scheme: "frapp", id: "live.frapp" },
    installUrl: "https://apps.apple.com/frapp",
  }),
}));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: state.startOAuth,
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
    },
  }),
}));
vi.mock("../../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({
    confirmDrop: async () => true,
    dialog: null,
  }),
}));
vi.mock("qrcode", () => ({
  default: {
    toDataURL: (url: string, options?: unknown) => state.qr(url, options),
  },
}));

const { InviteFlow } = await import("./invite-flow");

const RECENT = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
const LONG_AGO = "2026-01-10T00:00:00.000Z";

function card(overrides: Record<string, unknown> = {}) {
  return {
    chapter_id: "ch1",
    chapter_name: "Northfield",
    university: "State University",
    mark_text: "N",
    accent_color: "#3b5bdb",
    invited_by: "Marcus Hale",
    role: "Member",
    expires_at: "2099-01-01T00:00:00.000Z",
    sent_at: "2026-11-28T15:00:00.000Z",
    state: "live",
    member_count: 47,
    sharer: {
      first_name: "Marcus",
      last_initial: "H",
      role_title: "Treasurer",
      avatar_url: null,
    },
    house: {
      classes: [{ id: "f26", name: "Fall 2026" }],
      members: [
        {
          id: "m1",
          initials: "OA",
          avatar_url: null,
          pledge_class_id: "f26",
          joined_at: RECENT,
        },
        {
          id: "m2",
          initials: "WN",
          avatar_url: null,
          pledge_class_id: "f26",
          joined_at: RECENT,
        },
      ],
      invited_pending: 2,
    },
    ...overrides,
  };
}

function showCard(overrides: Record<string, unknown> = {}) {
  state.details = {
    data: card(overrides),
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  state.params = new URLSearchParams("token=tok-1");
  state.session = { state: "signed-out", user: null };
  state.me = undefined;
  state.memberships = [];
  state.phone = null;
  state.activeChapter = null;
  state.ownHouse = undefined;
  showCard();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Signs in on the page itself, with the code from the email. */
async function signInWithCode() {
  await userEvent.click(screen.getByRole("button", { name: JOIN_WORDS.email }));
  await userEvent.type(screen.getByRole("textbox"), "kamryn@example.com");
  await userEvent.click(
    screen.getByRole("button", { name: EMAIL_CODE_COPY.sendLabel }),
  );
  await userEvent.type(
    await screen.findByLabelText(`${EMAIL_CODE_COPY.codeLabel}, digit 1 of 6`),
    "123456",
  );
}

describe("a live link someone shared", () => {
  it("names who saved the seat, counts the house and offers the ways in", async () => {
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: "Marcus saved you a seat." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Northfield · State University"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Marcus H., Treasurer · November 28"),
    ).toBeInTheDocument();
    expect(screen.getByText(JOIN_WORDS.homeLine(2, 4))).toBeInTheDocument();
    for (const way of [JOIN_WORDS.apple, JOIN_WORDS.google, JOIN_WORDS.email]) {
      expect(screen.getByRole("button", { name: way })).toBeInTheDocument();
    }
    expect(
      screen.getByText(JOIN_WORDS.terms.lead.trim(), { exact: false }),
    ).toBeInTheDocument();
    // A laptop offers the phone too.
    expect(
      await screen.findByText(JOIN_WORDS.phoneInsteadTitle),
    ).toBeInTheDocument();
    // The code carries the same link a copy button mints (`mintJoinUrl`).
    expect(state.qr.mock.calls[0]?.[0]).toBe(
      `${window.location.origin}/join?token=tok-1`,
    );
  });

  it("marks this browser before Apple takes the page, to join on the way back", async () => {
    render(<InviteFlow token="tok-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.apple }),
    );
    expect(state.startOAuth).toHaveBeenCalledWith(
      expect.anything(),
      "apple",
      window.location.origin,
      "/join?token=tok-1&then=join",
    );
    expect(window.localStorage.getItem("frapp.join-then")).toContain("tok-1");
  });

  it("says in an error toast that joining failed, whose Try again joins", async () => {
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.me = { id: "u1", display_name: "Jordan Reyes", avatar_url: null };
    state.redeem.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<InviteFlow token="tok-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.join("Northfield") }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      ),
    );
    expect(state.select).not.toHaveBeenCalled();
    await act(async () => state.toast.mock.calls[0]![0].retry());
    await waitFor(() => expect(state.select).toHaveBeenCalledWith("ch1"));
  });

  it("joins with one press when signed in, lights your room, then goes to Your room", async () => {
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.me = { id: "u1", display_name: "Jordan Reyes", avatar_url: null };
    render(<InviteFlow token="tok-1" />);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.join("Northfield") }),
    );
    expect(state.redeem).toHaveBeenCalledWith({
      token: "tok-1",
      accept_terms_privacy: true,
      check_existing_member: true,
    });
    await waitFor(() =>
      expect(screen.getByText(JOIN_WORDS.homeCount(3, 4))).toBeInTheDocument(),
    );
    expect(state.select).toHaveBeenCalledWith("ch1");
    expect(state.replace).not.toHaveBeenCalledWith("/welcome");
    await act(async () => {
      vi.advanceTimersByTime(timing.arrivedBeat);
    });
    expect(state.replace).toHaveBeenCalledWith("/welcome");
  });

  it("counts you in when your membership is read before the join is done", async () => {
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.me = { id: "u1", display_name: "Jordan Reyes", avatar_url: null };
    state.select.mockImplementationOnce(async () => {
      state.memberships = [{ chapter_id: "ch1", member_id: "m-new" }];
      state.activeChapter = "ch1";
      return true;
    });
    render(<InviteFlow token="tok-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.join("Northfield") }),
    );
    await waitFor(() =>
      expect(screen.getByText(JOIN_WORDS.homeCount(3, 4))).toBeInTheDocument(),
    );
  });

  it("joins by itself when a sign-in this browser started comes back", async () => {
    rememberJoinMark("tok-1", "join");
    state.params = new URLSearchParams("token=tok-1&then=join");
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.me = { id: "u1", display_name: "Jordan Reyes" };
    render(<InviteFlow token="tok-1" />);
    // The mark comes off the address first.
    expect(state.replace).toHaveBeenCalledWith("/join?token=tok-1");
    await waitFor(() => expect(state.redeem).toHaveBeenCalledTimes(1));
  });

  it("joins with the account signed in to after Sign in another way (#8793)", async () => {
    rememberJoinMark("tok-1", "join");
    state.params = new URLSearchParams("token=tok-1&then=join");
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.redeem.mockRejectedValueOnce({
      statusCode: 409,
      code: POSSIBLE_EXISTING_MEMBER_CODE,
      message: "Kamryn Gavin is already a member of Northfield.",
    });
    const { rerender } = render(<InviteFlow token="tok-1" />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: EXISTING_MEMBER_COPY.signInOther,
      }),
    );
    state.session = { state: "signed-out", user: null };
    rerender(<InviteFlow token="tok-1" />);

    // Signed in elsewhere, with no way in taken here: Join waits to be pressed.
    state.session = { state: "signed-in", user: { id: "u2" } };
    rerender(<InviteFlow token="tok-1" />);
    expect(
      await screen.findByRole("button", {
        name: JOIN_WORDS.join("Northfield"),
      }),
    ).not.toHaveAttribute("aria-busy", "true");
    expect(state.redeem).toHaveBeenCalledTimes(1);

    // Signed in here with the emailed code: that joins.
    state.session = { state: "signed-out", user: null };
    rerender(<InviteFlow token="tok-1" />);
    await signInWithCode();
    await waitFor(() => expect(state.recheck).toHaveBeenCalledTimes(2));
    state.session = { state: "signed-in", user: { id: "u2" } };
    rerender(<InviteFlow token="tok-1" />);
    await waitFor(() => expect(state.redeem).toHaveBeenCalledTimes(2));
  });

  it("joins with a sign-in that follows an invite that couldn't be read", async () => {
    rememberJoinMark("tok-1", "join");
    state.params = new URLSearchParams("token=tok-1&then=join");
    state.details = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new TypeError("Failed to fetch"),
      refetch: vi.fn(),
    };
    const { rerender } = render(<InviteFlow token="tok-1" />);
    showCard();
    rerender(<InviteFlow token="tok-1" />);
    await signInWithCode();
    await waitFor(() => expect(state.recheck).toHaveBeenCalled());
    state.session = { state: "signed-in", user: { id: "u1" } };
    rerender(<InviteFlow token="tok-1" />);
    await waitFor(() => expect(state.redeem).toHaveBeenCalledTimes(1));
  });

  it("never joins on a crafted return this browser didn't start", async () => {
    state.params = new URLSearchParams("token=tok-1&then=join");
    state.session = { state: "signed-in", user: { id: "u1" } };
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.join("Northfield") }),
    ).toBeInTheDocument();
    expect(state.redeem).not.toHaveBeenCalled();
  });

  it("sends a phone's browser to the app, the only way in", () => {
    state.phone = "ios";
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("link", { name: JOIN_WORDS.openInApp("Frapp") }),
    ).toHaveAttribute("href", "frapp://join?token=tok-1");
    expect(screen.queryByRole("button", { name: JOIN_WORDS.apple })).toBeNull();
  });
});

describe("the other invite cases (N-InviteStates)", () => {
  it("a link nobody shared lets the chapter speak", () => {
    showCard({ sharer: null });
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: JOIN_WORDS.noSharerTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("From Northfield · 47 members"),
    ).toBeInTheDocument();
  });

  it("joining months later counts the newest class", () => {
    const base = card();
    showCard({
      house: {
        ...base.house,
        members: base.house.members.map((member) => ({
          ...member,
          joined_at: LONG_AGO,
        })),
      },
    });
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByText(JOIN_WORDS.classLine("Fall 2026", 2, 4)),
    ).toBeInTheDocument();
  });

  it("an expired link greys the house, shows no counts, and asks for a fresh one", async () => {
    showCard({ state: "expired", house: null });
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: JOIN_WORDS.expiredTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(JOIN_WORDS.expiredLine("Marcus H.")),
    ).toBeInTheDocument();
    expect(screen.queryByText(/are home/)).toBeNull();
    expect(
      document.querySelector('[data-house-state="greyed"]'),
    ).not.toBeNull();
    // Signed out on a laptop: asking needs an account, so the ways in open.
    const ask = deadInviteCopy(card({ state: "expired" }) as never).ask;
    await userEvent.click(screen.getByRole("button", { name: ask }));
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.apple }),
    ).toBeInTheDocument();
  });

  it("a member's dead copy names, line and button alike, the officer the ask reaches", () => {
    // Marcus shared his copy of the link Paul made; the ask notifies Paul.
    showCard({ state: "expired", house: null, invited_by: "Paul Carlson" });
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByText(JOIN_WORDS.expiredLine("Paul")),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ask Paul for a new link" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Marcus can send/)).toBeNull();
  });

  it("an expired link on a phone texts the sharer with the ask typed", () => {
    state.phone = "android";
    showCard({ state: "expired", house: null });
    render(<InviteFlow token="tok-1" />);
    expect(screen.getByRole("link", { name: "Text Marcus" })).toHaveAttribute(
      "href",
      "sms:?&body=Can%20you%20send%20me%20a%20new%20Northfield%20link%3F",
    );
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.haveLink }),
    ).toBeInTheDocument();
  });

  it("someone already in the chapter sees their room lit and opens it, never signing in again", async () => {
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.me = { id: "u1", display_name: "Jordan Reyes" };
    state.memberships = [{ chapter_id: "ch1", member_id: "m1" }];
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: "Your room is here, Jordan." }),
    ).toBeInTheDocument();
    expect(screen.getByText(JOIN_WORDS.homeCount(2, 4))).toBeInTheDocument();
    expect(
      screen.getByText(JOIN_WORDS.memberLine(RECENT, "Fall 2026")),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: JOIN_WORDS.apple })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.open("Northfield") }),
    );
    expect(state.select).toHaveBeenCalledWith("ch1");
    expect(state.replace).toHaveBeenCalledWith("/messages");
    expect(state.redeem).not.toHaveBeenCalled();
  });

  it("a member on a dead link still sees their own house lit, with its counts", () => {
    state.session = { state: "signed-in", user: { id: "u1" } };
    state.me = { id: "u1", display_name: "Jordan Reyes" };
    state.memberships = [{ chapter_id: "ch1", member_id: "m1" }];
    state.activeChapter = "ch1";
    state.ownHouse = {
      viewer_member_id: "m1",
      classes: [{ id: "f26", name: "Fall 2026" }],
      members: [
        {
          id: "m1",
          user_id: "u1",
          display_name: "Jordan Reyes",
          avatar_url: null,
          pledge_class_id: "f26",
          joined_at: RECENT,
        },
        {
          id: "m2",
          user_id: "u2",
          display_name: "Owen Avery",
          avatar_url: null,
          pledge_class_id: "f26",
          joined_at: RECENT,
        },
        {
          id: "m3",
          user_id: "u3",
          display_name: "Wes Nolan",
          avatar_url: null,
          pledge_class_id: "f26",
          joined_at: RECENT,
        },
      ],
      invited_pending: 1,
    };
    showCard({ state: "expired", house: null });
    render(<InviteFlow token="tok-1" />);
    expect(document.querySelector('[data-house-state="lit"]')).not.toBeNull();
    expect(screen.getByText(JOIN_WORDS.homeCount(3, 4))).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.open("Northfield") }),
    ).toBeInTheDocument();
  });

  it("holds the panel's place while the invite is read, the main button at its size (#3436)", () => {
    state.details = {
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
    render(<InviteFlow token="tok-1" />);
    const holding = screen.getByRole("status", {
      name: LOADING_WORDS.label,
    });
    expect(holding).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("join-holding-button").className).toContain(
      "fr:h-control",
    );
    // Nothing the visitor has, until the reads are in.
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("a link that isn't an invite says so and takes another", () => {
    state.details = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: { status: 404 },
      refetch: vi.fn(),
    };
    render(<InviteFlow token="tok-1" />);
    expect(
      screen.getByRole("heading", { name: JOIN_WORDS.unknownTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
    ).toBeInTheDocument();
  });
});
