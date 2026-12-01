import { describe, expect, it } from "vitest";
import nextConfig from "../next.config.js";
import {
  NEW_FRAPP_COOKIE,
  newFrappRedirects,
  newFrappRewrites,
  realPathFor,
} from "./preview.js";

/**
 * The new Frapp preview's routing (#6443): only a browser with the cookie on
 * is served the new app, at the real URL, and `/x` itself never shows to
 * anyone else.
 */
describe("new Frapp preview routing", () => {
  it("serves /messages and everything under it from /x, only with the cookie on", () => {
    expect(newFrappRewrites()).toEqual([
      {
        source: "/messages",
        has: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
        destination: "/x/messages",
      },
      {
        source: "/messages/:path*",
        has: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
        destination: "/x/messages/:path*",
      },
    ]);
  });

  it("sends /x back to the real URL without the cookie", () => {
    expect(newFrappRedirects()).toEqual([
      expect.objectContaining({
        source: "/x",
        destination: "/",
        permanent: false,
        missing: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
      }),
      expect.objectContaining({
        source: "/x/:path*",
        destination: "/:path*",
        permanent: false,
        missing: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
      }),
    ]);
  });

  it("is wired into next.config.js before the app's own pages", async () => {
    const config = nextConfig as {
      rewrites?: () => Promise<{ beforeFiles: unknown[] }>;
      redirects?: () => Promise<unknown[]>;
    };
    await expect(config.rewrites?.()).resolves.toEqual(
      expect.objectContaining({ beforeFiles: newFrappRewrites() }),
    );
    await expect(config.redirects?.()).resolves.toEqual(newFrappRedirects());
  });

  it("reads a new-app path as its real URL", () => {
    expect(realPathFor("/x/messages")).toBe("/messages");
    expect(realPathFor("/x/messages/abc")).toBe("/messages/abc");
    expect(realPathFor("/x")).toBe("/");
    expect(realPathFor("/messages")).toBe("/messages");
  });
});
