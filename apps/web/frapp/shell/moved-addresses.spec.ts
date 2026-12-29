import { describe, expect, it } from "vitest";
import { WEB_FLIP_MAP } from "../flip-map";
import { landsAt } from "./moved-addresses";
import { pageDrawnAt } from "./page-views";

const lands = (address: string) => {
  const to = landsAt(new URL(address, "https://app.test"));
  return to.pathname + to.search;
};

describe("where an old address ends up, without asking the server (#9423)", () => {
  it.each([
    ["/events?hours=2026-12-10", "/events?hours=2026-12-10&day=2026-12-10"],
    ["/events?gcal=connected", "/settings/linked-apps?gcal=connected"],
    ["/chat?new=1", "/messages?new=1"],
    ["/chat?setup=chapter", "/found?setup=chapter"],
    ["/activity?task=t1&from=x", "/events?task=t1&from=x"],
    ["/ask", "/messages"],
    ["/settings?tab=roles", "/settings/chapter/roles"],
    ["/preferences?section=notifications", "/settings/notifications"],
    // A page only the old app had opens its side's list.
    ["/settings?tab=roles&unknown=1", "/settings/chapter"],
    // Stripe's return keeps its answer.
    [
      "/settings?tab=billing&checkout=success",
      "/settings/chapter/billing?checkout=success",
    ],
  ])("%s goes to %s", (from, to) => {
    expect(lands(from)).toBe(to);
  });

  it.each([
    "/chat?channel=c1&message=m1",
    "/chat?new=2",
    "/events?day=2026-12-10&hours=2026-12-10",
    "/settings",
    // New addresses of Settings carry the same words as the old ones.
    "/settings/chapter/points?tab=hours&view=study-hours",
    "/settings/chapter/recruitment?setting=card-channel",
    "/nowhere?tab=roles",
  ])("%s is where it is", (address) => {
    expect(lands(address)).toBe(address);
  });

  it("takes every address of the old app to a page the shell draws, or says which it can't", () => {
    const left = Object.entries(WEB_FLIP_MAP)
      .filter(([source]) => source !== "/")
      .flatMap(([source, { by = {} }]) => {
        const path = source.replace("[id]", "m1");
        return [
          path,
          ...Object.keys(by).map(
            (rule) => `${path}?${rule.includes("=") ? rule : `${rule}=x`}`,
          ),
        ];
      })
      .filter((address) => !pageDrawnAt(lands(address).split("?")[0]!));
    expect(left).toEqual(["/billing", "/chat?setup=chapter", "/check-in"]);
  });
});
