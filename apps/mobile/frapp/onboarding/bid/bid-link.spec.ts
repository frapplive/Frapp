import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/onboarding/chapter-wizard/invite-link", () => ({
  webAppOrigin: () => "https://app.frapp.live",
}));

import { systemLinkPath } from "@/lib/links/system-link";
import { isJoinFlowPath } from "../join/join-paths";
import { bidPathForLink } from "./bid-link";

const ORIGIN = ["https://app.frapp.live"];

/** The bid's link on the phone (Cutover 4.3, #6561). Made up. */
describe("a bid's link on the phone", () => {
  it("opens the bid screen from the web address, the token from its fragment", () => {
    expect(bidPathForLink("https://app.frapp.live/bid#tok-1", ORIGIN)).toBe(
      "/bid?token=tok-1",
    );
    expect(bidPathForLink("/bid#tok-1", ORIGIN)).toBe("/bid?token=tok-1");
    expect(bidPathForLink("frapp://bid#tok-1", ORIGIN)).toBe(
      "/bid?token=tok-1",
    );
  });

  it("with no token, the account's own bids (the projector's link)", () => {
    expect(bidPathForLink("https://app.frapp.live/bid", ORIGIN)).toBe("/bid");
  });

  it("opens the paper bid's confirm", () => {
    expect(
      bidPathForLink("https://app.frapp.live/recruitment/confirm#p-1", ORIGIN),
    ).toBe("/bid-confirm?token=p-1");
    expect(bidPathForLink("/recruitment/confirm", ORIGIN)).toBeNull();
  });

  it("leaves another site's /bid, and every other path, as it came", () => {
    expect(bidPathForLink("https://example.com/bid#tok", ORIGIN)).toBeNull();
    expect(bidPathForLink("/join?token=abc", ORIGIN)).toBeNull();
    expect(bidPathForLink("/bidding", ORIGIN)).toBeNull();
  });

  it("is what the system's link becomes", () => {
    expect(systemLinkPath("https://app.frapp.live/bid#tok-1", ORIGIN)).toBe(
      "/bid?token=tok-1",
    );
  });

  it("counts as joining, so the gates let it be", () => {
    expect(isJoinFlowPath("/bid")).toBe(true);
    expect(isJoinFlowPath("/bid-confirm")).toBe(true);
  });
});
