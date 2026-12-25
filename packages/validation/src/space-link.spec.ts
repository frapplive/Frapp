import { describe, expect, it } from "vitest";
import { spaceLink } from "./space-link";

describe("spaceLink", () => {
  it("adds the space to a page's address and keeps what it had", () => {
    expect(
      spaceLink("https://app.example.com", "/members?tab=invited", "c-1"),
    ).toBe("https://app.example.com/members?tab=invited&space=c-1");
    expect(spaceLink("https://app.example.com", "/", "c-1")).toBe(
      "https://app.example.com/?space=c-1",
    );
  });
});
