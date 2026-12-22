import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGlobalSearchParams, useRouter } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  preview: undefined as unknown,
  mine: undefined as unknown,
  me: {
    id: "u-leo",
    display_name: null as string | null,
    email: "leo@state.edu",
    avatar_url: null,
  },
  accept: vi.fn(),
  decline: vi.fn(),
  declinePending: false,
  select: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
  oauth: vi.fn(async () => undefined),
  acceptedHouse: null as unknown,
  channels: [] as { id: string; name: string }[],
  frontDoorPending: true as boolean | undefined,
  markSeen: vi.fn(),
  updateUser: vi.fn(async () => undefined),
  updateOnboarding: vi.fn(async () => undefined),
  primer: {
    showPrimer: false,
    ready: true,
    action: "ask" as "ask" | "settings",
    isRequesting: false,
    turnOn: vi.fn(async () => "granted" as const),
    notNow: vi.fn(async () => true),
  },
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useBidPreview: () => state.preview,
    useMyBids: () => state.mine,
    useAcceptedBidHouse: () => state.acceptedHouse,
    useAcceptBid: () => ({ mutateAsync: state.accept }),
    useDeclineBid: () => ({
      mutateAsync: state.decline,
      isPending: state.declinePending,
    }),
    useCurrentUser: () => ({ data: state.me, isError: false }),
    useChannels: () => ({ data: state.channels }),
    useFrontDoorPending: () => state.frontDoorPending,
    useMarkFrontDoorSeen: () => ({ mutate: state.markSeen }),
    useUpdateUser: () => ({ mutateAsync: state.updateUser }),
    // Nicknames read as off: Your room offers none here (#8231).
    useOwnNickname: () => ({ data: undefined }),
    useSetOwnNickname: () => ({ mutateAsync: vi.fn() }),
    useUpdateOnboarding: () => ({ mutateAsync: state.updateOnboarding }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useHouse: () => ({ data: undefined }),
    useActiveChapterId: () => "ch-north",
    useConfirmAvatar: () => ({ mutateAsync: vi.fn() }),
    useRemoveAvatar: () => ({ mutate: vi.fn() }),
    useRequestAvatarUploadUrl: () => ({ mutateAsync: vi.fn() }),
  };
});
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    userId: state.status === "authenticated" ? "u-leo" : null,
    signOut: state.signOut,
    signInWithOAuthProvider: state.oauth,
    sendEmailCode: vi.fn(async () => undefined),
    verifyEmailCode: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));
vi.mock("@/lib/more/profile-photo", () => ({
  pickAndSetProfilePhoto: vi.fn(),
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushPrimer: () => state.primer,
}));

import {
  BID_WORDS,
  JOIN_WORDS,
  REAL_NAME_COPY,
  RUSH_BID_DECLINE_NOTE_MAX,
} from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { landingThenPath } from "../../shell/land-in-app";
import { channelPath } from "../../shell/places";
import { motion, timing } from "../../theme";
import { FrappUi } from "../../ui/provider";
import { BidScreen } from "./bid-flow";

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

