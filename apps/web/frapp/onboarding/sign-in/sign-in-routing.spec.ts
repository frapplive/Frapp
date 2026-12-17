import { describe, expect, it } from "vitest";
import { AUTH_ROUTES, PROTECTED_ROUTE_PREFIXES } from "../../../proxy";
import { AUTH_FLIP_MAP } from "../../flip-map.js";

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564), at `/sign-in` since the
 * flip (#6460), and the desktop app's hand-off at `/desktop-sign-in`.
 */
describe("sign-in's routing", () => {
  it("keeps sign-in out of the gated routes: the proxy never signs it in first", () => {
    for (const route of ["/sign-in", "/desktop-sign-in"]) {
      expect(
        PROTECTED_ROUTE_PREFIXES.some(
          (prefix) => route === prefix || route.startsWith(`${prefix}/`),
        ),
        route,
      ).toBe(false);
    }
    // Signed in, the proxy sends a visit to sign-in on to where it was going.
    expect(AUTH_ROUTES).toEqual(["/sign-in"]);
  });

  it("serves both at their own addresses, and sends sign-up to sign-in", () => {
    expect(AUTH_FLIP_MAP["/sign-in"]).toEqual({ kind: "home" });
    expect(AUTH_FLIP_MAP["/desktop-sign-in"]).toEqual({ kind: "home" });
    expect(AUTH_FLIP_MAP["/sign-up"]).toMatchObject({
      kind: "redirect",
      to: "/sign-in",
    });
  });
});
