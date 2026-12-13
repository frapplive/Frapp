import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  BidAcceptedCard,
  readBidAcceptedPayload,
  sayWelcomeHref,
} from "./bid-accepted-card";

/**
 * The # Rush card for a yes to a bid (Cutover 4.3, #6561; `N-BidStates`):
 * the class's floor with the new room lit, who said yes, the count, and
 * Say welcome into the class's channel.
 */
afterEach(cleanup);

const PAYLOAD = {
  candidate_id: "cand-1",
  display_name: "Leo Park",
  class_id: "s27",
  class_name: "Spring 2027",
  class_yes: 3,
  class_size: 5,
  class_channel_id: "chan-s27",
};

const card = (payload: unknown, extra: Partial<ChatMessage> = {}) =>
  ({
    kind: "bid_accepted",
    payload,
    is_deleted: false,
    ...extra,
  }) as ChatMessage;

describe("the # Rush card", () => {
  it("reads the payload, and nothing else", () => {
    expect(readBidAcceptedPayload(card(PAYLOAD))).toEqual(PAYLOAD);
    expect(readBidAcceptedPayload(card({ display_name: "Leo" }))).toBeNull();
    expect(
      readBidAcceptedPayload(card(PAYLOAD, { is_deleted: true })),
    ).toBeNull();
    expect(
      readBidAcceptedPayload(
        card(PAYLOAD, { kind: "text" } as Partial<ChatMessage>),
      ),
    ).toBeNull();
  });

  it("lights the yeses, rings the newest, and dashes the bids still out", () => {
    const { container } = render(<BidAcceptedCard payload={PAYLOAD} />);
    const rooms = Array.from(container.querySelectorAll("[data-bid-room]")).map(
      (room) => room.getAttribute("data-bid-room"),
    );
    expect(rooms).toEqual(["lit", "lit", "newest", "out", "out"]);
    expect(screen.getByText("Leo Park said yes")).toBeInTheDocument();
    expect(screen.getByText("Spring 2027 · 3 of 5")).toBeInTheDocument();
  });

  it("says welcome in the class's channel, or in Chat without one", () => {
    render(<BidAcceptedCard payload={PAYLOAD} />);
    expect(screen.getByRole("link", { name: "Say welcome" })).toHaveAttribute(
      "href",
      "/chat?channel=chan-s27",
    );
    expect(sayWelcomeHref({ ...PAYLOAD, class_channel_id: null })).toBe(
      "/chat",
    );
  });
});
