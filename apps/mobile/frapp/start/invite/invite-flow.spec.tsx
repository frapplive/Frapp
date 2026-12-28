import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import * as ExpoLinking from "expo-linking";
import { BackHandler } from "react-native";

type Read = Record<string, unknown>;
const read = (data: unknown, error: unknown = null): Read => ({
  data,
  isPending: data === undefined && error === null,
  isError: error !== null,
  isFetching: false,
  error,
  refetch: vi.fn(async () => ({ data })),
});

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  callbackError: null as string | null,
  details: {} as Record<string, unknown>,
  me: {} as Record<string, unknown>,
  chapters: {} as Record<string, unknown>,
  activeChapter: null as string | null,
  redeem: vi.fn(),
  updateUser: vi.fn(),
  finish: vi.fn(),
  record: vi.fn(),
  select: vi.fn(),
  oauth: vi.fn(),
  signOut: vi.fn(),
  house: null as unknown,
  primer: {
    showPrimer: true,
    ready: true,
    action: "ask" as "ask" | "settings",
    isRequesting: false,
    turnOn: vi.fn(),
    notNow: vi.fn(),
  },
}));

vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInviteDetails: () => state.details,
  useRedeemInvite: () => ({ mutateAsync: state.redeem }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock(
  "../../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActiveChapterId: () => state.activeChapter,
  }),
);
vi.mock("@repo/hooks/use-find-flow", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  searchAgain: vi.fn(),
}));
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
// What the app opens on, read ahead (`app-ahead.spec.tsx`).
vi.mock("../app-ahead", () => ({ AppAhead: () => null }));
vi.mock("../leaving", () => ({
  useLeaving: () => ({
    menu: [{ label: "Sign out", onSelect: vi.fn() }],
    dialog: null,
  }),
}));
vi.mock("../held-photo", () => ({
  useHeldPhoto: () => ({
    picking: false,
    print: null,
    picked: false,
    pick: vi.fn(),
    send: vi.fn(),
  }),
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", () => ({
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: true, hurry: () => undefined };
  },
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    email: "rusty@example.com",
    isConfigured: true,
    callbackError: state.callbackError,
    signOut: state.signOut,
    signInWithOAuthProvider: state.oauth,
  }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => "join",
}));
vi.mock("@/lib/onboarding/invite-visit", () => ({
  inviteVisitId: () => "visit-1",
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushPrimer: () => state.primer,
}));

import { searchAgain } from "@repo/hooks/use-find-flow";
import {
  POSSIBLE_EXISTING_MEMBER_CODE,
  REAL_NAME_COPY,
  START_WORDS,
} from "@repo/validation";
import {
  peekInviteTokenFromLink,
  peekRememberedInviteToken,
  rememberInviteToken,
  resetRememberedInviteForTests,
  wentInAtInvite,
} from "@/lib/onboarding/invite-token";
import { pressByLabel } from "@/test/press-by-label";
import { drawnText, screenText } from "@/test/screen-text";
import { HOME_PATH } from "../../shell/places";
import { timing } from "@repo/theme/phone";
import { FrappUi } from "../../ui/provider";
import { JOIN_FLOW_PATH, joinFlowPath, SIGN_IN_FLOW_PATH } from "../paths";
import { InviteFlow } from "./invite-flow";

const TOKEN = "tok-ktg";
const KTG = "Kappa Tau Gamma";
const TITLE = START_WORDS.invited("Casey", KTG);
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
const ways = [START_WORDS.google, START_WORDS.email];
const SAME_NAME = {
  statusCode: 409,
  code: POSSIBLE_EXISTING_MEMBER_CODE,
  message: `Rusty Cartwright is already a member of ${KTG}.`,
};

/**
 * The phone's screens for joining from an invite. Which step comes when, and
 * every way a join ends, is `use-invite-flow.spec.ts`'s: here is that each is
 * drawn and wired, and what only a phone has, the invite it remembers through
 * a sign-in that leaves the app.
 */
