import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";
import { timing } from "@repo/theme/tokens";
import { AI_APPS, START_WORDS } from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../../legal-links";

const state = vi.hoisted(() => ({
  params: "authorization_id=req",
  session: { state: "signed-in" } as Record<string, unknown>,
  request: {} as Record<string, unknown>,
  reads: null as boolean | null,
  chapters: {} as Record<string, unknown>,
  activeId: null as string | null,
  answer: vi.fn<(reply: unknown) => Promise<string>>(),
  answerError: null as unknown,
  release: vi.fn<() => Promise<void>>(),
  releaseError: null as unknown,
  signOut: vi.fn<(options: unknown) => Promise<void>>(),
  assign: vi.fn(),
  goTo: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
  dismiss: vi.fn(),
  view: null as HouseView | null,
}));

const router = { replace: state.replace };
vi.mock("next/navigation", () => ({
  usePathname: () => "/connect",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(state.params),
}));
vi.mock("../use-start-session", () => ({
  useStartSession: () => state.session,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useActiveChapterId: () => state.activeId,
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
}));
vi.mock("@repo/hooks/ai-connections", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useConnectRequest: (_id: unknown, { enabled }: { enabled: boolean }) => {
    state.reads = enabled;
    return state.request;
  },
  useAnswerConnect: () => ({
    mutateAsync: state.answer,
    error: state.answerError,
  }),
  useReleaseConnect: () => ({
    mutateAsync: state.release,
    error: state.releaseError,
  }),
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: state.signOut,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  errorToast: state.toast,
  toast: state.toast,
  dismissToast: state.dismiss,
}));
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));

const { ConnectPage } = await import("./connect-page");

const member = (
  id: string,
  name: string,
  university: string,
  kind?: string,
) => ({
  chapter_id: id,
  kind,
  chapter: { id, name, university, accent_color: "#9d2235" },
});
const KTG = member("ktg", "Kappa Tau Gamma", "Cyprus-Rhodes University");
const OCD = member("ocd", "Omega Chi Delta", "Westfield University");
const COUNCIL = member(
  "ifc",
  "Westfield IFC",
  "Westfield University",
  "council",
);
const EMAIL = "jordan@example.com";
const SIGN_IN = `/sign-in?redirectTo=${encodeURIComponent("/connect?authorization_id=req")}`;
const BACK = "https://claude.ai/api/mcp/auth_callback?code=c";

const asks = (
  status: string,
  app: string | null = "claude",
  rest: object = {},
) => {
  state.request = {
    data: {
      status,
      app,
      redirect_url: status === "answered" ? BACK : null,
      chapter_ids: ["ktg", "ocd"],
      terms_due: false,
      ...rest,
    },
  };
};
const heading = (name: string) => screen.getByRole("heading", { name });
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
/** The ones drawn as the step's main button. */
const mainButtons = () =>
  screen
    .getAllByRole("button")
    .filter(({ className }) => /button[^ ]*main/.test(className))
    .map(({ textContent }) => textContent);
const refusedWith = (statusCode: number) =>
  Object.assign(new Error("no"), { statusCode, message: "no" });

