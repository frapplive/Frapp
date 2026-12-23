import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { JOIN_WORDS, SHELL_WORDS, START_COUNCIL_ENTRY } from "@repo/validation";

/**
 * Signed in with no chapter (Cutover 4.2, #6560; `N-InviteStates`' last):
 * the gold outline, invites to the account's email first, Paste a link,
 * then a quiet Start a chapter.
 */
const state = vi.hoisted(() => ({
  memberships: [] as unknown[],
  offers: [] as unknown[],
  permissions: ["chat:view"] as string[],
  params: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  signOut: vi.fn(async () => undefined),
  email: "jordan@state.edu",
  session: "signed-in",
  chaptersError: null as unknown,
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace, push: state.push }),
  useSearchParams: () => state.params,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentUser: () => ({ data: { display_name: "Jordan Reyes" } }),
  useAccessibleChapters: () => ({
    data: state.chaptersError ? undefined : state.memberships,
    isLoading: false,
    isError: state.chaptersError !== null,
    error: state.chaptersError,
  }),
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isLoading: false,
  }),
  usePendingInvites: () => ({ data: state.offers, isLoading: false }),
}));
vi.mock("./join-session", () => ({
  useJoinSession: () => ({
    state: state.session,
    user: { id: "u1", email: state.email },
    recheck: vi.fn(),
  }),
}));

vi.mock("../../gate/use-leave-account", () => ({
  useLeaveAccount: () => ({
    signOut: state.signOut,
    askToDelete: vi.fn(),
    leaving: null,
    confirmDialog: null,
  }),
}));

// Your school's chapters have their own spec (`school-chapters.spec.tsx`).
vi.mock("./school-chapters", () => ({
  SchoolChapters: () => null,
  useSchoolChaptersPending: () => false,
}));

const { NoChapter } = await import("./no-chapter");

beforeEach(() => {
  vi.clearAllMocks();
  state.memberships = [];
  state.offers = [];
  state.params = new URLSearchParams();
  state.email = "jordan@state.edu";
  state.session = "signed-in";
  state.chaptersError = null;
});
afterEach(cleanup);

