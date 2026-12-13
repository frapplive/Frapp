import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  preview: undefined as unknown,
  confirm: vi.fn(),
  disown: vi.fn(),
  signOut: vi.fn(async () => undefined),
  invites: {
    data: [] as { chapter_id: string }[],
    isPending: false,
    isError: false,
  },
  invitesFor: [] as (string | null)[],
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useRushBidConfirmationPreview: () => state.preview,
    useConfirmRushBidByToken: () => ({
      mutateAsync: state.confirm,
      isPending: false,
    }),
    useDisownBidConfirmation: () => ({
      mutateAsync: state.disown,
      isPending: false,
    }),
    usePendingInvites: (userId: string | null) => {
      state.invitesFor.push(userId);
      return userId
        ? state.invites
        : { data: undefined, isPending: true, isError: false };
    },
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    userId: state.status === "authenticated" ? "u-leo" : null,
    signOut: state.signOut,
    signInWithOAuthProvider: vi.fn(async () => undefined),
    sendEmailCode: vi.fn(async () => undefined),
    verifyEmailCode: vi.fn(async () => undefined),
  }),
}));

import { BID_WORDS, JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { BidConfirm } from "./bid-confirm";

const read = (data: unknown) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(async () => undefined),
});

/**
 * The paper bid's confirm on the phone (Cutover 4.3, #6561;
 * `N-BidStates`): "Is this you saying yes?", then the seat waits for the
 * sign-in and the join screen's invites; or "That wasn't me". Made up.
 */
describe("the phone's paper bid confirm", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "unauthenticated";
    state.invites = { data: [], isPending: false, isError: false };
    state.invitesFor = [];
    state.preview = read({
      chapter_name: "Northfield",
      recorded_by_name: "Dev P.",
      expires_at: null,
      status: "waiting",
    });
    state.confirm.mockResolvedValue({
      chapter_name: "Northfield",
      recorded_by_name: "Dev P.",
      expires_at: null,
      status: "confirmed",
      invite_sent: true,
      chapter_id: "ch-north",
      masked_email: "l•••@state.edu",
    });
    state.disown.mockResolvedValue({
      status: "disowned",
      chapter_name: "Northfield",
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <BidConfirm token="tok-paper" />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };

  it("asks whether it was you, with who marked it", () => {
    const words = draw();
    expect(words).toContain(BID_WORDS.confirmTitle);
    expect(words).toContain(BID_WORDS.markedBy("Dev P.", null));
    expect(words).toContain(BID_WORDS.confirmYes);
    expect(words).toContain(BID_WORDS.disown);
  });

  // N-BidStates, "Paper bid, confirm it": the house with the class's floor,
  // the class's count, and when it was marked.
  it("draws the class's floor, its count and when it was marked", () => {
    state.preview = read({
      chapter_name: "Northfield",
      recorded_by_name: "Dev Patel",
      recorded_at: "2027-02-10T21:14:00",
      expires_at: null,
      status: "waiting",
      class: { id: "s27", name: "Spring 2027" },
      class_yes: 3,
      class_size: 5,
      house: {
        classes: [{ id: "f26", name: "Fall 2026" }],
        members: [
          {
            id: "m1",
            initials: "MH",
            avatar_url: null,
            pledge_class_id: "f26",
            joined_at: "2026-09-01T00:00:00Z",
          },
        ],
        invited_pending: 0,
      },
    });
    const words = draw();
    expect(words).toContain(
      BID_WORDS.markedBy("Dev Patel", "2027-02-10T21:14:00"),
    );
    expect(words).toContain(BID_WORDS.classYes(3, 5, "Spring 2027"));
    expect(words).toContain("Spring 2027");
    expect(tree!.root.findAllByProps({ testID: "house-lit" }).length).toBe(1);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.testID === "room-waiting" && typeof node.type === "string",
      ),
    ).toHaveLength(1);
  });

  it("Yes, signed out: confirms by the token, then the ways in, with no redeem of its own", async () => {
    draw();
    await press.press(BID_WORDS.confirmYes);
    expect(state.confirm).toHaveBeenCalledWith("tok-paper");
    expect(screenText(tree!)).toContain(BID_WORDS.confirmedTitle);
    expect(screenText(tree!)).toContain(BID_WORDS.confirmedLine);
    expect(screenText(tree!)).toContain(JOIN_WORDS.apple);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("Yes, signed in: on to the join screen, where the seat waits among the invites", async () => {
    state.status = "authenticated";
    state.invites.data = [{ chapter_id: "ch-north" }];
    draw();
    await press.press(BID_WORDS.confirmYes);
    expect(state.invitesFor).toContain("u-leo");
    expect(router.replace).toHaveBeenCalledWith("/x/join");
  });

  it("Yes, signed in with no seat in the chapter: Wrong account, and sign in with the rush email", async () => {
    state.status = "authenticated";
    state.invites.data = [{ chapter_id: "ch-other" }];
    draw();
    await press.press(BID_WORDS.confirmYes);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(BID_WORDS.wrongAccountTitle);
    expect(screenText(tree!)).toContain(
      BID_WORDS.wrongAccountLine("l•••@state.edu"),
    );
    await press.press(BID_WORDS.signInRush);
    expect(state.signOut).toHaveBeenCalled();
  });

  it("That wasn't me: clears it and says the chair will see", async () => {
    draw();
    await press.press(BID_WORDS.disown);
    expect(state.disown).toHaveBeenCalledWith("tok-paper");
    expect(state.confirm).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(BID_WORDS.disownedTitle);
    expect(screenText(tree!)).toContain(BID_WORDS.disownedLine("Northfield"));
  });

  it("a link with nothing left to confirm says so", () => {
    state.preview = read({
      chapter_name: "Northfield",
      recorded_by_name: null,
      expires_at: null,
      status: "closed",
    });
    const words = draw();
    expect(words).toContain(BID_WORDS.confirmClosed);
    expect(words).not.toContain(BID_WORDS.confirmYes);
  });
});
