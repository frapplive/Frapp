import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { BID_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { BID_LOCAL_WORDS } from "../onboarding/bid/bid-local-words";
import { channelPath } from "../shell/places";
import { FrappUi } from "../ui/provider";
import { BidAcceptedCard, readBidAcceptedPayload } from "./bid-accepted-card";

const MESSAGE = {
  kind: "bid_accepted" as const,
  is_deleted: false,
  payload: {
    candidate_id: "cand-leo",
    display_name: "Leo Park",
    class_id: "class-spring",
    class_name: "Spring 2027",
    class_yes: 3,
    class_size: 5,
    class_channel_id: "c-spring",
  },
};

/**
 * The # Rush card on the phone (Cutover 4.3, #6561; `N-BidStates`): the
 * class's floor with the yeses lit, who said yes, the count, and Say
 * welcome into the class's channel. Made-up people.
 */
describe("the # Rush card for a yes to a bid", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = (payload = readBidAcceptedPayload(MESSAGE)!) => {
    act(() => {
      tree = create(
        <FrappUi>
          <BidAcceptedCard payload={payload} />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const rooms = (id: string) =>
    tree!.root.findAll(
      (node) => node.props.testID === id && typeof node.type === "string",
    ).length;

  it("reads only a whole bid_accepted payload", () => {
    expect(readBidAcceptedPayload({ ...MESSAGE, kind: "text" })).toBeNull();
    expect(
      readBidAcceptedPayload({ ...MESSAGE, payload: { class_yes: 1 } }),
    ).toBeNull();
    expect(readBidAcceptedPayload({ ...MESSAGE, is_deleted: true })).toBeNull();
  });

  it("draws the floor, Leo Park said yes, and Spring 2027 · 3 of 5", () => {
    const words = draw();
    expect(words).toContain(BID_LOCAL_WORDS.saidYes("Leo Park"));
    expect(words).toContain(BID_LOCAL_WORDS.classCount("Spring 2027", 3, 5));
    expect(rooms("bid-card-room-lit")).toBe(3);
    expect(rooms("bid-card-room-out")).toBe(2);
  });

  it("Say welcome opens the class's channel", async () => {
    draw();
    await press.press(
      BID_LOCAL_WORDS.rushCardLabel(
        BID_WORDS.rushCard("Leo Park", "Spring 2027", 3, 5),
      ),
    );
    expect(router.push).toHaveBeenCalledWith(channelPath("c-spring"));
  });

  it("with no class channel, no Say welcome", () => {
    const words = draw({
      ...readBidAcceptedPayload(MESSAGE)!,
      class_channel_id: null,
    });
    expect(words).not.toContain(BID_WORDS.sayWelcome);
  });
});