describe("connecting an AI app, on the web", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("location", {
      ...window.location,
      assign: state.assign,
      replace: state.goTo,
    });
    state.params = "authorization_id=req";
    window.sessionStorage.clear();
    state.session = { state: "signed-in", email: EMAIL };
    state.chapters = { data: [KTG] };
    state.activeId = null;
    state.answerError = null;
    state.releaseError = null;
    state.release.mockReset().mockResolvedValue();
    state.signOut.mockReset().mockResolvedValue();
    state.answer.mockReset().mockResolvedValue(BACK);
    asks("ask");
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("calls the Recruitment page what the picked chapter calls it", async () => {
    const ofKind = (row: typeof KTG, org_archetype: string) => ({
      ...row,
      chapter: { ...row.chapter, org_archetype },
    });
    state.chapters = { data: [ofKind(KTG, "ifc"), ofKind(OCD, "nphc")] };
    render(<ConnectPage />);
    expect(
      screen.getByText("Not messages, the Rush page or contact info"),
    ).toBeInTheDocument();
    await press(/Change chapter/);
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: /Omega Chi Delta/ }),
    );
    expect(
      screen.getByText("Not messages, the Intake page or contact info"),
    ).toBeInTheDocument();
  });

  it("says what is read, at the chapter's own house", () => {
    render(<ConnectPage />);
    expect(heading("Connect Claude")).toBeInTheDocument();
    for (const line of [
      ...START_WORDS.connectReads,
      "Not messages, the Recruitment page or contact info",
      "Kappa Tau Gamma",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
    expect(
      screen.getByRole("link", { name: "privacy policy" }),
    ).toHaveAttribute("href", AI_APPS.claude.privacy);
    expect(state.view).toMatchObject({ place: "street", letters: "KT" });
    // One chapter is nothing to pick from.
    expect(screen.queryByRole("button", { name: /Change chapter/ })).toBeNull();
  });

  it("connects it, lights over the door while it does, says so and goes back to it", async () => {
    let done: (url: string) => void = () => undefined;
    state.answer.mockReturnValue(new Promise((resolve) => (done = resolve)));
    render(<ConnectPage />);
    await press(START_WORDS.connect);
    expect(state.answer).toHaveBeenCalledWith({
      chapterId: "ktg",
      agrees: false,
    });
    await waitFor(() =>
      expect(state.view).toMatchObject({ place: "porch", digits: 6 }),
    );
    expect(
      screen.getByText("Connect Claude").closest("[inert]"),
    ).not.toBeNull();
    expect(state.assign).not.toHaveBeenCalled();
    await act(async () => done(BACK));
    expect(state.assign).toHaveBeenCalledWith(BACK);
    // The app may leave this tab as it is, so the page ends on what is true.
    expect(heading("Claude is connected").closest("[inert]")).toBeNull();
    expect(state.view).toMatchObject({
      place: "porch",
      digits: 6,
      letters: "KT",
    });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says the tab can be closed only once the browser had its chance to leave", async () => {
    vi.useFakeTimers();
    try {
      render(<ConnectPage />);
      await act(async () =>
        fireEvent.click(
          screen.getByRole("button", { name: START_WORDS.connect }),
        ),
      );
      expect(heading("Claude is connected")).toBeInTheDocument();
      // Closed now, the app would never hear of it.
      expect(screen.queryByText(START_WORDS.closeTab)).toBeNull();
      act(() => void vi.advanceTimersByTime(timing.tabStays));
      expect(screen.getByText(START_WORDS.closeTab)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends a Not now the same way, when the app leaves the tab here", async () => {
    vi.useFakeTimers();
    try {
      render(<ConnectPage />);
      await act(async () =>
        fireEvent.click(
          screen.getByRole("button", { name: START_WORDS.notNow }),
        ),
      );
      expect(
        screen.getByText("Connect Claude").closest("[inert]"),
      ).not.toBeNull();
      act(() => void vi.advanceTimersByTime(timing.tabStays));
      expect(heading(START_WORDS.closeTabTitle).closest("[inert]")).toBeNull();
      expect(screen.queryByText("Claude is connected")).toBeNull();
      expect(screen.queryByRole("button")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("still says so on a Back to it, at the chapter it was connected to", async () => {
    state.chapters = { data: [KTG, OCD] };
    state.activeId = "ktg";
    render(<ConnectPage />);
    await press(/Change chapter: Kappa Tau Gamma/);
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: /Omega Chi Delta/ }),
    );
    await press(START_WORDS.connect);
    cleanup();
    state.request = { isError: true, error: refusedWith(410) };
    render(<ConnectPage />);
    expect(heading("Claude is connected")).toBeInTheDocument();
    expect(screen.getByText(START_WORDS.closeTab)).toBeInTheDocument();
    expect(state.view).toMatchObject({ letters: "OC" });
    cleanup();
    state.params = "authorization_id=another";
    render(<ConnectPage />);
    expect(heading(START_WORDS.connectOver)).toBeInTheDocument();
  });

  it("says whose account it is, and switches it for the same request", async () => {
    render(<ConnectPage />);
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    await press(START_WORDS.switchAccount);
    await waitFor(() => expect(state.assign).toHaveBeenCalledWith(SIGN_IN));
    // Signed out first, nobody could let go of it.
    expect(state.release.mock.invocationCallOrder[0]).toBeLessThan(
      state.signOut.mock.invocationCallOrder[0]!,
    );
    expect(state.signOut).toHaveBeenCalled();
    expect(state.answer).not.toHaveBeenCalled();
  });

  it("puts the page away while it switches, and goes to sign-in once", async () => {
    let gone: () => void = () => undefined;
    state.signOut.mockReturnValue(new Promise((resolve) => (gone = resolve)));
    const { rerender } = render(<ConnectPage />);
    expect(state.reads).toBe(true);
    await press(START_WORDS.switchAccount);
    // Read now, it would be this account's again.
    expect(state.reads).toBe(false);
    expect(
      screen.getByText(START_WORDS.connect).closest("[inert]"),
    ).not.toBeNull();
    // The session ends before Auth has answered the sign-out.
    state.session = { state: "signed-out" };
    rerender(<ConnectPage />);
    expect(state.replace).not.toHaveBeenCalled();
    await act(async () => gone());
    expect(state.assign).toHaveBeenCalledExactlyOnceWith(SIGN_IN);
  });

  it("offers another account first to one that can't connect it", async () => {
    asks("not_allowed");
    state.chapters = { data: [COUNCIL] };
    render(<ConnectPage />);
    expect(screen.getByText(START_WORDS.signedInAs(EMAIL))).toBeInTheDocument();
    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual([START_WORDS.switchAccount, "Back to Claude"]);
    expect(mainButtons()).toEqual([START_WORDS.switchAccount]);
    await press(START_WORDS.switchAccount);
    await waitFor(() => expect(state.assign).toHaveBeenCalledWith(SIGN_IN));
  });

  it("offers no other account for an app Frapp doesn't offer", async () => {
    asks("not_allowed", "chatgpt");
    render(<ConnectPage />);
    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["Back to ChatGPT"]);
    expect(mainButtons()).toEqual(["Back to ChatGPT"]);
    expect(screen.queryByText(START_WORDS.signedInAs(EMAIL))).toBeNull();
    await press("Back to ChatGPT");
    expect(state.answer).toHaveBeenCalledWith("no");
  });

  it("says nothing more than that the link is over, when it is as they switch", async () => {
    state.release.mockRejectedValue(refusedWith(410));
    render(<ConnectPage />);
    await press(START_WORDS.switchAccount);
    await waitFor(() => expect(state.reads).toBe(true));
    expect(state.toast).not.toHaveBeenCalled();
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it.each([["release"], ["signOut"]] as const)(
    "stays signed in here when %s fails, and tries again",
    async (part) => {
      state[part].mockRejectedValueOnce(refusedWith(500));
      render(<ConnectPage />);
      await press(START_WORDS.switchAccount);
      await waitFor(() => expect(state.toast).toHaveBeenCalledTimes(1));
      expect(JSON.stringify(state.toast.mock.calls[0])).toContain(
        START_WORDS.switchFailed.replace(/\.$/, ""),
      );
      const [said] = state.toast.mock.calls[0] as [
        { track: string; retry: () => void },
      ];
      expect(said.track).toBe("connect-app: switch failed");
      expect(state.assign).not.toHaveBeenCalled();
      await act(async () => said.retry());
      await waitFor(() => expect(state.assign).toHaveBeenCalledWith(SIGN_IN));
    },
  );

  it("says it is connecting, on the page too once that is slow", async () => {
    vi.useFakeTimers();
    try {
      let done: (url: string) => void = () => undefined;
      state.answer.mockReturnValue(new Promise((resolve) => (done = resolve)));
      state.toast.mockReturnValue(7);
      render(<ConnectPage />);
      fireEvent.click(
        screen.getByRole("button", { name: START_WORDS.connect }),
      );
      expect(screen.getByRole("status")).toHaveTextContent("Connecting Claude");
      expect(state.toast).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(timing.connectSlow));
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Connecting Claude" }),
      );
      await act(async () => done(BACK));
      cleanup();
      expect(state.dismiss).toHaveBeenCalledWith(7);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes back to it on Not now, with no lights", async () => {
    render(<ConnectPage />);
    await press(START_WORDS.notNow);
    expect(state.answer).toHaveBeenCalledWith("no");
    expect(state.assign).toHaveBeenCalledWith(BACK);
    expect(state.view).toMatchObject({ place: "street" });
  });

  it("starts at the chapter they were last in, and connects the one picked", async () => {
    state.chapters = { data: [KTG, OCD, COUNCIL] };
    state.activeId = "ocd";
    render(<ConnectPage />);
    expect(state.view).toMatchObject({ letters: "OC" });
    await press(/Change chapter: Omega Chi Delta/);
    // A council's own data is no chapter's, so it isn't one of them.
    expect(screen.queryByText("Westfield IFC")).toBeNull();
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: /Kappa Tau Gamma/ }),
    );
    expect(state.view).toMatchObject({ letters: "KT" });
    await press(START_WORDS.connect);
    expect(state.answer).toHaveBeenCalledWith({
      chapterId: "ktg",
      agrees: false,
    });
  });

  it("offers only the chapters that let them connect one", () => {
    state.chapters = { data: [KTG, OCD] };
    state.activeId = "ktg";
    asks("ask", "claude", { chapter_ids: ["ocd"] });
    render(<ConnectPage />);
    expect(state.view).toMatchObject({ letters: "OC" });
    expect(screen.queryByRole("button", { name: /Change chapter/ })).toBeNull();
  });

  it("agrees to the current Terms only under the line that says so", async () => {
    render(<ConnectPage />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    cleanup();
    asks("ask", "claude", { terms_due: true });
    render(<ConnectPage />);
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual([
      AI_APPS.claude.terms,
      AI_APPS.claude.privacy,
      TERMS_URL,
      PRIVACY_URL,
    ]);
    await press(START_WORDS.connect);
    expect(state.answer).toHaveBeenCalledWith({
      chapterId: "ktg",
      agrees: true,
    });
  });

  it("asks again when it didn't connect, and says so", async () => {
    state.answer.mockRejectedValueOnce(refusedWith(500));
    render(<ConnectPage />);
    await press(START_WORDS.connect);
    await waitFor(() => expect(state.toast).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(state.toast.mock.calls[0])).toContain(
      "Claude didn't connect.",
    );
    expect(heading("Connect Claude")).toBeInTheDocument();
    expect(state.assign).not.toHaveBeenCalled();
    await press(START_WORDS.connect);
    expect(state.assign).toHaveBeenCalledWith(BACK);
  });

  it("drops the Try again of a chapter no longer picked", async () => {
    state.chapters = { data: [KTG, OCD] };
    state.toast.mockReturnValue(7);
    state.answer.mockRejectedValueOnce(refusedWith(500));
    render(<ConnectPage />);
    await press(START_WORDS.connect);
    await waitFor(() => expect(state.toast).toHaveBeenCalledTimes(1));
    await press(/Change chapter: Kappa Tau Gamma/);
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: /Omega Chi Delta/ }),
    );
    expect(state.dismiss).toHaveBeenCalledWith(7);
  });

  it("says a no that failed is about going back", async () => {
    state.answer.mockRejectedValueOnce(refusedWith(500));
    render(<ConnectPage />);
    await press(START_WORDS.notNow);
    await waitFor(() => expect(state.toast).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(state.toast.mock.calls[0])).toContain(
      "Couldn't go back to Claude.",
    );
  });

  it("sends a member who can't connect one back to the app", async () => {
    asks("not_allowed");
    render(<ConnectPage />);
    expect(heading("You can't connect Claude here")).toBeInTheDocument();
    expect(state.view).toMatchObject({ letters: "KT", lit: false });
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
    await press("Back to Claude");
    expect(state.answer).toHaveBeenCalledWith("no");
  });

  it("offers nothing to connect to someone in no chapter", () => {
    state.chapters = { data: [COUNCIL] };
    render(<ConnectPage />);
    expect(heading("You can't connect Claude here")).toBeInTheDocument();
  });

  it("never sends anyone on to an app it doesn't know", () => {
    asks("unknown_app", null);
    render(<ConnectPage />);
    expect(heading(START_WORDS.connectUnknown)).toBeInTheDocument();
    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual([START_WORDS.openFrapp]);
    expect(state.goTo).not.toHaveBeenCalled();
  });

  it.each([
    [
      "has expired",
      () => (state.request = { isError: true, error: refusedWith(410) }),
    ],
    ["names nothing", () => (state.params = "")],
    [
      "was answered in another tab",
      () => (state.answerError = refusedWith(410)),
    ],
    [
      "expired before the account was switched",
      () => (state.releaseError = refusedWith(410)),
    ],
  ])("says so when the link %s", (_why, given) => {
    given();
    render(<ConnectPage />);
    expect(heading(START_WORDS.connectOver)).toBeInTheDocument();
  });

  it("goes straight on when the app is connected already", () => {
    asks("answered");
    render(<ConnectPage />);
    expect(state.goTo).toHaveBeenCalledWith(BACK);
    expect(heading("Claude is connected")).toBeInTheDocument();
    cleanup();
    // Auth forgets it once answered, and a reload still says so.
    state.request = { isError: true, error: refusedWith(410) };
    render(<ConnectPage />);
    expect(heading("Claude is connected")).toBeInTheDocument();
  });

  it("offers to read it again when it didn't load", async () => {
    const refetch = vi.fn();
    state.request = { isError: true, error: refusedWith(500), refetch };
    render(<ConnectPage />);
    await press(START_WORDS.tryAgain);
    expect(refetch).toHaveBeenCalled();
  });

  it("signs back in someone whose session ended, and keeps the link", () => {
    state.session = { state: "signed-out" };
    render(<ConnectPage />);
    expect(state.replace).toHaveBeenCalledWith(SIGN_IN);
  });

  it("starts over when the browser's Back brings it up as it was left", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    render(<ConnectPage />);
    fireEvent(
      window,
      Object.assign(new Event("pageshow"), { persisted: true }),
    );
    expect(reload).toHaveBeenCalled();
  });
});
