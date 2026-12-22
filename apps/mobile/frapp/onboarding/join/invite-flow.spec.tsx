import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import * as ExpoLinking from "expo-linking";
import { StyleSheet } from "react-native";

type Read = {
  data: unknown;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
};
const read = (data: unknown, error: unknown = null): Read => ({
  data,
  isPending: data === undefined && error === null,
  isError: error !== null,
  isFetching: false,
  error,
  refetch: vi.fn(async () => undefined),
});

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  details: undefined as unknown,
  me: undefined as unknown,
  chapters: undefined as unknown,
  redeem: vi.fn(async () => ({ chapter_id: "ch-north" })),
  select: vi.fn(async () => undefined),
  openURL: vi.fn(async () => undefined),
  oauth: vi.fn(async () => undefined),
  record: vi.fn(),
  activeChapter: null as string | null,
  ownHouse: undefined as unknown,
  callbackError: null as string | null,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return { ...reactNativeStub, Linking: { openURL: state.openURL } };
});
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useInviteDetails: () => state.details,
    useCurrentUser: () => state.me,
    useListChapters: () => state.chapters,
    useInviteFunnel: () => state.record,
    useInviteCardViewed: () => undefined,
  };
});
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
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    callbackError: state.callbackError,
    signOut: vi.fn(async () => undefined),
    signInWithOAuthProvider: state.oauth,
    sendEmailCode: vi.fn(async () => undefined),
    verifyEmailCode: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/onboarding/invite-visit", () => ({
  inviteVisitId: () => "visit-1",
}));

