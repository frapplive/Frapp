import { describe, expect, it } from "vitest";
import {
  CURRENT_APP_PARAM,
  NEW_FRAPP_COOKIE,
  NEW_FRAPP_ROUTES,
  SIGN_IN_ROUTES,
  newFrappRedirects,
  newFrappRewrites,
} from "../../preview.js";
import { AUTH_ROUTES } from "../../../proxy";

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564): `/sign-in` is served from
 * `/x/sign-in` with the preview cookie on, and today's
 * sign-in answers without it, or marked for today's app.
 */
describe("sign-in's routing", () => {
  const on = [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }];

  it.each(Object.entries(SIGN_IN_ROUTES))(
    "serves %s from /x%s with the cookie, unless marked for today's app",
    (source, page) => {
      const rule = newFrappRewrites().find((each) => each.source === source);
      expect(rule).toEqual({
        source,
        has: on,
        missing: [{ type: "query", key: CURRENT_APP_PARAM }],
        destination: `/x${page}`,
      });
    },
  );

  it("takes only the address itself, nothing under it", () => {
    const sources = newFrappRewrites().map((rule) => rule.source);
    expect(sources).not.toContain("/sign-in/:path+");
    expect(sources).not.toContain("/sign-up/:path+");
    expect(sources).not.toContain("/desktop-sign-in/:path+");
  });

  it("keeps sign-in out of the gated routes: the proxy never signs it in first", () => {
    for (const route of Object.keys(SIGN_IN_ROUTES)) {
      expect(NEW_FRAPP_ROUTES).not.toContain(route);
    }
    expect(AUTH_ROUTES).toContain("/sign-in");
  });

  it("sends /x/sign-in without the cookie to today's sign-in", () => {
    const catchAll = newFrappRedirects().find(
      (rule) => rule.source === "/x/:path*",
    );
    expect(catchAll).toMatchObject({
      missing: on,
      destination: "/:path*",
    });
  });
});
