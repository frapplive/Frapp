import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";

type Read = Record<string, unknown>;
const read = (data: unknown, error: unknown = null): Read => ({
  data,
  isPending: data === undefined && error === null,
  isError: error !== null,
  isFetching: false,
  error,
  refetch: vi.fn(async () => ({ data })),
});

const state = vi.hoisted(() => ({
  params: new URLSearchParams("token=tok-ktg"),
  session: {} as Record<string, unknown>,
  recheck: vi.fn(),
  phone: null as null | "ios" | "android",
  details: {} as Record<string, unknown>,
  me: {} as Record<string, unknown>,
  chapters: {} as Record<string, unknown>,
  activeChapter: null as string | null,
  redeem: vi.fn(),
  updateUser: vi.fn(),
  finish: vi.fn(),
  record: vi.fn(),
  select: vi.fn(),
  confirmDrop: vi.fn(),
  oauth: vi.fn(),
  signOut: vi.fn(),
  toast: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  view: null as unknown,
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
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInviteDetails: () => state.details,
  useRedeemInvite: () => ({ mutateAsync: state.redeem }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
  useCurrentChapter: () => ({
    data: state.activeChapter ? { id: state.activeChapter } : undefined,
  }),
}));
vi.mock(
  "../../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActiveChapterId: () => state.activeChapter,
  }),
);
vi.mock("@repo/hooks/use-invite-funnel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInviteFunnel: () => state.record,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentUser: () => state.me,
  useUpdateUser: () => ({ mutateAsync: state.updateUser }),
}));
vi.mock("@repo/hooks/use-nickname", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnNickname: () => ({ data: undefined }),
  useSetOwnNickname: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateOnboarding: () => ({ mutateAsync: state.finish }),
}));
vi.mock("../leaving", () => ({
  useLeaving: () => ({
    menu: [{ label: "Sign out", onSelect: vi.fn() }],
    dialog: null,
  }),
}));
vi.mock("../gate/own-email", () => ({ useOwnEmail: () => null }));
vi.mock("../use-start-session", () => ({
  useStartSession: () => ({ ...state.session, recheck: state.recheck }),
}));
vi.mock("../held-photo", () => ({
  useHeldPhoto: () => ({
    picking: false,
    print: null,
    picked: false,
    pick: vi.fn(),
    send: vi.fn(),
    input: null,
  }),
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({
    confirmDrop: state.confirmDrop,
    dialog: null,
  }),
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/auth/session", () => ({ signOutCurrentSession: state.signOut }));
vi.mock("@/lib/use-phone-platform", () => ({
  usePhonePlatform: () => state.phone,
}));
vi.mock("@/lib/app-install", () => ({
  appInstallUrl: () => "https://apps.apple.com/frapp",
}));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: state.oauth,
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/auth/email-code", () => ({ requestEmailCode: vi.fn() }));
vi.mock("@/lib/sentry/auth-failures", () => ({ reportAuthFailure: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { verifyOtp: async () => ({ error: null }) },
  }),
}));

import {
  POSSIBLE_EXISTING_MEMBER_CODE,
  REAL_NAME_COPY,
  START_WORDS,
} from "@repo/validation";
import { placeInThisTab } from "../find/kept-place";
import { InviteFlow } from "./invite-flow";

const TOKEN = "tok-ktg";
const KTG = "Kappa Tau Gamma";
const TITLE = START_WORDS.invited("Casey", KTG);
const WAITING = `${START_WORDS.waitingOn}${START_WORDS.you}`;
const ways = [START_WORDS.apple, START_WORDS.google, START_WORDS.email];
const SAME_NAME = {
  statusCode: 409,
  code: POSSIBLE_EXISTING_MEMBER_CODE,
  message: `Rusty Cartwright is already a member of ${KTG}.`,
};

function card(over: Record<string, unknown> = {}) {
  return {
    chapter_id: "ktg",
    chapter_name: KTG,
    university: "Cyprus-Rhodes University",
    mark_text: "KTG",
    member_count: 48,
    state: "live",
    sharer: {
      first_name: "Casey",
      last_initial: "C",
      role_title: "President",
      avatar_url: null,
    },
    house: { classes: [], members: [], invited_pending: 0 },
    ...over,
  };
}

const page = () => <InviteFlow token={TOKEN} />;
const open = () => render(page());
const EMAIL = "rusty@example.com";
const here = (name: string) => screen.queryByRole("button", { name }) !== null;
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const title = () => screen.getByRole("heading").textContent;
const signIn = (...chapterIds: string[]) => {
  state.session = {
    state: "signed-in",
    userId: "u-rusty",
    email: EMAIL,
    asking: false,
  };
  state.chapters = read(chapterIds.map((chapter_id) => ({ chapter_id })));
};
const inTheRoom = async () => {
  signIn();
  const drawn = open();
  await press(START_WORDS.continue);
  return drawn;
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/join");
  state.params = new URLSearchParams(`token=${TOKEN}`);
  state.session = { state: "signed-out", userId: null, asking: false };
  state.phone = null;
  state.details = read(card());
  state.me = read({ id: "u-rusty", display_name: "Rusty Cartwright" });
  state.chapters = read(undefined);
  state.activeChapter = null;
  state.redeem.mockReset().mockResolvedValue({ chapterId: "ktg" });
  for (const call of [state.updateUser, state.finish, state.signOut])
    call.mockReset().mockResolvedValue(undefined);
  // Going into a chapter is what makes it the one the app reads.
  state.select.mockReset().mockImplementation(async (chapterId: string) => {
    state.activeChapter = chapterId;
    return true;
  });
  state.confirmDrop.mockReset().mockResolvedValue(true);
  state.oauth.mockReset().mockResolvedValue({ error: null, handedOff: false });
});
afterEach(cleanup);

