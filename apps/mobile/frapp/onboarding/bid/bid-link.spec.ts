import { describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useNewFrappPreview: vi.fn() }));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: vi.fn() }));
vi.mock("@/lib/onboarding/chapter-wizard/invite-link", () => ({
  webAppOrigin: () => "https://app.frapp.live",
}));

import { blueprintHouseInput } from "@repo/hooks/house-layout";
import { redirectSystemPath } from "@/app/+native-intent";
import { isJoinFlowPath } from "../join/join-paths";
import { todayPathFor } from "../join/join-layout";
import { bidExtenderName, bidHouse, classChannelName } from "./bid-house";
import { bidPathForLink, webBidUrl } from "./bid-link";

const ORIGIN = ["https://app.frapp.live"];

/** The bid's link and house on the phone (Cutover 4.3, #6561). Made up. */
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

const OPEN = {
  status: "open" as const,
  chapter: { id: "ch", name: "Northfield", accent_color: null },
  first_name: "Leo",
  class: { id: "class-spring", name: "Spring 2027" },
  class_yes: 1,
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
  expires_at: null,
};

describe("a bid's house", () => {
  it("open: the class's floor added, your room kept on it, the lights coming on", () => {
    const { input, state } = bidHouse(OPEN);
    expect(state).toBe("building");
    expect(input.classes.map((klass) => klass.name)).toEqual([
      "Fall 2026",
      "Spring 2027",
    ]);
    expect(input.viewer).toEqual({ seatClassId: "class-spring" });
  });

  it("joined: your face moves into your room on the class's floor", () => {
    const { input, state } = bidHouse(OPEN, {
      id: "u-leo",
      display_name: "Leo Park",
      avatar_url: null,
    });
    expect(state).toBe("arriving");
    expect(input.viewer).toEqual({ memberId: "you" });
    expect(input.residents.at(-1)).toMatchObject({
      name: "Leo Park",
      classId: "class-spring",
    });
  });

  it("closed: the greyed outline, with no faces", () => {
    const { input, state } = bidHouse({ ...OPEN, status: "expired" });
    expect(state).toBe("greyed");
    expect(input.residents).toEqual(blueprintHouseInput().residents);
  });

  it("names the extender by a first name and an initial, and the class's channel as the API does", () => {
    expect(bidExtenderName(OPEN)).toBe("Dev P.");
    expect(bidExtenderName({ extended_by: null })).toBeNull();
    expect(classChannelName("Spring 2027")).toBe("spring-2027");
    expect(classChannelName("  ")).toBe("new-class");
  });
});
