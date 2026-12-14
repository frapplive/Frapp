import { describe, expect, it } from "vitest";
import { classChannelPath } from "./bid-welcome";

/** Where a yes to a bid ends (Cutover 4.3, #6561; `M-Bid` 6). */
describe("the class's channel after a yes", () => {
  const channels = [
    { id: "c1", name: "general", is_default: true },
    { id: "c2", name: "spring-2027" },
  ];

  it("opens the channel the yes named", () => {
    expect(classChannelPath(undefined, "Spring 2027", "c9")).toBe(
      "/chat?channel=c9",
    );
  });

  it("finds it by name without one, else the chapter's default, else Chat", () => {
    expect(classChannelPath(channels, "Spring 2027")).toBe("/chat?channel=c2");
    expect(classChannelPath(channels, "Fall 2027")).toBe("/chat?channel=c1");
    expect(classChannelPath(undefined, "Spring 2027")).toBe("/chat");
  });
});