describe("NoChapter", () => {
  it("speaks in Frapp's gold with the empty house, Paste a link, and a quiet Start a chapter", () => {
    render(<NoChapter />);
    expect(
      screen.getByRole("heading", { name: "No room yet, Jordan." }),
    ).toBeInTheDocument();
    expect(document.querySelector('[data-house-state="empty"]')).not.toBeNull();
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: JOIN_WORDS.startChapter }),
    ).toHaveAttribute("href", "/found");
  });

  it("shows an invite sent to the account's email first, opening its own house", async () => {
    state.offers = [
      { token: "tok-9", chapter_name: "Northfield", invited_by: "Marcus Hale" },
    ];
    render(<NoChapter />);
    expect(screen.getByText("Invite from Marcus Hale")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.joinInvite }),
    );
    expect(state.push).toHaveBeenCalledWith("/join?token=tok-9");
  });

  it("opens a pasted link here", async () => {
    render(<NoChapter />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
      "https://app.frapp.live/join?token=abc123",
    );
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.pasteOpen }),
    );
    expect(state.replace).toHaveBeenCalledWith("/join?token=abc123");
  });

  it("offers a member here for another chapter the way back to theirs", () => {
    state.memberships = [
      { chapter_id: "ch1", chapter: { name: "Northfield" } },
    ];
    render(<NoChapter />);
    expect(
      screen.getByRole("heading", { name: JOIN_WORDS.anotherTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.open("Northfield") }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: JOIN_WORDS.startChapter }),
    ).toBeNull();
  });

  it("sends a member who came from sign-in with nothing waiting to their chapter", async () => {
    state.params = new URLSearchParams("from=sign-in");
    state.memberships = [
      { chapter_id: "ch1", chapter: { name: "Northfield" } },
    ];
    render(<NoChapter />);
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith("/messages"),
    );
  });
  it("offers Start a council beside Start a chapter (#5933)", () => {
    render(<NoChapter />);
    expect(
      screen.getByRole("link", { name: START_COUNCIL_ENTRY.action }),
    ).toHaveAttribute("href", "/start-council");
  });

  it("signs out, for an account signed in as the wrong person", async () => {
    render(<NoChapter />);
    await userEvent.click(
      screen.getByRole("button", { name: SHELL_WORDS.signOut }),
    );
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  describe("an Apple account that hid its email (#5775, N-PhoneStates 4)", () => {
    beforeEach(() => {
      state.email = "k7q2x9mz@privaterelay.appleid.com";
    });

    it("says why, then Sign in another way, Paste a link and a quiet Start a chapter", () => {
      render(<NoChapter />);
      expect(
        screen.getByRole("heading", { name: SIGN_IN_WORDS.relayTitle }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          SIGN_IN_WORDS.signedInAs("k7q2x9mz@privaterelay.appleid.com"),
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("region", { name: SIGN_IN_WORDS.relayCardTitle }),
      ).toHaveTextContent(SIGN_IN_WORDS.relayCardLine);
      expect(
        document.querySelector('[data-house-state="empty"]'),
      ).not.toBeNull();
      const ways = screen
        .getAllByRole("button")
        .map((button) => button.textContent);
      expect(ways).toEqual([
        SIGN_IN_WORDS.signInAnotherWay,
        JOIN_WORDS.pasteLink,
      ]);
      expect(
        screen.getByRole("link", { name: JOIN_WORDS.startChapter }),
      ).toHaveAttribute("href", "/found");
    });

    it("signs out to sign-in from Sign in another way", async () => {
      render(<NoChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: SIGN_IN_WORDS.signInAnotherWay }),
      );
      expect(state.signOut).toHaveBeenCalled();
    });

    it("opens the paste field from Paste a link", async () => {
      render(<NoChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
      );
      expect(
        screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
      ).toHaveFocus();
    });

    it("still shows an invite waiting for the account first", () => {
      state.offers = [
        { token: "tok-9", chapter_name: "Northfield", invited_by: "Marcus H." },
      ];
      render(<NoChapter />);
      expect(
        screen.queryByRole("heading", { name: SIGN_IN_WORDS.relayTitle }),
      ).toBeNull();
    });
  });

  describe("the start funnel (#8874)", () => {
    const funnelled = () => {
      const funnel = fakeStartFunnel();
      const page = () => (
        <FrappClientProvider client={funnel.client}>
          <NoChapter />
        </FrappClientProvider>
      );
      const { rerender } = render(page());
      return { ...funnel, rerender: () => rerender(page()) };
    };
    const reached = [
      "start-choose-way-in",
      { outcome: "reached", has_chapter: false },
    ];
    const refused = [
      "start-choose-way-in",
      { outcome: "failed", reason: "wrong_link", has_chapter: false },
    ];
    const went = (way: string, has_chapter = false) => [
      "start-choose-way-in",
      { outcome: "finished", way, has_chapter },
    ];
    /** A click on a link that leaves the page, without jsdom leaving it. */
    const follow = async (name: string) => {
      const stay = (event: Event) => event.preventDefault();
      window.addEventListener("click", stay);
      await userEvent.click(screen.getByRole("link", { name }));
      window.removeEventListener("click", stay);
    };

    it("counts arriving once, however often it draws", () => {
      const funnel = funnelled();
      funnel.rerender();
      expect(funnel.events()).toEqual([reached]);
    });

    it.each([
      [JOIN_WORDS.startChapter, "start-chapter"],
      [START_COUNCIL_ENTRY.action, "start-council"],
    ])("counts %s as it leaves the page", async (name, way) => {
      const funnel = funnelled();
      await follow(name);
      expect(funnel.events()).toEqual([reached, went(way)]);
    });

    it("counts an invite taken, never whose or where", async () => {
      state.offers = [
        {
          token: "tok-casey",
          chapter_name: "Kappa Tau Gamma",
          invited_by: "Casey",
        },
      ];
      const funnel = funnelled();
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.joinInvite }),
      );
      expect(funnel.events()).toEqual([reached, went("invite")]);
      expect(funnel.sent()).not.toMatch(/tok-casey|Kappa|Casey/);
    });

    it("counts a pasted link when it opens and when it is refused, not the box", async () => {
      const funnel = funnelled();
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
      );
      const box = screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel });
      const send = screen.getByRole("button", { name: JOIN_WORDS.pasteOpen });
      await userEvent.type(box, "https://example.com/rusty");
      await userEvent.click(send);
      expect(funnel.events()).toEqual([reached, refused]);

      await userEvent.clear(box);
      await userEvent.type(box, "https://app.frapp.live/join?token=rusty123");
      await userEvent.click(send);
      expect(funnel.events()).toEqual([reached, refused, went("paste-link")]);
      expect(funnel.sent()).not.toContain("rusty");
    });

    it("says a member here for another chapter already has one", () => {
      state.memberships = [
        { chapter_id: "ch1", chapter: { name: "Kappa Tau Gamma" } },
      ];
      const funnel = funnelled();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "reached", has_chapter: true }],
      ]);
      expect(funnel.sent()).not.toContain("Kappa");
    });

    it("counts nothing for a member on the way past to their chapter", () => {
      state.params = new URLSearchParams("from=sign-in");
      state.memberships = [
        { chapter_id: "ch1", chapter: { name: "Kappa Tau Gamma" } },
      ];
      expect(funnelled().events()).toEqual([]);
    });

    it("counts a failed read of their chapters once, with the reason", () => {
      state.chaptersError = { statusCode: 503, message: "Casey's chapters" };
      const funnel = funnelled();
      funnel.rerender();
      expect(funnel.events()).toEqual([
        // The page still offers its ways in, so it was reached too. Whether
        // they have a chapter is what it couldn't read.
        ["start-choose-way-in", { outcome: "reached" }],
        ["start-choose-way-in", { outcome: "failed", reason: "server" }],
      ]);
      expect(funnel.sent()).not.toContain("Casey");
    });

    it("sends nothing signed out", () => {
      state.session = "signed-out";
      expect(funnelled().events()).toEqual([]);
    });

    it("counts the ways in of an account that hid its email the same", async () => {
      state.email = "k7q2x9mz@privaterelay.appleid.com";
      const funnel = funnelled();
      await follow(JOIN_WORDS.startChapter);
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
      );
      await userEvent.type(
        screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
        "https://app.frapp.live/join?token=rusty123{Enter}",
      );
      expect(funnel.events()).toEqual([
        reached,
        went("start-chapter"),
        went("paste-link"),
      ]);
      expect(funnel.sent()).not.toMatch(/k7q2x9mz|rusty/);
    });
  });
});
