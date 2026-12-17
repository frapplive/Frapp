import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
);
vi.mock("next/navigation", () => ({ redirect }));

import { BUILT_SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import { followOldSettingsLink } from "./old-links";

/** Where the window's page sends a query, or `null` when it draws. */
function sent(query: Record<string, string | string[]>): string | null {
  try {
    followOldSettingsLink(query);
    return null;
  } catch (error) {
    return (error as Error).message.replace(/^redirect:/, "");
  }
}

describe("an old settings link at the window's address (3F10, #7452)", () => {
  beforeEach(() => {
    redirect.mockClear();
  });

  it("draws the window for its own address", () => {
    expect(sent({})).toBeNull();
    expect(sent({ from: "app" })).toBeNull();
  });

  it("goes on to the page in the window", () => {
    expect(sent({ tab: "roles", role: "r1" })).toBe(
      "/settings/chapter/roles?view=role&item=r1",
    );
    expect(sent({ section: "blocked" })).toBe("/settings/chat?view=blocked");
    // A repeated parameter reads as its first.
    expect(sent({ tab: ["org", "roles"] })).toBe("/settings/chapter/profile");
  });

  // The old app's page that read it is gone since the flip (#6460): the
  // window's own list for the link's side opens instead.
  it("opens the window's list for a link it can't place", () => {
    expect(sent({ section: "apps", gcal: "confirm" })).toBe("/settings");
  });

  it("brings Stripe's return to Plan and billing with its outcome (#7713)", () => {
    expect(sent({ tab: "billing", checkout: "success" })).toBe(
      "/settings/chapter/billing?checkout=success",
    );
    expect(sent({ tab: "billing", checkout: "cancelled" })).toBe(
      "/settings/chapter/billing?checkout=cancelled",
    );
  });

  it("opens Logs once it is built, today's Logs until then", () => {
    const to = sent({ tab: "logs" })!;
    expect(
      (BUILT_SETTINGS_PAGES as readonly string[]).includes("logs")
        ? to
        : new URL(to, "http://frapp.test").pathname,
    ).toBe(
      (BUILT_SETTINGS_PAGES as readonly string[]).includes("logs")
        ? "/settings/chapter/logs"
        : "/settings",
    );
  });
});
