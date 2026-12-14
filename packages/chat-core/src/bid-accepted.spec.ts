import { describe, expect, it } from "vitest";
import { readBidAcceptedPayload } from "./bid-accepted";

/** The # Rush card for a yes to a bid (#6561). Made up. */
const PAYLOAD = {
  candidate_id: "cand-1",
  display_name: "Leo Park",
  class_id: "s27",
  class_name: "Spring 2027",
  class_yes: 3,
  class_size: 5,
  class_channel_id: "ch-1",
};

describe("readBidAcceptedPayload", () => {
  it("reads the card the API posts", () => {
    expect(
      readBidAcceptedPayload({
        kind: "bid_accepted",
        payload: PAYLOAD,
        is_deleted: false,
      }),
    ).toEqual(PAYLOAD);
  });

  it("reads nothing from another kind, a deleted card or one with no name", () => {
    expect(
      readBidAcceptedPayload({
        kind: "rush",
        payload: PAYLOAD,
        is_deleted: false,
      }),
    ).toBeNull();
    expect(
      readBidAcceptedPayload({
        kind: "bid_accepted",
        payload: PAYLOAD,
        is_deleted: true,
      }),
    ).toBeNull();
    expect(
      readBidAcceptedPayload({
        kind: "bid_accepted",
        payload: { ...PAYLOAD, display_name: "  " },
        is_deleted: false,
      }),
    ).toBeNull();
  });

  it("reads a missing count as none and a missing channel as null", () => {
    expect(
      readBidAcceptedPayload({
        kind: "bid_accepted",
        payload: { display_name: "Leo Park", class_yes: "x" },
        is_deleted: false,
      }),
    ).toEqual({
      candidate_id: null,
      display_name: "Leo Park",
      class_id: null,
      class_name: null,
      class_yes: 0,
      class_size: 0,
      class_channel_id: null,
    });
  });
});