import { JOIN_WORDS } from "@repo/validation";
import {
  keepInviteThroughSignOut,
  peekInviteTokenFromLink,
  peekRememberedInviteThen,
  peekRememberedInviteToken,
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { size } from "../../theme";
import { FrappUi } from "../../ui/provider";
import { InviteFlow } from "./invite-flow";

/** Made up: Northfield at State University, Marcus H. its Treasurer. */
const RECENT = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
const LONG_AGO = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
const MARCUS = {
  first_name: "Marcus",
  last_initial: "H",
  role_title: "Treasurer",
  avatar_url: null,
};
function house(joinedAt = RECENT) {
  return {
    classes: [
      { id: "class-fall", name: "Fall 2026" },
      { id: "class-spring", name: "Spring 2027" },
    ],
    members: [
      {
        id: "m-1",
        initials: "JR",
        avatar_url: null,
        pledge_class_id: "class-fall",
        joined_at: joinedAt,
      },
      {
        id: "m-2",
        initials: "OS",
        avatar_url: null,
        pledge_class_id: "class-spring",
        joined_at: joinedAt,
      },
      {
        id: "m-3",
        initials: "TW",
        avatar_url: null,
        pledge_class_id: "class-spring",
        joined_at: joinedAt,
      },
    ],
    invited_pending: 2,
  };
}
function card(overrides: Record<string, unknown> = {}) {
  return {
    chapter_id: "ch-north",
    chapter_name: "Northfield",
    university: "State University",
    mark_text: "N",
    member_count: 3,
    sent_at: "2026-11-28T12:00:00.000Z",
    state: "live",
    sharer: MARCUS,
    house: house(),
    ...overrides,
  };
}

/**
 * The invite on the phone (Cutover 4.2, #6560; `N-InviteStates`): each case
 * the board draws, the one tap that signs in and joins, and the hold while
 * the reads the screen depends on are still out.
 */
describe("the phone's join from an invite", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    resetRememberedInviteForTests();
    state.status = "unauthenticated";
    state.details = read(card());
    state.me = read(undefined);
    state.chapters = read(undefined);
    state.activeChapter = null;
    state.ownHouse = undefined;
    state.callbackError = null;
    vi.mocked(ExpoLinking.useURL).mockReturnValue(null);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <InviteFlow token="tok-north" />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const busy = () =>
    tree!.root.findAll((node) => node.props.accessibilityRole === "progressbar")
      .length > 0;

  it("draws the quiet outline, and nothing the visitor has, while the invite is read", () => {
    state.details = read(undefined);
    const words = draw();
    expect(busy()).toBe(true);
    expect(words).not.toContain(JOIN_WORDS.apple);
  });

  it("holds the panel's place while the invite is read, the main button at its size (#3436)", () => {
    state.details = read(undefined);
    draw();
    const [panel] = tree!.root.findAll(
      (node) => node.props.testID === "join-holding-panel",
    );
    expect(panel).toBeDefined();
    // Hidden from a screen reader: the heading's skeleton says it's loading.
    expect(panel!.props.importantForAccessibility).toBe("no-hide-descendants");
    const heights = panel!
      .findAll((node) => typeof node.type === "string")
      .map((node) => StyleSheet.flatten(node.props.style)?.height);
    expect(heights).toContain(size.controlLarge);
  });

  it("holds a signed-in visitor until their chapters are in, so a member never sees Join first", () => {
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    const words = draw();
    expect(busy()).toBe(true);
    expect(words).not.toContain(JOIN_WORDS.join("Northfield"));
  });

  it("live, signed out: Marcus saved you a seat, the count, and the ways in", () => {
    const words = draw();
    expect(words).toContain("Marcus saved you a seat.");
    expect(words).toContain("Northfield · State University");
    expect(words).toContain(JOIN_WORDS.homeLine(3, 5));
    expect(words).toContain(JOIN_WORDS.apple);
    expect(words).toContain(JOIN_WORDS.google);
    expect(words).toContain(JOIN_WORDS.email);
    expect(words).toContain(JOIN_WORDS.terms.lead.trim());
  });

  it("a way in remembers the invite marked to join, so the return joins", async () => {
    draw();
    await press.press(JOIN_WORDS.apple);
    expect(state.oauth).toHaveBeenCalledWith("apple");
    expect(peekRememberedInviteThen()).toBe("join");
  });

  it("offers the ways in again after a sign-in the app was closed on (#8794)", async () => {
    rememberInviteToken("tok-north", "join");
    draw();
    await press.press(JOIN_WORDS.google);
    expect(state.oauth).toHaveBeenCalledWith("google");
  });

  it("says why a sign-in that came back to the invite was refused", () => {
    rememberInviteToken("tok-north", "join");
    state.callbackError = "Google didn't sign you in.";
    draw();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Google didn't sign you in.",
        tone: "error",
      }),
    );
  });

  it("joins with a sign-in that follows an invite that couldn't be read", async () => {
    rememberInviteToken("tok-north", "join");
    state.details = read(undefined, new TypeError("Failed to fetch"));
    draw();
    const redraw = () =>
      act(async () =>
        tree!.update(
          <FrappUi>
            <InviteFlow token="tok-north" />
          </FrappUi>,
        ),
      );
    state.details = read(card());
    await redraw();
    await press.press(JOIN_WORDS.google);
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    state.chapters = read([]);
    await redraw();
    expect(state.redeem).toHaveBeenCalledTimes(1);
  });

  it("signed in: Join lights your room, then goes on to Your room after the beat", async () => {
    vi.useFakeTimers();
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    state.chapters = read([]);
    draw();
    await press.press(JOIN_WORDS.join("Northfield"));
    expect(state.redeem).toHaveBeenCalled();
    expect(state.select).toHaveBeenCalledWith("ch-north");
    expect(screenText(tree!)).toContain(JOIN_WORDS.homeCount(4, 5));
    expect(router.replace).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(router.replace).toHaveBeenCalledWith("/welcome");
  });

  it("counts you in when your membership is read before the join is done", async () => {
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    state.chapters = read([]);
    state.select.mockImplementationOnce(async () => {
      state.chapters = read([{ chapter_id: "ch-north", member_id: "m-new" }]);
      state.activeChapter = "ch-north";
    });
    draw();
    await press.press(JOIN_WORDS.join("Northfield"));
    expect(screenText(tree!)).toContain(JOIN_WORDS.homeCount(4, 5));
  });

  it("signed in: a join that fails says so in an error toast, whose Try again joins", async () => {
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    state.chapters = read([]);
    state.redeem.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    draw();
    await press.press(JOIN_WORDS.join("Northfield"));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    expect(state.select).not.toHaveBeenCalled();
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(state.select).toHaveBeenCalledWith("ch-north");
  });

  it("already a member: your room is here, Open Northfield, never a sign-in", async () => {
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    state.chapters = read([{ chapter_id: "ch-north", member_id: "m-1" }]);
    const words = draw();
    expect(words).toContain("Your room is here, Jordan.");
    expect(words).not.toContain(JOIN_WORDS.apple);
    await press.press(JOIN_WORDS.open("Northfield"));
    expect(state.select).toHaveBeenCalledWith("ch-north");
    expect(router.replace).toHaveBeenCalledWith("/chat");
  });

  it("a link nobody shared: the chapter's mark speaks", () => {
    state.details = read(card({ sharer: null }));
    const words = draw();
    expect(words).toContain(JOIN_WORDS.noSharerTitle);
    expect(words).toContain(JOIN_WORDS.chapterLine("Northfield", 3));
  });

  it("joining months later: the newest class's line", () => {
    state.details = read(card({ house: house(LONG_AGO) }));
    expect(draw()).toContain(JOIN_WORDS.classLine("Spring 2027", 2, 4));
  });

  it("expired: the house grey, no counts, and Text Marcus opens Messages with the ask typed", async () => {
    state.details = read(card({ state: "expired", house: null }));
    const words = draw();
    expect(words).toContain(JOIN_WORDS.expiredTitle);
    expect(words).not.toContain(" are home");
    await press.press("Text Marcus");
    expect(state.openURL).toHaveBeenCalledWith(
      `sms:?&body=${encodeURIComponent(JOIN_WORDS.askText("Northfield"))}`,
    );
  });

  it("a link that isn't an invite says so and takes another", () => {
    state.details = read(undefined, { statusCode: 404 });
    const words = draw();
    expect(words).toContain(JOIN_WORDS.unknownTitle);
    expect(words).toContain(JOIN_WORDS.pasteLabel);
  });
  it("a member on a dead link still sees their own house lit, with its counts", () => {
    state.status = "authenticated";
    state.me = read({ id: "u-jordan", display_name: "Jordan Reyes" });
    state.chapters = read([{ chapter_id: "ch-north", member_id: "m-1" }]);
    state.activeChapter = "ch-north";
    state.ownHouse = {
      viewer_member_id: "m-1",
      classes: [{ id: "class-fall", name: "Fall 2026" }],
      members: ["m-1", "m-2", "m-3"].map((id, index) => ({
        id,
        user_id: `u-${index}`,
        display_name: `Member ${index}`,
        avatar_url: null,
        pledge_class_id: "class-fall",
        joined_at: RECENT,
      })),
      invited_pending: 1,
    };
    state.details = read(card({ state: "expired", house: null }));
    const words = draw();
    expect(words).toContain(JOIN_WORDS.homeCount(3, 4));
    expect(words).toContain(JOIN_WORDS.open("Northfield"));
  });

  it("marks the link that opened the app handled, so it never brings the invite back", () => {
    const link = "frapp://join?token=tok-north";
    vi.mocked(ExpoLinking.useURL).mockReturnValue(link);
    draw();
    expect(peekInviteTokenFromLink(link)).toBeNull();
  });

  it("leaves another invite's launch link alone", () => {
    const link = "frapp://join?token=tok-other";
    vi.mocked(ExpoLinking.useURL).mockReturnValue(link);
    draw();
    expect(peekInviteTokenFromLink(link)).toBe("tok-other");
  });

  it("closing the card forgets the invite, so it never reopens", () => {
    rememberInviteToken("tok-north");
    draw();
    act(() => tree!.unmount());
    tree = undefined;
    expect(peekRememberedInviteToken()).toBeNull();
  });

  it("closing it while a sign-in from here is out keeps the invite, marked", async () => {
    draw();
    await press.press(JOIN_WORDS.apple);
    act(() => tree!.unmount());
    tree = undefined;
    expect(peekRememberedInviteToken()).toBe("tok-north");
    expect(peekRememberedInviteThen()).toBe("join");
  });

  it("closing it for Sign in another way keeps the invite (#5775)", () => {
    draw();
    keepInviteThroughSignOut("tok-north");
    act(() => tree!.unmount());
    tree = undefined;
    expect(peekRememberedInviteToken()).toBe("tok-north");
  });
});