/**
 * The web's pages for joining from an invite. Which step comes when, and every
 * way a join ends, is `use-invite-flow.spec.ts`'s: here is that each is drawn
 * and wired, and what only a browser has: a page Apple takes away, a reload,
 * and a phone's browser.
 */
describe("an invite on the web", () => {
  it("asks for nothing while the invite is read", () => {
    state.details = read(undefined);
    open();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("signed out: who sent it, what is inside, and the ways in with the Terms", () => {
    open();
    expect(title()).toBe(TITLE);
    expect(screen.getByText("Casey C.")).toBeInTheDocument();
    expect(screen.getByText("Cyprus-Rhodes University")).toBeInTheDocument();
    expect(screen.getByText(START_WORDS.inside(48))).toBeInTheDocument();
    expect(ways.every(here)).toBe(true);
    expect(screen.getByRole("link", { name: "Terms" })).toBeInTheDocument();
    expect(state.view).toMatchObject({ place: "street", letters: "KTG" });
  });

  it("names nobody on a link whose sharer has left", () => {
    state.details = read(card({ sharer: null }));
    open();
    expect(title()).toBe(START_WORDS.invitedBy(KTG));
    expect(screen.queryByText(/Casey/)).toBeNull();
  });

  it("signed in already: the invite again, through its door with Continue, and Back", async () => {
    await inTheRoom();
    expect(title()).toBe(WAITING);
    expect(state.view).toMatchObject({
      place: "room",
      you: { initials: "RC", waiting: true },
    });
    await press(START_WORDS.back);
    expect(title()).toBe(TITLE);
    expect(ways.some(here)).toBe(false);
  });

  it("says whose account would go in, and out of it with the invite kept", async () => {
    signIn();
    const { rerender } = open();
    // Nothing is agreed to at this door.
    expect(screen.queryByRole("link", { name: "Terms" })).toBeNull();
    state.confirmDrop.mockResolvedValueOnce(false);
    await press(START_WORDS.notYou(EMAIL));
    expect(state.confirmDrop).toHaveBeenCalledWith("sign-out");
    expect(state.signOut).not.toHaveBeenCalled();
    await press(START_WORDS.notYou(EMAIL));
    expect(state.signOut).toHaveBeenCalledTimes(1);
    expect(state.redeem).not.toHaveBeenCalled();
    state.session = { state: "signed-out", userId: null, asking: false };
    rerender(page());
    expect(title()).toBe(TITLE);
    expect(ways.every(here)).toBe(true);
  });

  it("has the Terms beside both buttons that join", async () => {
    state.redeem.mockRejectedValueOnce(SAME_NAME);
    const terms = () => screen.queryByRole("link", { name: "Terms" });
    await inTheRoom();
    expect(terms()).toBeVisible();
    await press(START_WORDS.join);
    await screen.findByRole("heading", { name: START_WORDS.maybeMember });
    expect(terms()).toBeVisible();
  });

  it("joins at Join with the name first, and opens the app", async () => {
    await inTheRoom();
    expect(state.redeem).not.toHaveBeenCalled();
    await press(START_WORDS.join);
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Rusty",
      last_name: "Cartwright",
    });
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.redeem).toHaveBeenCalledTimes(1);
    expect(state.select).toHaveBeenCalledWith("ktg", expect.anything());
    expect(state.finish).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(state.view).toMatchObject({
      place: "room",
      you: { initials: "RC", waiting: false },
    });
    // The server reads the new chapter's cookie.
    expect(state.refresh).toHaveBeenCalled();
  });

  it("stays through the browser's Back while a join is being made", async () => {
    state.redeem.mockReturnValueOnce(new Promise(() => {}));
    await inTheRoom();
    await press(START_WORDS.join);
    await waitFor(() => expect(state.redeem).toHaveBeenCalled());
    const pressed = new Promise((done) =>
      window.addEventListener("popstate", done, { once: true }),
    );
    await act(async () => {
      window.history.back();
      await pressed;
    });
    expect(title()).toBe(WAITING);
    // Still here: another Back is held the same.
    expect(window.history.state).toMatchObject({ frappStep: true });
  });

  it("holds Join until both names are there", async () => {
    state.me = read({ id: "u-rusty", display_name: null });
    await inTheRoom();
    await press(START_WORDS.join);
    expect(state.redeem).not.toHaveBeenCalled();
    await userEvent.type(
      screen.getByLabelText(REAL_NAME_COPY.firstLabel),
      "Rusty",
    );
    // Enter does what Join does.
    await userEvent.type(
      screen.getByLabelText(REAL_NAME_COPY.lastLabel),
      "Cartwright{Enter}",
    );
    await waitFor(() => expect(state.redeem).toHaveBeenCalledTimes(1));
  });

  it("says a join that failed in the error toast, whose Try again joins", async () => {
    state.redeem.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await inTheRoom();
    await press(START_WORDS.join);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      ),
    );
    expect(state.select).not.toHaveBeenCalled();
    await act(async () => state.toast.mock.calls[0]![0].retry());
    await waitFor(() => expect(state.select).toHaveBeenCalledTimes(1));
  });

  it("stays on the wall while joining can't be marked as over, and says so", async () => {
    state.finish.mockRejectedValueOnce({ statusCode: 503 });
    await inTheRoom();
    await press(START_WORDS.join);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ track: "finish-step: failed" }),
      ),
    );
    expect(state.replace).not.toHaveBeenCalled();
    expect(here(START_WORDS.menu)).toBe(true);
    await press(START_WORDS.continue);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.redeem).toHaveBeenCalledTimes(1);
  });

  it("says a member's chapter that wouldn't open, and stays", async () => {
    signIn("ktg");
    state.select.mockResolvedValueOnce(false);
    open();
    await press(START_WORDS.openChapter(KTG));
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: START_WORDS.chapterFailed }),
      ),
    );
    expect(state.replace).not.toHaveBeenCalled();
    await act(async () => state.toast.mock.calls[0]![0].retry());
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith("/messages"),
    );
  });

  it("a member opens their chapter, unless this tab's uploads are kept", async () => {
    signIn("ktg");
    state.activeChapter = "another";
    state.confirmDrop.mockResolvedValueOnce(false);
    open();
    expect(title()).toBe(START_WORDS.alreadyMember(KTG));
    await press(START_WORDS.openChapter(KTG));
    expect(state.select).not.toHaveBeenCalled();
    await press(START_WORDS.openChapter(KTG));
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith("/messages"),
    );
    expect(state.select).toHaveBeenCalledWith("ktg", expect.anything());
    expect(state.redeem).not.toHaveBeenCalled();
  });

  it("someone with a member's name can sign in another way (#5775, #8793)", async () => {
    state.redeem.mockRejectedValueOnce(SAME_NAME);
    const { rerender } = await inTheRoom();
    await press(START_WORDS.join);
    await screen.findByRole("heading", { name: START_WORDS.maybeMember });
    await press(START_WORDS.anotherSignIn);
    expect(state.signOut).toHaveBeenCalledTimes(1);
    // The next account starts at the ways in, and joins only at its own Join.
    state.session = { state: "signed-out", userId: null, asking: false };
    rerender(page());
    expect(ways.every(here)).toBe(true);
    expect(state.redeem).toHaveBeenCalledTimes(1);
  });

  it("joins them as someone new when they say so", async () => {
    state.redeem.mockRejectedValueOnce(SAME_NAME);
    await inTheRoom();
    await press(START_WORDS.join);
    await screen.findByRole("heading", { name: START_WORDS.maybeMember });
    await press(START_WORDS.joinAsNew);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.redeem).toHaveBeenCalledTimes(2);
  });

  it("a dead link says so, with no way in", () => {
    state.details = read(card({ state: "expired", house: null }));
    open();
    expect(title()).toBe(START_WORDS.deadLink);
    expect(ways.some(here)).toBe(false);
  });

  it("a link that isn't an invite takes another, signed out too", async () => {
    state.details = read(undefined, { statusCode: 404 });
    open();
    expect(title()).toBe(START_WORDS.unknownLink);
    await press(START_WORDS.pasteLink);
    await userEvent.type(
      screen.getByLabelText(START_WORDS.linkLabel),
      "https://app.frapp.live/join?token=tok-two",
    );
    await press(START_WORDS.openLink);
    expect(state.replace).toHaveBeenCalledWith("/join?token=tok-two");
  });

  it("an invite that couldn't be loaded is loaded again by Try again", async () => {
    const failed = read(undefined, { statusCode: 503 });
    state.details = failed;
    open();
    expect(title()).toBe(START_WORDS.inviteFailed);
    await press(START_WORDS.tryAgain);
    expect(failed.refetch).toHaveBeenCalledTimes(1);
  });

  it("asks again who is here where that couldn't be read", async () => {
    state.session = { state: "failed", userId: null, asking: false };
    open();
    expect(title()).toBe(START_WORDS.inviteFailed);
    await press(START_WORDS.tryAgain);
    expect(state.recheck).toHaveBeenCalledTimes(1);
  });

  it("finds another chapter: signing in first, for someone who hasn't", async () => {
    state.details = read(card({ state: "expired", house: null }));
    open();
    await press(START_WORDS.findAnother);
    expect(state.push).toHaveBeenLastCalledWith("/sign-in");
    cleanup();
    signIn();
    const place = { query: "Kappa", draft: null, theirs: null };
    placeInThisTab.write({
      userId: "u-rusty",
      starts: "",
      place: { ...place, step: "paste" },
    });
    open();
    await press(START_WORDS.findAnother);
    expect(state.push).toHaveBeenLastCalledWith("/join");
    // Not where its link was pasted, which is how that page was left.
    expect(placeInThisTab.read()?.place).toEqual({ ...place, step: "find" });
    placeInThisTab.write(null);
  });

  describe("a way in", () => {
    it("comes back to this invite, in its room, with nobody joined", async () => {
      open();
      await press(START_WORDS.google);
      expect(state.oauth).toHaveBeenCalledWith(
        expect.anything(),
        "google",
        window.location.origin,
        `/join?token=${TOKEN}`,
      );
      // Google took the page away, and this is it again.
      cleanup();
      signIn();
      open();
      expect(title()).toBe(WAITING);
      expect(state.redeem).not.toHaveBeenCalled();
    });

    it("lets nobody in at another invite's door", async () => {
      open();
      await press(START_WORDS.google);
      cleanup();
      signIn();
      render(<InviteFlow token="tok-other" />);
      expect(title()).toBe(TITLE);
    });

    it("never joins on an old address that says to", () => {
      state.params = new URLSearchParams(`token=${TOKEN}&then=join`);
      signIn();
      open();
      expect(title()).toBe(TITLE);
      expect(state.redeem).not.toHaveBeenCalled();
    });

    it("keeps nothing one account typed for the next", async () => {
      state.me = read({ id: "u-rusty", display_name: null });
      const { rerender } = await inTheRoom();
      await userEvent.type(
        screen.getByLabelText(REAL_NAME_COPY.firstLabel),
        "Rusty",
      );
      state.session = { state: "signed-in", userId: "u-calvin", asking: false };
      rerender(page());
      expect(screen.getByLabelText(REAL_NAME_COPY.firstLabel)).toHaveValue("");
    });
  });

  describe("in a phone's browser", () => {
    it("is opened in the app, which can be got from here first", () => {
      state.phone = "ios";
      open();
      expect(title()).toBe(TITLE);
      expect(
        screen.getByRole("link", { name: START_WORDS.openInFrapp }),
      ).toHaveAttribute("href", `frapp://join?token=${TOKEN}`);
      expect(
        screen.getByRole("link", { name: START_WORDS.getFrapp }),
      ).toHaveAttribute("href", "https://apps.apple.com/frapp");
      expect(ways.some(here)).toBe(false);
    });

    const LINK = `${window.location.origin}/join?token=${TOKEN}`;
    const follow = async (
      phone: "ios" | "android",
      name: string,
      writeText = vi.fn(async () => undefined),
    ) => {
      state.phone = phone;
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
      open();
      const way = screen.getByRole("link", { name });
      // jsdom has nowhere to go.
      way.addEventListener("click", (event) => event.preventDefault());
      // Inside the press itself, or Safari refuses it.
      let inPress = 0;
      window.addEventListener(
        "click",
        () => (inPress = writeText.mock.calls.length),
        { once: true },
      );
      await user.click(way);
      expect(inPress).toBe(writeText.mock.calls.length);
      return writeText;
    };

    it.each([
      ["ios", START_WORDS.getFrapp],
      ["android", START_WORDS.getFrapp],
      ["android", START_WORDS.openInFrapp],
    ] as const)(
      "copies the invite on the way to the store: %s, %s",
      async (phone, name) => {
        const copied = await follow(phone, name);
        expect(copied).toHaveBeenCalledExactlyOnceWith(LINK);
        expect(state.record).toHaveBeenCalledWith({ step: "link-copied" });
        expect(state.toast).toHaveBeenCalledWith(
          expect.objectContaining({ line: START_WORDS.inviteCopied }),
        );
      },
    );

    it("leaves the clipboard alone where the app is only opened", async () => {
      const copied = await follow("ios", START_WORDS.openInFrapp);
      expect(copied).not.toHaveBeenCalled();
    });

    it("says and records a copy the browser refused", async () => {
      await follow(
        "ios",
        START_WORDS.getFrapp,
        vi.fn(async () => {
          throw new Error("NotAllowedError");
        }),
      );
      expect(state.record).toHaveBeenCalledWith({ step: "link-copy-failed" });
      expect(state.record).not.toHaveBeenCalledWith({ step: "link-copied" });
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: START_WORDS.inviteNotCopied }),
      );
    });
  });
});
