import { searchRobotsMetadata } from "@repo/validation/search-indexing";
import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("the web app's robots.txt", () => {
  it("lets the search engines open the pages that tell them noindex", () => {
    expect(searchRobotsMetadata("web")).toEqual({
      index: false,
      follow: false,
    });
    expect(robots().rules).toContainEqual({
      userAgent: ["Googlebot", "Bingbot"],
      allow: "/",
    });
  });

  it("turns every other crawler away from all but the app-link files and the invite preview", () => {
    expect(robots().rules).toContainEqual({
      userAgent: "*",
      allow: ["/.well-known/", "/join"],
      disallow: "/",
    });
  });
});
