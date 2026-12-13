import { describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useNewFrappPreview: vi.fn() }));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: vi.fn() }));
vi.mock("@/lib/onboarding/chapter-wizard/invite-link", () => ({
  webAppOrigin: () => "https://app.frapp.live",
}));

import { redirectSystemPath } from "@/app/+native-intent";
import { isJoinFlowPath } from "../join/join-paths";
import { todayPathFor } from "../join/join-layout";
import { bidPathForLink, webBidUrl } from "./bid-link";

const ORIGIN = ["https://app.frapp.live"];

/** The bid's link on the phone (Cutover 4.3, #6561). Made up. */
describe("a bid's link on the phone", () => {
  it("opens the bid screen from the web address, the token from its fragment", () => {
    expect(bidPathForLink("https://app.frapp.live/bid#tok-1", ORIGIN)).toBe(
      "/x/bid?token=tok-1",
    );
    expect(bidPathForLink("/bid#tok-1", ORIGIN)).toBe("/x/bid?token=tok-1");
    expect(bidPathForLink("frapp://bid#tok-1", ORIGIN)).toBe(
      "/x/bid?token=tok-1",
    );
  });

  it("with no token, the account's own bids (the projector's link)", () => {
    expect(bidPathForLink("https://app.frapp.live/bid", ORIGIN)).toBe("/x/bid");
  });

  it("opens the paper bid's confirm", () => {
    expect(
      bidPathForLink("https://app.frapp.live/recruitment/confirm#p-1", ORIGIN),
    ).toBe("/x/bid-confirm?token=p-1");
    expect(bidPathForLink("/recruitment/confirm", ORIGIN)).toBeNull();
  });

  it("leaves another site's /bid, and every other path, as it came", () => {
    expect(bidPathForLink("https://example.com/bid#tok", ORIGIN)).toBeNull();
    expect(bidPathForLink("/join?token=abc", ORIGIN)).toBeNull();
    expect(bidPathForLink("/bidding", ORIGIN)).toBeNull();
  });

  it("is what the system's link becomes", () => {
    expect(
      redirectSystemPath({
        path: "https://app.frapp.live/bid#tok-1",
        initial: true,
      }),
    ).toBe("/x/bid?token=tok-1");
  });

  it("counts as joining, so the gates let it be; today's phone sends it to the web", () => {
    expect(isJoinFlowPath("/x/bid")).toBe(true);
    expect(isJoinFlowPath("/x/bid-confirm")).toBe(true);
    expect(todayPathFor("/x/bid", "tok")).toBe("/");
    expect(webBidUrl("bid", "tok", "https://app.frapp.live")).toBe(
      "https://app.frapp.live/bid#tok",
    );
    expect(webBidUrl("confirm", "p", "https://app.frapp.live")).toBe(
      "https://app.frapp.live/recruitment/confirm#p",
    );
  });
});