describe("an invite on the phone", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);

  const screen = () => (
    <FrappUi>
      <InviteFlow token={TOKEN} />
    </FrappUi>
  );
  const open = () => {
    act(() => {
      tree = create(screen());
    });
    return screenText(tree!);
  };
  const again = async () => {
    await act(async () => tree!.update(screen()));
    return screenText(tree!);
  };
  const close = () => {
    act(() => tree?.unmount());
    tree = undefined;
  };
  const here = (label: string) => find(label).length > 0;
  /** What the screen says it is, to a screen reader. */
  const title = () =>
    drawnText(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "header" &&
          typeof node.type === "string",
      )[0]!,
    );
  const signIn = (...chapterIds: string[]) => {
    state.status = "authenticated";
    state.chapters = read(chapterIds.map((chapter_id) => ({ chapter_id })));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetRememberedInviteForTests();
    state.status = "unauthenticated";
    state.callbackError = null;
    state.details = read(card());
    state.me = read({ id: "u-rusty", display_name: "Rusty Cartwright" });
    state.chapters = read(undefined);
    state.activeChapter = null;
    state.redeem.mockReset().mockResolvedValue({ chapterId: "ktg" });
    for (const call of [
      state.updateUser,
      state.finish,
      state.oauth,
      state.signOut,
    ])
      call.mockReset().mockResolvedValue(undefined);
    state.select.mockReset().mockResolvedValue(true);
    vi.mocked(router.canGoBack).mockReturnValue(false);
    Object.assign(state.primer, {
      showPrimer: true,
      ready: true,
      action: "ask",
    });
    state.primer.turnOn.mockReset().mockResolvedValue("allowed");
    state.primer.notNow.mockReset().mockResolvedValue(true);
    vi.mocked(ExpoLinking.useURL).mockReturnValue(null);
  });
  afterEach(() => {
    close();
    vi.useRealTimers();
  });

  it("asks for nothing while the invite is read", () => {
    state.details = read(undefined);
    open();
    expect(ways.some(here)).toBe(false);
  });

  it("signed out: who sent it, what is inside, and the ways in with the Terms", () => {
    const words = open();
    expect(title()).toBe(TITLE);
    expect(words).toContain("Casey C.");
    expect(words).toContain(START_WORDS.sharerTitle("President"));
    expect(words).toContain("Cyprus-Rhodes University");
    expect(words).toContain(START_WORDS.inside(48));
    expect(ways.every(here)).toBe(true);
    expect(words).toContain(START_WORDS.terms.privacy);
    expect(state.house).toMatchObject({ place: "street", letters: "KTG" });
  });

  it("names nobody on a link whose sharer has left", () => {
    state.details = read(card({ sharer: null }));
    const words = open();
    expect(title()).toBe(START_WORDS.invitedBy(KTG));
    expect(words).toContain("Cyprus-Rhodes University");
    expect(words).not.toContain("Casey");
  });

  it("says why a sign-in that came back here was refused", () => {
    state.callbackError = "Google didn't sign you in.";
    open();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Google didn't sign you in.",
        tone: "error",
      }),
    );
  });

  it("signed in already: the invite again, through its door with Continue", async () => {
    signIn();
    open();
    expect(title()).toBe(TITLE);
    expect(ways.some(here)).toBe(false);
    await press(START_WORDS.continue);
    expect(title()).toBe(
      `${START_WORDS.waitingOn.trimEnd()}${START_WORDS.you}`,
    );
    expect(state.house).toMatchObject({
      place: "room",
      you: { initials: "RC", waiting: true },
    });
    await press(START_WORDS.back);
    expect(title()).toBe(TITLE);
  });

  it("says whose account would go in, and out of it with the invite kept", async () => {
    signIn();
    // Nothing is agreed to at this door.
    expect(open()).not.toContain(START_WORDS.terms.privacy);
    await press(START_WORDS.notYou("rusty@example.com"));
    expect(state.signOut).toHaveBeenCalledTimes(1);
    expect(state.redeem).not.toHaveBeenCalled();
    state.status = "unauthenticated";
    await again();
    expect(ways.every(here)).toBe(true);
    close();
    expect(peekRememberedInviteToken()).toBe(TOKEN);
  });

  it("has the Terms beside both buttons that join", async () => {
    state.redeem.mockRejectedValueOnce(SAME_NAME);
    signIn();
    open();
    await press(START_WORDS.continue);
    expect(screenText(tree!)).toContain(START_WORDS.terms.privacy);
    await press(START_WORDS.join);
    expect(title()).toBe(START_WORDS.maybeMember);
    expect(screenText(tree!)).toContain(START_WORDS.terms.privacy);
  });

  describe("a member's Back", () => {
    beforeEach(() => signIn("another"));

    it("goes to the screen they came from", async () => {
      vi.mocked(router.canGoBack).mockReturnValue(true);
      open();
      await press(START_WORDS.back);
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(router.replace).not.toHaveBeenCalled();
    });

    it("goes home when the invite opened the app", async () => {
      open();
      await press(START_WORDS.back);
      expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    });
  });

  it("holds Android's Back while a join is being made", async () => {
    state.redeem.mockReturnValueOnce(new Promise(() => {}));
    signIn();
    open();
    await press(START_WORDS.continue);
    vi.mocked(BackHandler.addEventListener).mockClear();
    await press(START_WORDS.join);
    const [, back] = vi.mocked(BackHandler.addEventListener).mock.lastCall!;
    expect(back({} as never)).toBe(true);
    expect(here(START_WORDS.join)).toBe(true);
    expect(router.back).not.toHaveBeenCalled();
  });

  it("joins at Join with the name first, and asks about notifications in the same room", async () => {
    signIn();
    open();
    await press(START_WORDS.continue);
    expect(state.redeem).not.toHaveBeenCalled();
    await press(START_WORDS.join);
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Rusty",
      last_name: "Cartwright",
    });
    expect(state.select).toHaveBeenCalledWith("ktg", expect.anything());
    expect(title()).toBe(START_WORDS.notifyTitle);
    expect(state.house).toMatchObject({
      place: "room",
      name: KTG,
      you: { initials: "RC", waiting: false },
    });
    expect(peekRememberedInviteToken()).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();

    await press(START_WORDS.notifyOn);
    expect(state.finish).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("holds Join until both names are there", async () => {
    state.me = read({ id: "u-rusty", display_name: null });
    signIn();
    open();
    await press(START_WORDS.continue);
    await press(START_WORDS.join);
    expect(state.redeem).not.toHaveBeenCalled();
    for (const [label, name] of [
      [REAL_NAME_COPY.firstLabel, "Rusty"],
      [REAL_NAME_COPY.lastLabel, "Cartwright"],
    ] as const) {
      const [box] = find(label, "onChangeText");
      act(() => box!.props.onChangeText(name));
    }
    expect(state.house).toMatchObject({ you: { initials: "RC" } });
    await press(START_WORDS.join);
    expect(state.redeem).toHaveBeenCalledTimes(1);
  });

  it("says a join that failed in the error toast, whose Try again joins", async () => {
    state.redeem.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    signIn();
    open();
    await press(START_WORDS.continue);
    await press(START_WORDS.join);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    expect(state.select).not.toHaveBeenCalled();
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(state.select).toHaveBeenCalledTimes(1);
  });

  it("says a member's chapter that wouldn't open, and stays", async () => {
    signIn("ktg");
    state.select.mockResolvedValueOnce(false);
    open();
    await press(START_WORDS.openChapter(KTG));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: START_WORDS.chapterFailed }),
    );
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("a member is offered their chapter, and never a way in", async () => {
    signIn("ktg");
    open();
    expect(title()).toBe(START_WORDS.alreadyMember(KTG));
    await press(START_WORDS.openChapter(KTG));
    expect(state.select).toHaveBeenCalledWith("ktg", expect.anything());
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("someone with a member's name can sign in another way, or join all the same (#5775)", async () => {
    state.redeem.mockRejectedValueOnce(SAME_NAME);
    signIn();
    open();
    await press(START_WORDS.continue);
    await press(START_WORDS.join);
    expect(title()).toBe(START_WORDS.maybeMember);
    expect(screenText(tree!)).toContain("Rusty Cartwright is already a member");
    await press(START_WORDS.anotherSignIn);
    expect(state.signOut).toHaveBeenCalledTimes(1);
    // The invite waits through it, closed screen or not.
    close();
    expect(peekRememberedInviteToken()).toBe(TOKEN);
  });

  it("joins them as someone new when they say so", async () => {
    state.redeem.mockRejectedValueOnce(SAME_NAME);
    signIn();
    open();
    await press(START_WORDS.continue);
    await press(START_WORDS.join);
    await press(START_WORDS.joinAsNew);
    expect(state.redeem).toHaveBeenCalledTimes(2);
    expect(title()).toBe(START_WORDS.notifyTitle);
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
    const [field] = find(START_WORDS.linkLabel, "onChangeText");
    act(() =>
      field!.props.onChangeText("https://app.frapp.live/join?token=tok-two"),
    );
    await press(START_WORDS.openLink);
    expect(router.replace).toHaveBeenCalledWith(joinFlowPath("tok-two"));
  });

  it("an invite that couldn't be loaded is loaded again by Try again", async () => {
    const failed = read(undefined, { statusCode: 503 });
    state.details = failed;
    open();
    expect(title()).toBe(START_WORDS.inviteFailed);
    await press(START_WORDS.tryAgain);
    expect(failed.refetch).toHaveBeenCalledTimes(1);
  });

  it("finds another chapter: signing in first, for someone who hasn't", async () => {
    state.details = read(card({ state: "expired", house: null }));
    open();
    await press(START_WORDS.findAnother);
    expect(router.replace).toHaveBeenLastCalledWith(SIGN_IN_FLOW_PATH);
    close();
    signIn();
    open();
    await press(START_WORDS.findAnother);
    expect(router.replace).toHaveBeenLastCalledWith(JOIN_FLOW_PATH);
    // Not where its link was pasted, which is how that page was left.
    expect(searchAgain).toHaveBeenCalled();
  });

  describe("the invite it remembers", () => {
    it("is marked by a way in, so whoever comes back signed in is in the room", async () => {
      open();
      await press(START_WORDS.google);
      expect(state.oauth).toHaveBeenCalledWith("google");
      expect(wentInAtInvite(TOKEN)).toBe(true);
      // The app was closed under the sign-in, and this opens it again.
      close();
      expect(peekRememberedInviteToken()).toBe(TOKEN);
      signIn();
      open();
      expect(here(START_WORDS.join)).toBe(true);
      expect(state.redeem).not.toHaveBeenCalled();
    });

    it("offers the ways in again after a sign-in the app was closed on (#8794)", async () => {
      rememberInviteToken(TOKEN, { wentIn: true });
      open();
      await press(START_WORDS.google);
      expect(state.oauth).toHaveBeenCalledWith("google");
    });

    it("lets in whoever signs in where the invite first couldn't be read", async () => {
      rememberInviteToken(TOKEN, { wentIn: true });
      state.details = read(undefined, new TypeError("Failed to fetch"));
      open();
      state.details = read(card());
      await again();
      signIn();
      await again();
      expect(here(START_WORDS.join)).toBe(true);
    });

    it("is forgotten when this closes with nobody gone in", () => {
      rememberInviteToken(TOKEN);
      open();
      close();
      expect(peekRememberedInviteToken()).toBeNull();
    });
  });

  describe("the link that opened the app", () => {
    it("is handled once it has landed here, so it never brings the invite back", () => {
      const link = `frapp://join?token=${TOKEN}`;
      vi.mocked(ExpoLinking.useURL).mockReturnValue(link);
      open();
      expect(peekInviteTokenFromLink(link)).toBeNull();
    });

    it("is left alone when it is another invite's", () => {
      const link = "frapp://join?token=tok-other";
      vi.mocked(ExpoLinking.useURL).mockReturnValue(link);
      open();
      expect(peekInviteTokenFromLink(link)).toBe("tok-other");
    });
  });

  describe("notifications, the last thing a phone asks (#5815)", () => {
    const joined = async () => {
      signIn();
      open();
      await press(START_WORDS.continue);
      await press(START_WORDS.join);
    };

    it("end joining on Not now too", async () => {
      await joined();
      await press(START_WORDS.notNow);
      expect(state.primer.notNow).toHaveBeenCalledTimes(1);
      expect(state.finish).toHaveBeenCalledTimes(1);
      expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    });

    it("are answered Not now by Android's Back, once there is a question", async () => {
      await joined();
      const [, back] = vi.mocked(BackHandler.addEventListener).mock.lastCall!;
      await act(async () => {
        expect(back({} as never)).toBe(true);
      });
      expect(state.primer.notNow).toHaveBeenCalledTimes(1);
      expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    });

    it("pass by themselves on a phone with nothing to ask", async () => {
      state.primer.showPrimer = false;
      await joined();
      expect(here(START_WORDS.notifyOn)).toBe(false);
      expect(state.finish).toHaveBeenCalledTimes(1);
      expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    });

    it("are asked anyway when the phone never says whether it can", async () => {
      vi.useFakeTimers();
      Object.assign(state.primer, { showPrimer: false, ready: false });
      await joined();
      expect(here(START_WORDS.notifyOn)).toBe(false);
      act(() => void vi.advanceTimersByTime(timing.pushAskWait));
      expect(here(START_WORDS.notifyOn)).toBe(true);
      expect(state.finish).not.toHaveBeenCalled();
    });

    it("open the phone's settings where it can't ask any more", async () => {
      state.primer.action = "settings";
      await joined();
      await press(START_WORDS.openSettings);
      expect(state.primer.turnOn).toHaveBeenCalledTimes(1);
    });

    it("stay while an answer is already on its way", async () => {
      state.primer.turnOn.mockResolvedValueOnce(null);
      await joined();
      await press(START_WORDS.notifyOn);
      expect(state.finish).not.toHaveBeenCalled();
    });
  });
});