/** Made up: Northfield's Spring 2027 class, Dev P. its Recruitment chair, Leo the prospect. */
const EXPIRES = "2027-02-15T17:00:00.000Z";
function bid(overrides: Record<string, unknown> = {}) {
  return {
    status: "open",
    chapter: { id: "ch-north", name: "Northfield", accent_color: null },
    first_name: "Leo",
    class: { id: "class-spring", name: "Spring 2027" },
    class_yes: 2,
    class_out: 2,
    house: {
      classes: [{ id: "class-fall", name: "Fall 2026" }],
      members: [
        {
          id: "m-1",
          initials: "AV",
          avatar_url: null,
          pledge_class_id: "class-spring",
          joined_at: "2027-02-01T12:00:00.000Z",
        },
        {
          id: "m-2",
          initials: "KS",
          avatar_url: null,
          pledge_class_id: "class-fall",
          joined_at: "2026-09-01T12:00:00.000Z",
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
    expires_at: EXPIRES,
    ...overrides,
  };
}
const JOINED = {
  status: "joined",
  chapter_id: "ch-north",
  member_id: "m-leo",
  class: { id: "class-spring", name: "Spring 2027" },
  class_yes: 3,
  class_size: 5,
  prefill: { first_name: "Leo", last_name: "Park" },
};

/**
 * A yes to a bid on the phone (Cutover 4.3, #6561; `M-Bid`,
 * `N-BidStates`): every case the board draws, the hold that accepts, the
 * sheet that says no, and the welcome that ends in the class's channel.
 */
describe("the phone's bid screen", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "unauthenticated";
    state.preview = read(bid());
    state.mine = read(undefined);
    state.me.display_name = null;
    state.channels = [];
    state.frontDoorPending = true;
    state.declinePending = false;
    state.acceptedHouse = null;
    state.accept.mockResolvedValue(JOINED);
    state.decline.mockResolvedValue({ status: "declined" });
    vi.mocked(useGlobalSearchParams).mockReturnValue({ token: "tok-leo" });
    vi.mocked(useReducedMotion).mockReturnValue(false);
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
          <BidScreen />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const text = () => screenText(tree!);
  const hold = () =>
    tree!.root.find((node) => node.props.testID === "hold-to-accept");

  it("open, signed out: your room is ready, who extended it, and sign in with the rush email", () => {
    const words = draw();
    expect(words).toContain(BID_WORDS.readyTitle("Leo"));
    expect(words).toContain(
      BID_WORDS.extendedLine("Dev P.", "Recruitment chair", EXPIRES),
    );
    expect(words).toContain(BID_WORDS.signInWith("l•••@state.edu"));
    expect(words).toContain(JOIN_WORDS.apple);
    expect(words).toContain(JOIN_WORDS.email);
    expect(words).not.toContain(BID_WORDS.holdToAccept);
    // The house with your window kept, its lights coming on.
    expect(
      tree!.root.findAll((node) => node.props.testID === "house-lit"),
    ).toHaveLength(1);
  });

  it("open, signed in: you have a bid, the class and its day, the one-yes rule, the hold and Say no", () => {
    state.status = "authenticated";
    const words = draw();
    expect(words).toContain(BID_WORDS.haveBid("Leo"));
    expect(words).toContain(BID_WORDS.classLine("Spring 2027", EXPIRES));
    expect(words).toContain(BID_WORDS.oneYes);
    expect(words).toContain(BID_WORDS.holdToAccept);
    expect(words).toContain(BID_WORDS.sayNo);
    expect(words).not.toContain(JOIN_WORDS.apple);
  });

  it("letting go of the hold early empties it and sends nothing", () => {
    vi.useFakeTimers();
    state.status = "authenticated";
    draw();
    act(() => hold().props.onPressIn());
    act(() => {
      vi.advanceTimersByTime(timing.holdToAccept - 200);
    });
    act(() => hold().props.onPressOut());
    act(() => {
      vi.advanceTimersByTime(timing.holdToAccept);
    });
    expect(state.accept).not.toHaveBeenCalled();
  });

  it("held for the whole 1.3 seconds, it accepts once, by the link's token", async () => {
    vi.useFakeTimers();
    state.status = "authenticated";
    let land: (value: unknown) => void = () => undefined;
    state.accept.mockReturnValue(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    draw();
    act(() => hold().props.onPressIn());
    await act(async () => {
      vi.advanceTimersByTime(timing.holdToAccept);
    });
    // A second yes while the first is on its way sends nothing more.
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(state.accept).toHaveBeenCalledTimes(1);
    expect(state.accept).toHaveBeenCalledWith({
      token: "tok-leo",
      accept_terms: true,
    });
    await act(async () => land(JOINED));
    expect(state.select).toHaveBeenCalledWith("ch-north");
  });

  it("a screen reader or a keyboard accepts through the hold's action", async () => {
    state.status = "authenticated";
    draw();
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(state.accept).toHaveBeenCalledTimes(1);
  });

  it("says in an error toast that the yes didn't go, with no Try again: a yes is a hold", async () => {
    state.status = "authenticated";
    state.accept.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    draw();
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    expect(said.toast.mock.calls[0]![0].retry).toBeUndefined();
    expect(hold()).toBeTruthy();
  });

  it("Reduce Motion: a plain button in the hold's place", async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    state.status = "authenticated";
    draw();
    expect(
      tree!.root.findAll((node) => node.props.testID === "hold-to-accept"),
    ).toHaveLength(0);
    await press.press(BID_WORDS.holdToAccept);
    expect(state.accept).toHaveBeenCalledTimes(1);
  });

  it("the first yes agrees to the Terms shown under the hold, so it walks in at once", async () => {
    state.status = "authenticated";
    const words = draw();
    expect(words).toContain(JOIN_WORDS.terms.lead);
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(state.accept).toHaveBeenCalledTimes(1);
    expect(state.accept).toHaveBeenCalledWith({
      token: "tok-leo",
      accept_terms: true,
    });
    expect(text()).toContain(BID_WORDS.welcomeHome("Leo"));
  });

  it("accepted on an earlier visit: the member's own house, no count, the Terms under the yes", () => {
    state.status = "authenticated";
    state.preview = read(
      bid({ status: "accepted", house: null, class_yes: 0, class_out: 0 }),
    );
    state.acceptedHouse = { home: 9, total: 9, yours: "home" };
    const words = draw();
    expect(words).toContain(BID_WORDS.saidYesTo("Northfield"));
    expect(words).toContain(JOIN_WORDS.terms.lead);
    expect(words).not.toMatch(/have said yes/);
    expect(
      tree!.root.findAll((node) => node.props.testID === "house-lit"),
    ).toHaveLength(1);
  });

  it("joined: welcome home, the class's yeses, then Your room from the rush sign-up, the door, and the class's channel", async () => {
    vi.useFakeTimers();
    state.status = "authenticated";
    state.channels = [
      { id: "c-general", name: "general" },
      { id: "c-spring", name: "spring-2027" },
    ];
    draw();
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(text()).toContain(BID_WORDS.welcomeHome("Leo"));
    expect(text()).toContain(BID_WORDS.classYes(3, 5, "Spring 2027"));
    expect(
      tree!.root.findAll((node) => node.props.testID === "house-arriving"),
    ).toHaveLength(1);

    await press.press(JOIN_WORDS.continue);
    expect(text()).toContain(JOIN_WORDS.roomTitle);
    const box = (label: string) =>
      tree!.root.find(
        (node) =>
          node.props.accessibilityLabel === label &&
          typeof node.props.onChangeText === "function",
      ).props.value;
    expect(box(REAL_NAME_COPY.firstLabel)).toBe("Leo");
    expect(box(REAL_NAME_COPY.lastLabel)).toBe("Park");

    await press.press(JOIN_WORDS.continue);
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Leo",
      last_name: "Park",
    });
    // Notifications are on already: the step passes by itself.
    await act(async () => undefined);
    await press.press(JOIN_WORDS.goInside);
    act(() => {
      vi.advanceTimersByTime(
        timing.frontDoorBeat +
          motion.context.duration +
          motion.signature.duration,
      );
    });
    expect(state.markSeen).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(
      landingThenPath(channelPath("c-spring")),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("joined with no class channel: the chapter's chat", async () => {
    vi.useFakeTimers();
    state.status = "authenticated";
    state.frontDoorPending = false;
    state.me.display_name = "Leo Park";
    draw();
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    await press.press(JOIN_WORDS.continue);
    await press.press(JOIN_WORDS.continue);
    await act(async () => undefined);
    expect(router.replace).toHaveBeenCalledWith("/chat");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("wrong account: says whose bid it is, and signs out for the rush email", async () => {
    state.status = "authenticated";
    state.accept.mockResolvedValue({
      status: "wrong_account",
      masked_email: "l•••@state.edu",
    });
    draw();
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(text()).toContain(BID_WORDS.wrongAccountTitle);
    expect(text()).toContain(BID_WORDS.wrongAccountLine("l•••@state.edu"));
    await press.press(BID_WORDS.signInRush);
    expect(state.signOut).toHaveBeenCalled();
  });

  it("saying no: a sheet over the house, with an optional note to the chair", async () => {
    state.status = "authenticated";
    draw();
    await press.press(BID_WORDS.sayNo);
    expect(text()).toContain(BID_WORDS.sayNoTitle("Northfield"));
    expect(text()).toContain(BID_WORDS.sayNoLine("Dev P."));
    expect(text()).toContain(BID_WORDS.keepOpen);
    // The house stays behind the sheet.
    expect(
      tree!.root.findAll((node) => node.props.testID === "house-lit"),
    ).toHaveLength(1);
    const note = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === BID_WORDS.noteLabel("Dev P.") &&
        typeof node.props.onChangeText === "function",
    );
    expect(note.props.maxLength).toBe(RUSH_BID_DECLINE_NOTE_MAX);
    act(() => note.props.onChangeText("  Going with my roommate's.  "));
    // The sheet's Say no is the last one drawn.
    const sayNos = press.find(BID_WORDS.sayNo);
    await act(async () => sayNos[sayNos.length - 1]!.props.onPress());
    expect(state.decline).toHaveBeenCalledWith({
      token: "tok-leo",
      note: "Going with my roommate's.",
    });
    expect(text()).toContain(BID_WORDS.saidNo("Northfield"));
  });

  it("Keep it open closes the sheet and says nothing", async () => {
    state.status = "authenticated";
    draw();
    await press.press(BID_WORDS.sayNo);
    await press.press(BID_WORDS.keepOpen);
    expect(text()).not.toContain(BID_WORDS.sayNoTitle("Northfield"));
    expect(state.decline).not.toHaveBeenCalled();
  });

  it("expired: the house greyed, the day it closed, and one ask that shows no contact details", async () => {
    state.preview = read(bid({ status: "expired", house: null }));
    const words = draw();
    expect(
      tree!.root.findAll((node) => node.props.testID === "house-greyed"),
    ).toHaveLength(1);
    expect(words).toContain(BID_WORDS.closedOn(EXPIRES));
    expect(words).toContain(BID_WORDS.closedLine("Dev P."));
    expect(words).not.toContain(BID_WORDS.holdToAccept);
    await press.press(BID_WORDS.askReopen("Dev P."));
    expect(text()).toContain(BID_WORDS.askReopenHint("Dev P."));
    expect(text()).not.toMatch(/@|\d{3}-\d{4}/);
  });

  it("/bid with no token, signed in: the account's open bid, answered by its id", async () => {
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    state.status = "authenticated";
    state.mine = read([{ ...bid(), bid_id: "bid-1" }]);
    draw();
    expect(text()).toContain(BID_WORDS.haveBid("Leo"));
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(state.accept).toHaveBeenCalledWith({
      bid_id: "bid-1",
      accept_terms: true,
    });
  });

  it("/bid with no token: the welcome stays when the yes drops the bid from the list", async () => {
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    state.status = "authenticated";
    state.mine = read([{ ...bid(), bid_id: "bid-1" }]);
    state.accept.mockImplementation(async () => {
      // Accepted: `/v1/bids/mine` lists open bids only.
      state.mine = read([]);
      return JOINED;
    });
    draw();
    await act(async () =>
      hold().props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(text()).toContain(BID_WORDS.welcomeHome("Leo"));
    expect(text()).not.toContain(BID_WORDS.noneTitle);
  });

  it("/bid with no token and nothing waiting says so", () => {
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    state.status = "authenticated";
    state.mine = read([]);
    expect(draw()).toContain(BID_WORDS.noneTitle);
  });

  it("a link that opens no bid", () => {
    state.preview = read(undefined, { status: 404 });
    expect(draw()).toContain(BID_WORDS.goneTitle);
  });
});
