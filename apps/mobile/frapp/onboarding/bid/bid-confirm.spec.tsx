import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  preview: undefined as unknown,
  confirm: vi.fn(),
  disown: vi.fn(),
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
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    signInWithOAuthProvider: vi.fn(async () => undefined),
    sendEmailCode: vi.fn(async () => undefined),
    verifyEmailCode: vi.fn(async () => undefined),
  }),
}));

import { BID_WORDS, JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { BID_LOCAL_WORDS } from "./bid-local-words";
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
    expect(words).toContain(BID_LOCAL_WORDS.confirmLine("Dev P.", null));
    expect(words).toContain(BID_WORDS.confirmYes);
    expect(words).toContain(BID_WORDS.disown);
  });

  it("Yes, signed out: confirms by the token, then the ways in, with no redeem of its own", async () => {
    draw();
    await press.press(BID_WORDS.confirmYes);
    expect(state.confirm).toHaveBeenCalledWith("tok-paper");
    expect(screenText(tree!)).toContain(BID_LOCAL_WORDS.confirmedLine);
    expect(screenText(tree!)).toContain(JOIN_WORDS.apple);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("Yes, signed in: on to the join screen, where the seat waits among the invites", async () => {
    state.status = "authenticated";
    draw();
    await press.press(BID_WORDS.confirmYes);
    expect(router.replace).toHaveBeenCalledWith("/x/join");
  });

  it("That wasn't me: clears it and says the chair will see", async () => {
    draw();
    await press.press(BID_WORDS.disown);
    expect(state.disown).toHaveBeenCalledWith("tok-paper");
    expect(state.confirm).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(BID_LOCAL_WORDS.disowned("Northfield"));
  });

  it("a link with nothing left to confirm says so", () => {
    state.preview = read({
      chapter_name: "Northfield",
      recorded_by_name: null,
      expires_at: null,
      status: "closed",
    });
    const words = draw();
    expect(words).toContain(BID_LOCAL_WORDS.confirmClosed);
    expect(words).not.toContain(BID_WORDS.confirmYes);
  });
});
