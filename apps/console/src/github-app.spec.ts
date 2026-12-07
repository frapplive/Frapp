import { describe, expect, it } from "vitest";

import { GithubRefused, isGone } from "./github-app.js";

/** One test for "gone from GitHub", shared by the copy and the pull request reader (#6876). */

describe("isGone", () => {
  it("is true for a 404 or a 410 from GitHub", () => {
    expect(isGone(new GithubRefused(404, "/issues/1"))).toBe(true);
    expect(isGone(new GithubRefused(410, "/issues/1"))).toBe(true);
  });

  it("is false for any other refusal and for any other error", () => {
    expect(isGone(new GithubRefused(403, "/issues/1"))).toBe(false);
    expect(isGone(new GithubRefused(500, "/issues/1"))).toBe(false);
    expect(isGone(new Error("404"))).toBe(false);
  });
});
