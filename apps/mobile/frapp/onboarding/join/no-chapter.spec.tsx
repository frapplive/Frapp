import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ExpoRouter from "expo-router";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  chapters: {
    data: [] as unknown[] | undefined,
    isPending: false,
    isError: false,
    error: null as unknown,
  },
  testLab: false,
  offers: {
    data: [] as unknown[],
    isPending: false,
    isError: false,
  },
  signOut: vi.fn(async () => undefined),
  deleteAccount: vi.fn(async () => undefined),
  email: "jordan@state.edu" as string | null,
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useCurrentUser: () => ({
      data: { display_name: "Jordan Reyes" },
      isPending: false,
    }),
    useListChapters: () => state.chapters,
    usePendingInvites: () => state.offers,
    useDeleteAccount: () => ({
      mutateAsync: state.deleteAccount,
      isPending: false,
    }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    userId: "u-jordan",
    email: state.email,
    signOut: state.signOut,
  }),
}));

vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => state.testLab }));

// Your school's chapters have their own spec (`school-chapters.spec.tsx`).
vi.mock("./school-chapters", () => ({
  SchoolChapters: () => null,
  useSchoolChaptersPending: () => false,
}));

import {
  ACCOUNT_PAGE_WORDS,
  FrappClientProvider,
  SIGN_IN_WORDS,
} from "@repo/hooks";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import {
  DELETE_ACCOUNT_WORDS,
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
} from "@repo/validation";
import {
  peekRememberedInviteToken,
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { NoChapter, startCouncilUrl } from "./no-chapter";

/**
 * Signed in with no chapter, on the phone (`N-InviteStates`' last): the gold
 * outline, any invite sent to the account's email first, Paste a link, and
 * a quiet Start a chapter. People and chapters are made up.
 */
describe("the phone's join with no invite in hand", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "authenticated";
    state.chapters = {
      data: [],
      isPending: false,
      isError: false,
      error: null,
    };
    state.testLab = false;
    state.offers = { data: [], isPending: false, isError: false };
    state.email = "jordan@state.edu";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <NoChapter />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };

  it("says no room yet, then Paste a link and a quiet Start a chapter", () => {
    const words = draw();
    expect(words).toContain(JOIN_WORDS.noChapterTitle("Jordan"));
    expect(words).toContain(JOIN_WORDS.pasteLink);
    expect(words).toContain(JOIN_WORDS.startChapter);
  });

  it("shows an invite sent to the account's email first, which opens its house", async () => {
    state.offers.data = [
      {
        token: "tok-north",
        chapter_name: "Northfield",
        invited_by: "Marcus H.",
      },
    ];
    const words = draw();
    expect(words).toContain(JOIN_WORDS.inviteFrom("Marcus H."));
    await press.press(JOIN_WORDS.joinInvite);
    expect(router.push).toHaveBeenCalledWith("/join?token=tok-north");
  });

  it("holds while the account's chapters are read", () => {
    state.chapters.isPending = true;
    expect(draw()).not.toContain(JOIN_WORDS.pasteLink);
  });

  it("a member here for another chapter is offered their own back, not Start a chapter", () => {
    state.chapters.data = [{ chapter: { name: "Northfield" } }];
    const words = draw();
    expect(words).toContain(JOIN_WORDS.anotherTitle);
    expect(words).toContain(JOIN_WORDS.open("Northfield"));
    expect(words).not.toContain(JOIN_WORDS.startChapter);
  });

  it("sends a visit with no invite and no account to sign in", () => {
    state.status = "unauthenticated";
    draw();
    expect(router.replace).toHaveBeenCalledWith("/sign-in");
  });
  it("Start a chapter opens the founder's house in the new Frapp (#6562)", async () => {
    draw();
    await press.press(JOIN_WORDS.startChapter);
    expect(router.push).toHaveBeenCalledWith("/found");
  });
  // The phone has no Start a council screen since the flip (#6460): the
  // button opens the web app's in the in-app browser.
  it("Start a council sits beside Start a chapter, and opens the web's (#5933)", async () => {
    draw();
    await press.press(START_COUNCIL_ENTRY.action);
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(startCouncilUrl());
    expect(router.push).not.toHaveBeenCalled();
  });
  it("the web's Start a council is on the build's own origin", () => {
    expect(startCouncilUrl("https://app.staging.frapp.live")).toBe(
      "https://app.staging.frapp.live/start-council",
    );
  });

  it("Sign out forgets the account's remembered invite and ends the session", async () => {
    resetRememberedInviteForTests();
    rememberInviteToken("tok-old");
    draw();
    await press.press(SHELL_WORDS.signOut);
    expect(peekRememberedInviteToken()).toBeNull();
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("Delete account asks first, then deletes and signs out (Apple 5.1.1(v), #2295)", async () => {
    draw();
    await press.press(ACCOUNT_PAGE_WORDS.deleteAccount);
    expect(state.deleteAccount).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(DELETE_ACCOUNT_WORDS.title);
    // The page's button, then the dialog's confirming press, same words.
    const confirms = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === DELETE_ACCOUNT_WORDS.confirm,
    );
    await act(async () => confirms.at(-1)!.props.onPress());
    expect(state.deleteAccount).toHaveBeenCalledTimes(1);
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  describe("an Apple account that hid its email (#5775, N-PhoneStates 4)", () => {
    beforeEach(() => {
      state.email = "k7q2x9mz@privaterelay.appleid.com";
    });

    it("says why, and leads with Sign in another way", () => {
      const words = draw();
      expect(words).toContain(SIGN_IN_WORDS.relayTitle);
      expect(words).toContain(
        SIGN_IN_WORDS.signedInAs("k7q2x9mz@privaterelay.appleid.com"),
      );
      expect(words).toContain(SIGN_IN_WORDS.relayCardTitle);
      expect(words).toContain(SIGN_IN_WORDS.relayCardLine);
      const order = [
        SIGN_IN_WORDS.signInAnotherWay,
        JOIN_WORDS.pasteLink,
        JOIN_WORDS.startChapter,
        ACCOUNT_PAGE_WORDS.deleteAccount,
      ].map((label) => press.find(label).length);
      expect(order).toEqual([1, 1, 1, 1]);
      // Sign in another way is the sign-out; no second one beside it.
      expect(press.find(SHELL_WORDS.signOut)).toHaveLength(0);
      expect(words).not.toContain(START_COUNCIL_ENTRY.action);
    });

    it("signs out from Sign in another way", async () => {
      draw();
      await press.press(SIGN_IN_WORDS.signInAnotherWay);
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });

    it("Start a chapter stays the founder's house", async () => {
      draw();
      await press.press(JOIN_WORDS.startChapter);
      expect(router.push).toHaveBeenCalledWith("/found");
    });

    it("shows an invite waiting for the account instead", () => {
      state.offers.data = [
        { token: "tok-north", chapter_name: "Northfield", invited_by: null },
      ];
      expect(draw()).not.toContain(SIGN_IN_WORDS.relayTitle);
    });
  });

  describe("the start funnel (#8874)", () => {
    const { __blur, __refocus } = ExpoRouter as unknown as {
      __blur: () => void;
      __refocus: () => void;
    };
    const funnelled = () => {
      const funnel = fakeStartFunnel();
      const page = () => (
        <FrappClientProvider client={funnel.client}>
          <FrappUi>
            <NoChapter />
          </FrappUi>
        </FrappClientProvider>
      );
      act(() => {
        tree = create(page());
      });
      return { ...funnel, rerender: () => act(() => tree!.update(page())) };
    };
    const reached = [
      "start-choose-way-in",
      { outcome: "reached", has_chapter: false },
    ];
    const refused = [
      "start-choose-way-in",
      { outcome: "failed", reason: "wrong_link", has_chapter: false },
    ];
    const went = (way: string) => [
      "start-choose-way-in",
      { outcome: "finished", way, has_chapter: false },
    ];
    const paste = async (link: string) => {
      // The screen's only field: its name takes the error's words too.
      const [box] = press.find(/./, "onChangeText");
      await act(async () => box!.props.onChangeText(link));
      await press.press(JOIN_WORDS.pasteOpen);
    };

    it("counts arriving once, however often it draws", () => {
      const funnel = funnelled();
      funnel.rerender();
      expect(funnel.events()).toEqual([reached]);
    });

    it("counts nothing until the chapters are read", () => {
      state.chapters.isPending = true;
      const funnel = funnelled();
      expect(funnel.events()).toEqual([]);
      state.chapters.isPending = false;
      funnel.rerender();
      expect(funnel.events()).toEqual([reached]);
    });

    it("counts coming back from the screen opened over it as arriving again", () => {
      const funnel = funnelled();
      act(() => __blur());
      act(() => __refocus());
      expect(funnel.events()).toEqual([reached, reached]);
    });

    it.each([
      [JOIN_WORDS.startChapter, "start-chapter"],
      [START_COUNCIL_ENTRY.action, "start-council"],
    ])("counts %s", async (label, way) => {
      const funnel = funnelled();
      await press.press(label);
      expect(funnel.events()).toEqual([reached, went(way)]);
    });

    it("counts an invite taken, never whose or where", async () => {
      state.offers.data = [
        {
          token: "tok-casey",
          chapter_name: "Kappa Tau Gamma",
          invited_by: "Casey",
        },
      ];
      const funnel = funnelled();
      await press.press(JOIN_WORDS.joinInvite);
      expect(funnel.events()).toEqual([reached, went("invite")]);
      expect(funnel.sent()).not.toMatch(/tok-casey|Kappa|Casey/);
    });

    it("counts a pasted link when it opens and when it is refused, not the box", async () => {
      const funnel = funnelled();
      await press.press(JOIN_WORDS.pasteLink);
      await paste("https://example.com/rusty");
      expect(funnel.events()).toEqual([reached, refused]);
      await paste("https://app.frapp.live/join?token=rusty123");
      expect(funnel.events()).toEqual([reached, refused, went("paste-link")]);
      expect(funnel.sent()).not.toContain("rusty");
    });

    it("says a member here for another chapter already has one", () => {
      state.chapters.data = [{ chapter: { name: "Kappa Tau Gamma" } }];
      const funnel = funnelled();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "reached", has_chapter: true }],
      ]);
      expect(funnel.sent()).not.toContain("Kappa");
    });

    it("counts a failed read of their chapters once, with the reason", () => {
      state.chapters = {
        data: undefined,
        isPending: false,
        isError: true,
        error: { statusCode: 503, message: "Casey's chapters" },
      };
      const funnel = funnelled();
      funnel.rerender();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "failed", reason: "server" }],
      ]);
    });

    it("sends nothing signed out, or from a Test Lab device", () => {
      state.status = "unauthenticated";
      expect(funnelled().events()).toEqual([]);
      act(() => tree?.unmount());
      state.status = "authenticated";
      state.testLab = true;
      expect(funnelled().events()).toEqual([]);
    });

    it("counts the ways in of an account that hid its email the same", async () => {
      state.email = "k7q2x9mz@privaterelay.appleid.com";
      const funnel = funnelled();
      await press.press(JOIN_WORDS.startChapter);
      await press.press(JOIN_WORDS.pasteLink);
      await paste("https://app.frapp.live/join?token=rusty123");
      expect(funnel.events()).toEqual([
        reached,
        went("start-chapter"),
        went("paste-link"),
      ]);
      expect(funnel.sent()).not.toMatch(/k7q2x9mz|rusty/);
    });
  });
});
