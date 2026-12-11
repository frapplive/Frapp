import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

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
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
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
    useRedeemInvite: () => ({ mutateAsync: state.redeem }),
    useInviteFunnel: () => state.record,
    useInviteCardViewed: () => undefined,
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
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
  peekRememberedInviteThen,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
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
    expect(words).toContain(JOIN_WORDS.termsPlaceholder);
  });

  it("a way in remembers the invite marked to join, so the return joins", async () => {
    draw();
    await press.press(JOIN_WORDS.apple);
    expect(state.oauth).toHaveBeenCalledWith("apple");
    expect(peekRememberedInviteThen()).toBe("join");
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
    expect(router.replace).toHaveBeenCalledWith("/x/welcome");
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
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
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
});
