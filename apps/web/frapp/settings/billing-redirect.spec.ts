import { describe, expect, it } from "vitest";
import { billingRedirectTarget } from "./billing-redirect";

describe("where /billing sends a viewer in the new Frapp (#7918)", () => {
  it("sends billing:view to Plan and billing, carrying a Stripe return", () => {
    expect(billingRedirectTarget(["billing:view"], false, null)).toBe(
      "/settings/chapter/billing",
    );
    expect(billingRedirectTarget(["billing:view"], false, "success")).toBe(
      "/settings/chapter/billing?checkout=success",
    );
  });

  it("sends a member without billing:view to chat, as today's does", () => {
    expect(billingRedirectTarget(["members:view"], false, "success")).toBe(
      "/chat",
    );
    expect(billingRedirectTarget(undefined, false, null)).toBe("/chat");
  });

  it("fails open to Plan and billing when permissions didn't load", () => {
    expect(billingRedirectTarget(undefined, true, null)).toBe(
      "/settings/chapter/billing",
    );
  });
});
