import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SEARCH_INDEXING,
  searchIndexingHeaders,
  searchRobotsMetadata,
} from "@repo/validation/search-indexing";
import { RELEASE_NOTES } from "@repo/validation";
import { describe, expect, it } from "vitest";
import { SITE_URL } from "../lib/site";
import robots from "./robots";
import sitemap from "./sitemap";

const HIDDEN_HEADERS = [
  {
    source: "/:path*",
    headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
  },
];

const nextConfig = async (app: "landing" | "web") =>
  (await import(join(__dirname, "..", "..", app, "next.config.js"))).default;

/**
 * One switch per surface (#7939): the landing is listed in search since
 * 2026-12-14; the web app stays hidden while Frapp is in testing (#4758).
 */
describe("search indexing switches", () => {
  it("lists the landing and hides the web app", () => {
    expect(SEARCH_INDEXING).toEqual({ landing: true, web: false });
    expect(searchRobotsMetadata("landing")).toBeUndefined();
    expect(searchRobotsMetadata("web")).toEqual({
      index: false,
      follow: false,
    });
    expect(searchIndexingHeaders("landing")).toEqual([]);
    expect(searchIndexingHeaders("web")).toEqual(HIDDEN_HEADERS);
  });

  it("refuses a surface it does not know", () => {
    // @ts-expect-error: not a surface
    expect(() => searchRobotsMetadata("console")).toThrow(/Unknown/);
  });

  it("the landing sends no X-Robots-Tag", async () => {
    const headers = await (await nextConfig("landing")).headers();
    expect(JSON.stringify(headers)).not.toContain("X-Robots-Tag");
  });

  it("the web app still sends noindex, nofollow on every path", async () => {
    // Among the app's headers: it also sends its Content-Security-Policy
    // (apps/web/lib/content-security-policy.js). Each rule comes in two, which
    // cover every request a build answers: a browser not on beta, and the
    // beta build's own address (apps/web/lib/release-ring.js).
    const beta = { type: "cookie", key: "frapp_ring", value: "beta" };
    const betaHost = { type: "host", value: "beta.app.frapp.live" };
    expect(await (await nextConfig("web")).headers()).toEqual(
      expect.arrayContaining(
        HIDDEN_HEADERS.flatMap((rule) => [
          { ...rule, missing: [beta] },
          { ...rule, has: [betaHost] },
        ]),
      ),
    );
  });

  it.each([
    ["landing", "app/layout.tsx"],
    ["web", "../web/app/layout.tsx"],
  ])("the %s root layout reads its own switch", (surface, path) => {
    // The layouts load CSS and local fonts, so read the source rather than
    // importing it. Next merges `robots` down to every route below the layout.
    const source = readFileSync(join(__dirname, "..", path), "utf8");
    expect(source).toContain(`  robots: searchRobotsMetadata("${surface}"),\n`);
  });

  it("the landing's canonicals resolve against the served host", () => {
    const source = readFileSync(join(__dirname, "layout.tsx"), "utf8");
    expect(source).toContain("  metadataBase: new URL(SITE_URL),\n");
  });
});

describe("robots.txt", () => {
  it("lets crawlers fetch every page", () => {
    expect(robots().rules).toEqual([{ userAgent: "*", allow: "/" }]);
  });

  it("advertises the site's sitemap and the help pages', on the served host", () => {
    expect(SITE_URL).toBe("https://www.frapp.live");
    expect(robots().sitemap).toEqual([
      "https://www.frapp.live/sitemap.xml",
      "https://www.frapp.live/help/sitemap.xml",
    ]);
  });

  it("the help pages' sitemap goes to the help site", () => {
    const { rewrites } = JSON.parse(
      readFileSync(join(__dirname, "..", "vercel.json"), "utf8"),
    ) as { rewrites: { source: string; destination: string }[] };
    expect(rewrites).toContainEqual({
      source: "/help/:match*",
      destination: "https://frapp-live.mintlify.site/help/:match*",
    });
  });

  it("lists every sitemap URL on the served host", () => {
    for (const { url } of sitemap())
      expect(url.startsWith("https://www.frapp.live/")).toBe(true);
  });

  it("dates only What's new in the sitemap, by its newest entry", () => {
    const dated = sitemap().filter((entry) => entry.lastModified);
    expect(dated.map(({ url, lastModified }) => [url, lastModified])).toEqual([
      ["https://www.frapp.live/changelog", RELEASE_NOTES[0]?.date],
    ]);
  });
});
