import { describe, expect, it } from "vitest";
import { welcomeBackHref, welcomeBackReturn } from "./welcome-back-return";

/**
 * The gate keeps where the member was headed when it sends them to Welcome
 * back (#6564 review): an emailed event's link must survive the detour.
 */
describe("Welcome back's return (#6564)", () => {
  it("carries a page the member asked for, with its params", () => {
    const href = welcomeBackHref("/event", { id: "e1" });
    expect(href).toBe(`/welcome-back?to=${encodeURIComponent("/event?id=e1")}`);
    const to = new URLSearchParams(href.split("?")[1]).get("to");
    expect(welcomeBackReturn(to)).toBe("/event?id=e1");
  });

  it("carries a channel named on Chat, but nothing for the app's own landing", () => {
    expect(welcomeBackHref("/chat", {})).toBe("/welcome-back");
    expect(welcomeBackHref("/", {})).toBe("/welcome-back");
    expect(welcomeBackHref("/chat", { channel: "c1" })).toContain("to=");
  });

  it("follows only the app's own routes, never Welcome back again", () => {
    expect(welcomeBackReturn("https://elsewhere.example/")).toBeNull();
    expect(welcomeBackReturn("//elsewhere.example")).toBeNull();
    expect(welcomeBackReturn("/\\elsewhere.example")).toBeNull();
    expect(welcomeBackReturn("/welcome-back?to=%2Fevent")).toBeNull();
    expect(welcomeBackReturn(undefined)).toBeNull();
    expect(welcomeBackReturn(["/calendar"])).toBe("/calendar");
  });
});
